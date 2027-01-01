package com.tomas.songapp

import android.content.ContentValues
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import com.yausername.youtubedl_android.YoutubeDL
import com.yausername.youtubedl_android.YoutubeDLRequest
import org.json.JSONArray
import org.json.JSONObject
import java.io.*
import java.net.*
import java.nio.charset.StandardCharsets
import java.text.Normalizer
import java.util.Locale
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.zip.GZIPInputStream

class LocalAppServer(private val appContext: Context) {

    private data class CachedJsonText(val lastModified: Long, val length: Long, val text: String)

    private val webAssetCache = ConcurrentHashMap<String, ByteArray>()
    private val jsonTextCache = ConcurrentHashMap<String, CachedJsonText>()

    fun trimMemory() {
        jsonTextCache.clear()
        webAssetCache.clear()
    }

    private val dataDir = File(appContext.filesDir, "data")
    private val stagingRoot = File(dataDir, "_staging")
    private val songsJsonFile = File(dataDir, "songs.json")
    private val playlistsJsonFile = File(dataDir, "playlists.json")
    private val settingsJsonFile = File(dataDir, "settings.json")
    private val statsJsonFile = File(dataDir, "stats.json")
    private val prefs = appContext.getSharedPreferences("songapp_persistent_prefs", Context.MODE_PRIVATE)
    private val jsonLock = Any()
    private val ytdlLock = Any()
    @Volatile
    private var ytdlInitialized = false
    @Volatile
    private var ffmpegReady = false
    @Volatile
    private var ytdlUpdatedThisSession = false

    private var serverSocket: ServerSocket? = null
    private var executor: ExecutorService? = null
    @Volatile
    private var running = false

    @Volatile private var updateState = "idle" // idle | downloading | ready | error
    @Volatile private var updateProgress = 0
    @Volatile private var updateDownloadedMb = 0.0
    @Volatile private var updateTotalMb = 0.0
    @Volatile private var updateError = ""

    @Volatile private var plImportState = "idle" // idle | running | done | error | cancelled
    @Volatile private var plImportName = ""
    @Volatile private var plImportCurrent = 0
    @Volatile private var plImportTotal = 0
    @Volatile private var plImportCurrentTitle = ""
    @Volatile private var plImportDownloaded = 0
    @Volatile private var plImportSkipped = 0
    @Volatile private var plImportFailed = 0
    @Volatile private var plImportError = ""
    @Volatile private var plImportCancelRequested = false

    @Volatile private var syncState = "idle" // idle | running | done | error | cancelled
    @Volatile private var syncPhase = ""
    @Volatile private var syncCurrent = 0
    @Volatile private var syncTotal = 0
    @Volatile private var syncCurrentItem = ""
    @Volatile private var syncDownloaded = 0
    @Volatile private var syncUploaded = 0
    @Volatile private var syncMetaUpdated = 0
    @Volatile private var syncRepaired = 0
    @Volatile private var syncFailed = 0
    @Volatile private var syncMergedPlaylists = 0
    @Volatile private var syncError = ""
    @Volatile private var syncSummary = ""
    @Volatile private var syncCancelRequested = false
    private val syncErrors = java.util.Collections.synchronizedList(ArrayList<String>())

    @Volatile private var autoTagState = "idle" // idle | running | paused | done | cancelled | error
    @Volatile private var autoTagMode = "missing"
    @Volatile private var autoTagCurrent = 0
    @Volatile private var autoTagTotal = 0
    @Volatile private var autoTagCurrentTitle = ""
    @Volatile private var autoTagUpdated = 0
    @Volatile private var autoTagSkipped = 0
    @Volatile private var autoTagFailed = 0
    @Volatile private var autoTagError = ""
    @Volatile private var autoTagCancelRequested = false
    @Volatile private var autoTagPauseRequested = false

    private fun parseBpmOrNull(obj: JSONObject, key: String = "bpm"): Int? {
        if (!obj.has(key) || obj.isNull(key)) return null
        val raw = obj.optDouble(key, 0.0)
        if (!raw.isFinite() || raw <= 0.0) return null
        return Math.round(raw).toInt().coerceIn(40, 300)
    }

    private fun putBpmValue(obj: JSONObject, bpm: Int?) {
        if (bpm != null && bpm > 0) obj.put("bpm", bpm.coerceIn(40, 300))
        else obj.put("bpm", JSONObject.NULL)
    }

    var port: Int = 0
        private set

    fun start(): Int {
        if (running && port > 0) return port
        initSeedMetadata()
        // Bind to fixed deterministic port 18085..18099 first so WebView origin & localStorage persist across restarts/updates
        val addr = InetAddress.getByName("127.0.0.1")
        var ss: ServerSocket? = null
        for (tryPort in 18085..18099) {
            try {
                ss = ServerSocket(tryPort, 50, addr)
                break
            } catch (_: Exception) {}
        }
        if (ss == null) ss = ServerSocket(0, 50, addr)
        serverSocket = ss
        port = ss.localPort
        running = true
        val pool = Executors.newCachedThreadPool()
        executor = pool
        DownloadForegroundService.onCancelRequested = { kind ->
            if (kind == "sync") {
                syncCancelRequested = true
            } else if (kind == "autotag") {
                autoTagCancelRequested = true
            } else {
                plImportCancelRequested = true
                try { YoutubeDL.getInstance().destroyProcessById("pl_import") } catch (_: Exception) {}
            }
        }
        // yt-dlp initializes lazily only when importing a URL/playlist (saves startup CPU, RAM & battery)
        pool.execute {
            while (running) {
                try {
                    val client = ss.accept()
                    pool.execute { handleClient(client) }
                } catch (_: Exception) {
                    if (!running) break
                }
            }
        }
        return port
    }

    fun stop() {
        running = false
        try { serverSocket?.close() } catch (_: Exception) {}
        try { executor?.shutdownNow() } catch (_: Exception) {}
        serverSocket = null
        executor = null
    }

    private fun initSeedMetadata() {
        if (!dataDir.exists()) dataDir.mkdirs()
        if (stagingRoot.exists()) stagingRoot.deleteRecursively()
        copySeedJsonIfMissing("songs.json", songsJsonFile, "[]")
        copySeedJsonIfMissing("playlists.json", playlistsJsonFile, "[]")
        copySeedJsonIfMissing("settings.json", settingsJsonFile, "{}")
        // One-time BPM reset migration (v2): clear legacy Deezer/1-band BPM values cleanly
        if (!prefs.getBoolean("bpm_reset_v2_done", false)) {
            try {
                synchronized(jsonLock) {
                    val arr = readJsonArray(songsJsonFile)
                    val nowMs = System.currentTimeMillis()
                    for (i in 0 until arr.length()) {
                        val s = arr.optJSONObject(i) ?: continue
                        s.put("bpm", JSONObject.NULL)
                        s.put("bpmVerified", false)
                        s.put("bpmSource", JSONObject.NULL)
                        s.put("bpmOffsetMs", 0)
                        s.put("bpmUpdatedAt", nowMs)
                    }
                    songsJsonFile.writeText(arr.toString(), StandardCharsets.UTF_8)
                }
            } catch (_: Exception) {}
            prefs.edit().putBoolean("bpm_reset_v2_done", true).apply()
        }
    }

    private fun ensureYoutubeDlInit() {
        if (ytdlInitialized) return
        synchronized(ytdlLock) {
            if (!ytdlInitialized) {
                YoutubeDL.getInstance().init(appContext)
                ffmpegReady = initFfmpegIfPresent()
                ytdlInitialized = true
            }
        }
    }

    private fun initFfmpegIfPresent(): Boolean {
        val candidates = listOf(
            "com.yausername.ffmpeg.FFmpeg",
            "com.yausername.youtubedl_android.FFmpeg"
        )
        for (clsName in candidates) {
            try {
                val cls = Class.forName(clsName)
                val inst = cls.getMethod("getInstance").invoke(null)
                cls.getMethod("init", Context::class.java).invoke(inst, appContext)
                return true
            } catch (_: Exception) {
            }
        }
        return false
    }

    private fun cropImageToSquareJpeg(srcFile: File, destFile: File, maxSize: Int = 640): Boolean {
        return try {
            val orig = BitmapFactory.decodeFile(srcFile.absolutePath) ?: return false
            val side = minOf(orig.width, orig.height)
            if (side <= 0) {
                orig.recycle()
                return false
            }
            val x = (orig.width - side) / 2
            val y = (orig.height - side) / 2
            val cropped = Bitmap.createBitmap(orig, x, y, side, side)
            if (cropped !== orig) orig.recycle()
            val finalBmp = if (side > maxSize) {
                val scaled = Bitmap.createScaledBitmap(cropped, maxSize, maxSize, true)
                if (scaled !== cropped) cropped.recycle()
                scaled
            } else cropped

            val tmp = File(destFile.parentFile, destFile.name + ".tmp")
            tmp.outputStream().use { out ->
                finalBmp.compress(Bitmap.CompressFormat.JPEG, 92, out)
            }
            finalBmp.recycle()
            if (srcFile.absolutePath != destFile.absolutePath) srcFile.delete()
            if (destFile.exists()) destFile.delete()
            if (!tmp.renameTo(destFile)) {
                tmp.copyTo(destFile, overwrite = true)
                tmp.delete()
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun updateYoutubeDlOnce() {
        if (ytdlUpdatedThisSession) return
        synchronized(ytdlLock) {
            if (!ytdlUpdatedThisSession) {
                try {
                    YoutubeDL.getInstance().updateYoutubeDL(appContext, YoutubeDL.UpdateChannel.NIGHTLY)
                } catch (_: Exception) {
                    try {
                        YoutubeDL.getInstance().updateYoutubeDL(appContext, YoutubeDL.UpdateChannel.STABLE)
                    } catch (_: Exception) {}
                }
                ytdlUpdatedThisSession = true
            }
        }
    }

    private fun copySeedJsonIfMissing(assetName: String, dest: File, fallback: String) {
        if (dest.exists() && dest.length() > 0) return
        try {
            appContext.assets.open("seed_data/$assetName").use { inp ->
                dest.outputStream().use { out -> inp.copyTo(out) }
            }
        } catch (_: Exception) {
            dest.writeText(fallback, StandardCharsets.UTF_8)
        }
    }

    private data class HttpRequest(
        val method: String,
        val path: String,
        val headers: Map<String, String>,
        val body: ByteArray
    )

    private fun readRequest(input: InputStream): HttpRequest? {
        val headerBuf = ByteArrayOutputStream()
        val chunk = ByteArray(4096)
        var headerEnd = -1
        while (headerEnd < 0) {
            val n = input.read(chunk)
            if (n <= 0) return null
            headerBuf.write(chunk, 0, n)
            val arr = headerBuf.toByteArray()
            val startCheck = maxOf(0, arr.size - n - 3)
            for (i in startCheck..(arr.size - 4)) {
                if (arr[i] == 13.toByte() && arr[i + 1] == 10.toByte() &&
                    arr[i + 2] == 13.toByte() && arr[i + 3] == 10.toByte()
                ) {
                    headerEnd = i
                    break
                }
            }
            if (arr.size > 65536 && headerEnd < 0) return null
        }

        val all = headerBuf.toByteArray()
        val headerStr = String(all, 0, headerEnd, StandardCharsets.ISO_8859_1)
        val lines = headerStr.split("\r\n")
        if (lines.isEmpty()) return null
        val parts = lines[0].split(" ")
        if (parts.size < 2) return null

        val method = parts[0].uppercase()
        val rawTarget = parts[1]
        val qIdx = rawTarget.indexOf('?')
        val path = if (qIdx >= 0) rawTarget.substring(0, qIdx) else rawTarget

        val headers = HashMap<String, String>()
        for (i in 1 until lines.size) {
            val colon = lines[i].indexOf(':')
            if (colon > 0) {
                headers[lines[i].substring(0, colon).trim().lowercase()] = lines[i].substring(colon + 1).trim()
            }
        }

        val contentLen = headers["content-length"]?.toIntOrNull() ?: 0
        val bodyOffset = headerEnd + 4
        val body = ByteArray(maxOf(0, contentLen))
        val initialLen = minOf(all.size - bodyOffset, contentLen)
        if (initialLen > 0) {
            System.arraycopy(all, bodyOffset, body, 0, initialLen)
        }
        var copied = maxOf(0, initialLen)
        while (copied < contentLen) {
            val r = input.read(body, copied, contentLen - copied)
            if (r <= 0) break
            copied += r
        }
        return HttpRequest(method, path, headers, body)
    }

    private fun handleClient(socket: Socket) {
        socket.use { s ->
            try {
                s.tcpNoDelay = true
                s.soTimeout = 120000
                val inp = s.getInputStream()
                val out = BufferedOutputStream(s.getOutputStream(), 32768)
                val req = readRequest(inp) ?: return

                routeRequest(req, out)
                if (req.method != "GET" && req.method != "HEAD" && req.method != "OPTIONS") {
                    synchronized(jsonLock) { jsonTextCache.clear() }
                }
                out.flush()
            } catch (_: Exception) {
            }
        }
    }

    private fun routeRequest(req: HttpRequest, out: OutputStream) {
        val m = req.method
        val p = req.path

        val origin = req.headers["origin"]
        if (origin != null && origin != "http://127.0.0.1:$port") {
            sendError(out, 403, "Nepovolený původ"); return
        }
        if (p.startsWith("/data/_trash/") || p.startsWith("/data/_backups/")) {
            sendError(out, 403, "Soukromá data"); return
        }
        // Static web assets
        if (m == "GET" && (p == "/" || p == "/index.html")) {
            sendAsset(out, req, "web/index.html", "text/html; charset=utf-8"); return
        }
        if (m == "GET" && p in setOf("/pulse.css", "/style.css", "/script.js", "/fun.js", "/icon.svg")) {
            val name = p.removePrefix("/")
            sendAsset(out, req, "web/$name", mimeFor(name)); return
        }

        if (m == "GET" && p == "/api/ping") {
            sendJson(out, 200, JSONObject().put("ok", true).put("native", true).toString()); return
        }

        if (m == "GET" && p == "/api/network-info") {
            val obj = JSONObject()
                .put("port", port)
                .put("native", true)
                .put("localUrl", "http://127.0.0.1:$port/")
                .put("lanUrls", JSONArray())
            sendJson(out, 200, obj.toString()); return
        }

        // App Info & In-App Self-Updater (GitHub Releases)
        if (m == "GET" && p == "/api/app-info") {
            val obj = JSONObject()
                .put("versionCode", BuildConfig.VERSION_CODE)
                .put("versionName", BuildConfig.VERSION_NAME)
                .put("githubRepo", BuildConfig.GITHUB_REPO)
            sendJson(out, 200, obj.toString()); return
        }

        if (m == "POST" && p == "/api/check-update") {
            val body = JSONObject(String(req.body, StandardCharsets.UTF_8))
            val repo = body.optString("repo", "").trim().ifEmpty { BuildConfig.GITHUB_REPO }.trim('/')
            val token = body.optString("token", "").trim()
            if (!Regex("^[a-zA-Z0-9_.-]+/[a-zA-Z0-9_.-]+$").matches(repo)) {
                sendError(out, 400, "Zadej GitHub repozitář ve tvaru uzivatel/nazev-repozitare.")
                return
            }
            val res = checkGithubUpdate(repo, token)
            if (res.has("error")) sendJson(out, 400, res.toString())
            else sendJson(out, 200, res.toString())
            return
        }

        if (m == "POST" && p == "/api/download-update") {
            val body = JSONObject(String(req.body, StandardCharsets.UTF_8))
            val apkUrl = body.optString("apkUrl", "").trim()
            val token = body.optString("token", "").trim()
            val useApiAsset = body.optBoolean("useApiAsset", false)
            if (!apkUrl.startsWith("https://")) {
                sendError(out, 400, "Neplatná adresa aktualizace.")
                return
            }
            if (updateState != "downloading") {
                startApkDownload(apkUrl, token, useApiAsset)
            }
            sendJson(out, 200, buildUpdateStatusJson().toString()); return
        }

        if (m == "GET" && p == "/api/update-status") {
            sendJson(out, 200, buildUpdateStatusJson().toString()); return
        }

        // Listening stats
        if (m == "GET" && p == "/api/stats") {
            val raw = synchronized(jsonLock) { readJsonTextCached(statsJsonFile, "{}") }
            sendJson(out, 200, raw); return
        }
        if (m == "PUT" && p == "/api/stats") {
            val body = JSONObject(String(req.body, StandardCharsets.UTF_8).ifBlank { "{}" })
            val outText = body.toString()
            synchronized(jsonLock) {
                val tmp = File(dataDir, "stats.json.tmp")
                tmp.writeText(outText, StandardCharsets.UTF_8)
                if (!tmp.renameTo(statsJsonFile)) {
                    statsJsonFile.writeText(outText, StandardCharsets.UTF_8)
                    tmp.delete()
                }
            }
            sendJson(out, 200, outText); return
        }

        // Songs
        if (m == "GET" && p == "/api/songs") {
            val raw = synchronized(jsonLock) { readJsonTextCached(songsJsonFile, "[]") }
            sendJson(out, 200, raw); return
        }
        if (m == "POST" && p == "/api/songs") {
            val body = JSONObject(String(req.body, StandardCharsets.UTF_8))
            val title = body.optString("title", "").trim()
            if (title.isEmpty()) { sendError(out, 400, "Chybí název písničky"); return }
            val id = "song_${System.currentTimeMillis()}_${UUID.randomUUID().toString().replace("-", "").take(6)}"
            val songDir = File(dataDir, id).apply { mkdirs() }

            var audioUrl: Any = JSONObject.NULL
            var coverUrl: Any = JSONObject.NULL
            val stagingToken = body.optString("stagingToken", "").trim()
            if (Regex("^imp_[a-zA-Z0-9_]+$").matches(stagingToken)) {
                val stageDir = File(stagingRoot, stagingToken)
                if (stageDir.exists()) {
                    if (body.optBoolean("useStagedAudio", true)) {
                        stageDir.listFiles()?.firstOrNull { it.name.startsWith("audio.") }?.let { af ->
                            val dest = File(songDir, af.name)
                            af.copyTo(dest, overwrite = true)
                            audioUrl = "/data/$id/${af.name}"
                        }
                    }
                    if (body.optBoolean("useStagedCover", true)) {
                        stageDir.listFiles()?.firstOrNull { it.name.startsWith("cover.") }?.let { cf ->
                            val dest = File(songDir, cf.name)
                            cf.copyTo(dest, overwrite = true)
                            coverUrl = "/data/$id/${cf.name}"
                        }
                    }
                    stageDir.deleteRecursively()
                }
            }

            val nowMs = System.currentTimeMillis()
            val bpmVal = parseBpmOrNull(body, "bpm")
            val song = JSONObject()
                .put("id", id)
                .put("title", title)
                .put("artist", body.optString("artist", "").trim())
                .put("album", body.optString("album", "").trim())
                .put("lyrics", body.optString("lyrics", ""))
                .put("favorite", body.optBoolean("favorite", false))
                .put("bpm", if (bpmVal != null) bpmVal else JSONObject.NULL)
                .put("bpmVerified", if (body.has("bpmVerified")) body.optBoolean("bpmVerified", false) else (bpmVal != null))
                .put("bpmSource", if (bpmVal != null) body.optString("bpmSource", "manual").ifBlank { "manual" } else JSONObject.NULL)
                .put("bpmOffsetMs", body.optInt("bpmOffsetMs", 0).coerceAtLeast(0))
                .put("bpmUpdatedAt", if (body.optLong("bpmUpdatedAt", 0L) > 0L) body.optLong("bpmUpdatedAt") else if (bpmVal != null) nowMs else 0L)
                .put("audioFile", audioUrl)
                .put("coverFile", coverUrl)
                .put("instrumentalFile", JSONObject.NULL)
                .put("instrumentalUpdatedAt", 0L)
                .put("metaUpdatedAt", nowMs)
                .put("coverUpdatedAt", if (coverUrl != JSONObject.NULL) nowMs else 0L)
                .put("createdAt", nowMs)
            synchronized(jsonLock) {
                val arr = readJsonArray(songsJsonFile)
                val updated = JSONArray()
                updated.put(song)
                for (i in 0 until arr.length()) updated.put(arr.get(i))
                songsJsonFile.writeText(updated.toString(), StandardCharsets.UTF_8)
            }
            sendJson(out, 201, song.toString()); return
        }

        if (m == "GET" && p == "/api/snapshots") {
            val names = File(dataDir, "_backups").listFiles()?.filter { it.isDirectory &&
                it.name.toLongOrNull() != null && File(it,"songs.json").isFile }?.map { it.name }?.sortedDescending().orEmpty()
            sendJson(out, 200, JSONArray(names).toString()); return
        }
        val recovery = Regex("^/api/snapshots/([0-9]{13})$").matchEntire(p)
        if (m == "POST" && recovery != null && req.headers["x-pulse-recover"] == "metadata") {
            if (syncState == "running" || plImportState == "running" || autoTagState == "running") {
                sendError(out, 409, "Probíhá zpracování"); return
            }
            synchronized(jsonLock) {
                val source = File(dataDir, "_backups/" + recovery.groupValues[1])
                val files = listOf(songsJsonFile,playlistsJsonFile,statsJsonFile)
                val restored = files.associateWith { File(source,it.name).readText() }
                JSONArray(restored.getValue(songsJsonFile))
                JSONArray(restored.getValue(playlistsJsonFile))
                JSONObject(restored.getValue(statsJsonFile))
                val undo = File(dataDir, "_backups/" + System.currentTimeMillis())
                check(undo.mkdirs())
                files.forEach { it.copyTo(File(undo, it.name)) }
                try {
                    files.forEach { it.writeText(restored.getValue(it)) }
                } catch (error: Exception) {
                    files.forEach { File(undo,it.name).copyTo(it,overwrite=true) }
                    throw error
                } finally { jsonTextCache.clear() }
            }
            sendJson(out, 200, "{}"); return
        }
        val trash = File(dataDir, "_trash")
        if (m == "GET" && p == "/api/trash") {
            val result = JSONArray()
            trash.listFiles()?.filter { it.isFile && it.extension == "json" }?.sortedByDescending { it.lastModified() }?.forEach {
                val item = JSONObject(it.readText())
                result.put(JSONObject().put("id",item.getString("id")).put("title",item.optString("title")))
            }
            sendJson(out, 200, result.toString()); return
        }
        val restore = Regex("^/api/restore/([a-zA-Z0-9_-]+)$").matchEntire(p)
        if (m == "POST" && restore != null) {
            synchronized(jsonLock) {
                val id = restore.groupValues[1]
                val record = File(trash, "$id.json")
                val dest = File(dataDir, id)
                val songs = readJsonArray(songsJsonFile)
                if (!record.exists() || dest.exists() || (0 until songs.length()).any { songs.getJSONObject(it).optString("id") == id }) {
                    sendError(out, 409, "Konflikt při obnově"); return
                }
                val src = File(trash, id)
                val item = JSONObject(record.readText())
                if (src.exists()) check(src.renameTo(dest))
                songsJsonFile.writeText(songs.put(item).toString())
                check(record.renameTo(File(trash, id + System.currentTimeMillis() + ".restored")))
            }
            sendJson(out, 200, "{}"); return
        }
        val songMatch = Regex("^/api/songs/([a-zA-Z0-9_-]+)$").matchEntire(p)
        if (songMatch != null) {
            val id = songMatch.groupValues[1]
            if (m == "PUT") {
                val body = JSONObject(String(req.body, StandardCharsets.UTF_8))
                var target: JSONObject? = null
                synchronized(jsonLock) {
                    val arr = readJsonArray(songsJsonFile)
                    for (i in 0 until arr.length()) {
                        val s = arr.getJSONObject(i)
                        if (s.optString("id") == id) {
                            val nowMs = System.currentTimeMillis()
                            var metaChanged = false
                            body.optJSONObject("lyricVersion")?.let { v ->
                                if (syncState == "running") {
                                    sendError(out, 423, "Sync"); return
                                }
                                val vid = v.optString("id")
                                val label = v.optString("label").trim()
                                val text = v.optString("text").trim()
                                val remove = v.optBoolean("remove")
                                if (!vid.matches(Regex("[a-zA-Z0-9_-]{1,64}")) ||
                                    (!remove && (label.length !in 1..64 || text.length !in 1..100000))) {
                                    sendError(out, 400, "Invalid lyrics"); return
                                }
                                val versions = lyricMap(s).toMutableMap()
                                if (!remove && versions.any { (key, item) -> key != vid && item.optString("label").equals(label, true) }) {
                                    sendError(out, 409, "Duplicate lyrics"); return
                                }
                                val stamp = maxOf(nowMs, (versions[vid]?.optLong("updatedAt") ?: 0L) + 1L)
                                val entry = JSONObject().put("id", vid).put("updatedAt", stamp)
                                if (remove) entry.put("deleted", true) else entry.put("label", label).put("text", text)
                                versions[vid] = entry
                                s.put("lyricVersions", JSONArray(versions.values.toList()))
                            }
                            if (body.has("title")) { s.put("title", body.optString("title").trim()); metaChanged = true }
                            if (body.has("artist")) { s.put("artist", body.optString("artist").trim()); metaChanged = true }
                            if (body.has("album")) { s.put("album", body.optString("album").trim()); metaChanged = true }
                            if (body.has("lyrics")) { s.put("lyrics", body.optString("lyrics")); metaChanged = true }
                            if (body.has("favorite")) { s.put("favorite", body.optBoolean("favorite", false)); metaChanged = true }
                            if (body.has("bpm")) {
                                val bpmVal = parseBpmOrNull(body, "bpm")
                                putBpmValue(s, bpmVal)
                                s.put("bpmVerified", if (body.has("bpmVerified")) body.optBoolean("bpmVerified", false) else (bpmVal != null))
                                if (bpmVal != null) s.put("bpmSource", body.optString("bpmSource", "manual").ifBlank { "manual" })
                                else s.put("bpmSource", JSONObject.NULL)
                                if (body.has("bpmOffsetMs") && !body.isNull("bpmOffsetMs")) s.put("bpmOffsetMs", body.optInt("bpmOffsetMs", 0).coerceAtLeast(0))
                                else if (bpmVal == null) s.put("bpmOffsetMs", 0)
                                s.put("bpmUpdatedAt", if (body.optLong("bpmUpdatedAt", 0L) > 0L) body.optLong("bpmUpdatedAt") else nowMs)
                            } else {
                                if (body.has("bpmOffsetMs") && !body.isNull("bpmOffsetMs")) s.put("bpmOffsetMs", body.optInt("bpmOffsetMs", 0).coerceAtLeast(0))
                                if (body.has("bpmVerified")) s.put("bpmVerified", body.optBoolean("bpmVerified", false))
                            }
                            if (metaChanged) s.put("metaUpdatedAt", nowMs)
                            target = s
                            break
                        }
                    }
                    if (target != null) songsJsonFile.writeText(arr.toString(), StandardCharsets.UTF_8)
                }
                if (target == null) sendError(out, 404, "Písnička nenalezena")
                else sendJson(out, 200, target.toString())
                return
            }
            if (m == "DELETE") {
                synchronized(jsonLock) {
                    val arr = readJsonArray(songsJsonFile)
                    val remaining = JSONArray()
                    for (i in 0 until arr.length()) {
                        val s = arr.getJSONObject(i)
                        if (s.optString("id") != id) remaining.put(s)
                    }
                    val song = (0 until arr.length()).map { arr.getJSONObject(it) }.firstOrNull { it.optString("id") == id }
                    val record = File(trash, "$id.json")
                    if (song == null || record.exists() || id in setOf("_trash","_backups","translations","_staging")) {
                        sendError(out, 409, "Nelze přesunout do koše"); return
                    }
                    trash.mkdirs()
                    record.writeText(song.toString())
                    val folder = File(dataDir,id)
                    if (folder.exists()) check(folder.renameTo(File(trash,id)))
                    songsJsonFile.writeText(remaining.toString(), StandardCharsets.UTF_8)

                    val pls = readJsonArray(playlistsJsonFile)
                    for (i in 0 until pls.length()) {
                        val pl = pls.getJSONObject(i)
                        val ids = pl.optJSONArray("songIds") ?: continue
                        val newIds = JSONArray()
                        for (j in 0 until ids.length()) {
                            if (ids.optString(j) != id) newIds.put(ids.get(j))
                        }
                        pl.put("songIds", newIds)
                    }
                    playlistsJsonFile.writeText(pls.toString(), StandardCharsets.UTF_8)
                }

                sendJson(out, 200, """{"deleted":true}"""); return
            }
        }

        val mediaMatch = Regex("^/api/songs/([a-zA-Z0-9_-]+)/(audio|cover|instrumental)$").matchEntire(p)
        if (mediaMatch != null) {
            val id = mediaMatch.groupValues[1]
            val kind = mediaMatch.groupValues[2]
            if (m == "POST") {
                val origName = req.headers["x-filename"] ?: ""
                val ext = safeExtension(origName, if (kind == "cover") ".jpg" else ".mp3")
                val songDir = File(dataDir, id).apply { mkdirs() }
                songDir.listFiles()?.filter { it.name.startsWith("$kind.") }?.forEach { it.delete() }
                var destName = "$kind$ext"
                val destFile = File(songDir, destName)
                destFile.writeBytes(req.body)
                if (kind == "cover") {
                    val squareFile = File(songDir, "cover.jpg")
                    if (cropImageToSquareJpeg(destFile, squareFile)) {
                        destName = "cover.jpg"
                    }
                }
                var target: JSONObject? = null
                synchronized(jsonLock) {
                    val arr = readJsonArray(songsJsonFile)
                    for (i in 0 until arr.length()) {
                        val s = arr.getJSONObject(i)
                        if (s.optString("id") == id) {
                            val nowMs = System.currentTimeMillis()
                            when (kind) {
                                "audio" -> s.put("audioFile", "/data/$id/$destName")
                                "instrumental" -> {
                                    s.put("instrumentalFile", "/data/$id/$destName")
                                    s.put("instrumentalUpdatedAt", nowMs)
                                }
                                else -> {
                                    s.put("coverFile", "/data/$id/$destName")
                                    s.put("coverUpdatedAt", nowMs)
                                }
                            }
                            s.put("metaUpdatedAt", nowMs)
                            target = s
                            break
                        }
                    }
                    if (target != null) songsJsonFile.writeText(arr.toString(), StandardCharsets.UTF_8)
                }
                if (target == null) sendError(out, 404, "Písnička nenalezena")
                else sendJson(out, 200, target.toString())
                return
            }
            if (m == "DELETE" && (kind == "cover" || kind == "instrumental")) {
                File(dataDir, id).listFiles()?.filter { it.name.startsWith("$kind.") }?.forEach { it.delete() }
                var target: JSONObject? = null
                synchronized(jsonLock) {
                    val arr = readJsonArray(songsJsonFile)
                    for (i in 0 until arr.length()) {
                        val s = arr.getJSONObject(i)
                        if (s.optString("id") == id) {
                            val nowMs = System.currentTimeMillis()
                            if (kind == "cover") {
                                s.put("coverFile", JSONObject.NULL)
                                s.put("coverUpdatedAt", nowMs)
                            } else {
                                s.put("instrumentalFile", JSONObject.NULL)
                                s.put("instrumentalUpdatedAt", nowMs)
                            }
                            s.put("metaUpdatedAt", nowMs)
                            target = s
                            break
                        }
                    }
                    if (target != null) songsJsonFile.writeText(arr.toString(), StandardCharsets.UTF_8)
                }
                if (target == null) sendError(out, 404, "Písnička nenalezena")
                else sendJson(out, 200, target.toString())
                return
            }
        }

        val exportMatch = Regex("^/api/songs/([a-zA-Z0-9_-]+)/export-to-downloads$").matchEntire(p)
        if (exportMatch != null && m == "POST") {
            val id = exportMatch.groupValues[1]
            val res = exportSongToDownloads(id)
            if (res.has("error")) sendJson(out, 400, res.toString())
            else sendJson(out, 200, res.toString())
            return
        }

        if (m == "POST" && p == "/api/export-image") {
            val body = JSONObject(String(req.body, StandardCharsets.UTF_8))
            val rawName = body.optString("filename", "pulse-card.png").replace(Regex("[^a-zA-Z0-9._ -]"), "_").trim().ifBlank { "pulse-card.png" }
            val fileName = if (rawName.lowercase().endsWith(".png")) rawName else "$rawName.png"
            val b64 = body.optString("dataUrl", "").substringAfter("base64,", "")
            if (b64.isBlank()) { sendError(out, 400, "Chybí data obrázku"); return }
            val imgBytes = try { android.util.Base64.decode(b64, android.util.Base64.DEFAULT) } catch (_: Exception) { ByteArray(0) }
            if (imgBytes.isEmpty()) { sendError(out, 400, "Neplatný obrázek"); return }
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val cv = ContentValues().apply {
                        put(MediaStore.Downloads.DISPLAY_NAME, fileName)
                        put(MediaStore.Downloads.MIME_TYPE, "image/png")
                        put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/Pulse")
                    }
                    val uri = appContext.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv)
                        ?: throw IOException("Nelze vytvořit soubor ve Stažených")
                    appContext.contentResolver.openOutputStream(uri)?.use { it.write(imgBytes) }
                } else {
                    val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "Pulse").apply { mkdirs() }
                    File(dir, fileName).writeBytes(imgBytes)
                }
                sendJson(out, 200, JSONObject().put("ok", true).put("filename", fileName).put("folder", "Stažené/Pulse").toString())
            } catch (e: Exception) {
                sendError(out, 500, "Uložení selhalo: ${e.message}")
            }
            return
        }

        // Playlists
        if (m == "GET" && p == "/api/playlists") {
            val raw = synchronized(jsonLock) { readJsonTextCached(playlistsJsonFile, "[]") }
            sendJson(out, 200, raw); return
        }
        if (m == "POST" && p == "/api/playlists") {
            val body = JSONObject(String(req.body, StandardCharsets.UTF_8))
            val name = body.optString("name", "").trim()
            if (name.isEmpty()) { sendError(out, 400, "Chybí název playlistu"); return }
            val isSmart = body.optBoolean("smart", false)
            val pl = JSONObject()
                .put("id", "pl_${System.currentTimeMillis()}_${UUID.randomUUID().toString().replace("-", "").take(6)}")
                .put("name", name)
                .put("songIds", body.optJSONArray("songIds") ?: JSONArray())
                .put("smart", isSmart)
                .put("rules", if (isSmart) (body.optJSONObject("rules") ?: JSONObject()) else JSONObject.NULL)
                .put("createdAt", System.currentTimeMillis())
            synchronized(jsonLock) {
                val arr = readJsonArray(playlistsJsonFile)
                val updated = JSONArray()
                updated.put(pl)
                for (i in 0 until arr.length()) updated.put(arr.get(i))
                playlistsJsonFile.writeText(updated.toString(), StandardCharsets.UTF_8)
            }
            sendJson(out, 201, pl.toString()); return
        }

        val plMatch = Regex("^/api/playlists/([a-zA-Z0-9_-]+)$").matchEntire(p)
        if (plMatch != null) {
            val plId = plMatch.groupValues[1]
            if (m == "PUT") {
                val body = JSONObject(String(req.body, StandardCharsets.UTF_8))
                var target: JSONObject? = null
                synchronized(jsonLock) {
                    val arr = readJsonArray(playlistsJsonFile)
                    for (i in 0 until arr.length()) {
                        val pl = arr.getJSONObject(i)
                        if (pl.optString("id") == plId) {
                            if (body.has("name")) pl.put("name", body.optString("name").trim())
                            if (body.has("songIds")) pl.put("songIds", body.optJSONArray("songIds") ?: JSONArray())
                            if (body.has("smart")) pl.put("smart", body.optBoolean("smart", false))
                            if (body.has("rules")) pl.put("rules", body.optJSONObject("rules") ?: JSONObject.NULL)
                            target = pl
                            break
                        }
                    }
                    if (target != null) playlistsJsonFile.writeText(arr.toString(), StandardCharsets.UTF_8)
                }
                if (target == null) sendError(out, 404, "Playlist nenalezen")
                else sendJson(out, 200, target.toString())
                return
            }
            if (m == "DELETE") {
                synchronized(jsonLock) {
                    val arr = readJsonArray(playlistsJsonFile)
                    val remaining = JSONArray()
                    for (i in 0 until arr.length()) {
                        if (arr.getJSONObject(i).optString("id") != plId) remaining.put(arr.get(i))
                    }
                    playlistsJsonFile.writeText(remaining.toString(), StandardCharsets.UTF_8)
                }
                sendJson(out, 200, """{"deleted":true}"""); return
            }
        }

        // Settings (dual-persisted in settings.json + Android SharedPreferences so updates/restarts never lose them)
        if (m == "GET" && p == "/api/settings") {
            val raw = synchronized(jsonLock) {
                val fromFile = if (settingsJsonFile.exists()) settingsJsonFile.readText(StandardCharsets.UTF_8).trim() else ""
                val fromPrefs = prefs.getString("settings_json", "")?.trim() ?: ""
                when {
                    fromFile.startsWith("{") && fromFile.length > 2 -> fromFile
                    fromPrefs.startsWith("{") && fromPrefs.length > 2 -> {
                        settingsJsonFile.writeText(fromPrefs, StandardCharsets.UTF_8)
                        fromPrefs
                    }
                    else -> "{}"
                }
            }
            sendJson(out, 200, raw); return
        }
        if (m == "PUT" && p == "/api/settings") {
            val text = String(req.body, StandardCharsets.UTF_8).trim()
            if (text.startsWith("{")) {
                synchronized(jsonLock) {
                    val tmp = File(dataDir, "settings.json.tmp")
                    tmp.writeText(text, StandardCharsets.UTF_8)
                    if (!tmp.renameTo(settingsJsonFile)) {
                        settingsJsonFile.writeText(text, StandardCharsets.UTF_8)
                        tmp.delete()
                    }
                    prefs.edit().putString("settings_json", text).apply()
                }
            }
            sendJson(out, 200, text.ifBlank { "{}" }); return
        }

        // Storage info & safe orphan file cleanup
        if ((m == "GET" && p == "/api/storage-info") || (m == "POST" && p == "/api/storage-cleanup")) {
            val isCleanup = (m == "POST")
            if (isCleanup && (plImportState == "running" || syncState == "running")) {
                sendError(out, 409, "Počkej na dokončení stahování nebo synchronizace.")
                return
            }
            val songsArr = synchronized(jsonLock) { readJsonArray(songsJsonFile) }
            val validIds = HashSet<String>()
            val refPaths = HashSet<String>()
            for (i in 0 until songsArr.length()) {
                val s = songsArr.optJSONObject(i) ?: continue
                val sid = s.optString("id", "").trim()
                if (sid.isNotEmpty()) validIds.add(sid.lowercase(Locale.ROOT))
                for (field in listOf("audioFile", "coverFile", "instrumentalFile")) {
                    val u = s.optString(field, "").trim()
                    if (u.isNotEmpty()) {
                        val rel = u.removePrefix("/").removePrefix("data/").replace('\\', '/').trimStart('/').lowercase(Locale.ROOT)
                        if (rel.isNotEmpty()) refPaths.add(rel)
                    }
                }
            }
            val nowMs = System.currentTimeMillis()
            val cutoffMs = nowMs - 60_000L
            val stageCutoffMs = nowMs - 300_000L
            var totalBytes = 0L
            var audioBytes = 0L
            var coverBytes = 0L
            var orphanBytes = 0L
            var orphanCount = 0
            var freedBytes = 0L
            var deletedCount = 0
            val orphanFiles = ArrayList<File>()
            val orphanDirs = ArrayList<File>()
            val audioExts = setOf("mp3", "m4a", "wav", "ogg", "flac", "opus", "webm", "aac")
            val coverExts = setOf("jpg", "jpeg", "png", "webp", "gif")

            if (dataDir.exists() && dataDir.isDirectory) {
                val topItems = dataDir.listFiles() ?: emptyArray()
                for (item in topItems) {
                    if (item.isFile) {
                        totalBytes += item.length()
                        continue
                    }
                    val dName = item.name
                    if (dName in listOf("_backups","_trash") || dName.equals("translations", ignoreCase = true)) {
                        item.walkTopDown().filter { it.isFile }.forEach { totalBytes += it.length() }
                        continue
                    }
                    if (dName.equals("_staging", ignoreCase = true)) {
                        item.walkTopDown().filter { it.isFile }.forEach { sf ->
                            val len = sf.length()
                            totalBytes += len
                            if (sf.lastModified() < stageCutoffMs) {
                                orphanFiles.add(sf); orphanCount++; orphanBytes += len
                            }
                        }
                        continue
                    }
                    val dirFiles = item.walkTopDown().filter { it.isFile }.toList()
                    val isKnownSong = validIds.contains(dName.lowercase(Locale.ROOT))
                    val hasRecent = dirFiles.any { it.lastModified() >= cutoffMs }
                    for (df in dirFiles) {
                        val len = df.length()
                        totalBytes += len
                        val ext = df.extension.lowercase(Locale.ROOT)
                        if (ext in audioExts) audioBytes += len
                        else if (ext in coverExts) coverBytes += len
                        val relKey = df.relativeTo(dataDir).path.replace('\\', '/').lowercase(Locale.ROOT)
                        val isOrphan = if (!isKnownSong) !hasRecent else (!refPaths.contains(relKey) && df.lastModified() < cutoffMs)
                        if (isOrphan) {
                            orphanFiles.add(df); orphanCount++; orphanBytes += len
                        }
                    }
                    if (!isKnownSong && !hasRecent) orphanDirs.add(item)
                }
            }

            if (isCleanup) {
                for (of in orphanFiles) {
                    val len = of.length()
                    val ext = of.extension.lowercase(Locale.ROOT)
                    if (of.delete()) {
                        deletedCount++; freedBytes += len
                        totalBytes = maxOf(0L, totalBytes - len)
                        if (ext in audioExts) audioBytes = maxOf(0L, audioBytes - len)
                        else if (ext in coverExts) coverBytes = maxOf(0L, coverBytes - len)
                    }
                }
                for (od in orphanDirs) {
                    try {
                        if (od.exists() && (od.listFiles()?.isEmpty() == true)) od.delete()
                    } catch (_: Exception) {}
                }
                if (stagingRoot.exists() && stagingRoot.isDirectory) {
                    stagingRoot.listFiles()?.filter { it.isDirectory }?.forEach { sd ->
                        try { if (sd.listFiles()?.isEmpty() == true) sd.delete() } catch (_: Exception) {}
                    }
                }
                orphanCount = maxOf(0, orphanCount - deletedCount)
                orphanBytes = maxOf(0L, orphanBytes - freedBytes)
            }

            val resp = JSONObject()
                .put("totalBytes", totalBytes)
                .put("audioBytes", audioBytes)
                .put("coverBytes", coverBytes)
                .put("orphanCount", orphanCount)
                .put("orphanBytes", orphanBytes)
                .put("deletedCount", deletedCount)
                .put("freedBytes", freedBytes)
                .put("songCount", songsArr.length())
            sendJson(out, 200, resp.toString())
            return
        }

        // Find Lyrics (LRCLIB -> NetEase LRC -> Lyrist -> lyrics.ovh)
        if (m == "POST" && p == "/api/find-lyrics") {
            val body = JSONObject(String(req.body, StandardCharsets.UTF_8))
            val title = body.optString("title", "").trim()
            val artist = body.optString("artist", "").trim()
            val album = body.optString("album", "").trim()
            val duration = body.optInt("duration", 0)
            if (title.isEmpty()) { sendError(out, 400, "Chybí název písničky"); return }
            val result = findSongLyrics(title, artist, album, duration)
            if (result == null) {
                sendError(out, 404, "Lyrics nebyly nalezeny v LRCLIB, NetEase, Lyrist ani lyrics.ovh.")
            } else {
                sendJson(out, 200, result.toString())
            }
            return
        }

        // Translate (fast deduplicated Google Translate, zero disk cache)
        if (m == "POST" && p == "/api/translate") {
            val body = JSONObject(String(req.body, StandardCharsets.UTF_8))
            var target = body.optString("target", "cs").trim().lowercase()
            var source = body.optString("source", "auto").trim().lowercase()
            if (!Regex("^[a-z]{2,5}(-[a-z]{2,4})?$").matches(target)) target = "cs"
            if (!Regex("^(auto|[a-z]{2,5}(-[a-z]{2,4})?)$").matches(source)) source = "auto"
            val linesArr = body.optJSONArray("lines") ?: JSONArray()
            val inputLines = (0 until linesArr.length()).map { linesArr.optString(it, "") }
            val translated = translateLines(inputLines, source, target)
            val outArr = JSONArray()
            translated.forEach { outArr.put(it) }
            sendJson(out, 200, JSONObject().put("target", target).put("lines", outArr).toString())
            return
        }

        // Staging file preview & cleanup
        val stageGet = Regex("^/api/staging/(imp_[a-zA-Z0-9_]+)/([a-zA-Z0-9._-]+)$").matchEntire(p)
        if (m == "GET" && stageGet != null) {
            val f = File(File(stagingRoot, stageGet.groupValues[1]), stageGet.groupValues[2])
            if (f.exists() && f.isFile) sendFileWithRange(out, req, f, mimeFor(f.name))
            else sendError(out, 404, "Soubor nenalezen")
            return
        }
        val stageDel = Regex("^/api/staging/(imp_[a-zA-Z0-9_]+)$").matchEntire(p)
        if (m == "DELETE" && stageDel != null) {
            File(stagingRoot, stageDel.groupValues[1]).deleteRecursively()
            sendJson(out, 200, """{"cleaned":true}"""); return
        }

        // POST /api/yt-search (Search YouTube directly inside Pulse via native yt-dlp!)
        if (m == "POST" && p == "/api/yt-search") {
            val body = JSONObject(String(req.body, StandardCharsets.UTF_8))
            val query = body.optString("query", "").trim()
            val limit = body.optInt("limit", 8).coerceIn(1, 12)
            if (query.isEmpty()) {
                sendError(out, 400, "Zadej hledaný název skladby nebo interpreta.")
                return
            }
            val result = searchYoutubeNative(query, limit)
            if (result.has("error")) sendJson(out, 500, result.toString())
            else sendJson(out, 200, result.toString())
            return
        }

        // POST /api/import-url (Native YouTube / YT Music / Spotify / Suno AI download on Android!)
        if (m == "POST" && p == "/api/import-url") {
            val body = JSONObject(String(req.body, StandardCharsets.UTF_8))
            val url = body.optString("url", "").trim()
            if (!Regex("^(https?://|spotify:|(?:www\\.|app\\.)?suno\\.(?:com|ai)/)", RegexOption.IGNORE_CASE).containsMatchIn(url)) {
                sendError(out, 400, "Zadej platný odkaz (YouTube, Spotify nebo Suno)")
                return
            }
            val result = importFromYoutubeUrl(url)
            if (result.has("error")) sendJson(out, 500, result.toString())
            else sendJson(out, 200, result.toString())
            return
        }

        // POST /api/import-playlist & status/cancel/dismiss (Runs in Foreground Service so it survives sleep!)
        if (m == "POST" && p == "/api/import-playlist") {
            val body = JSONObject(String(req.body, StandardCharsets.UTF_8))
            val url = body.optString("url", "").trim()
            val customName = body.optString("playlistName", "").trim()
            if (!Regex("^(https?://|spotify:)", RegexOption.IGNORE_CASE).containsMatchIn(url)) {
                sendError(out, 400, "Zadej platný odkaz na playlist (YouTube nebo Spotify)")
                return
            }
            if (plImportState == "running") {
                sendJson(out, 200, buildPlaylistImportStatusJson().toString())
                return
            }
            startPlaylistImport(url, customName)
            sendJson(out, 200, buildPlaylistImportStatusJson().toString())
            return
        }
        if (m == "GET" && p == "/api/playlist-import-status") {
            sendJson(out, 200, buildPlaylistImportStatusJson().toString())
            return
        }
        if (m == "POST" && p == "/api/playlist-import-cancel") {
            plImportCancelRequested = true
            if (plImportState == "running") plImportCurrentTitle = "Ruším stahování..."
            try { YoutubeDL.getInstance().destroyProcessById("pl_import") } catch (_: Exception) {}
            sendJson(out, 200, buildPlaylistImportStatusJson().toString())
            return
        }
        if (m == "POST" && p == "/api/playlist-import-dismiss") {
            if (plImportState != "running") {
                plImportState = "idle"
                plImportError = ""
                plImportCurrentTitle = ""
            }
            sendJson(out, 200, buildPlaylistImportStatusJson().toString())
            return
        }

        // BPM Detector & Batch Processor (Pure Native MediaCodec 3-band multi-window DSP)
        if (m == "POST" && (p == "/api/bpm/detect" || p == "/api/auto-tag")) {
            val body = JSONObject(String(req.body, StandardCharsets.UTF_8).ifBlank { "{}" })
            val sid = body.optString("songId", "").trim()
            var audioFileObj: File? = null
            if (sid.isNotEmpty()) {
                synchronized(jsonLock) {
                    val arr = readJsonArray(songsJsonFile)
                    for (i in 0 until arr.length()) {
                        val s = arr.getJSONObject(i)
                        if (s.optString("id") == sid) {
                            val af = s.optString("audioFile", "").trim()
                            if (af.isNotEmpty() && af != "null") {
                                val f = File(appContext.filesDir, af.removePrefix("/"))
                                if (f.exists() && f.isFile) audioFileObj = f
                            }
                            break
                        }
                    }
                }
            }
            if (audioFileObj == null) {
                sendJson(out, 200, JSONObject()
                    .put("ok", false)
                    .put("songId", sid)
                    .put("bpm", JSONObject.NULL)
                    .put("offsetMs", 0)
                    .put("confidence", 0.0)
                    .put("source", JSONObject.NULL)
                    .put("error", "Audio soubor nebyl nalezen.")
                    .toString())
                return
            }
            val det = analyzeAudioBpm(audioFileObj!!)
            val resJson = JSONObject()
                .put("ok", det.bpm != null)
                .put("songId", sid)
                .put("bpm", if (det.bpm != null) det.bpm else JSONObject.NULL)
                .put("offsetMs", det.offsetMs)
                .put("confidence", det.confidence)
                .put("source", if (det.bpm != null) "audio-dsp" else JSONObject.NULL)
            if (sid.isNotEmpty() && body.optBoolean("save", false) && det.bpm != null) {
                synchronized(jsonLock) {
                    val arr = readJsonArray(songsJsonFile)
                    val nowMs = System.currentTimeMillis()
                    for (i in 0 until arr.length()) {
                        val s = arr.getJSONObject(i)
                        if (s.optString("id") == sid) {
                            s.put("bpm", det.bpm)
                            s.put("bpmOffsetMs", det.offsetMs)
                            s.put("bpmSource", "audio-dsp")
                            s.put("bpmVerified", false)
                            s.put("bpmUpdatedAt", nowMs)
                            break
                        }
                    }
                    songsJsonFile.writeText(arr.toString(), StandardCharsets.UTF_8)
                }
            }
            sendJson(out, 200, resJson.toString())
            return
        }
        if (m == "POST" && (p == "/api/bpm/batch/start" || p == "/api/auto-tag-all")) {
            val body = JSONObject(String(req.body, StandardCharsets.UTF_8).ifBlank { "{}" })
            val mode = when {
                body.optString("mode") == "all" || body.optString("mode") == "missing" -> body.optString("mode")
                body.optBoolean("onlyMissing", false) -> "missing"
                body.optBoolean("overwrite", false) -> "all"
                else -> "missing"
            }
            if (autoTagState != "running" && autoTagState != "paused") {
                startBpmBatch(mode)
            }
            sendJson(out, 200, buildAutoTagStatusJson().toString())
            return
        }
        if (m == "POST" && p == "/api/bpm/batch/pause") {
            if (autoTagState == "running") {
                autoTagPauseRequested = true
                autoTagState = "paused"
            }
            sendJson(out, 200, buildAutoTagStatusJson().toString())
            return
        }
        if (m == "POST" && p == "/api/bpm/batch/resume") {
            if (autoTagState == "paused" || autoTagPauseRequested) {
                autoTagPauseRequested = false
                autoTagState = "running"
            }
            sendJson(out, 200, buildAutoTagStatusJson().toString())
            return
        }
        if (m == "GET" && (p == "/api/bpm/batch/status" || p == "/api/auto-tag-status")) {
            sendJson(out, 200, buildAutoTagStatusJson().toString())
            return
        }
        if (m == "POST" && (p == "/api/bpm/batch/cancel" || p == "/api/auto-tag-cancel")) {
            autoTagCancelRequested = true
            autoTagPauseRequested = false
            if (autoTagState == "running" || autoTagState == "paused") autoTagCurrentTitle = "Ruším detekci BPM..."
            sendJson(out, 200, buildAutoTagStatusJson().toString())
            return
        }
        if (m == "POST" && (p == "/api/bpm/batch/dismiss" || p == "/api/auto-tag-dismiss")) {
            if (autoTagState != "running" && autoTagState != "paused") {
                autoTagState = "idle"
                autoTagError = ""
                autoTagCurrentTitle = ""
            }
            sendJson(out, 200, buildAutoTagStatusJson().toString())
            return
        }
        if (m == "POST" && p == "/api/bpm/reset-all") {
            if (autoTagState == "running" || autoTagState == "paused") {
                sendError(out, 409, "Nelze vynulovat BPM během běžící detekce.")
                return
            }
            val nowMs = System.currentTimeMillis()
            var count = 0
            synchronized(jsonLock) {
                val arr = readJsonArray(songsJsonFile)
                count = arr.length()
                for (i in 0 until arr.length()) {
                    val s = arr.getJSONObject(i)
                    s.put("bpm", JSONObject.NULL)
                    s.put("bpmVerified", false)
                    s.put("bpmSource", JSONObject.NULL)
                    s.put("bpmOffsetMs", 0)
                    s.put("bpmUpdatedAt", nowMs)
                }
                songsJsonFile.writeText(arr.toString(), StandardCharsets.UTF_8)
            }
            sendJson(out, 200, JSONObject().put("ok", true).put("count", count).put("bpmUpdatedAt", nowMs).toString())
            return
        }

        // PC <-> Mobile Bidirectional Merge Sync (Wi-Fi LAN & Mobile Data Tunnel)
        if (m == "POST" && p == "/api/connect/remote") {
            try {
                val body = JSONObject(String(req.body, StandardCharsets.UTF_8))
                val host = URL(normalizePcSyncUrl(body.getString("url")))
                val pin = body.getString("pin")
                require(host.userInfo == null && host.query == null && host.path.isNullOrEmpty())
                require(host.protocol == "https" || (host.protocol == "http" &&
                    host.host.matches(Regex("[0-9.]+")) && InetAddress.getByName(host.host).isSiteLocalAddress))
                require(pin.matches(Regex("[0-9]{6}")))
                val conn = openSyncConnection("$host/api/sync/connect", "POST", pin, 2500, 4000)
                try {
                    conn.doOutput = true
                    val bytes = body.getJSONObject("command").toString().toByteArray(StandardCharsets.UTF_8)
                    conn.setFixedLengthStreamingMode(bytes.size)
                    conn.setRequestProperty("Content-Type","application/json")
                    conn.outputStream.use { it.write(bytes) }
                    if (conn.responseCode == 200) sendJson(out,200,conn.inputStream.bufferedReader().use { it.readText() })
                    else sendError(out, 409, "Zkontroluj PIN a zapnutí Pulse Connect na PC.")
                } finally { conn.disconnect() }
            } catch (_: Exception) { sendError(out, 400, "PC není dostupné.") }
            return
        }
        if (m == "POST" && p == "/api/sync/discover") {
            sendJson(out, 200, discoverPcServersOnLan().toString())
            return
        }
        if (m == "POST" && p == "/api/sync/preview") {
            val body = JSONObject(String(req.body, StandardCharsets.UTF_8))
            val pcUrl = normalizePcSyncUrl(body.optString("url", ""))
            val pin = body.optString("pin", "").trim()
            val res = previewPcSync(pcUrl, pin)
            if (res.has("error")) sendJson(out, 400, res.toString())
            else sendJson(out, 200, res.toString())
            return
        }
        if (m == "POST" && p == "/api/sync/start") {
            val body = JSONObject(String(req.body, StandardCharsets.UTF_8))
            val pcUrl = normalizePcSyncUrl(body.optString("url", ""))
            val pin = body.optString("pin", "").trim()
            val mode = body.optString("mode", "merge").trim()
            if (pcUrl.isEmpty() || pin.isEmpty()) {
                sendError(out, 400, "Zadej adresu PC i 6místný PIN.")
                return
            }
            if (syncState != "running") {
                startPcSync(pcUrl, pin, mode)
            }
            sendJson(out, 200, buildSyncStatusJson().toString())
            return
        }
        if (m == "GET" && p == "/api/sync/status") {
            sendJson(out, 200, buildSyncStatusJson().toString())
            return
        }
        if (m == "POST" && p == "/api/sync/cancel") {
            syncCancelRequested = true
            if (syncState == "running") syncCurrentItem = "Ruším synchronizaci..."
            sendJson(out, 200, buildSyncStatusJson().toString())
            return
        }
        if (m == "POST" && p == "/api/sync/dismiss") {
            if (syncState != "running") {
                syncState = "idle"
                syncError = ""
                syncSummary = ""
            }
            sendJson(out, 200, buildSyncStatusJson().toString())
            return
        }

        // Serve media: /data/{id}/{filename} (check writable filesDir first, then bundled seed_data asset)
        val dataMatch = Regex("^/data/([a-zA-Z0-9_-]+)/([a-zA-Z0-9._-]+)$").matchEntire(p)
        if (m == "GET" && dataMatch != null) {
            val id = dataMatch.groupValues[1]
            val fileName = dataMatch.groupValues[2]
            val localFile = File(File(dataDir, id), fileName)
            if (localFile.exists() && localFile.isFile) {
                sendFileWithRange(out, req, localFile, mimeFor(fileName))
                return
            }
            sendAsset(out, req, "seed_data/$id/$fileName", mimeFor(fileName))
            return
        }

        sendError(out, 404, "Nenalezeno")
    }

    // ===================== NATIVE ANDROID YOUTUBE / YT MUSIC / SPOTIFY IMPORTER =====================
    private val audioExts = setOf("m4a", "mp3", "webm", "opus", "ogg", "wav", "flac", "aac", "mp4", "m4b", "3gp", "mkv")
    private val coverExts = setOf("jpg", "jpeg", "png", "webp")

    private data class SpotifyTrackMeta(
        val title: String,
        val artist: String,
        val album: String,
        val coverUrl: String,
        val durationSec: Int,
        val trackId: String = ""
    )

    private data class SpotifyCollectionMeta(
        val name: String,
        val coverUrl: String,
        val tracks: List<SpotifyTrackMeta>
    )

    private fun isSpotifyUrl(url: String): Boolean {
        val u = url.lowercase()
        return u.contains("open.spotify.com") ||
            u.contains("play.spotify.com") ||
            u.contains("spotify.link/") ||
            u.contains("spotify.app.link/") ||
            u.startsWith("spotify:")
    }

    private fun resolveRedirectsUrl(rawUrl: String): String {
        var current = rawUrl.trim()
        for (hop in 0 until 5) {
            try {
                val conn = URL(current).openConnection() as HttpURLConnection
                conn.instanceFollowRedirects = false
                conn.requestMethod = "GET"
                conn.connectTimeout = 7000
                conn.readTimeout = 7000
                conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36")
                val code = conn.responseCode
                val loc = conn.getHeaderField("Location")
                conn.disconnect()
                if (code in 300..399 && !loc.isNullOrBlank()) {
                    current = if (loc.startsWith("http")) loc else URL(URL(current), loc).toString()
                } else {
                    break
                }
            } catch (_: Exception) {
                break
            }
        }
        return current
    }

    private fun parseSpotifyEntity(rawUrl: String): Pair<String, String>? {
        val trimmed = rawUrl.trim()
        val uriMatch = Regex("^spotify:(track|playlist|album):([a-zA-Z0-9]+)$", RegexOption.IGNORE_CASE).find(trimmed)
        if (uriMatch != null) {
            return uriMatch.groupValues[1].lowercase() to uriMatch.groupValues[2]
        }
        val url = if (trimmed.contains("spotify.link", ignoreCase = true) || trimmed.contains("spotify.app.link", ignoreCase = true)) {
            resolveRedirectsUrl(trimmed)
        } else trimmed
        val m = Regex("open\\.spotify\\.com/(?:intl-[a-z0-9-]+/)?(?:embed/)?(track|playlist|album)/([a-zA-Z0-9]+)", RegexOption.IGNORE_CASE).find(url)
            ?: Regex("play\\.spotify\\.com/(track|playlist|album)/([a-zA-Z0-9]+)", RegexOption.IGNORE_CASE).find(url)
        return m?.let { it.groupValues[1].lowercase() to it.groupValues[2] }
    }

    private fun fetchSpotifyEmbedEntity(type: String, id: String): JSONObject? {
        val headers = mapOf(
            "User-Agent" to "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
            "Accept-Language" to "en-US,en;q=0.9"
        )
        val html = httpGet("https://open.spotify.com/embed/$type/$id", headers, 10000) ?: return null
        val m = Regex("""<script[^>]+id="__NEXT_DATA__"[^>]*>(.*?)</script>""", setOf(RegexOption.DOT_MATCHES_ALL, RegexOption.IGNORE_CASE)).find(html)
            ?: return null
        return try {
            val root = JSONObject(m.groupValues[1])
            root.optJSONObject("props")
                ?.optJSONObject("pageProps")
                ?.optJSONObject("state")
                ?.optJSONObject("data")
                ?.optJSONObject("entity")
        } catch (_: Exception) {
            null
        }
    }

    private fun extractBestSpotifyCover(obj: JSONObject?): String {
        if (obj == null) return ""
        val viImages = obj.optJSONObject("visualIdentity")?.optJSONArray("image")
        if (viImages != null && viImages.length() > 0) {
            var bestUrl = ""
            var bestW = -1
            for (i in 0 until viImages.length()) {
                val im = viImages.optJSONObject(i) ?: continue
                val u = im.optString("url", "")
                val w = im.optInt("maxWidth", im.optInt("width", 0))
                if (u.isNotBlank() && w >= bestW) { bestW = w; bestUrl = u }
            }
            if (bestUrl.isNotBlank()) return bestUrl
        }
        val sources = obj.optJSONObject("coverArt")?.optJSONArray("sources")
            ?: obj.optJSONObject("albumOfTrack")?.optJSONObject("coverArt")?.optJSONArray("sources")
        if (sources != null && sources.length() > 0) {
            var bestUrl = ""
            var bestW = -1
            for (i in 0 until sources.length()) {
                val s = sources.optJSONObject(i) ?: continue
                val u = s.optString("url", "")
                val w = s.optInt("width", 0)
                if (u.isNotBlank() && w >= bestW) { bestW = w; bestUrl = u }
            }
            if (bestUrl.isNotBlank()) return bestUrl
        }
        return ""
    }

    private fun fetchSpotifyTrackMeta(trackId: String): SpotifyTrackMeta? {
        val entity = fetchSpotifyEmbedEntity("track", trackId)
        if (entity != null) {
            val title = entity.optString("name", "").ifBlank { entity.optString("title", "") }.trim()
            val artistsArr = entity.optJSONArray("artists")
            val artistList = ArrayList<String>()
            if (artistsArr != null) {
                for (i in 0 until artistsArr.length()) {
                    val aName = artistsArr.optJSONObject(i)?.optString("name", "")?.trim().orEmpty()
                    if (aName.isNotEmpty()) artistList.add(aName)
                }
            }
            val artist = if (artistList.isNotEmpty()) artistList.joinToString(", ")
            else entity.optString("subtitle", "").replace("\u00A0", " ").trim()
            val durSec = (entity.optLong("duration", 0L) / 1000L).toInt().coerceAtLeast(0)
            val cover = extractBestSpotifyCover(entity)
            if (title.isNotEmpty()) {
                return SpotifyTrackMeta(title = title, artist = artist, album = "", coverUrl = cover, durationSec = durSec, trackId = trackId)
            }
        }
        // Fallback via public Spotify oEmbed endpoint
        val trackUrl = "https://open.spotify.com/track/$trackId"
        val oembedRaw = httpGet("https://open.spotify.com/oembed?url=${urlEnc(trackUrl)}", emptyMap(), 8000)
        if (oembedRaw != null) {
            try {
                val o = JSONObject(oembedRaw)
                val rawTitle = o.optString("title", "").trim()
                val thumb = o.optString("thumbnail_url", "").trim()
                if (rawTitle.isNotEmpty()) {
                    return SpotifyTrackMeta(title = rawTitle, artist = "", album = "", coverUrl = thumb, durationSec = 0, trackId = trackId)
                }
            } catch (_: Exception) {}
        }
        return null
    }

    private fun fetchSpotifyCollection(type: String, id: String): SpotifyCollectionMeta? {
        val entity = fetchSpotifyEmbedEntity(type, id) ?: return null
        val name = entity.optString("name", "").ifBlank { entity.optString("title", "") }.trim()
            .ifEmpty { if (type == "album") "Spotify album" else "Spotify playlist" }
        val colCover = extractBestSpotifyCover(entity)
        val albumName = if (type == "album") name else ""
        val list = entity.optJSONArray("trackList") ?: return null
        val tracks = ArrayList<SpotifyTrackMeta>()
        for (i in 0 until list.length()) {
            val item = list.optJSONObject(i) ?: continue
            val tTitle = item.optString("title", "").ifBlank { item.optString("name", "") }.trim()
            if (tTitle.isEmpty()) continue
            val tArtist = item.optString("subtitle", "").replace("\u00A0", " ").trim()
            val tDur = (item.optLong("duration", 0L) / 1000L).toInt().coerceAtLeast(0)
            val uri = item.optString("uri", "")
            val tid = Regex("spotify:track:([a-zA-Z0-9]+)").find(uri)?.groupValues?.get(1).orEmpty()
            tracks.add(
                SpotifyTrackMeta(
                    title = tTitle,
                    artist = tArtist,
                    album = albumName,
                    coverUrl = if (type == "album") colCover else "",
                    durationSec = tDur,
                    trackId = tid
                )
            )
        }
        if (tracks.isEmpty()) return null
        return SpotifyCollectionMeta(name = name, coverUrl = colCover, tracks = tracks)
    }

    private fun downloadImageToFile(imgUrl: String, destFile: File): Boolean {
        if (imgUrl.isBlank()) return false
        return try {
            val conn = URL(imgUrl).openConnection() as HttpURLConnection
            conn.requestMethod = "GET"
            conn.connectTimeout = 8000
            conn.readTimeout = 10000
            conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Android) Pulse/2.0")
            val code = conn.responseCode
            if (code !in 200..299) { conn.disconnect(); return false }
            val tmpRaw = File(destFile.parentFile, "sp_raw_cover.img")
            conn.inputStream.use { inp -> tmpRaw.outputStream().use { out -> inp.copyTo(out) } }
            conn.disconnect()
            val ok = cropImageToSquareJpeg(tmpRaw, destFile)
            if (tmpRaw.exists()) tmpRaw.delete()
            ok
        } catch (_: Exception) {
            false
        }
    }

    private fun importFromSpotifyMeta(meta: SpotifyTrackMeta): JSONObject {
        val token = "imp_${System.currentTimeMillis()}_${UUID.randomUUID().toString().replace("-", "").take(6)}"
        val stageDir = File(stagingRoot, token).apply { mkdirs() }
        return try {
            ensureYoutubeDlInit()
            val cleanQueryBase = listOf(meta.artist, meta.title).filter { it.isNotBlank() }.joinToString(" - ")
            val attempts = listOf(
                Triple("ytsearch1:$cleanQueryBase official audio", "bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio/18/best", "youtube:player_client=android_vr,tv_embedded"),
                Triple("ytsearch1:$cleanQueryBase", "bestaudio[ext=m4a]/bestaudio/18/best", "youtube:player_client=ios,android"),
                Triple("ytsearch1:${meta.title} ${meta.artist}".trim(), "bestaudio/18/best", null)
            )
            var lastErr: Exception? = null
            for ((idx, attempt) in attempts.withIndex()) {
                try {
                    runYtDlpAttempt(attempt.first, stageDir, attempt.second, attempt.third)
                    lastErr = null
                    break
                } catch (e: Exception) {
                    lastErr = e
                    if (idx == 0) updateYoutubeDlOnce()
                }
            }
            if (lastErr != null) throw lastErr

            val files = stageDir.listFiles()?.filter { it.isFile } ?: emptyList()
            var hasAudio = false
            var audioName: String? = null
            val audioCandidates = files.filter { it.extension.lowercase() in audioExts && it.length() > 1024 }
            val chosenAudio = audioCandidates.firstOrNull { it.extension.equals("mp3", ignoreCase = true) }
                ?: audioCandidates.maxByOrNull { it.length() }
            chosenAudio?.let { af ->
                val destName = "audio.${af.extension.lowercase()}"
                val dest = File(stageDir, destName)
                if (af.absolutePath != dest.absolutePath) af.renameTo(dest)
                hasAudio = true
                audioName = destName
            }
            if (!hasAudio) {
                stageDir.deleteRecursively()
                return JSONObject().put("error", "Nepodařilo se najít audio pro „${meta.title}“.")
            }

            // Prefer official high-res square Spotify cover art, fallback to YouTube thumbnail
            var hasCover = false
            var coverPreviewUrl: String? = null
            val squareDest = File(stageDir, "cover.jpg")
            var spCoverUrl = meta.coverUrl
            if (spCoverUrl.isBlank() && meta.trackId.isNotBlank()) {
                spCoverUrl = fetchSpotifyTrackMeta(meta.trackId)?.coverUrl.orEmpty()
            }
            if (spCoverUrl.isNotBlank() && downloadImageToFile(spCoverUrl, squareDest)) {
                hasCover = true
                coverPreviewUrl = "/api/staging/$token/cover.jpg"
            } else {
                files.firstOrNull { it.extension.lowercase() in coverExts }?.let { cf ->
                    val finalName = if (cropImageToSquareJpeg(cf, squareDest)) {
                        "cover.jpg"
                    } else {
                        val fb = "cover.${cf.extension.lowercase()}"
                        val fbDest = File(stageDir, fb)
                        if (cf.absolutePath != fbDest.absolutePath) cf.renameTo(fbDest)
                        fb
                    }
                    hasCover = true
                    coverPreviewUrl = "/api/staging/$token/$finalName"
                }
            }

            var lyrics = ""
            var lyricsSynced = false
            if (meta.title.isNotBlank()) {
                findSongLyrics(meta.title, meta.artist, meta.album, meta.durationSec)?.let { lrc ->
                    lyrics = lrc.optString("lyrics", "")
                    lyricsSynced = lrc.optBoolean("synced", false)
                }
            }

            JSONObject()
                .put("token", token)
                .put("title", meta.title)
                .put("artist", meta.artist)
                .put("album", meta.album)
                .put("lyrics", lyrics)
                .put("lyricsSynced", lyricsSynced)
                .put("hasAudio", true)
                .put("audioName", audioName ?: JSONObject.NULL)
                .put("hasCover", hasCover)
                .put("coverPreviewUrl", coverPreviewUrl ?: JSONObject.NULL)
        } catch (e: Exception) {
            stageDir.deleteRecursively()
            JSONObject().put("error", "Spotify import se nezdařil: ${e.message ?: "neznámá chyba"}")
        }
    }

    private fun normalizeYtUrl(rawUrl: String): String {
        val m = Regex("(?:v=|youtu\\.be/)([a-zA-Z0-9_-]{11})").find(rawUrl)
        return if (m != null) "https://www.youtube.com/watch?v=${m.groupValues[1]}" else rawUrl
    }

    private fun runYtDlpAttempt(url: String, stageDir: File, formatArg: String, extractorArgs: String?): String {
        stageDir.listFiles()?.forEach { it.delete() }
        val outTemplate = File(stageDir, "media.%(ext)s").absolutePath
        val ytReq = YoutubeDLRequest(url).apply {
            addOption("--no-playlist")
            addOption("--no-simulate")
            addOption("--no-warnings")
            addOption("--no-mtime")
            addOption("--no-part")
            addOption("--no-cache-dir")
            addOption("--force-ipv4")
            addOption("--socket-timeout", "20")
            addOption("--print-json")
            addOption("-f", formatArg)
            if (ffmpegReady) {
                addOption("-x")
                addOption("--audio-format", "mp3")
                addOption("--audio-quality", "0")
            }
            addOption("--write-thumbnail")
            if (!extractorArgs.isNullOrBlank()) {
                addOption("--extractor-args", extractorArgs)
            }
            addOption("-o", outTemplate)
        }
        val resp = YoutubeDL.getInstance().execute(ytReq)
        val hasDownloadedAudio = stageDir.listFiles()?.any {
            it.isFile && it.length() > 1024 && it.extension.lowercase() in audioExts
        } == true
        if (!hasDownloadedAudio) {
            val foundNames = stageDir.listFiles()?.joinToString(", ") { "${it.name} (${it.length()}B)" } ?: "žádné"
            throw IOException("Audio nebylo staženo (soubory: $foundNames)")
        }
        return resp.out ?: ""
    }

    // ===================== NATIVE ANDROID SUNO AI IMPORTER =====================
    private data class SunoTrackMeta(
        val uuid: String,
        val title: String,
        val artist: String,
        val album: String,
        val lyrics: String,
        val durationSec: Int,
        val audioUrls: List<String>,
        val coverUrls: List<String>
    )

    private fun isSunoUrl(url: String): Boolean {
        val u = url.trim()
        return Regex("^(?:https?://)?(?:www\\.|app\\.)?suno\\.(?:com|ai)/(?:song|s)/[a-zA-Z0-9_-]+", RegexOption.IGNORE_CASE).containsMatchIn(u) ||
            Regex("^https?://cdn[0-9]*\\.suno\\.ai/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", RegexOption.IGNORE_CASE).containsMatchIn(u)
    }

    private fun unescapeJsonStringValue(rawInner: String): String {
        if (rawInner.isEmpty()) return ""
        return try {
            JSONArray("[\"$rawInner\"]").getString(0)
        } catch (_: Exception) {
            rawInner
                .replace("\\n", "\n")
                .replace("\\r", "")
                .replace("\\t", "\t")
                .replace("\\\"", "\"")
                .replace("\\\\", "\\")
        }
    }

    private fun extractJsonObjectAt(text: String, startIdx: Int): String? {
        if (startIdx < 0 || startIdx >= text.length || text[startIdx] != '{') return null
        var depth = 0
        var inStr = false
        var esc = false
        val limit = minOf(text.length, startIdx + 80000)
        for (i in startIdx until limit) {
            val ch = text[i]
            if (inStr) {
                if (esc) esc = false
                else if (ch == '\\') esc = true
                else if (ch == '"') inStr = false
            } else {
                if (ch == '"') inStr = true
                else if (ch == '{') depth++
                else if (ch == '}') {
                    depth--
                    if (depth == 0) return text.substring(startIdx, i + 1)
                }
            }
        }
        return null
    }

    private fun decodeBasicHtmlEntities(s: String): String {
        if (!s.contains('&')) return s
        var out = s
            .replace("&amp;", "&")
            .replace("&quot;", "\"")
            .replace("&#39;", "'")
            .replace("&#x27;", "'")
            .replace("&apos;", "'")
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&nbsp;", " ")
        out = Regex("&#(\\d+);").replace(out) { m ->
            val cp = m.groupValues[1].toIntOrNull()
            if (cp != null && cp in 32..0x10FFFF) String(Character.toChars(cp)) else m.value
        }
        out = Regex("&#x([0-9a-fA-F]+);").replace(out) { m ->
            val cp = m.groupValues[1].toIntOrNull(16)
            if (cp != null && cp in 32..0x10FFFF) String(Character.toChars(cp)) else m.value
        }
        return out
    }

    private fun getHtmlMetaContent(html: String, key: String): String {
        if (html.isBlank()) return ""
        val ek = Regex.escape(key)
        val m1 = Regex("""<meta[^>]+(?:property|name)=["']$ek["'][^>]+content=["']([^"']*)["']""", RegexOption.IGNORE_CASE).find(html)
        if (m1 != null) return decodeBasicHtmlEntities(m1.groupValues[1]).trim()
        val m2 = Regex("""<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']$ek["']""", RegexOption.IGNORE_CASE).find(html)
        if (m2 != null) return decodeBasicHtmlEntities(m2.groupValues[1]).trim()
        return ""
    }

    private fun cleanSunoLyrics(rawLyrics: String): String {
        val t = rawLyrics.trim()
        if (t.isEmpty() || t == "\$undefined" || Regex("""^\$[a-zA-Z0-9]+$""").matches(t)) return ""
        return t
            .replace("\r\n", "\n")
            .replace("\r", "\n")
            .replace(Regex("\n{3,}"), "\n\n")
            .trim()
    }

    private fun fetchSunoTrackMeta(rawUrl: String): SunoTrackMeta? {
        val normalized = if (Regex("^https?://", RegexOption.IGNORE_CASE).containsMatchIn(rawUrl.trim())) rawUrl.trim() else "https://${rawUrl.trim()}"
        val resolvedUrl = resolveRedirectsUrl(normalized)
        val uuidRegex = Regex("([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})")
        var uuid = uuidRegex.find(resolvedUrl)?.groupValues?.get(1)?.lowercase(Locale.ROOT) ?: ""

        var title = ""
        var artist = ""
        var audioUrl = ""
        var coverLargeUrl = ""
        var coverUrl = ""
        var lyrics = ""
        var durationSec = 0
        var isInstrumental = false

        val ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"

        // Layer 1: Public Suno clip API
        if (uuid.isNotBlank()) {
            val apiUrls = listOf(
                "https://studio-api.prod.suno.com/api/clip/$uuid",
                "https://studio-api.suno.ai/api/clip/$uuid"
            )
            val apiHeaders = mapOf(
                "User-Agent" to ua,
                "Accept" to "application/json, text/plain, */*",
                "Referer" to "https://suno.com/"
            )
            for (apiUrl in apiUrls) {
                val rawJson = httpGet(apiUrl, apiHeaders, 7000) ?: continue
                try {
                    val clip = JSONObject(rawJson)
                    val ct = clip.optString("title", "").trim()
                    if (ct.isNotEmpty()) title = ct
                    val dn = clip.optString("display_name", "").trim()
                    val hd = clip.optString("handle", "").trim().trimStart('@')
                    if (dn.isNotEmpty()) artist = dn else if (hd.isNotEmpty()) artist = hd
                    val au = clip.optString("audio_url", "").trim()
                    if (au.isNotEmpty() && !au.contains("/api/forbidden", ignoreCase = true)) audioUrl = au
                    val ilu = clip.optString("image_large_url", "").trim()
                    if (ilu.isNotEmpty()) coverLargeUrl = ilu
                    val iu = clip.optString("image_url", "").trim()
                    if (iu.isNotEmpty()) coverUrl = iu
                    clip.optJSONObject("metadata")?.let { md ->
                        if (md.optBoolean("make_instrumental", false)) isInstrumental = true
                        if (!isInstrumental) {
                            val pr = md.optString("prompt", "").ifBlank { md.optString("lyrics", "") }
                            val cleaned = cleanSunoLyrics(pr)
                            if (cleaned.isNotEmpty()) lyrics = cleaned
                        }
                        val dur = md.optDouble("duration", 0.0)
                        if (dur > 0.0 && !dur.isNaN()) durationSec = Math.round(dur).toInt()
                    }
                    if (audioUrl.isNotEmpty() && title.isNotEmpty()) break
                } catch (_: Exception) {}
            }
        }

        // Layer 2: Public Suno song page HTML (Next.js RSC Flight payload + OpenGraph tags)
        if (uuid.isBlank() || title.isBlank() || artist.isBlank() || audioUrl.isBlank() || (lyrics.isBlank() && !isInstrumental)) {
            val pageUrl = if (uuid.isNotBlank()) "https://suno.com/song/$uuid" else resolvedUrl
            val pageHeaders = mapOf(
                "User-Agent" to ua,
                "Accept" to "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                "Accept-Language" to "en-US,en;q=0.9"
            )
            val html = httpGet(pageUrl, pageHeaders, 12000)
            if (!html.isNullOrBlank()) {
                if (uuid.isBlank()) {
                    val um = Regex("(?:suno\\.com/song/|cdn[0-9]*\\.suno\\.ai/(?:image_large_|image_)?)([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})", RegexOption.IGNORE_CASE).find(html)
                    if (um != null) uuid = um.groupValues[1].lowercase(Locale.ROOT)
                }

                // Reconstruct Next.js RSC Flight stream
                val sbFlight = StringBuilder()
                val flightRegex = Regex("""__next_f\.push\(\[\s*1\s*,\s*"((?:[^"\\]|\\.)*)"\s*\]\)""", RegexOption.DOT_MATCHES_ALL)
                for (fm in flightRegex.findAll(html)) {
                    sbFlight.append(unescapeJsonStringValue(fm.groupValues[1]))
                }
                val flightText = sbFlight.toString()

                // Index RSC text chunks (<hexId>:T<hexByteLen>,<utf8Text>)
                val rscTextChunks = HashMap<String, String>()
                if (flightText.isNotBlank()) {
                    val flightBytes = flightText.toByteArray(StandardCharsets.UTF_8)
                    val hdrRegex = Regex("""(?:^|\n)([0-9a-fA-F]+):T([0-9a-fA-F]+),""")
                    for (hm in hdrRegex.findAll(flightText)) {
                        try {
                            val cid = hm.groupValues[1]
                            val byteLen = hm.groupValues[2].toInt(16)
                            if (byteLen in 1..200000) {
                                val charOffset = hm.range.last + 1
                                val byteStart = flightText.substring(0, charOffset).toByteArray(StandardCharsets.UTF_8).size
                                if (byteStart + byteLen <= flightBytes.size) {
                                    rscTextChunks[cid] = String(flightBytes, byteStart, byteLen, StandardCharsets.UTF_8)
                                }
                            }
                        } catch (_: Exception) {}
                    }

                    fun resolveFlightRef(rawVal: String): String {
                        val refMatch = Regex("""^\$(?:T)?([0-9a-fA-F]+)$""").matchEntire(rawVal.trim())
                        if (refMatch != null) {
                            return rscTextChunks[refMatch.groupValues[1]] ?: ""
                        }
                        return rawVal
                    }

                    var clipObj: JSONObject? = null
                    var clipWindow = ""
                    if (uuid.isNotBlank()) {
                        val idNeedle = "\"id\":\"$uuid\""
                        var searchFrom = 0
                        while (searchFrom < flightText.length) {
                            val idx = flightText.indexOf(idNeedle, searchFrom, ignoreCase = true)
                            if (idx < 0) break
                            val openBrace = flightText.lastIndexOf('{', idx)
                            if (openBrace >= 0 && (idx - openBrace) < 80) {
                                val candJson = extractJsonObjectAt(flightText, openBrace)
                                if (candJson != null && (candJson.contains("\"audio_url\"") || candJson.contains("\"metadata\"") || candJson.contains("\"display_name\""))) {
                                    clipWindow = candJson
                                    try {
                                        clipObj = JSONObject(candJson)
                                        break
                                    } catch (_: Exception) {}
                                }
                            }
                            searchFrom = idx + idNeedle.length
                        }
                        if (clipWindow.isBlank()) {
                            val idx = flightText.indexOf(uuid, ignoreCase = true)
                            if (idx >= 0) {
                                val winStart = maxOf(0, idx - 200)
                                val winEnd = minOf(flightText.length, winStart + 18000)
                                clipWindow = flightText.substring(winStart, winEnd)
                            }
                        }
                    } else {
                        clipWindow = flightText
                    }

                    clipObj?.let { co ->
                        if (title.isBlank()) title = co.optString("title", "").trim()
                        if (artist.isBlank()) {
                            val dn = co.optString("display_name", "").trim()
                            val hd = co.optString("handle", "").trim().trimStart('@')
                            artist = if (dn.isNotEmpty()) dn else hd
                        }
                        if (audioUrl.isBlank()) {
                            val candAu = co.optString("audio_url", "").trim()
                            if (candAu.isNotEmpty() && !candAu.contains("/api/forbidden", ignoreCase = true)) audioUrl = candAu
                        }
                        if (coverLargeUrl.isBlank()) coverLargeUrl = co.optString("image_large_url", "").trim()
                        if (coverUrl.isBlank()) coverUrl = co.optString("image_url", "").trim()
                        co.optJSONObject("metadata")?.let { md ->
                            if (md.optBoolean("make_instrumental", false)) isInstrumental = true
                            if (lyrics.isBlank() && !isInstrumental) {
                                val rawP = md.optString("prompt", "").ifBlank { md.optString("lyrics", "") }
                                lyrics = cleanSunoLyrics(resolveFlightRef(rawP))
                            }
                            if (durationSec <= 0) {
                                val dur = md.optDouble("duration", 0.0)
                                if (dur > 0.0 && !dur.isNaN()) durationSec = Math.round(dur).toInt()
                            }
                        }
                    }

                    if (clipWindow.isNotBlank()) {
                        fun findJsonField(fieldName: String): String {
                            val m = Regex("\"$fieldName\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"").find(clipWindow)
                            return if (m != null) unescapeJsonStringValue(m.groupValues[1]) else ""
                        }
                        if (title.isBlank()) title = findJsonField("title").trim()
                        if (artist.isBlank()) {
                            val dn = findJsonField("display_name").trim()
                            val hd = findJsonField("handle").trim().trimStart('@')
                            artist = if (dn.isNotEmpty()) dn else hd
                        }
                        if (audioUrl.isBlank()) {
                            val candAu = findJsonField("audio_url").trim()
                            if (candAu.isNotEmpty() && !candAu.contains("/api/forbidden", ignoreCase = true)) audioUrl = candAu
                        }
                        if (coverLargeUrl.isBlank()) coverLargeUrl = findJsonField("image_large_url").trim()
                        if (coverUrl.isBlank()) coverUrl = findJsonField("image_url").trim()
                        if (lyrics.isBlank() && !isInstrumental) {
                            val rawP = findJsonField("prompt")
                            if (rawP.isNotBlank()) lyrics = cleanSunoLyrics(resolveFlightRef(rawP))
                        }
                    }
                }

                // OpenGraph / HTML meta fallbacks
                val ogTitle = getHtmlMetaContent(html, "og:title")
                if (ogTitle.isNotBlank()) {
                    val cleanOg = ogTitle.replace(Regex("""\s*[\|\u2022\-]\s*Suno.*$""", RegexOption.IGNORE_CASE), "").trim()
                    val byMatch = Regex("""^(.+?)\s+by\s+(.+)$""", RegexOption.IGNORE_CASE).matchEntire(cleanOg)
                    if (byMatch != null) {
                        if (title.isBlank()) title = byMatch.groupValues[1].trim()
                        if (artist.isBlank()) artist = byMatch.groupValues[2].trim().trimStart('@')
                    } else if (title.isBlank() && !cleanOg.equals("Suno", ignoreCase = true)) {
                        title = cleanOg
                    }
                }
                if (artist.isBlank()) {
                    val ogDesc = getHtmlMetaContent(html, "og:description")
                    val dm = Regex("""\bby\s+([^\|\u2022\r\n\.]+)""", RegexOption.IGNORE_CASE).find(ogDesc)
                    val cand = dm?.groupValues?.get(1)?.trim()?.trimStart('@') ?: ""
                    if (cand.isNotBlank() && !cand.equals("Suno", ignoreCase = true)) artist = cand
                }
                if (audioUrl.isBlank()) {
                    audioUrl = getHtmlMetaContent(html, "og:audio:secure_url").ifBlank { getHtmlMetaContent(html, "og:audio") }
                }
                if (coverUrl.isBlank()) {
                    val ogImg = getHtmlMetaContent(html, "og:image").ifBlank { getHtmlMetaContent(html, "twitter:image") }
                    if (ogImg.isNotBlank() && !ogImg.contains("suno.com/images/og", ignoreCase = true)) {
                        coverUrl = ogImg
                    }
                }
            }
        }

        if (uuid.isBlank() && audioUrl.isBlank()) return null

        val audioCands = LinkedHashSet<String>()
        if (audioUrl.isNotBlank()) audioCands.add(audioUrl)
        if (uuid.isNotBlank()) {
            audioCands.add("https://cdn1.suno.ai/$uuid.mp3")
            audioCands.add("https://audiopipe.suno.ai/?item_id=$uuid")
        }

        val coverCands = LinkedHashSet<String>()
        if (coverLargeUrl.isNotBlank()) coverCands.add(coverLargeUrl)
        if (coverUrl.isNotBlank()) coverCands.add(coverUrl)
        if (uuid.isNotBlank()) {
            coverCands.add("https://cdn2.suno.ai/image_large_$uuid.jpeg")
            coverCands.add("https://cdn2.suno.ai/image_$uuid.jpeg")
            coverCands.add("https://cdn1.suno.ai/image_$uuid.png")
        }

        return SunoTrackMeta(
            uuid = uuid,
            title = title.ifBlank { "Suno Song" },
            artist = artist.ifBlank { "Suno AI" },
            album = "Suno AI",
            lyrics = lyrics,
            durationSec = durationSec,
            audioUrls = audioCands.toList(),
            coverUrls = coverCands.toList()
        )
    }

    private fun downloadSunoAudioToStage(audioUrl: String, stageDir: File): String? {
        if (audioUrl.isBlank()) return null
        val tmpFile = File(stageDir, "suno_raw_${UUID.randomUUID().toString().replace("-", "").take(6)}.tmp")
        return try {
            val conn = URL(audioUrl).openConnection() as HttpURLConnection
            conn.instanceFollowRedirects = true
            conn.requestMethod = "GET"
            conn.connectTimeout = 15000
            conn.readTimeout = 45000
            conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36")
            conn.setRequestProperty("Referer", "https://suno.com/")
            val code = conn.responseCode
            if (code !in 200..299) {
                conn.disconnect()
                return null
            }
            val ct = (conn.contentType ?: "").lowercase(Locale.ROOT)
            conn.inputStream.use { inp -> tmpFile.outputStream().use { out -> inp.copyTo(out) } }
            conn.disconnect()
            if (!tmpFile.exists() || tmpFile.length() < 2048) {
                tmpFile.delete()
                return null
            }
            val headBuf = ByteArray(32)
            val readLen = tmpFile.inputStream().use { it.read(headBuf) }.coerceAtLeast(0)
            val headTxt = String(headBuf, 0, readLen, StandardCharsets.US_ASCII).trimStart()
            if (ct.contains("text/html") || ct.contains("application/json") || headTxt.startsWith("<!DOCTYPE") || headTxt.startsWith("<html") || headTxt.startsWith("{")) {
                tmpFile.delete()
                return null
            }
            val ext = when {
                ct.contains("mp4") || ct.contains("m4a") || audioUrl.contains(".m4a", ignoreCase = true) -> "m4a"
                ct.contains("wav") || audioUrl.contains(".wav", ignoreCase = true) -> "wav"
                ct.contains("ogg") || audioUrl.contains(".ogg", ignoreCase = true) -> "ogg"
                ct.contains("webm") || audioUrl.contains(".webm", ignoreCase = true) -> "webm"
                else -> "mp3"
            }
            val destName = "audio.$ext"
            val destFile = File(stageDir, destName)
            if (destFile.exists()) destFile.delete()
            if (!tmpFile.renameTo(destFile)) {
                tmpFile.copyTo(destFile, overwrite = true)
                tmpFile.delete()
            }
            destName
        } catch (_: Exception) {
            if (tmpFile.exists()) tmpFile.delete()
            null
        }
    }

    private fun importFromSunoUrl(url: String): JSONObject {
        val meta = fetchSunoTrackMeta(url)
            ?: return JSONObject().put("error", "Nepodařilo se načíst skladbu ze Suno. Zkontroluj, že je odkaz správný a skladba je veřejná (Public) nebo sdílená.")
        val token = "imp_${System.currentTimeMillis()}_${UUID.randomUUID().toString().replace("-", "").take(6)}"
        val stageDir = File(stagingRoot, token).apply { mkdirs() }
        return try {
            var audioName: String? = null
            for (au in meta.audioUrls) {
                if (au.contains("/api/forbidden", ignoreCase = true)) continue
                val saved = downloadSunoAudioToStage(au, stageDir)
                if (saved != null) {
                    audioName = saved
                    break
                }
            }

            var hasCover = false
            var coverPreviewUrl: String? = null
            val squareDest = File(stageDir, "cover.jpg")
            for (cu in meta.coverUrls) {
                if (downloadImageToFile(cu, squareDest)) {
                    hasCover = true
                    coverPreviewUrl = "/api/staging/$token/cover.jpg"
                    break
                }
            }

            val hasAudio = !audioName.isNullOrBlank()
            if (!hasAudio && !hasCover && meta.lyrics.isBlank() && meta.title == "Suno Song") {
                stageDir.deleteRecursively()
                return JSONObject().put("error", "Ze Suno odkazu se nepodařilo nic načíst. Zkontroluj, že je skladba veřejná (Public).")
            }

            val warningMsg = if (!hasAudio) {
                "Suno nově blokuje přímé stažení audia bez přihlášení (HTTP 403 / chráněný stream). Název, autor, cover art i lyrics byly načteny — přilož jen MP3/WAV stažené ze Suno a klikni na Uložit."
            } else ""

            JSONObject()
                .put("token", token)
                .put("title", meta.title)
                .put("artist", meta.artist)
                .put("album", meta.album)
                .put("lyrics", meta.lyrics)
                .put("lyricsSynced", false)
                .put("hasAudio", hasAudio)
                .put("audioName", audioName ?: JSONObject.NULL)
                .put("hasCover", hasCover)
                .put("coverPreviewUrl", coverPreviewUrl ?: JSONObject.NULL)
                .put("warning", warningMsg)
        } catch (e: Exception) {
            stageDir.deleteRecursively()
            JSONObject().put("error", "Suno import se nezdařil: ${e.message ?: "neznámá chyba"}")
        }
    }

    private fun importFromYoutubeUrl(url: String): JSONObject {
        if (isSunoUrl(url)) {
            return importFromSunoUrl(url)
        }
        if (isSpotifyUrl(url)) {
            val parsed = parseSpotifyEntity(url)
                ?: return JSONObject().put("error", "Neplatný Spotify odkaz. Zadej odkaz na skladbu (open.spotify.com/track/...).")
            if (parsed.first == "playlist" || parsed.first == "album") {
                return JSONObject().put("error", "Toto je Spotify ${if (parsed.first == "album") "album" else "playlist"} – pro stažení celého seznamu použij „Stáhnout playlist“ v záložce Playlisty.")
            }
            val spMeta = fetchSpotifyTrackMeta(parsed.second)
                ?: return JSONObject().put("error", "Nepodařilo se načíst informace o skladbě ze Spotify.")
            return importFromSpotifyMeta(spMeta)
        }

        val token = "imp_${System.currentTimeMillis()}_${UUID.randomUUID().toString().replace("-", "").take(6)}"
        val stageDir = File(stagingRoot, token).apply { mkdirs() }
        return try {
            ensureYoutubeDlInit()
            val isYoutube = url.contains("youtube.com", ignoreCase = true) || url.contains("youtu.be", ignoreCase = true)
            val cleanUrl = if (isYoutube) normalizeYtUrl(url) else url

            // Triple: (targetUrl, formatArg, extractorArgs)
            val attempts: List<Triple<String, String, String?>> = if (isYoutube) {
                listOf(
                    Triple(url, "bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio/18/best", "youtube:player_client=android_vr,tv_embedded"),
                    Triple(cleanUrl, "bestaudio[ext=m4a]/bestaudio/18/best", "youtube:player_client=ios,android"),
                    Triple(cleanUrl, "bestaudio/18/best", null)
                )
            } else {
                listOf(Triple(url, "bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio/best", null))
            }

            var stdOut = ""
            var lastErr: Exception? = null
            for ((idx, attempt) in attempts.withIndex()) {
                try {
                    stdOut = runYtDlpAttempt(attempt.first, stageDir, attempt.second, attempt.third)
                    lastErr = null
                    break
                } catch (e: Exception) {
                    lastErr = e
                    // If first attempt fails (e.g. 403 Forbidden), update yt-dlp to latest NIGHTLY before retrying
                    if (idx == 0) {
                        updateYoutubeDlOnce()
                    }
                }
            }
            if (lastErr != null) throw lastErr

            var meta: JSONObject? = null
            for (line in stdOut.split(Regex("\\r?\\n"))) {
                val tr = line.trim()
                if (tr.startsWith("{") && tr.endsWith("}")) {
                    try { meta = JSONObject(tr); break } catch (_: Exception) {}
                }
            }

            val files = stageDir.listFiles()?.filter { it.isFile } ?: emptyList()

            var hasAudio = false
            var audioName: String? = null
            val audioCandidates = files.filter { it.extension.lowercase() in audioExts && it.length() > 1024 }
            val chosenAudio = audioCandidates.firstOrNull { it.extension.equals("mp3", ignoreCase = true) }
                ?: audioCandidates.maxByOrNull { it.length() }
            chosenAudio?.let { af ->
                val destName = "audio.${af.extension.lowercase()}"
                val dest = File(stageDir, destName)
                if (af.absolutePath != dest.absolutePath) af.renameTo(dest)
                hasAudio = true
                audioName = destName
            }

            var hasCover = false
            var coverPreviewUrl: String? = null
            files.firstOrNull { it.extension.lowercase() in coverExts }?.let { cf ->
                val squareDest = File(stageDir, "cover.jpg")
                val finalName = if (cropImageToSquareJpeg(cf, squareDest)) {
                    "cover.jpg"
                } else {
                    val fallbackName = "cover.${cf.extension.lowercase()}"
                    val fbDest = File(stageDir, fallbackName)
                    if (cf.absolutePath != fbDest.absolutePath) cf.renameTo(fbDest)
                    fallbackName
                }
                hasCover = true
                coverPreviewUrl = "/api/staging/$token/$finalName"
            }

            if (!hasAudio) {
                stageDir.deleteRecursively()
                return JSONObject().put("error", "Nepodařilo se stáhnout audio soubor z tohoto odkazu.")
            }

            var title = ""
            var artist = ""
            var album = ""
            var duration = 0
            meta?.let { m ->
                title = m.optString("track", "").ifBlank { m.optString("title", "") }.trim()
                artist = m.optString("artist", "").ifBlank {
                    val arts = m.optJSONArray("artists")
                    if (arts != null && arts.length() > 0) arts.optString(0, "")
                    else m.optString("creator", "").ifBlank {
                        m.optString("uploader", "").ifBlank { m.optString("channel", "") }
                    }
                }.replace(Regex("\\s*-\\s*Topic$"), "").trim()
                album = m.optString("album", "").trim()
                duration = Math.round(m.optDouble("duration", 0.0)).toInt()

                if (m.optString("track", "").isBlank()) {
                    val splitMatch = Regex("^(.+?)\\s+-\\s+(.+)$").matchEntire(title)
                    if (splitMatch != null) {
                        val candArtist = splitMatch.groupValues[1].trim()
                        val candTitle = splitMatch.groupValues[2].trim()
                        if (artist.isBlank() || artist == m.optString("uploader", "")) artist = candArtist
                        title = candTitle
                    }
                }
                title = title.replace(
                    Regex("\\s*[\\(\\[](Official\\s*(Music\\s*)?Video|Official\\s*Audio|Lyric\\s*Video|Lyrics|HD|4K)[\\)\\]]", RegexOption.IGNORE_CASE),
                    ""
                ).trim()
            }

            var lyrics = ""
            var lyricsSynced = false
            if (title.isNotBlank()) {
                findSongLyrics(title, artist, album, duration)?.let { lrc ->
                    lyrics = lrc.optString("lyrics", "")
                    lyricsSynced = lrc.optBoolean("synced", false)
                }
            }

            JSONObject()
                .put("token", token)
                .put("title", title)
                .put("artist", artist)
                .put("album", album)
                .put("lyrics", lyrics)
                .put("lyricsSynced", lyricsSynced)
                .put("hasAudio", hasAudio)
                .put("audioName", audioName ?: JSONObject.NULL)
                .put("hasCover", hasCover)
                .put("coverPreviewUrl", coverPreviewUrl ?: JSONObject.NULL)
        } catch (e: Exception) {
            stageDir.deleteRecursively()
            JSONObject().put("error", "Import se nezdařil: ${e.message ?: "neznámá chyba"}")
        }
    }

    // ===================== WHOLE YOUTUBE / YT MUSIC PLAYLIST DOWNLOADER =====================
    private fun buildPlaylistImportStatusJson(): JSONObject = JSONObject()
        .put("state", plImportState)
        .put("playlistName", plImportName)
        .put("current", plImportCurrent)
        .put("total", plImportTotal)
        .put("currentTitle", plImportCurrentTitle)
        .put("downloaded", plImportDownloaded)
        .put("skipped", plImportSkipped)
        .put("failed", plImportFailed)
        .put("error", plImportError)

    private fun startPlaylistImport(url: String, customName: String) {
        plImportState = "running"
        plImportName = customName.ifBlank { "Načítám playlist..." }
        plImportCurrent = 0
        plImportTotal = 0
        plImportCurrentTitle = "Načítám seznam skladeb..."
        plImportDownloaded = 0
        plImportSkipped = 0
        plImportFailed = 0
        plImportError = ""
        plImportCancelRequested = false

        DownloadForegroundService.update(
            appContext, "playlist", "Pulse – Stahování playlistu",
            plImportCurrentTitle, 0, 0, true
        )

        val pool = executor ?: return
        pool.execute {
            try {
                ensureYoutubeDlInit()

                // Support Spotify Playlists & Albums directly!
                if (isSpotifyUrl(url)) {
                    val parsed = parseSpotifyEntity(url)
                        ?: throw IOException("Neplatný Spotify odkaz.")
                    if (parsed.first != "playlist" && parsed.first != "album") {
                        throw IOException("Toto je jednotlivá Spotify skladba – vlož ji přes „Přidat písničku“.")
                    }
                    val spCol = fetchSpotifyCollection(parsed.first, parsed.second)
                        ?: throw IOException("Nepodařilo se načíst skladby ze Spotify (ujisti se, že je playlist veřejný).")
                    val finalPlName = customName.ifBlank { spCol.name }
                    plImportName = finalPlName
                    plImportTotal = spCol.tracks.size

                    val plId = "pl_${System.currentTimeMillis()}_${UUID.randomUUID().toString().replace("-", "").take(6)}"
                    synchronized(jsonLock) {
                        val pls = readJsonArray(playlistsJsonFile)
                        val newPl = JSONObject()
                            .put("id", plId)
                            .put("name", finalPlName)
                            .put("songIds", JSONArray())
                            .put("createdAt", System.currentTimeMillis())
                        val updatedPls = JSONArray()
                        updatedPls.put(newPl)
                        for (i in 0 until pls.length()) updatedPls.put(pls.get(i))
                        playlistsJsonFile.writeText(updatedPls.toString(), StandardCharsets.UTF_8)
                    }

                    for ((idx, tr) in spCol.tracks.withIndex()) {
                        if (plImportCancelRequested) break
                        plImportCurrent = idx + 1
                        plImportCurrentTitle = if (tr.artist.isNotBlank()) "${tr.artist} – ${tr.title}" else tr.title
                        DownloadForegroundService.update(
                            appContext, "playlist", "Stahuji: $finalPlName ($plImportCurrent/$plImportTotal)",
                            plImportCurrentTitle, plImportCurrent, plImportTotal, false
                        )

                        var existingId: String? = null
                        synchronized(jsonLock) {
                            val songs = readJsonArray(songsJsonFile)
                            val normEntry = tr.title.lowercase().replace(Regex("[^a-z0-9]+"), "")
                            for (k in 0 until songs.length()) {
                                val s = songs.getJSONObject(k)
                                val normS = s.optString("title", "").lowercase().replace(Regex("[^a-z0-9]+"), "")
                                if (normEntry.length >= 4 && normEntry == normS && !s.isNull("audioFile")) {
                                    existingId = s.optString("id")
                                    break
                                }
                            }
                        }
                        if (existingId != null) {
                            addSongIdToPlaylist(plId, existingId!!)
                            plImportSkipped++
                            continue
                        }

                        val imported = importFromSpotifyMeta(tr)
                        if (imported.has("error") || !imported.optBoolean("hasAudio", false)) {
                            plImportFailed++
                            continue
                        }
                        val token = imported.optString("token", "")
                        val songId = "song_${System.currentTimeMillis()}_${UUID.randomUUID().toString().replace("-", "").take(6)}"
                        val songDir = File(dataDir, songId).apply { mkdirs() }
                        val stageDir = File(stagingRoot, token)
                        var audioUrl: Any = JSONObject.NULL
                        var coverUrl: Any = JSONObject.NULL
                        if (stageDir.exists()) {
                            stageDir.listFiles()?.firstOrNull { it.name.startsWith("audio.") }?.let { af ->
                                af.copyTo(File(songDir, af.name), overwrite = true)
                                audioUrl = "/data/$songId/${af.name}"
                            }
                            stageDir.listFiles()?.firstOrNull { it.name.startsWith("cover.") }?.let { cf ->
                                cf.copyTo(File(songDir, cf.name), overwrite = true)
                                coverUrl = "/data/$songId/${cf.name}"
                            }
                            stageDir.deleteRecursively()
                        }
                        val newSong = JSONObject()
                            .put("id", songId)
                            .put("title", imported.optString("title", tr.title).ifBlank { tr.title })
                            .put("artist", imported.optString("artist", tr.artist))
                            .put("album", imported.optString("album", tr.album))
                            .put("lyrics", imported.optString("lyrics", ""))
                            .put("audioFile", audioUrl)
                            .put("coverFile", coverUrl)
                            .put("createdAt", System.currentTimeMillis())

                        synchronized(jsonLock) {
                            val arr = readJsonArray(songsJsonFile)
                            val updated = JSONArray()
                            updated.put(newSong)
                            for (k in 0 until arr.length()) updated.put(arr.get(k))
                            songsJsonFile.writeText(updated.toString(), StandardCharsets.UTF_8)
                        }
                        addSongIdToPlaylist(plId, songId)
                        plImportDownloaded++
                    }
                    plImportCurrentTitle = if (plImportCancelRequested) "Zrušeno" else "Hotovo"
                    plImportState = if (plImportCancelRequested) "cancelled" else "done"
                    return@execute
                }

                val listReq = YoutubeDLRequest(url).apply {
                    addOption("--flat-playlist")
                    addOption("--dump-single-json")
                    addOption("--no-warnings")
                    addOption("--socket-timeout", "20")
                }
                val listOut = YoutubeDL.getInstance().execute(listReq, "pl_import").out ?: ""
                val jsonLine = listOut.split(Regex("\\r?\\n")).map { it.trim() }
                    .firstOrNull { it.startsWith("{") && it.endsWith("}") }
                    ?: throw IOException("Nepodařilo se načíst seznam skladeb z playlistu.")
                val plMeta = JSONObject(jsonLine)
                val entries = plMeta.optJSONArray("entries")
                    ?: throw IOException("Odkaz neobsahuje žádný playlist skladeb.")
                if (entries.length() == 0) throw IOException("Playlist je prázdný.")

                val finalPlName = customName.ifBlank {
                    plMeta.optString("title", "").trim().ifEmpty { "Stažený playlist" }
                }
                plImportName = finalPlName
                plImportTotal = entries.length()

                // Create playlist immediately so songs appear inside it as they download
                val plId = "pl_${System.currentTimeMillis()}_${UUID.randomUUID().toString().replace("-", "").take(6)}"
                synchronized(jsonLock) {
                    val pls = readJsonArray(playlistsJsonFile)
                    val newPl = JSONObject()
                        .put("id", plId)
                        .put("name", finalPlName)
                        .put("songIds", JSONArray())
                        .put("createdAt", System.currentTimeMillis())
                    val updatedPls = JSONArray()
                    updatedPls.put(newPl)
                    for (i in 0 until pls.length()) updatedPls.put(pls.get(i))
                    playlistsJsonFile.writeText(updatedPls.toString(), StandardCharsets.UTF_8)
                }

                for (i in 0 until entries.length()) {
                    if (plImportCancelRequested) break
                    plImportCurrent = i + 1
                    val entry = entries.optJSONObject(i) ?: continue
                    val entryTitle = entry.optString("title", "Skladba ${i + 1}").trim()
                    val entryId = entry.optString("id", "").trim()
                    val entryUrl = entry.optString("url", "").trim().let { raw ->
                        when {
                            raw.startsWith("http") -> raw
                            entryId.isNotEmpty() -> "https://www.youtube.com/watch?v=$entryId"
                            else -> ""
                        }
                    }
                    if (entryUrl.isEmpty() || entryTitle == "[Deleted video]" || entryTitle == "[Private video]") {
                        plImportSkipped++
                        continue
                    }
                    plImportCurrentTitle = entryTitle
                    DownloadForegroundService.update(
                        appContext, "playlist", "Stahuji: $finalPlName ($plImportCurrent/$plImportTotal)",
                        entryTitle, plImportCurrent, plImportTotal, false
                    )

                    // Check if song with same title already exists -> just add to playlist instead of re-downloading
                    var existingId: String? = null
                    synchronized(jsonLock) {
                        val songs = readJsonArray(songsJsonFile)
                        val normEntry = entryTitle.lowercase().replace(Regex("[^a-z0-9]+"), "")
                        for (k in 0 until songs.length()) {
                            val s = songs.getJSONObject(k)
                            val normS = s.optString("title", "").lowercase().replace(Regex("[^a-z0-9]+"), "")
                            if (normEntry.length >= 4 && normEntry == normS && !s.isNull("audioFile")) {
                                existingId = s.optString("id")
                                break
                            }
                        }
                    }
                    if (existingId != null) {
                        addSongIdToPlaylist(plId, existingId!!)
                        plImportSkipped++
                        continue
                    }

                    val imported = importFromYoutubeUrl(entryUrl)
                    if (imported.has("error") || !imported.optBoolean("hasAudio", false)) {
                        plImportFailed++
                        continue
                    }
                    val token = imported.optString("token", "")
                    val songId = "song_${System.currentTimeMillis()}_${UUID.randomUUID().toString().replace("-", "").take(6)}"
                    val songDir = File(dataDir, songId).apply { mkdirs() }
                    val stageDir = File(stagingRoot, token)
                    var audioUrl: Any = JSONObject.NULL
                    var coverUrl: Any = JSONObject.NULL
                    if (stageDir.exists()) {
                        stageDir.listFiles()?.firstOrNull { it.name.startsWith("audio.") }?.let { af ->
                            af.copyTo(File(songDir, af.name), overwrite = true)
                            audioUrl = "/data/$songId/${af.name}"
                        }
                        stageDir.listFiles()?.firstOrNull { it.name.startsWith("cover.") }?.let { cf ->
                            cf.copyTo(File(songDir, cf.name), overwrite = true)
                            coverUrl = "/data/$songId/${cf.name}"
                        }
                        stageDir.deleteRecursively()
                    }
                    val newSong = JSONObject()
                        .put("id", songId)
                        .put("title", imported.optString("title", entryTitle).ifBlank { entryTitle })
                        .put("artist", imported.optString("artist", ""))
                        .put("album", imported.optString("album", ""))
                        .put("lyrics", imported.optString("lyrics", ""))
                        .put("audioFile", audioUrl)
                        .put("coverFile", coverUrl)
                        .put("createdAt", System.currentTimeMillis())

                    synchronized(jsonLock) {
                        val arr = readJsonArray(songsJsonFile)
                        val updated = JSONArray()
                        updated.put(newSong)
                        for (k in 0 until arr.length()) updated.put(arr.get(k))
                        songsJsonFile.writeText(updated.toString(), StandardCharsets.UTF_8)
                    }
                    addSongIdToPlaylist(plId, songId)
                    plImportDownloaded++
                }
                plImportCurrentTitle = if (plImportCancelRequested) "Zrušeno" else "Hotovo"
                plImportState = if (plImportCancelRequested) "cancelled" else "done"
            } catch (e: Exception) {
                if (plImportCancelRequested) {
                    plImportCurrentTitle = "Zrušeno"
                    plImportState = "cancelled"
                } else {
                    plImportError = e.message ?: "Stahování playlistu selhalo."
                    plImportState = "error"
                }
            } finally {
                if (syncState != "running" && autoTagState != "running") {
                    DownloadForegroundService.stop(appContext)
                }
            }
        }
    }

    private fun addSongIdToPlaylist(plId: String, songId: String) {
        synchronized(jsonLock) {
            val pls = readJsonArray(playlistsJsonFile)
            for (i in 0 until pls.length()) {
                val pl = pls.getJSONObject(i)
                if (pl.optString("id") == plId) {
                    val ids = pl.optJSONArray("songIds") ?: JSONArray()
                    var exists = false
                    for (j in 0 until ids.length()) {
                        if (ids.optString(j) == songId) { exists = true; break }
                    }
                    if (!exists) ids.put(songId)
                    pl.put("songIds", ids)
                    break
                }
            }
            playlistsJsonFile.writeText(pls.toString(), StandardCharsets.UTF_8)
        }
    }

    // ===================== IN-APP GITHUB RELEASES UPDATER =====================
    private fun buildUpdateStatusJson(): JSONObject {
        val apkFile = File(File(appContext.cacheDir, "updates"), "SongApp-Update.apk")
        return JSONObject()
            .put("state", updateState)
            .put("progress", updateProgress)
            .put("downloadedMb", updateDownloadedMb)
            .put("totalMb", updateTotalMb)
            .put("error", updateError)
            .put("ready", updateState == "ready" && apkFile.exists() && apkFile.length() > 0L)
    }

    private fun checkGithubUpdate(repo: String, token: String): JSONObject {
        val headers = HashMap<String, String>()
        headers["Accept"] = "application/vnd.github+json"
        if (token.isNotEmpty()) headers["Authorization"] = "Bearer $token"

        val raw = httpGet("https://api.github.com/repos/$repo/releases/latest", headers, 10000)
            ?: return JSONObject().put(
                "error",
                "Nepodařilo se načíst aktualizace z GitHubu ($repo). Pokud je repozitář privátní, zadej GitHub Token."
            )
        return try {
            val rel = JSONObject(raw)
            val tag = rel.optString("tag_name", "").trim()
            val cleanVer = tag.removePrefix("v").ifEmpty { "0.0.0" }
            val remoteCode = Regex("(\\d+)$").find(cleanVer)?.groupValues?.get(1)?.toIntOrNull() ?: 0
            val assets = rel.optJSONArray("assets") ?: JSONArray()

            var apkBrowserUrl = ""
            var apkApiUrl = ""
            var apkSize = 0L
            for (i in 0 until assets.length()) {
                val a = assets.getJSONObject(i)
                val name = a.optString("name", "")
                if (name.endsWith(".apk", ignoreCase = true)) {
                    apkBrowserUrl = a.optString("browser_download_url", "")
                    apkApiUrl = a.optString("url", "")
                    apkSize = a.optLong("size", 0L)
                    break
                }
            }
            if (apkBrowserUrl.isEmpty() && apkApiUrl.isEmpty()) {
                return JSONObject().put("error", "V posledním GitHub Release ($tag) nebyl nalezen .apk soubor.")
            }
            val useApiAsset = token.isNotEmpty() && apkApiUrl.isNotEmpty()
            val downloadUrl = if (useApiAsset) apkApiUrl else apkBrowserUrl
            val hasUpdate = remoteCode > BuildConfig.VERSION_CODE ||
                (remoteCode == 0 && cleanVer != BuildConfig.VERSION_NAME)

            JSONObject()
                .put("hasUpdate", hasUpdate)
                .put("currentVersion", BuildConfig.VERSION_NAME)
                .put("currentVersionCode", BuildConfig.VERSION_CODE)
                .put("latestVersion", cleanVer)
                .put("latestVersionCode", remoteCode)
                .put("apkUrl", downloadUrl)
                .put("useApiAsset", useApiAsset)
                .put("apkSizeMb", Math.round((apkSize / 1048576.0) * 10.0) / 10.0)
                .put("releaseNotes", rel.optString("body", ""))
        } catch (e: Exception) {
            JSONObject().put("error", "Chyba čtení verze: ${e.message ?: "neznámá chyba"}")
        }
    }

    private fun startApkDownload(apkUrl: String, token: String, useApiAsset: Boolean) {
        updateState = "downloading"
        updateProgress = 0
        updateDownloadedMb = 0.0
        updateTotalMb = 0.0
        updateError = ""

        val pool = executor ?: return
        pool.execute {
            try {
                val updatesDir = File(appContext.cacheDir, "updates").apply { mkdirs() }
                val tmpFile = File(updatesDir, "SongApp-Update.apk.tmp")
                val finalFile = File(updatesDir, "SongApp-Update.apk")
                if (tmpFile.exists()) tmpFile.delete()

                var currentUrl = apkUrl
                var redirects = 0
                var conn: HttpURLConnection
                while (true) {
                    conn = URL(currentUrl).openConnection() as HttpURLConnection
                    conn.instanceFollowRedirects = false
                    conn.requestMethod = "GET"
                    conn.connectTimeout = 15000
                    conn.readTimeout = 30000
                    conn.setRequestProperty("User-Agent", "SongAppMobile/${BuildConfig.VERSION_NAME}")
                    val host = URL(currentUrl).host.lowercase()
                    if (host.endsWith("github.com")) {
                        if (token.isNotEmpty()) conn.setRequestProperty("Authorization", "Bearer $token")
                        if (useApiAsset) conn.setRequestProperty("Accept", "application/octet-stream")
                    }
                    val code = conn.responseCode
                    if (code in setOf(301, 302, 303, 307, 308) && redirects < 6) {
                        val loc = conn.getHeaderField("Location") ?: break
                        conn.disconnect()
                        currentUrl = URL(URL(currentUrl), loc).toString()
                        redirects++
                        continue
                    }
                    if (code !in 200..299) {
                        conn.disconnect()
                        throw IOException("Server vrátil chybu HTTP $code")
                    }
                    break
                }

                val totalBytes = conn.contentLengthLong
                if (totalBytes > 0) updateTotalMb = Math.round((totalBytes / 1048576.0) * 10.0) / 10.0

                conn.inputStream.use { inp ->
                    tmpFile.outputStream().use { fout ->
                        val buf = ByteArray(65536)
                        var copied = 0L
                        while (true) {
                            val r = inp.read(buf)
                            if (r <= 0) break
                            fout.write(buf, 0, r)
                            copied += r
                            updateDownloadedMb = Math.round((copied / 1048576.0) * 10.0) / 10.0
                            if (totalBytes > 0) {
                                updateProgress = ((copied * 100L) / totalBytes).toInt().coerceIn(0, 100)
                            }
                        }
                    }
                }
                conn.disconnect()

                if (finalFile.exists()) finalFile.delete()
                if (!tmpFile.renameTo(finalFile)) {
                    tmpFile.copyTo(finalFile, overwrite = true)
                    tmpFile.delete()
                }
                updateProgress = 100
                updateState = "ready"
            } catch (e: Exception) {
                updateError = e.message ?: "Stahování aktualizace selhalo."
                updateState = "error"
            }
        }
    }

    // ===================== MULTI-LIBRARY LYRICS FINDER =====================
    private fun cleanLyricsTitle(raw: String): String {
        var t = raw.replace(
            Regex("""\s*[\(\[][^\)\]]*(slowed|sped\s*up|reverb|nightcore|official|lyric|audio|video|hd|4k|visualizer|remaster|explicit|clean|version|edit|feat\.?|ft\.?|prod\.?)[^\)\]]*[\)\]]""", RegexOption.IGNORE_CASE),
            ""
        )
        t = t.replace(Regex("""\s+(feat\.?|ft\.?)\s+.*$""", RegexOption.IGNORE_CASE), "")
        t = t.replace(Regex("""\s+"""), " ").trim()
        return t.ifEmpty { raw.trim() }
    }

    private fun findSongLyrics(title: String, artist: String, album: String, duration: Int): JSONObject? {
        val cleanTitle = cleanLyricsTitle(title)
        val cleanArtist = artist.replace(Regex("""\s*(,|&|feat\.?|ft\.?|x)\s+.*$""", RegexOption.IGNORE_CASE), "").trim().ifEmpty { artist }
        var fallbackPlain = ""
        var fallbackSource = ""

        // 1. LRCLIB
        var lrcFound: JSONObject? = null
        if (artist.isNotEmpty()) {
            var qUrl = "https://lrclib.net/api/get?track_name=${urlEnc(title)}&artist_name=${urlEnc(artist)}"
            if (album.isNotEmpty()) qUrl += "&album_name=${urlEnc(album)}"
            if (duration > 0) qUrl += "&duration=$duration"
            httpGet(qUrl)?.let { try { lrcFound = JSONObject(it) } catch (_: Exception) {} }
        }
        if (lrcFound == null || (lrcFound!!.optString("syncedLyrics").isBlank() && lrcFound!!.optString("plainLyrics").isBlank())) {
            val queries = linkedSetOf(
                if (artist.isNotEmpty()) "$artist $title" else title,
                if (cleanArtist.isNotEmpty()) "$cleanArtist $cleanTitle" else cleanTitle
            )
            for (q in queries) {
                val raw = httpGet("https://lrclib.net/api/search?q=${urlEnc(q)}") ?: continue
                try {
                    val arr = JSONArray(raw)
                    var best: JSONObject? = null
                    for (i in 0 until arr.length()) {
                        val item = arr.getJSONObject(i)
                        if (item.optString("syncedLyrics").isNotBlank()) { best = item; break }
                        if (best == null && item.optString("plainLyrics").isNotBlank()) best = item
                    }
                    if (best != null) { lrcFound = best; break }
                } catch (_: Exception) {}
            }
        }
        lrcFound?.let {
            val synced = it.optString("syncedLyrics").trim()
            if (synced.isNotEmpty() && synced != "null") {
                return JSONObject().put("lyrics", synced).put("synced", true).put("source", "LRCLIB")
            }
            val plain = it.optString("plainLyrics").trim()
            if (plain.isNotEmpty() && plain != "null") {
                fallbackPlain = plain; fallbackSource = "LRCLIB"
            }
        }

        // 2. NetEase Cloud Music (synced LRC)
        val neHeaders = mapOf("Referer" to "https://music.163.com/")
        val neQ = if (cleanArtist.isNotEmpty()) "$cleanArtist $cleanTitle" else cleanTitle
        httpGet("https://music.163.com/api/search/get?type=1&s=${urlEnc(neQ)}&limit=5", neHeaders, 5500)?.let { raw ->
            try {
                val songs = JSONObject(raw).optJSONObject("result")?.optJSONArray("songs")
                if (songs != null && songs.length() > 0) {
                    var chosen = songs.getJSONObject(0)
                    if (cleanArtist.isNotEmpty()) {
                        for (i in 0 until songs.length()) {
                            val cand = songs.getJSONObject(i)
                            val arts = cand.optJSONArray("artists") ?: continue
                            for (j in 0 until arts.length()) {
                                if (arts.getJSONObject(j).optString("name").lowercase().contains(cleanArtist.lowercase())) {
                                    chosen = cand; break
                                }
                            }
                        }
                    }
                    val sid = chosen.optLong("id", 0L)
                    if (sid > 0) {
                        httpGet("https://music.163.com/api/song/lyric?id=$sid&lv=1", neHeaders, 5500)?.let { lrcRaw ->
                            val text = JSONObject(lrcRaw).optJSONObject("lrc")?.optString("lyric")?.trim() ?: ""
                            if (text.isNotEmpty() && !text.contains("纯音乐，请欣赏")) {
                                if (Regex("""\[\d{1,2}:\d{2}""").containsMatchIn(text)) {
                                    return JSONObject().put("lyrics", text).put("synced", true).put("source", "NetEase")
                                } else if (fallbackPlain.isEmpty()) {
                                    fallbackPlain = text; fallbackSource = "NetEase"
                                }
                            }
                        }
                    }
                }
            } catch (_: Exception) {}
        }

        if (fallbackPlain.isNotEmpty()) {
            return JSONObject().put("lyrics", fallbackPlain).put("synced", false).put("source", fallbackSource)
        }

        // 3. Lyrist
        val lyristUrl = if (cleanArtist.isNotEmpty()) {
            "https://lyrist.vercel.app/api/${urlEnc(cleanTitle)}/${urlEnc(cleanArtist)}"
        } else {
            "https://lyrist.vercel.app/api/${urlEnc(cleanTitle)}"
        }
        httpGet(lyristUrl, emptyMap(), 6000)?.let { raw ->
            try {
                val lyr = JSONObject(raw).optString("lyrics").trim()
                if (lyr.isNotEmpty() && lyr != "null") {
                    return JSONObject().put("lyrics", lyr).put("synced", false).put("source", "Lyrist")
                }
            } catch (_: Exception) {}
        }

        // 4. lyrics.ovh
        if (artist.isNotEmpty()) {
            val pairs = linkedSetOf(artist to title, cleanArtist to cleanTitle)
            for ((a, t) in pairs) {
                httpGet("https://api.lyrics.ovh/v1/${urlEnc(a)}/${urlEnc(t)}", emptyMap(), 6000)?.let { raw ->
                    try {
                        val lyr = JSONObject(raw).optString("lyrics").trim()
                        if (lyr.isNotEmpty() && lyr != "null") {
                            return JSONObject().put("lyrics", lyr).put("synced", false).put("source", "lyrics.ovh")
                        }
                    } catch (_: Exception) {}
                }
            }
        }
        return null
    }

    // ===================== FAST DEDUPLICATED GOOGLE TRANSLATE (CASE-INSENSITIVE, ZERO SKIPPED PROPER-CASE WORDS) =====================
    private fun normTranslateCmp(s: String): String {
        return s.lowercase(Locale.ROOT).replace(Regex("[^\\p{L}\\p{N}]+"), " ").trim()
    }

    private fun translateLines(inputLines: List<String>, source: String, target: String): List<String> {
        if (inputLines.isEmpty()) return emptyList()
        val uniqueLowerList = ArrayList<String>()
        val uniqueMap = HashMap<String, Int>()
        for (line in inputLines) {
            val tr = line.trim()
            if (tr.isNotEmpty()) {
                val low = tr.lowercase(Locale.ROOT)
                if (!uniqueMap.containsKey(low)) {
                    uniqueMap[low] = uniqueLowerList.size
                    uniqueLowerList.add(low)
                }
            }
        }
        val detectedLangRef = arrayOf("")
        val runBatched = { sl: String, items: List<String> ->
            val apiUrl = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=$sl&tl=$target&dt=t"
            val outList = ArrayList<String>(items.size)
            val batch = ArrayList<String>()
            var chars = 0
            for (u in items) {
                if (batch.isNotEmpty() && chars + u.length + 1 > 3400) {
                    outList.addAll(translateBatch(apiUrl, batch, target, detectedLangRef))
                    batch.clear(); chars = 0
                }
                batch.add(u); chars += u.length + 1
            }
            if (batch.isNotEmpty()) outList.addAll(translateBatch(apiUrl, batch, target, detectedLangRef))
            outList
        }

        // Pass 1: Translate all unique lowercased lines so uppercase/Title-Case words are never skipped as proper nouns
        val translatedUnique = ArrayList(runBatched(source, uniqueLowerList))

        // Pass 2: Retry any still-unchanged lines forcing detected song language and/or English
        var unchangedIdxs = ArrayList<Int>()
        for (i in uniqueLowerList.indices) {
            val origLow = uniqueLowerList[i]
            val gotVal = if (i < translatedUnique.size) translatedUnique[i] else ""
            if (origLow.isNotEmpty() && normTranslateCmp(gotVal) == normTranslateCmp(origLow)) {
                unchangedIdxs.add(i)
            }
        }
        if (unchangedIdxs.isNotEmpty()) {
            val retryLangs = ArrayList<String>()
            val det = detectedLangRef[0]
            if (source == "auto" && det.isNotEmpty() && det != target) retryLangs.add(det)
            if (target != "en" && !retryLangs.contains("en") && source != "en") retryLangs.add("en")
            for (rl in retryLangs) {
                if (unchangedIdxs.isEmpty()) break
                val retryTexts = unchangedIdxs.map { uniqueLowerList[it] }
                try {
                    val retryRes = runBatched(rl, retryTexts)
                    val stillUnchanged = ArrayList<Int>()
                    for (k in unchangedIdxs.indices) {
                        val idx = unchangedIdxs[k]
                        val cand = if (k < retryRes.size) retryRes[k] else ""
                        if (cand.isNotEmpty() && normTranslateCmp(cand) != normTranslateCmp(uniqueLowerList[idx])) {
                            translatedUnique[idx] = cand
                        } else {
                            stillUnchanged.add(idx)
                        }
                    }
                    unchangedIdxs = stillUnchanged
                } catch (_: Exception) {}
            }
        }

        return inputLines.map { line ->
            val tr = line.trim()
            if (tr.isEmpty()) "" else {
                val idx = uniqueMap[tr.lowercase(Locale.ROOT)] ?: -1
                var value = if (idx in translatedUnique.indices) translatedUnique[idx].trim() else line
                if (value.isNotEmpty() && tr.isNotEmpty() && tr[0].isUpperCase() && value[0].isLowerCase()) {
                    value = value[0].uppercaseChar() + value.substring(1)
                }
                value
            }
        }
    }

    private fun translateBatch(apiUrl: String, chunk: List<String>, target: String, detectedLangRef: Array<String>): List<String> {
        if (chunk.isEmpty()) return emptyList()
        val joined = chunk.joinToString("\n")
        val translated = translateRaw(apiUrl, joined, target, detectedLangRef)
        val split = translated.split(Regex("\\r?\\n"))
        if (split.size == chunk.size) return split
        if (chunk.size == 1) return listOf(translated.replace(Regex("\\r?\\n"), " ").trim())
        val mid = chunk.size / 2
        return translateBatch(apiUrl, chunk.subList(0, mid), target, detectedLangRef) +
            translateBatch(apiUrl, chunk.subList(mid, chunk.size), target, detectedLangRef)
    }

    private fun translateRaw(apiUrl: String, text: String, target: String, detectedLangRef: Array<String>): String {
        val conn = URL(apiUrl).openConnection() as HttpURLConnection
        conn.requestMethod = "POST"
        conn.connectTimeout = 8000
        conn.readTimeout = 10000
        conn.doOutput = true
        conn.setRequestProperty("Content-Type", "application/x-www-form-urlencoded; charset=utf-8")
        conn.setRequestProperty("User-Agent", "Mozilla/5.0")
        val postBytes = ("q=" + URLEncoder.encode(text, "UTF-8")).toByteArray(StandardCharsets.UTF_8)
        conn.outputStream.use { it.write(postBytes) }
        val resp = conn.inputStream.bufferedReader(StandardCharsets.UTF_8).use { it.readText() }
        conn.disconnect()
        val parsed = JSONArray(resp)
        if (detectedLangRef[0].isEmpty() && parsed.length() > 2) {
            val cand = parsed.optString(2, "").trim().lowercase(Locale.ROOT)
            if (Regex("^[a-z]{2,5}(-[a-z]{2,4})?$").matches(cand) && cand != target) {
                detectedLangRef[0] = cand
            }
        }
        val segs = parsed.optJSONArray(0) ?: return text
        val sb = StringBuilder()
        for (i in 0 until segs.length()) {
            val seg = segs.optJSONArray(i) ?: continue
            val part = seg.optString(0, "")
            if (part.isNotEmpty() && part != "null") sb.append(part)
        }
        return sb.toString()
    }

    // ===================== HTTP HELPERS & RANGE STREAMING =====================
    private fun httpGet(url: String, headers: Map<String, String> = emptyMap(), timeoutMs: Int = 6000): String? {
        return try {
            val conn = URL(url).openConnection() as HttpURLConnection
            conn.requestMethod = "GET"
            conn.connectTimeout = timeoutMs
            conn.readTimeout = timeoutMs
            conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Android) SongAppMobile/1.0")
            conn.setRequestProperty("Accept-Encoding", "gzip")
            for ((k, v) in headers) conn.setRequestProperty(k, v)
            val code = conn.responseCode
            if (code !in 200..299) { conn.disconnect(); return null }
            val stream = if ("gzip".equals(conn.contentEncoding, ignoreCase = true)) {
                GZIPInputStream(conn.inputStream)
            } else conn.inputStream
            val body = stream.bufferedReader(StandardCharsets.UTF_8).use { it.readText() }
            conn.disconnect()
            body
        } catch (_: Exception) {
            null
        }
    }

    private fun urlEnc(s: String): String = URLEncoder.encode(s, "UTF-8").replace("+", "%20")

    private fun readJsonTextCached(file: File, defaultJson: String): String {
        if (!file.exists()) return defaultJson
        val lm = file.lastModified()
        val len = file.length()
        val key = file.absolutePath
        val cached = jsonTextCache[key]
        if (cached != null && cached.lastModified == lm && cached.length == len) {
            return cached.text
        }
        val text = file.readText(StandardCharsets.UTF_8).ifBlank { defaultJson }
        jsonTextCache[key] = CachedJsonText(lm, len, text)
        return text
    }

    private fun readJsonArray(file: File): JSONArray {
        val raw = readJsonTextCached(file, "[]").trim()
        return if (raw.startsWith("[")) JSONArray(raw) else JSONArray()
    }

    private fun safeExtension(encodedName: String, defaultExt: String): String {
        if (encodedName.isBlank()) return defaultExt
        val dec = try { URLDecoder.decode(encodedName, "UTF-8") } catch (_: Exception) { encodedName }
        val dot = dec.lastIndexOf('.')
        if (dot >= 0) {
            val ext = dec.substring(dot).lowercase()
            if (Regex("^\\.[a-z0-9]{1,8}$").matches(ext)) return ext
        }
        return defaultExt
    }

    private fun mimeFor(name: String): String {
        return when (name.substringAfterLast('.', "").lowercase()) {
            "html" -> "text/html; charset=utf-8"
            "css" -> "text/css; charset=utf-8"
            "js" -> "application/javascript; charset=utf-8"
            "json" -> "application/json; charset=utf-8"
            "svg" -> "image/svg+xml"
            "mp3" -> "audio/mpeg"
            "m4a", "mp4", "m4b" -> "audio/mp4"
            "3gp" -> "audio/3gpp"
            "mkv" -> "video/x-matroska"
            "webm" -> "audio/webm"
            "ogg" -> "audio/ogg"
            "opus" -> "audio/opus"
            "wav" -> "audio/wav"
            "flac" -> "audio/flac"
            "aac" -> "audio/aac"
            "jpg", "jpeg" -> "image/jpeg"
            "png" -> "image/png"
            "webp" -> "image/webp"
            "gif" -> "image/gif"
            else -> "application/octet-stream"
        }
    }

    private fun sendJson(out: OutputStream, code: Int, body: String) {
        val bytes = body.toByteArray(StandardCharsets.UTF_8)
        val header = "HTTP/1.1 $code ${statusText(code)}\r\n" +
            "Content-Type: application/json; charset=utf-8\r\n" +
            "Content-Length: ${bytes.size}\r\n" +
            "Cache-Control: no-cache\r\n" +
            "Connection: close\r\n\r\n"
        out.write(header.toByteArray(StandardCharsets.US_ASCII))
        out.write(bytes)
        out.flush()
    }

    private fun sendError(out: OutputStream, code: Int, msg: String) {
        sendJson(out, code, JSONObject().put("error", msg).toString())
    }

    private fun parseRange(rangeHeader: String?, total: Long): Pair<Long, Long>? {
        if (rangeHeader.isNullOrBlank()) return null
        val m = Regex("bytes=(\\d*)-(\\d*)").find(rangeHeader) ?: return null
        val sStr = m.groupValues[1]
        val eStr = m.groupValues[2]
        val start: Long
        val end: Long
        if (sStr.isEmpty() && eStr.isNotEmpty()) {
            val suffix = eStr.toLongOrNull() ?: return null
            start = maxOf(0L, total - suffix)
            end = total - 1
        } else {
            start = sStr.toLongOrNull() ?: 0L
            end = if (eStr.isNotEmpty()) minOf(total - 1, eStr.toLongOrNull() ?: (total - 1)) else total - 1
        }
        return if (start > end || start >= total) null else (start to end)
    }

    private fun sendFileWithRange(out: OutputStream, req: HttpRequest, file: File, mime: String) {
        val total = file.length()
        val etag = "\"${total}-${file.lastModified()}\""
        val rawRange = parseRange(req.headers["range"], total)
        if (rawRange == null && req.headers["if-none-match"]?.trim() == etag) {
            val h304 = "HTTP/1.1 304 Not Modified\r\nAccess-Control-Allow-Origin: *\r\nETag: $etag\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n"
            out.write(h304.toByteArray(StandardCharsets.US_ASCII))
            out.flush()
            return
        }
        val start = rawRange?.first ?: 0L
        var end = rawRange?.second ?: (total - 1)
        if (rawRange != null && (mime.startsWith("audio/") || mime.startsWith("video/"))) {
            end = minOf(end, start + 1048575L, total - 1)
        }
        val len = maxOf(0L, end - start + 1)
        val code = if (rawRange != null) 206 else 200
        val sb = StringBuilder()
        sb.append("HTTP/1.1 $code ${statusText(code)}\r\n")
        sb.append("Access-Control-Allow-Origin: *\r\n")
        sb.append("Content-Type: $mime\r\n")
        sb.append("Accept-Ranges: bytes\r\n")
        sb.append("Content-Length: $len\r\n")
        sb.append("ETag: $etag\r\n")
        if (mime.startsWith("image/")) {
            sb.append("Cache-Control: no-cache\r\n")
        }
        if (rawRange != null) sb.append("Content-Range: bytes $start-$end/$total\r\n")
        sb.append("Connection: close\r\n\r\n")
        out.write(sb.toString().toByteArray(StandardCharsets.US_ASCII))
        RandomAccessFile(file, "r").use { raf ->
            raf.seek(start)
            val buf = ByteArray(65536)
            var rem = len
            while (rem > 0) {
                val r = raf.read(buf, 0, minOf(buf.size.toLong(), rem).toInt())
                if (r <= 0) break
                out.write(buf, 0, r)
                rem -= r
            }
        }
        out.flush()
    }

    private fun sendAsset(out: OutputStream, req: HttpRequest, assetPath: String, mime: String) {
        if (assetPath.startsWith("web/")) {
            try {
                val bytes = webAssetCache.getOrPut(assetPath) {
                    if (assetPath == "web/script.js") {
                        appContext.assets.open("web/modules.txt").bufferedReader().use { manifest ->
                            manifest.readLines().filter { it.isNotBlank() }.joinToString("\n") { module ->
                                require(module.matches(Regex("[a-z-]+[.]js")))
                                appContext.assets.open("web/$module").bufferedReader().use { it.readText() }
                            }.toByteArray(StandardCharsets.UTF_8)
                        }
                    } else appContext.assets.open(assetPath).use { it.readBytes() }
                }
                val etag = "\"web-${BuildConfig.VERSION_CODE}-${assetPath.hashCode()}-${bytes.size}\""
                if (req.headers["if-none-match"]?.trim() == etag) {
                    val h304 = "HTTP/1.1 304 Not Modified\r\nETag: $etag\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n"
                    out.write(h304.toByteArray(StandardCharsets.US_ASCII))
                    out.flush()
                    return
                }
                val header = "HTTP/1.1 200 OK\r\n" +
                    "Content-Type: $mime\r\n" +
                    "Content-Length: ${bytes.size}\r\n" +
                    "ETag: $etag\r\n" +
                    "Cache-Control: no-cache\r\n" +
                    "Connection: close\r\n\r\n"
                out.write(header.toByteArray(StandardCharsets.US_ASCII))
                out.write(bytes)
                out.flush()
                return
            } catch (_: Exception) {
                sendError(out, 404, "Soubor nenalezen")
                return
            }
        }
        // Prefer openFd for uncompressed assets (instant seeking + Range support for audio/images)
        try {
            appContext.assets.openFd(assetPath).use { afd ->
                val total = afd.length
                val range = parseRange(req.headers["range"], total)
                val start = range?.first ?: 0L
                val end = range?.second ?: (total - 1)
                val len = maxOf(0L, end - start + 1)
                val code = if (range != null) 206 else 200
                val sb = StringBuilder()
                sb.append("HTTP/1.1 $code ${statusText(code)}\r\n")
                sb.append("Content-Type: $mime\r\n")
                sb.append("Accept-Ranges: bytes\r\n")
                sb.append("Content-Length: $len\r\n")
                if (range != null) sb.append("Content-Range: bytes $start-$end/$total\r\n")
                sb.append("Connection: close\r\n\r\n")
                out.write(sb.toString().toByteArray(StandardCharsets.US_ASCII))
                afd.createInputStream().use { inp ->
                    skipFully(inp, start)
                    val buf = ByteArray(65536)
                    var rem = len
                    while (rem > 0) {
                        val r = inp.read(buf, 0, minOf(buf.size.toLong(), rem).toInt())
                        if (r <= 0) break
                        out.write(buf, 0, r)
                        rem -= r
                    }
                }
                out.flush()
                return
            }
        } catch (_: Exception) {
        }

        // Fallback for compressed assets (.html, .css, .js, .svg)
        try {
            val bytes = appContext.assets.open(assetPath).use { it.readBytes() }
            val header = "HTTP/1.1 200 OK\r\n" +
                "Content-Type: $mime\r\n" +
                "Content-Length: ${bytes.size}\r\n" +
                "Cache-Control: no-cache\r\n" +
                "Connection: close\r\n\r\n"
            out.write(header.toByteArray(StandardCharsets.US_ASCII))
            out.write(bytes)
            out.flush()
        } catch (_: Exception) {
            sendError(out, 404, "Soubor nenalezen")
        }
    }

    private fun skipFully(inp: InputStream, bytesToSkip: Long) {
        var remaining = bytesToSkip
        while (remaining > 0) {
            val skipped = inp.skip(remaining)
            if (skipped <= 0) {
                if (inp.read() == -1) break
                remaining--
            } else {
                remaining -= skipped
            }
        }
    }

    // ===================== NATIVE YOUTUBE SEARCH =====================
    // Each translation has its own clock, independent of title/BPM changes.
    private fun lyricMap(song: JSONObject): Map<String, JSONObject> {
        val versions = song.optJSONArray("lyricVersions") ?: return emptyMap()
        val out = sortedMapOf<String, JSONObject>()
        for (i in 0 until versions.length()) {
            val v = versions.optJSONObject(i) ?: continue
            val id = v.optString("id")
            if (id.isNotBlank()) out[id] = v
        }
        return out
    }

    private fun mergeLyrics(pc: JSONObject, mobile: JSONObject): Map<String, JSONObject> {
        val result = lyricMap(pc).toSortedMap()
        for ((id, v) in lyricMap(mobile)) {
            val old = result[id]
            val stamp = v.optLong("updatedAt")
            if (old == null || stamp > old.optLong("updatedAt") ||
                (stamp == old.optLong("updatedAt") && v.optBoolean("deleted"))) result[id] = v
        }
        return result
    }

    private fun lyricsDiffer(song: JSONObject, versions: Map<String, JSONObject>): Boolean {
        val current = lyricMap(song)
        return current.size != versions.size || versions.any { (id, v) ->
            val old = current[id]
            old == null || old.optLong("updatedAt") != v.optLong("updatedAt") ||
                old.optBoolean("deleted") != v.optBoolean("deleted") ||
                old.optString("label") != v.optString("label") || old.optString("text") != v.optString("text")
        }
    }

    private fun searchYoutubeNative(query: String, limit: Int): JSONObject {
        return try {
            ensureYoutubeDlInit()
            val clean = query.replace(Regex("[\"`$\\\\]"), " ").trim()
            fun searchRequest() = YoutubeDLRequest("ytsearch$limit:$clean").apply {
                addOption("--flat-playlist")
                addOption("--dump-json")
                addOption("--no-warnings")
                addOption("--socket-timeout", "15")
            }
            fun executeSearch(): String {
                val response = YoutubeDL.getInstance().execute(searchRequest())
                if (response.exitCode != 0) throw IOException("yt-dlp: ${response.err.orEmpty().takeLast(250)}")
                return response.out.orEmpty()
            }
            val rawOut = try {
                executeSearch()
            } catch (failure: Exception) {
                if (failure is InterruptedException || ytdlUpdatedThisSession) throw failure
                updateYoutubeDlOnce()
                executeSearch()
            }
            val results = JSONArray()
            for (line in rawOut.split(Regex("\\r?\\n"))) {
                val tr = line.trim()
                if (!tr.startsWith("{") || !tr.endsWith("}")) continue
                try {
                    val item = JSONObject(tr)
                    val vid = item.optString("id", "").trim()
                    if (vid.isEmpty()) continue
                    val title = item.optString("title", "Bez názvu").trim()
                    val uploader = item.optString("uploader", "").ifBlank { item.optString("channel", "") }
                        .replace(Regex("\\s*-\\s*Topic$"), "").trim()
                    val duration = item.optDouble("duration", 0.0).toInt().coerceAtLeast(0)
                    var thumb = "https://i.ytimg.com/vi/$vid/hqdefault.jpg"
                    val thumbs = item.optJSONArray("thumbnails")
                    if (thumbs != null && thumbs.length() > 0) {
                        val lastT = thumbs.optJSONObject(thumbs.length() - 1)?.optString("url", "")
                        if (!lastT.isNullOrBlank()) thumb = lastT
                    }
                    val vUrl = item.optString("url", "").let { u ->
                        if (u.startsWith("http")) u else "https://www.youtube.com/watch?v=$vid"
                    }
                    results.put(
                        JSONObject()
                            .put("id", vid)
                            .put("title", title)
                            .put("uploader", uploader)
                            .put("duration", duration)
                            .put("url", vUrl)
                            .put("thumbnail", thumb)
                    )
                } catch (_: Exception) {}
            }
            JSONObject().put("results", results)
        } catch (e: Exception) {
            JSONObject().put("error", "Vyhledávání na YouTube selhalo: ${e.message ?: "neznámá chyba"}")
        }
    }

    // ===================== PC <-> MOBILE BIDIRECTIONAL SYNC v2 =====================
    private fun recordSyncError(label: String, reason: String) {
        val clean = "${label.trim().ifBlank { "Položka" }}: ${reason.trim().ifBlank { "neznámá chyba" }}"
        synchronized(syncErrors) {
            if (syncErrors.size < 40) syncErrors.add(clean)
        }
    }

    private fun buildSyncStatusJson(): JSONObject {
        val errsArr = JSONArray()
        synchronized(syncErrors) {
            for (e in syncErrors) errsArr.put(e)
        }
        return JSONObject()
            .put("protocol", 2)
            .put("state", syncState)
            .put("phase", syncPhase)
            .put("current", syncCurrent)
            .put("total", syncTotal)
            .put("currentItem", syncCurrentItem)
            .put("downloaded", syncDownloaded)
            .put("uploaded", syncUploaded)
            .put("metaUpdated", syncMetaUpdated)
            .put("repaired", syncRepaired)
            .put("failed", syncFailed)
            .put("mergedPlaylists", syncMergedPlaylists)
            .put("error", syncError)
            .put("errors", errsArr)
            .put("summary", syncSummary)
    }

    private fun normalizePcSyncUrl(raw: String): String {
        var s = raw.trim()
        if (s.isEmpty()) return ""
        if (s.startsWith("pulse-sync://", ignoreCase = true)) {
            val rest = s.substring("pulse-sync://".length)
            val qIdx = rest.indexOf('?')
            val host = (if (qIdx >= 0) rest.substring(0, qIdx) else rest).trimEnd('/')
            val query = if (qIdx >= 0) rest.substring(qIdx + 1) else ""
            val isHttps = query.contains("proto=https", ignoreCase = true)
            s = "${if (isHttps) "https" else "http"}://$host"
        } else if (!Regex("^https?://", RegexOption.IGNORE_CASE).containsMatchIn(s)) {
            val looksLocal = Regex("^(?:\\d{1,3}\\.){3}\\d{1,3}(?:[:.\\s\\d]+)?(?:/.*)?$").matches(s) ||
                s.startsWith("localhost", ignoreCase = true)
            s = (if (looksLocal) "http://" else "https://") + s
        }
        // Auto-fix common port typos like :80:80 -> :8080 and append :8080 if bare LAN IP has no port
        s = s.replace(Regex(":(\\d{2})[:.\\s](\\d{2})(?=/|$)"), ":$1$2")
        s = s.replace(Regex("^(http://(?:\\d{1,3}\\.){3}\\d{1,3})/?$", RegexOption.IGNORE_CASE), "$1:8080")
        return s.trimEnd('/')
    }

    private fun discoverPcServersOnLan(): JSONObject {
        val prefixes = LinkedHashSet<String>()
        try {
            val ifaces = NetworkInterface.getNetworkInterfaces()
            while (ifaces != null && ifaces.hasMoreElements()) {
                val ni = ifaces.nextElement()
                if (!ni.isUp || ni.isLoopback) continue
                val addrs = ni.inetAddresses
                while (addrs.hasMoreElements()) {
                    val a = addrs.nextElement()
                    if (a is Inet4Address && !a.isLoopbackAddress && a.isSiteLocalAddress) {
                        val ip = a.hostAddress ?: continue
                        val dot = ip.lastIndexOf('.')
                        if (dot > 0) prefixes.add(ip.substring(0, dot + 1))
                    }
                }
            }
        } catch (_: Exception) {}

        if (prefixes.isEmpty()) {
            return JSONObject().put("found", JSONArray()).put("error", "Telefon není připojen k Wi-Fi síti.")
        }

        val found = java.util.Collections.synchronizedList(ArrayList<JSONObject>())
        val scanPool = Executors.newFixedThreadPool(32)
        val latch = java.util.concurrent.CountDownLatch(prefixes.size * 254)
        try {
            for (prefix in prefixes) {
                for (host in 1..254) {
                    val ip = "$prefix$host"
                    scanPool.execute {
                        try {
                            for (portCand in intArrayOf(8080, 8081)) {
                                val sock = Socket()
                                val reachable = try {
                                    sock.connect(InetSocketAddress(ip, portCand), 220)
                                    true
                                } catch (_: Exception) {
                                    false
                                } finally {
                                    try { sock.close() } catch (_: Exception) {}
                                }
                                if (!reachable) continue
                                try {
                                    val url = "http://$ip:$portCand"
                                    val (code, raw) = syncHttpRequest("$url/api/sync/v2/ping", "GET", "", null, 1500)
                                    if (code in 200..299 && raw.contains("Pulse")) {
                                        val j = JSONObject(raw)
                                        found.add(
                                            JSONObject()
                                                .put("url", url)
                                                .put("app", j.optString("app", "Pulse Desktop"))
                                                .put("songCount", j.optInt("songCount", 0))
                                        )
                                        break
                                    }
                                } catch (_: Exception) {}
                            }
                        } finally {
                            latch.countDown()
                        }
                    }
                }
            }
            latch.await(6, java.util.concurrent.TimeUnit.SECONDS)
        } finally {
            scanPool.shutdownNow()
        }
        val arr = JSONArray()
        found.forEach { arr.put(it) }
        return JSONObject().put("found", arr)
    }

    private fun normSyncKey(title: String, artist: String): String {
        fun clean(v: String): String {
            val nfd = Normalizer.normalize(v, Normalizer.Form.NFD)
            val noAccent = nfd.replace(Regex("\\p{InCombiningDiacriticalMarks}+"), "")
            return noAccent.lowercase().replace(Regex("[^\\p{L}\\p{N}]+"), "")
        }
        val nt = clean(title)
        val na = clean(artist)
        return if (nt.length >= 2) "$nt::$na" else ""
    }

    private fun encodeUrlPathSegment(seg: String): String {
        return URLEncoder.encode(seg, "UTF-8").replace("+", "%20")
    }

    private fun openSyncConnection(
        urlStr: String,
        method: String,
        pin: String,
        connectMs: Int,
        readMs: Int
    ): HttpURLConnection {
        return (URL(urlStr).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            instanceFollowRedirects = false
            connectTimeout = connectMs
            readTimeout = readMs
            useCaches = false
            setRequestProperty("X-Sync-Pin", pin)
            setRequestProperty("User-Agent", "PulseMobile/3.2")
            setRequestProperty("Accept-Encoding", "identity")
            setRequestProperty("Connection", "close")
        }
    }

    private fun syncHttpRequest(
        urlStr: String,
        method: String,
        pin: String,
        jsonBody: String? = null,
        timeoutMs: Int = 35000
    ): Pair<Int, String> {
        val attempts = if (method == "GET") 2 else 1
        var lastEx: Exception? = null
        for (attempt in 1..attempts) {
            var currentUrl = urlStr
            try {
                for (hop in 0..3) {
                    val conn = openSyncConnection(currentUrl, method, pin, 15000, timeoutMs)
                    try {
                        if (jsonBody != null) {
                            conn.doOutput = true
                            val bytes = jsonBody.toByteArray(StandardCharsets.UTF_8)
                            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                            conn.setFixedLengthStreamingMode(bytes.size)
                            conn.outputStream.use { it.write(bytes) }
                        }
                        val code = conn.responseCode
                        if (code in listOf(301, 302, 303, 307, 308)) {
                            val loc = conn.getHeaderField("Location")
                            if (!loc.isNullOrBlank()) {
                                currentUrl = URL(URL(currentUrl), loc).toString()
                                continue
                            }
                        }
                        val stream = if (code in 200..299) conn.inputStream else (conn.errorStream ?: conn.inputStream)
                        val text = stream?.bufferedReader(StandardCharsets.UTF_8)?.use { it.readText() } ?: ""
                        return code to text
                    } finally {
                        conn.disconnect()
                    }
                }
                throw IOException("Příliš mnoho přesměrování.")
            } catch (e: Exception) {
                lastEx = e
                if (attempt < attempts) {
                    try { Thread.sleep(600) } catch (_: Exception) {}
                }
            }
        }
        throw lastEx ?: IOException("Síťová chyba při komunikaci s PC.")
    }

    private fun syncDownloadFile(urlStr: String, pin: String, destFile: File, expectedSizeHint: Long = 0L): Pair<Boolean, String> {
        var lastReason = "neznámá chyba přenosu"
        for (attempt in 1..3) {
            if (syncCancelRequested) return false to "zrušeno"
            var currentUrl = urlStr
            var activeConn: HttpURLConnection? = null
            try {
                var responseCode = 0
                for (hop in 0..3) {
                    val c = openSyncConnection(currentUrl, "GET", pin, 20000, 240000)
                    activeConn = c
                    responseCode = c.responseCode
                    if (responseCode in listOf(301, 302, 303, 307, 308)) {
                        val loc = c.getHeaderField("Location")
                        c.disconnect()
                        activeConn = null
                        if (!loc.isNullOrBlank()) {
                            currentUrl = URL(URL(currentUrl), loc).toString()
                            continue
                        }
                    }
                    break
                }
                val c = activeConn
                if (c == null || responseCode !in 200..299) {
                    c?.disconnect()
                    lastReason = if (responseCode > 0) "HTTP $responseCode" else "bez odpovědi z PC"
                    if (responseCode == 404 || responseCode == 401 || responseCode == 403) return false to lastReason
                    throw IOException(lastReason)
                }
                val headerLen = c.contentLengthLong
                val expectedLen = if (headerLen > 0L) headerLen else expectedSizeHint
                destFile.parentFile?.mkdirs()
                val tmp = File(destFile.parentFile, destFile.name + ".sync.tmp")
                var written = 0L
                c.inputStream.use { inp ->
                    FileOutputStream(tmp).use { out ->
                        val buf = ByteArray(65536)
                        while (true) {
                            if (syncCancelRequested) break
                            val r = inp.read(buf)
                            if (r <= 0) break
                            out.write(buf, 0, r)
                            written += r
                        }
                    }
                }
                c.disconnect()
                activeConn = null
                val lenOk = written > 0L && (expectedLen <= 0L || written == expectedLen)
                if (!syncCancelRequested && lenOk) {
                    if (destFile.exists()) destFile.delete()
                    if (!tmp.renameTo(destFile)) {
                        tmp.copyTo(destFile, overwrite = true)
                        tmp.delete()
                    }
                    return true to ""
                } else {
                    tmp.delete()
                    if (syncCancelRequested) return false to "zrušeno"
                    lastReason = if (written <= 0L) "prázdný soubor (0 B)" else "neúplný přenos ($written / $expectedLen B)"
                }
            } catch (e: Exception) {
                lastReason = e.message ?: "chyba spojení"
                try { activeConn?.disconnect() } catch (_: Exception) {}
                if (attempt < 3 && !syncCancelRequested) {
                    try { Thread.sleep((attempt * 900).toLong()) } catch (_: Exception) {}
                }
            }
        }
        return false to lastReason
    }

    private fun syncUploadFile(urlStr: String, pin: String, srcFile: File, updatedAtMs: Long = 0L): Pair<Boolean, String> {
        if (!srcFile.exists() || !srcFile.isFile) return false to "soubor v mobilu neexistuje"
        val fileLen = srcFile.length()
        if (fileLen <= 0L) return false to "prázdný soubor (0 B)"
        var lastReason = "neznámá chyba nahrávání"
        for (attempt in 1..3) {
            if (syncCancelRequested) return false to "zrušeno"
            var currentUrl = urlStr
            var activeConn: HttpURLConnection? = null
            try {
                for (hop in 0..2) {
                    val c = openSyncConnection(currentUrl, "POST", pin, 20000, 240000).apply {
                        doOutput = true
                        setRequestProperty("Content-Type", "application/octet-stream")
                        setRequestProperty("X-Filename", URLEncoder.encode(srcFile.name, "UTF-8"))
                        if (updatedAtMs > 0L) setRequestProperty("X-Updated-At", updatedAtMs.toString())
                        setFixedLengthStreamingMode(fileLen)
                    }
                    activeConn = c
                    c.outputStream.use { out ->
                        FileInputStream(srcFile).use { inp ->
                            val buf = ByteArray(65536)
                            while (true) {
                                if (syncCancelRequested) break
                                val r = inp.read(buf)
                                if (r <= 0) break
                                out.write(buf, 0, r)
                            }
                        }
                    }
                    val code = c.responseCode
                    val respText = try {
                        val s = if (code in 200..299) c.inputStream else (c.errorStream ?: c.inputStream)
                        s?.bufferedReader(StandardCharsets.UTF_8)?.use { it.readText() } ?: ""
                    } catch (_: Exception) { "" }
                    if (code in listOf(301, 302, 307, 308)) {
                        val loc = c.getHeaderField("Location")
                        c.disconnect()
                        activeConn = null
                        if (!loc.isNullOrBlank()) {
                            currentUrl = URL(URL(currentUrl), loc).toString()
                            continue
                        }
                    }
                    c.disconnect()
                    activeConn = null
                    if (code in 200..299) return true to ""
                    val serverErr = try { JSONObject(respText).optString("error") } catch (_: Exception) { "" }
                    lastReason = serverErr.ifBlank { "HTTP $code" }
                    if (code == 401 || code == 403 || code == 404) return false to lastReason
                    break
                }
            } catch (e: Exception) {
                lastReason = e.message ?: "chyba spojení"
                try { activeConn?.disconnect() } catch (_: Exception) {}
            }
            if (attempt < 3 && !syncCancelRequested) {
                try { Thread.sleep((attempt * 900).toLong()) } catch (_: Exception) {}
            }
        }
        return false to lastReason
    }

    private fun previewPcSync(rawUrl: String, pin: String): JSONObject {
        val pcUrl = normalizePcSyncUrl(rawUrl)
        if (pcUrl.isEmpty() || !Regex("^https?://", RegexOption.IGNORE_CASE).containsMatchIn(pcUrl)) {
            return JSONObject().put("error", "Zadej platnou adresu PC (http://... nebo https://...).")
        }
        if (pin.length < 4) return JSONObject().put("error", "Zadej 6místný PIN z aplikace Pulse na PC.")
        return try {
            val (pCode, pRaw) = syncHttpRequest("$pcUrl/api/sync/v2/ping", "GET", pin, null, 15000)
            if (pCode !in 200..299) {
                val msg = try { JSONObject(pRaw).optString("error") } catch (_: Exception) { "" }
                return JSONObject().put("error", msg.ifBlank { "PC neodpovídá (HTTP $pCode). Zkontroluj, že běží nová verze Pulse na PC se zapnutým Syncem a povoleným Firewallem." })
            }
            val pingObj = JSONObject(pRaw)
            if (!pingObj.optBoolean("pinValid", false)) {
                return JSONObject().put("error", "Neplatný PIN synchronizace.")
            }

            val (mCode, mRaw) = syncHttpRequest("$pcUrl/api/sync/v2/manifest", "GET", pin, null, 90000)
            if (mCode !in 200..299) {
                val msg = try { JSONObject(mRaw).optString("error") } catch (_: Exception) { "" }
                return JSONObject().put("error", msg.ifBlank { "Nepodařilo se načíst knihovnu z PC (HTTP $mCode)." })
            }
            val pcManifest = JSONObject(mRaw)
            val pcSongs = pcManifest.optJSONArray("songs") ?: JSONArray()
            val mobSongs = synchronized(jsonLock) { readJsonArray(songsJsonFile) }

            val mobById = HashMap<String, JSONObject>()
            val mobByKey = HashMap<String, JSONObject>()
            for (i in 0 until mobSongs.length()) {
                val s = mobSongs.getJSONObject(i)
                mobById[s.optString("id")] = s
                val k = normSyncKey(s.optString("title"), s.optString("artist"))
                if (k.isNotEmpty() && !mobByKey.containsKey(k)) mobByKey[k] = s
            }

            val matchedMobIds = HashSet<String>()
            var toDownload = 0
            var matched = 0
            var metaChanges = 0
            var fileRepairs = 0
            for (i in 0 until pcSongs.length()) {
                val ps = pcSongs.getJSONObject(i)
                val pid = ps.optString("id")
                val k = normSyncKey(ps.optString("title"), ps.optString("artist"))
                val found = mobById[pid] ?: if (k.isNotEmpty()) mobByKey[k] else null
                if (found != null) {
                    matched++
                    matchedMobIds.add(found.optString("id"))

                    val pcBpm = parseBpmOrNull(ps, "bpm")
                    val mobBpm = parseBpmOrNull(found, "bpm")
                    val pcBpmTs = ps.optLong("bpmUpdatedAt", 0L)
                    val mobBpmTs = found.optLong("bpmUpdatedAt", 0L)
                    val pcMetaTs = ps.optLong("metaUpdatedAt", 0L)
                    val mobMetaTs = found.optLong("metaUpdatedAt", 0L)
                    if (pcBpm != mobBpm || pcBpmTs != mobBpmTs ||
                        ps.optBoolean("bpmVerified", false) != found.optBoolean("bpmVerified", false) ||
                        ps.optInt("bpmOffsetMs", 0) != found.optInt("bpmOffsetMs", 0) ||
                        (pcMetaTs > 0L && mobMetaTs > 0L && pcMetaTs != mobMetaTs) ||
                        lyricsDiffer(ps, lyricMap(found)) ||
                        ps.optString("lyrics", "").trim() != found.optString("lyrics", "").trim() ||
                        ps.optString("album", "").trim() != found.optString("album", "").trim() ||
                        ps.optBoolean("favorite", false) != found.optBoolean("favorite", false)
                    ) {
                        metaChanges++
                    }

                    val mAudioRel = found.optString("audioFile", "").trim()
                    val mAudioFile = if (mAudioRel.isNotEmpty() && mAudioRel != "null") File(appContext.filesDir, mAudioRel.removePrefix("/")) else null
                    val mAudioSize = if (mAudioFile != null && mAudioFile.exists()) mAudioFile.length() else 0L
                    val pcAudioSize = ps.optLong("audioSize", 0L)
                    val mCoverRel = found.optString("coverFile", "").trim()
                    val mCoverFile = if (mCoverRel.isNotEmpty() && mCoverRel != "null") File(appContext.filesDir, mCoverRel.removePrefix("/")) else null
                    val mCoverSize = if (mCoverFile != null && mCoverFile.exists()) mCoverFile.length() else 0L
                    val pcCoverSize = ps.optLong("coverSize", 0L)
                    val pcCoverTs = ps.optLong("coverUpdatedAt", 0L)
                    val mobCoverTs = found.optLong("coverUpdatedAt", 0L)
                    val mInstRel = found.optString("instrumentalFile", "").trim()
                    val mInstFile = if (mInstRel.isNotEmpty() && mInstRel != "null") File(appContext.filesDir, mInstRel.removePrefix("/")) else null
                    val mInstSize = if (mInstFile != null && mInstFile.exists()) mInstFile.length() else 0L
                    val pcInstSize = ps.optLong("instrumentalSize", 0L)
                    val pcInstTs = ps.optLong("instrumentalUpdatedAt", 0L)
                    val mobInstTs = found.optLong("instrumentalUpdatedAt", 0L)
                    val instNeedsRepair = (pcInstSize > 0L && (mInstSize <= 0L || pcInstTs != mobInstTs)) ||
                        (mInstSize > 0L && (pcInstSize <= 0L || mobInstTs != pcInstTs))
                    if ((mAudioSize <= 0L && pcAudioSize > 0L) || (pcAudioSize <= 0L && mAudioSize > 0L) ||
                        (mCoverSize <= 0L && pcCoverSize > 0L) || (pcCoverSize <= 0L && mCoverSize > 0L) ||
                        (pcCoverTs > 0L && mobCoverTs > 0L && pcCoverTs != mobCoverTs) ||
                        instNeedsRepair
                    ) {
                        fileRepairs++
                    }
                } else {
                    toDownload++
                }
            }
            var toUpload = 0
            for (i in 0 until mobSongs.length()) {
                val ms = mobSongs.getJSONObject(i)
                if (!matchedMobIds.contains(ms.optString("id"))) toUpload++
            }

            JSONObject()
                .put("ok", true)
                .put("protocol", 2)
                .put("pcApp", pingObj.optString("app", "Pulse Desktop"))
                .put("pcSongCount", pcSongs.length())
                .put("mobileSongCount", mobSongs.length())
                .put("matched", matched)
                .put("toDownload", toDownload)
                .put("toUpload", toUpload)
                .put("metaChanges", metaChanges)
                .put("fileRepairs", fileRepairs)
        } catch (e: Exception) {
            val detail = e.message ?: "zkontroluj Wi-Fi, Windows Firewall nebo tunel"
            JSONObject().put("error", "Nelze se připojit k $pcUrl ($detail). Zkontroluj zapnutý Sync na PC, povolený Windows Firewall a stejnou Wi-Fi (nebo zkus Najít PC na Wi-Fi).")
        }
    }

    private fun startPcSync(rawUrl: String, pin: String, mode: String) {
        val pcUrl = normalizePcSyncUrl(rawUrl)
        syncState = "running"
        syncPhase = "Připojuji se k PC..."
        syncCurrent = 0
        syncTotal = 0
        syncCurrentItem = "Ověřuji Sync v2 spojení a PIN..."
        syncDownloaded = 0
        syncUploaded = 0
        syncMetaUpdated = 0
        syncRepaired = 0
        syncFailed = 0
        syncMergedPlaylists = 0
        syncError = ""
        syncSummary = ""
        syncCancelRequested = false
        synchronized(syncErrors) { syncErrors.clear() }

        DownloadForegroundService.update(
            appContext, "sync", "Pulse – Sync v2 s PC",
            "Připojuji se k PC...", 0, 0, true
        )

        val pool = executor ?: return
        pool.execute {
            var mobSongsDirty = false
            var mobSongsRef: JSONArray? = null
            try {
                // 0. Verify Sync v2 ping + PIN first
                val (pCode, pRaw) = syncHttpRequest("$pcUrl/api/sync/v2/ping", "GET", pin, null, 15000)
                if (pCode !in 200..299) {
                    val err = try { JSONObject(pRaw).optString("error") } catch (_: Exception) { "" }
                    throw IOException(err.ifBlank { "PC neodpovídá (HTTP $pCode). Zkontroluj, že běží nová verze Pulse na PC se zapnutým Syncem a povoleným Firewallem." })
                }
                val pingObj = JSONObject(pRaw)
                if (!pingObj.optBoolean("pinValid", false)) {
                    throw IOException("Neplatný PIN synchronizace.")
                }

                syncCurrentItem = "Zálohuji metadata…"
                val conflicts = mutableListOf<String>()
                val backup = File(dataDir, "_backups/" + System.currentTimeMillis())
                synchronized(jsonLock) {
                    check(backup.mkdirs())
                    listOf(songsJsonFile, playlistsJsonFile, statsJsonFile, settingsJsonFile).filter { it.exists() }.forEach {
                        it.copyTo(File(backup, it.name))
                    }
                }
                if (mode != "pc_to_mobile") {
                    val snapshot = syncHttpRequest("$pcUrl/api/sync/v2/snapshot", "POST", pin, null, 30000)
                    if (snapshot.first !in 200..299) throw IOException("Záloha PC selhala. Aktualizuj také Pulse Desktop.")
                }
                syncCurrentItem = "Načítám manifest skladeb z PC..."
                val (mCode, mRaw) = syncHttpRequest("$pcUrl/api/sync/v2/manifest", "GET", pin, null, 120000)
                if (mCode !in 200..299) {
                    val err = try { JSONObject(mRaw).optString("error") } catch (_: Exception) { "" }
                    throw IOException(err.ifBlank { "Nelze načíst data z PC (HTTP $mCode)." })
                }
                val pcManifest = JSONObject(mRaw)
                val pcSongs = pcManifest.optJSONArray("songs") ?: JSONArray()
                val pcPlaylists = pcManifest.optJSONArray("playlists") ?: JSONArray()
                val pcStats = pcManifest.optJSONObject("stats") ?: JSONObject()

                val mobSongs = synchronized(jsonLock) { readJsonArray(songsJsonFile) }
                mobSongsRef = mobSongs
                val mobPlaylists = synchronized(jsonLock) { readJsonArray(playlistsJsonFile) }
                val mobStats = synchronized(jsonLock) {
                    if (statsJsonFile.exists()) {
                        try { JSONObject(statsJsonFile.readText(StandardCharsets.UTF_8).ifBlank { "{}" }) } catch (_: Exception) { JSONObject() }
                    } else JSONObject()
                }

                val mobById = HashMap<String, JSONObject>()
                val mobByKey = HashMap<String, JSONObject>()
                for (i in 0 until mobSongs.length()) {
                    val s = mobSongs.getJSONObject(i)
                    mobById[s.optString("id")] = s
                    val k = normSyncKey(s.optString("title"), s.optString("artist"))
                    if (k.isNotEmpty() && !mobByKey.containsKey(k)) mobByKey[k] = s
                }

                val pcToMobId = HashMap<String, String>()
                val mobToPcId = HashMap<String, String>()
                val pcOnly = ArrayList<JSONObject>()
                val matchedPairs = ArrayList<Pair<JSONObject, JSONObject>>()

                for (i in 0 until pcSongs.length()) {
                    val ps = pcSongs.getJSONObject(i)
                    val pid = ps.optString("id")
                    val k = normSyncKey(ps.optString("title"), ps.optString("artist"))
                    val found = mobById[pid] ?: if (k.isNotEmpty()) mobByKey[k] else null
                    if (found != null) {
                        val mid = found.optString("id")
                        pcToMobId[pid] = mid
                        mobToPcId[mid] = pid
                        matchedPairs.add(ps to found)
                    } else {
                        pcOnly.add(ps)
                    }
                }
                val mobOnly = ArrayList<JSONObject>()
                for (i in 0 until mobSongs.length()) {
                    val ms = mobSongs.getJSONObject(i)
                    if (!mobToPcId.containsKey(ms.optString("id"))) mobOnly.add(ms)
                }

                val doDownload = mode == "merge" || mode == "pc_to_mobile"
                val doUpload = mode == "merge" || mode == "mobile_to_pc"
                val totalSteps = (if (doDownload) pcOnly.size else 0) + (if (doUpload) mobOnly.size else 0) + 1
                syncTotal = maxOf(1, totalSteps)
                var step = 0

                // 1. Download missing songs from PC -> Mobile
                if (doDownload) {
                    syncPhase = "Stahuji z PC do mobilu"
                    var unsavedDownloads = 0
                    for (ps in pcOnly) {
                        if (syncCancelRequested) break
                        step++
                        syncCurrent = step
                        val title = ps.optString("title", "Bez názvu")
                        syncCurrentItem = "↓ $title"
                        DownloadForegroundService.update(
                            appContext, "sync", "Sync v2 PC → Mobil ($step/$syncTotal)",
                            title, step, syncTotal, false
                        )
                        val sid = ps.optString("id")
                        val songDir = File(dataDir, sid).apply { mkdirs() }
                        var audioUrl: Any = JSONObject.NULL
                        var coverUrl: Any = JSONObject.NULL
                        var audioFailed = false

                        val pcAudio = ps.optString("audioFile", "").trim()
                        val pcAudioSize = ps.optLong("audioSize", 0L)
                        if (pcAudio.isNotEmpty() && pcAudio != "null") {
                            val fname = pcAudio.substringAfterLast('/')
                            if (fname.isNotEmpty()) {
                                val encName = encodeUrlPathSegment(fname)
                                val (ok, reason) = syncDownloadFile("$pcUrl/api/sync/v2/file/$sid/$encName", pin, File(songDir, fname), pcAudioSize)
                                if (ok) {
                                    audioUrl = "/data/$sid/$fname"
                                } else {
                                    audioFailed = true
                                    recordSyncError("↓ $title (audio)", reason)
                                }
                            }
                        }
                        if (syncCancelRequested) break
                        if (audioFailed) {
                            syncFailed++
                            continue
                        }

                        val pcCover = ps.optString("coverFile", "").trim()
                        val pcCoverSize = ps.optLong("coverSize", 0L)
                        if (pcCover.isNotEmpty() && pcCover != "null") {
                            val fname = pcCover.substringAfterLast('/')
                            if (fname.isNotEmpty()) {
                                val encName = encodeUrlPathSegment(fname)
                                val (cOk, cReason) = syncDownloadFile("$pcUrl/api/sync/v2/file/$sid/$encName", pin, File(songDir, fname), pcCoverSize)
                                if (cOk) {
                                    coverUrl = "/data/$sid/$fname"
                                } else {
                                    recordSyncError("↓ $title (obal)", cReason)
                                }
                            }
                        }

                        var instUrl: Any = JSONObject.NULL
                        val pcInst = ps.optString("instrumentalFile", "").trim()
                        val pcInstSize = ps.optLong("instrumentalSize", 0L)
                        if (pcInst.isNotEmpty() && pcInst != "null" && pcInstSize > 0L) {
                            val fname = pcInst.substringAfterLast('/')
                            if (fname.isNotEmpty()) {
                                val encName = encodeUrlPathSegment(fname)
                                val (iOk, iReason) = syncDownloadFile("$pcUrl/api/sync/v2/file/$sid/$encName", pin, File(songDir, fname), pcInstSize)
                                if (iOk) {
                                    instUrl = "/data/$sid/$fname"
                                } else {
                                    recordSyncError("↓ $title (instrumentál)", iReason)
                                }
                            }
                        }

                        val nowMs = System.currentTimeMillis()
                        val dlBpm = parseBpmOrNull(ps, "bpm")
                        val dlMetaTs = ps.optLong("metaUpdatedAt", 0L).let { if (it > 0L) it else nowMs }
                        val dlCoverTs = if (coverUrl != JSONObject.NULL) ps.optLong("coverUpdatedAt", 0L).let { if (it > 0L) it else nowMs } else 0L
                        val dlInstTs = if (instUrl != JSONObject.NULL) ps.optLong("instrumentalUpdatedAt", 0L).let { if (it > 0L) it else nowMs } else ps.optLong("instrumentalUpdatedAt", 0L)
                        val newSong = JSONObject()
                            .put("id", sid)
                            .put("title", title)
                            .put("artist", ps.optString("artist", ""))
                            .put("album", ps.optString("album", ""))
                            .put("lyricVersions", ps.optJSONArray("lyricVersions") ?: JSONArray())
                            .put("lyrics", ps.optString("lyrics", ""))
                            .put("favorite", ps.optBoolean("favorite", false))
                            .put("bpm", if (dlBpm != null) dlBpm else JSONObject.NULL)
                            .put("bpmVerified", ps.optBoolean("bpmVerified", false))
                            .put("bpmSource", if (dlBpm != null) ps.optString("bpmSource", "manual").ifBlank { JSONObject.NULL } else JSONObject.NULL)
                            .put("bpmOffsetMs", ps.optInt("bpmOffsetMs", 0).coerceAtLeast(0))
                            .put("bpmUpdatedAt", ps.optLong("bpmUpdatedAt", 0L))
                            .put("metaUpdatedAt", dlMetaTs)
                            .put("coverUpdatedAt", dlCoverTs)
                            .put("instrumentalUpdatedAt", dlInstTs)
                            .put("audioFile", audioUrl)
                            .put("coverFile", coverUrl)
                            .put("instrumentalFile", instUrl)
                            .put("createdAt", ps.optLong("createdAt", nowMs))

                        mobSongs.put(newSong)
                        pcToMobId[sid] = sid
                        mobToPcId[sid] = sid
                        syncDownloaded++
                        mobSongsDirty = true
                        unsavedDownloads++

                        if (unsavedDownloads >= 3) {
                            synchronized(jsonLock) {
                                songsJsonFile.writeText(mobSongs.toString(), StandardCharsets.UTF_8)
                            }
                            unsavedDownloads = 0
                            mobSongsDirty = false
                        }
                    }
                    if (mobSongsDirty) {
                        synchronized(jsonLock) {
                            songsJsonFile.writeText(mobSongs.toString(), StandardCharsets.UTF_8)
                        }
                        mobSongsDirty = false
                    }
                }

                // 2. Upload missing songs from Mobile -> PC
                if (doUpload && !syncCancelRequested) {
                    syncPhase = "Nahrávám z mobilu na PC"
                    for (ms in mobOnly) {
                        if (syncCancelRequested) break
                        step++
                        syncCurrent = step
                        val title = ms.optString("title", "Bez názvu")
                        syncCurrentItem = "↑ $title"
                        DownloadForegroundService.update(
                            appContext, "sync", "Sync v2 Mobil → PC ($step/$syncTotal)",
                            title, step, syncTotal, false
                        )
                        val mid = ms.optString("id")
                        val ulBpm = parseBpmOrNull(ms, "bpm")
                        val metaPayload = JSONObject()
                            .put("id", mid)
                            .put("title", title)
                            .put("artist", ms.optString("artist", ""))
                            .put("album", ms.optString("album", ""))
                            .put("lyricVersions", ms.optJSONArray("lyricVersions") ?: JSONArray())
                            .put("lyrics", ms.optString("lyrics", ""))
                            .put("favorite", ms.optBoolean("favorite", false))
                            .put("bpm", if (ulBpm != null) ulBpm else JSONObject.NULL)
                            .put("bpmVerified", ms.optBoolean("bpmVerified", false))
                            .put("bpmSource", if (ulBpm != null) ms.optString("bpmSource", "manual").ifBlank { JSONObject.NULL } else JSONObject.NULL)
                            .put("bpmOffsetMs", ms.optInt("bpmOffsetMs", 0).coerceAtLeast(0))
                            .put("bpmUpdatedAt", ms.optLong("bpmUpdatedAt", 0L))
                            .put("metaUpdatedAt", ms.optLong("metaUpdatedAt", 0L))
                            .put("coverUpdatedAt", ms.optLong("coverUpdatedAt", 0L))
                            .put("instrumentalUpdatedAt", ms.optLong("instrumentalUpdatedAt", 0L))
                        val (uCode, uRaw) = syncHttpRequest("$pcUrl/api/sync/v2/upload-song", "POST", pin, metaPayload.toString(), 45000)
                        if (uCode in 200..299) {
                            var audioUploadOk = true
                            val mAudio = ms.optString("audioFile", "").trim()
                            if (mAudio.isNotEmpty() && mAudio != "null") {
                                val f = File(appContext.filesDir, mAudio.removePrefix("/"))
                                if (f.exists()) {
                                    val (aOk, aReason) = syncUploadFile("$pcUrl/api/sync/v2/upload-file/$mid/audio", pin, f)
                                    audioUploadOk = aOk
                                    if (!aOk) recordSyncError("↑ $title (audio)", aReason)
                                }
                            }
                            val mCover = ms.optString("coverFile", "").trim()
                            if (mCover.isNotEmpty() && mCover != "null") {
                                val f = File(appContext.filesDir, mCover.removePrefix("/"))
                                if (f.exists()) {
                                    val (cOk, cReason) = syncUploadFile("$pcUrl/api/sync/v2/upload-file/$mid/cover", pin, f)
                                    if (!cOk) recordSyncError("↑ $title (obal)", cReason)
                                }
                            }
                            val mInst = ms.optString("instrumentalFile", "").trim()
                            if (mInst.isNotEmpty() && mInst != "null") {
                                val f = File(appContext.filesDir, mInst.removePrefix("/"))
                                if (f.exists()) {
                                    val (iOk, iReason) = syncUploadFile("$pcUrl/api/sync/v2/upload-file/$mid/instrumental", pin, f, ms.optLong("instrumentalUpdatedAt", 0L))
                                    if (!iOk) recordSyncError("↑ $title (instrumentál)", iReason)
                                }
                            }
                            if (audioUploadOk) {
                                pcToMobId[mid] = mid
                                mobToPcId[mid] = mid
                                syncUploaded++
                            } else {
                                syncFailed++
                            }
                        } else {
                            val err = try { JSONObject(uRaw).optString("error") } catch (_: Exception) { "" }
                            recordSyncError("↑ $title", err.ifBlank { "HTTP $uCode" })
                            syncFailed++
                        }
                    }
                }

                if (syncCancelRequested) {
                    if (mobSongsDirty) {
                        synchronized(jsonLock) {
                            songsJsonFile.writeText(mobSongs.toString(), StandardCharsets.UTF_8)
                        }
                    }
                    syncState = "cancelled"
                    syncCurrentItem = "Zrušeno"
                    return@execute
                }

                // 3. Repair missing/0B/replaced files & conflict-safe timestamp merge (metadata + BPM)
                syncPhase = "Slučuji BPM, metadata, playlisty a statistiky"
                syncCurrent = syncTotal
                syncCurrentItem = "Porovnávám časová razítka a soubory..."
                DownloadForegroundService.update(
                    appContext, "sync", "Pulse – Slučuji metadata",
                    "BPM, obaly, playlisty a statistiky...", syncTotal, syncTotal, false
                )

                val pcSongUpdates = JSONArray()
                for ((ps, ms) in matchedPairs) {
                    if (syncCancelRequested) break
                    val pid = ps.optString("id")
                    val mid = ms.optString("id")
                    val title = ms.optString("title", ps.optString("title", "Bez názvu"))

                    val mAudioRel = ms.optString("audioFile", "").trim()
                    val mAudioFile = if (mAudioRel.isNotEmpty() && mAudioRel != "null") File(appContext.filesDir, mAudioRel.removePrefix("/")) else null
                    val mAudioSize = if (mAudioFile != null && mAudioFile.exists()) mAudioFile.length() else 0L
                    val pcAudio = ps.optString("audioFile", "").trim()
                    val pcAudioSize = ps.optLong("audioSize", 0L)

                    val mCoverRel = ms.optString("coverFile", "").trim()
                    val mCoverFile = if (mCoverRel.isNotEmpty() && mCoverRel != "null") File(appContext.filesDir, mCoverRel.removePrefix("/")) else null
                    val mCoverSize = if (mCoverFile != null && mCoverFile.exists()) mCoverFile.length() else 0L
                    val pcCover = ps.optString("coverFile", "").trim()
                    val pcCoverSize = ps.optLong("coverSize", 0L)
                    val pcCoverTs = ps.optLong("coverUpdatedAt", 0L)
                    val mobCoverTs = ms.optLong("coverUpdatedAt", 0L)

                    val mInstRel = ms.optString("instrumentalFile", "").trim()
                    val mInstFile = if (mInstRel.isNotEmpty() && mInstRel != "null") File(appContext.filesDir, mInstRel.removePrefix("/")) else null
                    val mInstSize = if (mInstFile != null && mInstFile.exists()) mInstFile.length() else 0L
                    val mobInstTs = ms.optLong("instrumentalUpdatedAt", 0L)
                    val pcInst = ps.optString("instrumentalFile", "").trim()
                    val pcInstSize = ps.optLong("instrumentalSize", 0L)
                    val pcInstTs = ps.optLong("instrumentalUpdatedAt", 0L)
                    var pushInstDeleteToPc = false

                    // Repair missing/0B audio or missing/replaced cover on Mobile from PC
                    if (doDownload) {
                        if (mAudioSize <= 0L && pcAudio.isNotEmpty() && pcAudio != "null" && pcAudioSize > 0L) {
                            val fname = pcAudio.substringAfterLast('/')
                            if (fname.isNotEmpty()) {
                                val songDir = File(dataDir, mid).apply { mkdirs() }
                                val encName = encodeUrlPathSegment(fname)
                                val (ok, reason) = syncDownloadFile("$pcUrl/api/sync/v2/file/$pid/$encName", pin, File(songDir, fname), pcAudioSize)
                                if (ok) {
                                    ms.put("audioFile", "/data/$mid/$fname")
                                    syncRepaired++
                                } else {
                                    recordSyncError("🔧 $title (audio)", reason)
                                }
                            }
                        }
                        val pcHasNewerCover = pcCover.isNotEmpty() && pcCover != "null" && pcCoverSize > 0L &&
                            (mCoverSize <= 0L || (pcCoverTs > mobCoverTs && pcCoverTs > 0L))
                        if (pcHasNewerCover) {
                            val fname = pcCover.substringAfterLast('/')
                            if (fname.isNotEmpty()) {
                                val songDir = File(dataDir, mid).apply { mkdirs() }
                                songDir.listFiles()?.filter { it.name.startsWith("cover.") && it.name != fname }?.forEach { it.delete() }
                                val encName = encodeUrlPathSegment(fname)
                                val (cOk, cReason) = syncDownloadFile("$pcUrl/api/sync/v2/file/$pid/$encName", pin, File(songDir, fname), pcCoverSize)
                                if (cOk) {
                                    val freshTs = maxOf(pcCoverTs, System.currentTimeMillis())
                                    ms.put("coverFile", "/data/$mid/$fname")
                                    ms.put("coverUpdatedAt", freshTs)
                                    ms.put("metaUpdatedAt", maxOf(ms.optLong("metaUpdatedAt", 0L), freshTs))
                                    syncRepaired++
                                } else {
                                    recordSyncError("🔧 $title (obal)", cReason)
                                }
                            }
                        }
                        val pcHasNewerInst = pcInst.isNotEmpty() && pcInst != "null" && pcInstSize > 0L &&
                            ((mInstSize <= 0L && mobInstTs <= pcInstTs) || (pcInstTs > mobInstTs && pcInstTs > 0L))
                        if (pcHasNewerInst) {
                            val fname = pcInst.substringAfterLast('/')
                            if (fname.isNotEmpty()) {
                                val songDir = File(dataDir, mid).apply { mkdirs() }
                                songDir.listFiles()?.filter { it.name.startsWith("instrumental.") && it.name != fname }?.forEach { it.delete() }
                                val encName = encodeUrlPathSegment(fname)
                                val (iOk, iReason) = syncDownloadFile("$pcUrl/api/sync/v2/file/$pid/$encName", pin, File(songDir, fname), pcInstSize)
                                if (iOk) {
                                    val freshTs = if (pcInstTs > 0L) pcInstTs else System.currentTimeMillis()
                                    ms.put("instrumentalFile", "/data/$mid/$fname")
                                    ms.put("instrumentalUpdatedAt", freshTs)
                                    ms.put("metaUpdatedAt", maxOf(ms.optLong("metaUpdatedAt", 0L), freshTs))
                                    syncRepaired++
                                } else {
                                    recordSyncError("🔧 $title (instrumentál)", iReason)
                                }
                            }
                        } else if (pcInstSize <= 0L && pcInstTs > mobInstTs && mInstSize > 0L) {
                            File(dataDir, mid).listFiles()?.filter { it.name.startsWith("instrumental.") }?.forEach { it.delete() }
                            ms.put("instrumentalFile", JSONObject.NULL)
                            ms.put("instrumentalUpdatedAt", pcInstTs)
                            ms.put("metaUpdatedAt", maxOf(ms.optLong("metaUpdatedAt", 0L), pcInstTs))
                            syncRepaired++
                        }
                    }

                    // Repair missing/0B audio or missing/replaced cover on PC from Mobile
                    if (doUpload) {
                        if (pcAudioSize <= 0L && mAudioFile != null && mAudioSize > 0L) {
                            val (ok, reason) = syncUploadFile("$pcUrl/api/sync/v2/upload-file/$pid/audio", pin, mAudioFile)
                            if (ok) syncRepaired++ else recordSyncError("🔧 $title (audio → PC)", reason)
                        }
                        val mobHasNewerCover = mCoverFile != null && mCoverSize > 0L &&
                            (pcCoverSize <= 0L || (mobCoverTs > pcCoverTs && mobCoverTs > 0L))
                        if (mobHasNewerCover && mCoverFile != null) {
                            val (cOk, cReason) = syncUploadFile("$pcUrl/api/sync/v2/upload-file/$pid/cover", pin, mCoverFile)
                            if (cOk) syncRepaired++ else recordSyncError("🔧 $title (obal → PC)", cReason)
                        }
                        val mobHasNewerInst = mInstFile != null && mInstSize > 0L &&
                            ((pcInstSize <= 0L && pcInstTs <= mobInstTs) || (mobInstTs > pcInstTs && mobInstTs > 0L))
                        if (mobHasNewerInst && mInstFile != null) {
                            val (iOk, iReason) = syncUploadFile("$pcUrl/api/sync/v2/upload-file/$pid/instrumental", pin, mInstFile, mobInstTs)
                            if (iOk) syncRepaired++ else recordSyncError("🔧 $title (instrumentál → PC)", iReason)
                        } else if (mInstSize <= 0L && mobInstTs > pcInstTs && pcInstSize > 0L) {
                            pushInstDeleteToPc = true
                        }
                    }

                    val mergedLyrics = mergeLyrics(ps, ms)
                    // Text metadata conflict resolution by metaUpdatedAt (fallback: synced lyrics / longer lyrics)
                    val pcMetaTs = ps.optLong("metaUpdatedAt", 0L)
                    val mobMetaTs = ms.optLong("metaUpdatedAt", 0L)
                    val pcTitle = ps.optString("title", "").trim()
                    val mobTitle = ms.optString("title", "").trim()
                    val pcArtist = ps.optString("artist", "").trim()
                    val mobArtist = ms.optString("artist", "").trim()
                    val pcAlbum = ps.optString("album", "").trim()
                    val mobAlbum = ms.optString("album", "").trim()
                    val pcLrc = ps.optString("lyrics", "").trim()
                    val mobLrc = ms.optString("lyrics", "").trim()
                    val pcFav = ps.optBoolean("favorite", false)
                    val mobFav = ms.optBoolean("favorite", false)

                    val metaWinPc = when {
                        pcMetaTs > mobMetaTs -> true
                        mobMetaTs > pcMetaTs -> false
                        mode == "pc_to_mobile" -> true
                        mode == "mobile_to_pc" -> false
                        else -> (pcLrc.contains(Regex("\\[\\d{1,2}:\\d{2}")) && !mobLrc.contains(Regex("\\[\\d{1,2}:\\d{2}")))
                    }
                    val bestTitle = if (metaWinPc) pcTitle.ifBlank { mobTitle } else mobTitle.ifBlank { pcTitle }
                    val bestArtist = if (metaWinPc) pcArtist.ifBlank { mobArtist } else mobArtist.ifBlank { pcArtist }
                    val bestAlbum = if (metaWinPc) pcAlbum.ifBlank { mobAlbum } else mobAlbum.ifBlank { pcAlbum }
                    val bestLrc = when {
                        pcMetaTs > mobMetaTs && pcLrc.isNotEmpty() -> pcLrc
                        mobMetaTs > pcMetaTs && mobLrc.isNotEmpty() -> mobLrc
                        pcLrc.contains(Regex("\\[\\d{1,2}:\\d{2}")) && !mobLrc.contains(Regex("\\[\\d{1,2}:\\d{2}")) -> pcLrc
                        mobLrc.contains(Regex("\\[\\d{1,2}:\\d{2}")) && !pcLrc.contains(Regex("\\[\\d{1,2}:\\d{2}")) -> mobLrc
                        mobLrc.length > pcLrc.length -> mobLrc
                        else -> pcLrc
                    }
                    val bestFav = if (pcMetaTs != mobMetaTs) {
                        if (metaWinPc) pcFav else mobFav
                    } else {
                        pcFav || mobFav
                    }
                    val bestMetaTs = maxOf(pcMetaTs, mobMetaTs)

                    // BPM conflict resolution strictly by bpmUpdatedAt (preserving intentional null reset!)
                    val pcBpm = parseBpmOrNull(ps, "bpm")
                    val mobBpm = parseBpmOrNull(ms, "bpm")
                    val pcBpmTs = ps.optLong("bpmUpdatedAt", 0L)
                    val mobBpmTs = ms.optLong("bpmUpdatedAt", 0L)
                    val winFromPc = when {
                        pcBpmTs > mobBpmTs -> true
                        mobBpmTs > pcBpmTs -> false
                        mode == "mobile_to_pc" -> (mobBpm == null && pcBpm != null)
                        else -> (pcBpm != null || mobBpm == null)
                    }
                    if (pcMetaTs == mobMetaTs && (pcTitle != mobTitle || pcArtist != mobArtist || pcAlbum != mobAlbum || pcLrc != mobLrc)) {
                        conflicts.add("$bestTitle (metadata)")
                    }
                    if (pcBpmTs == mobBpmTs && pcBpm != mobBpm) conflicts.add("$bestTitle (BPM)")
                    val bestBpm = if (winFromPc) pcBpm else mobBpm
                    val bestVerified = if (winFromPc) ps.optBoolean("bpmVerified", false) else ms.optBoolean("bpmVerified", false)
                    val bestSource = if (bestBpm != null) {
                        val s = if (winFromPc) ps.optString("bpmSource", "") else ms.optString("bpmSource", "")
                        if (s.isNotBlank() && s != "null") s else "manual"
                    } else null
                    val bestOffsetMs = if (winFromPc) ps.optInt("bpmOffsetMs", 0).coerceAtLeast(0) else ms.optInt("bpmOffsetMs", 0).coerceAtLeast(0)
                    val bestBpmTs = maxOf(pcBpmTs, mobBpmTs)

                    var pairMetaChanged = false
                    if (doDownload) {
                        if (bestBpm != mobBpm || bestBpmTs > mobBpmTs || bestVerified != ms.optBoolean("bpmVerified", false) || bestOffsetMs != ms.optInt("bpmOffsetMs", 0)) {
                            putBpmValue(ms, bestBpm)
                            ms.put("bpmVerified", bestVerified)
                            ms.put("bpmSource", bestSource ?: JSONObject.NULL)
                            ms.put("bpmOffsetMs", bestOffsetMs)
                            ms.put("bpmUpdatedAt", bestBpmTs)
                            pairMetaChanged = true
                        }
                        if (bestTitle.isNotEmpty() && bestTitle != mobTitle) { ms.put("title", bestTitle); pairMetaChanged = true }
                        if (bestArtist != mobArtist && (metaWinPc || mobArtist.isEmpty())) { ms.put("artist", bestArtist); pairMetaChanged = true }
                        if (bestAlbum != mobAlbum && (metaWinPc || mobAlbum.isEmpty())) { ms.put("album", bestAlbum); pairMetaChanged = true }
                        if (lyricsDiffer(ms, mergedLyrics)) {
                            ms.put("lyricVersions", JSONArray(mergedLyrics.values.toList()))
                            pairMetaChanged = true
                        }
                        if (bestLrc != mobLrc && bestLrc.isNotEmpty()) { ms.put("lyrics", bestLrc); pairMetaChanged = true }
                        if (bestFav != mobFav) { ms.put("favorite", bestFav); pairMetaChanged = true }
                        if (bestMetaTs > mobMetaTs) ms.put("metaUpdatedAt", bestMetaTs)
                    }

                    if (doUpload) {
                        val upd = JSONObject().put("id", pid)
                        var hasDelta = false
                        if (bestBpm != pcBpm || bestBpmTs > pcBpmTs || bestVerified != ps.optBoolean("bpmVerified", false) || bestOffsetMs != ps.optInt("bpmOffsetMs", 0)) {
                            putBpmValue(upd, bestBpm)
                            upd.put("bpmVerified", bestVerified)
                            upd.put("bpmSource", bestSource ?: JSONObject.NULL)
                            upd.put("bpmOffsetMs", bestOffsetMs)
                            upd.put("bpmUpdatedAt", bestBpmTs)
                            hasDelta = true
                        }
                        if (bestTitle.isNotEmpty() && bestTitle != pcTitle) { upd.put("title", bestTitle); hasDelta = true }
                        if (bestArtist != pcArtist && (!metaWinPc || pcArtist.isEmpty())) { upd.put("artist", bestArtist); hasDelta = true }
                        if (bestAlbum != pcAlbum && (!metaWinPc || pcAlbum.isEmpty())) { upd.put("album", bestAlbum); hasDelta = true }
                        if (lyricsDiffer(ps, mergedLyrics)) {
                            upd.put("lyricVersions", JSONArray(mergedLyrics.values.toList()))
                            hasDelta = true
                        }
                        if (bestLrc != pcLrc && bestLrc.isNotEmpty()) { upd.put("lyrics", bestLrc); hasDelta = true }
                        if (bestFav != pcFav) { upd.put("favorite", bestFav); hasDelta = true }
                        if (pushInstDeleteToPc) {
                            upd.put("instrumentalDeleted", true)
                            upd.put("instrumentalFile", JSONObject.NULL)
                            upd.put("instrumentalUpdatedAt", mobInstTs)
                            syncRepaired++
                            hasDelta = true
                        }
                        if (hasDelta) {
                            upd.put("metaUpdatedAt", bestMetaTs)
                            pcSongUpdates.put(upd)
                            pairMetaChanged = true
                        }
                    }
                    if (pairMetaChanged) syncMetaUpdated++
                }

                // Merge playlists (union by id or normalized name)
                val mergedMobPlaylists = JSONArray()
                val mergedPcPlaylists = JSONArray()
                val usedPcPl = HashSet<Int>()

                fun buildMergedPlaylist(mobPl: JSONObject?, pcPl: JSONObject?, forPc: Boolean): JSONObject {
                    val base = if (forPc) (pcPl ?: mobPl!!) else (mobPl ?: pcPl!!)
                    val id = base.optString("id")
                    val name = base.optString("name", "Playlist")
                    val isSmart = (mobPl?.optBoolean("smart", false) == true) || (pcPl?.optBoolean("smart", false) == true)
                    val rules = if (forPc) (pcPl?.optJSONObject("rules") ?: mobPl?.optJSONObject("rules")) else (mobPl?.optJSONObject("rules") ?: pcPl?.optJSONObject("rules"))
                    val idsOut = JSONArray()
                    val seenIds = HashSet<String>()
                    if (!isSmart) {
                        mobPl?.optJSONArray("songIds")?.let { arr ->
                            for (k in 0 until arr.length()) {
                                val mid = arr.optString(k)
                                val mapped = if (forPc) (mobToPcId[mid] ?: mid) else mid
                                if (mapped.isNotEmpty() && seenIds.add(mapped)) idsOut.put(mapped)
                            }
                        }
                        pcPl?.optJSONArray("songIds")?.let { arr ->
                            for (k in 0 until arr.length()) {
                                val pid = arr.optString(k)
                                val mapped = if (forPc) pid else (pcToMobId[pid] ?: pid)
                                if (mapped.isNotEmpty() && seenIds.add(mapped)) idsOut.put(mapped)
                            }
                        }
                    }
                    return JSONObject()
                        .put("id", id)
                        .put("name", name)
                        .put("songIds", idsOut)
                        .put("smart", isSmart)
                        .put("rules", rules ?: JSONObject.NULL)
                        .put("createdAt", base.opt("createdAt") ?: System.currentTimeMillis())
                }

                for (i in 0 until mobPlaylists.length()) {
                    val mp = mobPlaylists.getJSONObject(i)
                    val mName = mp.optString("name", "").trim().lowercase()
                    var matchIdx = -1
                    for (j in 0 until pcPlaylists.length()) {
                        if (usedPcPl.contains(j)) continue
                        val pp = pcPlaylists.getJSONObject(j)
                        if (pp.optString("id") == mp.optString("id") || pp.optString("name", "").trim().lowercase() == mName) {
                            matchIdx = j; break
                        }
                    }
                    val pp = if (matchIdx >= 0) { usedPcPl.add(matchIdx); pcPlaylists.getJSONObject(matchIdx) } else null
                    mergedMobPlaylists.put(buildMergedPlaylist(mp, pp, false))
                    mergedPcPlaylists.put(buildMergedPlaylist(mp, pp, true))
                }
                for (j in 0 until pcPlaylists.length()) {
                    if (usedPcPl.contains(j)) continue
                    val pp = pcPlaylists.getJSONObject(j)
                    mergedMobPlaylists.put(buildMergedPlaylist(null, pp, false))
                    mergedPcPlaylists.put(buildMergedPlaylist(null, pp, true))
                }
                syncMergedPlaylists = mergedMobPlaylists.length()

                // Merge Stats idempotently (per-device buckets + max floor + daily/hourly meta)
                val mergedMobStats = JSONObject()
                val mergedPcStats = JSONObject()

                fun mergeSongStatEntry(a: JSONObject?, b: JSONObject?): JSONObject {
                    val out = JSONObject()
                    val byDev = JSONObject()
                    val aDev = a?.optJSONObject("byDevice")
                    val bDev = b?.optJSONObject("byDevice")
                    val devs = HashSet<String>()
                    aDev?.keys()?.forEach { devs.add(it) }
                    bDev?.keys()?.forEach { devs.add(it) }
                    var sumPlays = 0
                    var sumSec = 0
                    for (d in devs) {
                        val da = aDev?.optJSONObject(d)
                        val db = bDev?.optJSONObject(d)
                        val dp = maxOf(da?.optInt("playCount", 0) ?: 0, db?.optInt("playCount", 0) ?: 0)
                        val ds = maxOf(da?.optInt("totalSeconds", 0) ?: 0, db?.optInt("totalSeconds", 0) ?: 0)
                        byDev.put(d, JSONObject().put("playCount", dp).put("totalSeconds", ds))
                        sumPlays += dp; sumSec += ds
                    }
                    val pcP = a?.optInt("playCount", 0) ?: 0
                    val mbP = b?.optInt("playCount", 0) ?: 0
                    val pcS = a?.optInt("totalSeconds", 0) ?: 0
                    val mbS = b?.optInt("totalSeconds", 0) ?: 0
                    val lastAt = maxOf(a?.optLong("lastPlayedAt", 0L) ?: 0L, b?.optLong("lastPlayedAt", 0L) ?: 0L)
                    out.put("playCount", maxOf(sumPlays, maxOf(pcP, mbP)))
                    out.put("totalSeconds", maxOf(sumSec, maxOf(pcS, mbS)))
                    out.put("lastPlayedAt", lastAt)
                    if (devs.isNotEmpty()) out.put("byDevice", byDev)
                    return out
                }

                val handledMobStatIds = HashSet<String>()
                val pcKeys = pcStats.keys()
                while (pcKeys.hasNext()) {
                    val k = pcKeys.next()
                    if (k.startsWith("_")) continue
                    val pObj = pcStats.optJSONObject(k) ?: continue
                    val mid = pcToMobId[k] ?: k
                    val mObj = mobStats.optJSONObject(mid)
                    handledMobStatIds.add(mid)
                    val merged = mergeSongStatEntry(pObj, mObj)
                    mergedPcStats.put(k, merged)
                    mergedMobStats.put(mid, merged)
                }
                val mobKeys = mobStats.keys()
                while (mobKeys.hasNext()) {
                    val k = mobKeys.next()
                    if (k.startsWith("_") || handledMobStatIds.contains(k)) continue
                    val mObj = mobStats.optJSONObject(k) ?: continue
                    val pid = mobToPcId[k] ?: k
                    val merged = mergeSongStatEntry(null, mObj)
                    mergedMobStats.put(k, merged)
                    mergedPcStats.put(pid, merged)
                }

                // Merge _meta (daily & hourly)
                val mergedMeta = JSONObject()
                val pcMeta = pcStats.optJSONObject("_meta")
                val mobMeta = mobStats.optJSONObject("_meta")
                val dailyOut = JSONObject()
                val dayKeys = HashSet<String>()
                pcMeta?.optJSONObject("daily")?.keys()?.forEach { dayKeys.add(it) }
                mobMeta?.optJSONObject("daily")?.keys()?.forEach { dayKeys.add(it) }
                for (dk in dayKeys) {
                    val da = pcMeta?.optJSONObject("daily")?.optJSONObject(dk)
                    val db = mobMeta?.optJSONObject("daily")?.optJSONObject(dk)
                    dailyOut.put(
                        dk, JSONObject()
                            .put("seconds", maxOf(da?.optInt("seconds", 0) ?: 0, db?.optInt("seconds", 0) ?: 0))
                            .put("plays", maxOf(da?.optInt("plays", 0) ?: 0, db?.optInt("plays", 0) ?: 0))
                    )
                }
                val hourlyOut = JSONArray()
                val ha = pcMeta?.optJSONArray("hourly")
                val hb = mobMeta?.optJSONArray("hourly")
                for (h in 0 until 24) {
                    hourlyOut.put(maxOf(ha?.optInt(h, 0) ?: 0, hb?.optInt(h, 0) ?: 0))
                }
                mergedMeta.put("daily", dailyOut).put("hourly", hourlyOut)
                mergedMobStats.put("_meta", mergedMeta)
                mergedPcStats.put("_meta", mergedMeta)

                // Save locally on Mobile ONLY when downloading or merging
                if (doDownload) {
                    synchronized(jsonLock) {
                        songsJsonFile.writeText(mobSongs.toString(), StandardCharsets.UTF_8)
                        playlistsJsonFile.writeText(mergedMobPlaylists.toString(), StandardCharsets.UTF_8)
                        statsJsonFile.writeText(mergedMobStats.toString(), StandardCharsets.UTF_8)
                        jsonTextCache.clear()
                    }
                    mobSongsDirty = false
                }

                val summaryParts = ArrayList<String>()
                if (doDownload) summaryParts.add("staženo: $syncDownloaded")
                if (doUpload) summaryParts.add("nahráno: $syncUploaded")
                if (syncMetaUpdated > 0) summaryParts.add("upraveno metadat: $syncMetaUpdated")
                if (syncRepaired > 0) summaryParts.add("opraveno souborů: $syncRepaired")
                summaryParts.add("playlistů: $syncMergedPlaylists")
                if (syncFailed > 0) summaryParts.add("selhalo: $syncFailed")
                if (conflicts.isNotEmpty()) summaryParts.add("rozdíly se stejným časem (" + conflicts.size + ") · " + conflicts.take(4).joinToString())
                val summaryStr = summaryParts.joinToString(", ").replaceFirstChar { it.uppercase() }

                // Push merged deltas back to PC via Sync v2 commit-meta (never overwrite PC in pc_to_mobile mode!)
                if (doUpload) {
                    val pushPayload = JSONObject()
                        .put("songUpdates", pcSongUpdates)
                        .put("playlists", mergedPcPlaylists)
                        .put("stats", mergedPcStats)
                        .put("summary", summaryStr)
                    val (mmCode, mmRaw) = syncHttpRequest("$pcUrl/api/sync/v2/commit-meta", "POST", pin, pushPayload.toString(), 90000)
                    if (mmCode !in 200..299) {
                        val err = try { JSONObject(mmRaw).optString("error") } catch (_: Exception) { "" }
                        throw IOException(err.ifBlank { "Nepodařilo se uložit playlisty a statistiky na PC (HTTP $mmCode)." })
                    }
                }

                syncSummary = summaryStr
                syncCurrentItem = "Hotovo"
                syncState = "done"
            } catch (e: Exception) {
                val saveRef = mobSongsRef
                if (mobSongsDirty && saveRef != null) {
                    try {
                        synchronized(jsonLock) {
                            songsJsonFile.writeText(saveRef.toString(), StandardCharsets.UTF_8)
                        }
                    } catch (_: Exception) {}
                }
                if (syncCancelRequested) {
                    syncState = "cancelled"
                    syncCurrentItem = "Zrušeno"
                } else {
                    syncError = e.message ?: "Synchronizace selhala."
                    syncState = "error"
                }
            } finally {
                if (plImportState != "running" && autoTagState != "running") {
                    DownloadForegroundService.stop(appContext)
                }
            }
        }
    }

    // ===================== PURE NATIVE 3-BAND MULTI-WINDOW BPM DETECTOR =====================
    private fun buildAutoTagStatusJson(): JSONObject = JSONObject()
        .put("state", autoTagState)
        .put("mode", autoTagMode)
        .put("current", autoTagCurrent)
        .put("total", autoTagTotal)
        .put("remaining", maxOf(0, autoTagTotal - autoTagCurrent))
        .put("currentTitle", autoTagCurrentTitle)
        .put("updated", autoTagUpdated)
        .put("skipped", autoTagSkipped)
        .put("failed", autoTagFailed)
        .put("error", autoTagError)
        .put("cancelRequested", autoTagCancelRequested)
        .put("pauseRequested", autoTagPauseRequested)

    private class BiquadLP(sampleRate: Double, cutoffHz: Double) {
        private val b0: Double
        private val b1: Double
        private val b2: Double
        private val a1: Double
        private val a2: Double
        private var x1 = 0.0
        private var x2 = 0.0
        private var y1 = 0.0
        private var y2 = 0.0

        init {
            val fc = cutoffHz.coerceIn(20.0, sampleRate * 0.45)
            val w0 = 2.0 * Math.PI * fc / sampleRate
            val cosW0 = Math.cos(w0)
            val sinW0 = Math.sin(w0)
            val alpha = sinW0 / (2.0 * 0.70710678)
            val a0 = 1.0 + alpha
            b0 = ((1.0 - cosW0) * 0.5) / a0
            b1 = (1.0 - cosW0) / a0
            b2 = ((1.0 - cosW0) * 0.5) / a0
            a1 = (-2.0 * cosW0) / a0
            a2 = (1.0 - alpha) / a0
        }

        fun process(x: Double): Double {
            val y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
            x2 = x1; x1 = x
            y2 = y1; y1 = y
            return y
        }
    }

    private data class BpmWindowData(
        val startSec: Double,
        val fps: Double,
        val onset: DoubleArray,
        val kickOnset: DoubleArray,
        val peakAcf: Double,
        val acf: DoubleArray
    )

    private data class BpmDetectResult(val bpm: Int?, val offsetMs: Int, val confidence: Double)

    private fun decodeAndAnalyzeWindow(
        extractor: MediaExtractor,
        codec: MediaCodec,
        seekUs: Long,
        targetFrames: Int,
        initialSampleRate: Int,
        initialChannels: Int
    ): BpmWindowData? {
        var sampleRate = maxOf(8000, initialSampleRate)
        var channels = maxOf(1, initialChannels)
        var hopSize = maxOf(256, Math.round(sampleRate * 0.01161).toInt())

        if (seekUs > 0L) {
            extractor.seekTo(seekUs, MediaExtractor.SEEK_TO_CLOSEST_SYNC)
        } else {
            extractor.seekTo(0L, MediaExtractor.SEEK_TO_CLOSEST_SYNC)
        }
        try { codec.flush() } catch (_: Exception) {}

        var lp180 = BiquadLP(sampleRate.toDouble(), 180.0)
        var lp2000 = BiquadLP(sampleRate.toDouble(), 2000.0)

        val eLow = DoubleArray(targetFrames)
        val eMid = DoubleArray(targetFrames)
        val eHigh = DoubleArray(targetFrames)
        var frameCount = 0
        var hopAccLow = 0.0
        var hopAccMid = 0.0
        var hopAccHigh = 0.0
        var hopSamples = 0
        var firstPtsUs = -1L

        val info = MediaCodec.BufferInfo()
        var inputDone = false
        var outputDone = false
        var loops = 0

        while (!outputDone && frameCount < targetFrames && loops < 9000) {
            loops++
            if (!inputDone) {
                val inIdx = codec.dequeueInputBuffer(5000)
                if (inIdx >= 0) {
                    val buf = codec.getInputBuffer(inIdx)
                    val sz = if (buf != null) extractor.readSampleData(buf, 0) else -1
                    if (sz < 0) {
                        codec.queueInputBuffer(inIdx, 0, 0, 0L, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                        inputDone = true
                    } else {
                        val st = extractor.sampleTime.coerceAtLeast(0L)
                        codec.queueInputBuffer(inIdx, 0, sz, st, 0)
                        extractor.advance()
                    }
                }
            }
            val outIdx = codec.dequeueOutputBuffer(info, 5000)
            if (outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                val of = codec.outputFormat
                if (of.containsKey(MediaFormat.KEY_SAMPLE_RATE)) {
                    val newSr = of.getInteger(MediaFormat.KEY_SAMPLE_RATE)
                    if (newSr > 0 && newSr != sampleRate) {
                        sampleRate = newSr
                        hopSize = maxOf(256, Math.round(sampleRate * 0.01161).toInt())
                        lp180 = BiquadLP(sampleRate.toDouble(), 180.0)
                        lp2000 = BiquadLP(sampleRate.toDouble(), 2000.0)
                    }
                }
                if (of.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) {
                    channels = maxOf(1, of.getInteger(MediaFormat.KEY_CHANNEL_COUNT))
                }
            } else if (outIdx >= 0) {
                if (firstPtsUs < 0L && info.size > 0) {
                    firstPtsUs = if (info.presentationTimeUs >= 0L) info.presentationTimeUs
                    else extractor.sampleTime.coerceAtLeast(0L)
                }
                val buf = codec.getOutputBuffer(outIdx)
                if (buf != null && info.size > 0) {
                    buf.position(info.offset)
                    buf.limit(info.offset + info.size)
                    val sb = buf.order(java.nio.ByteOrder.LITTLE_ENDIAN).asShortBuffer()
                    val ch = maxOf(1, channels)
                    val totalShorts = sb.remaining()
                    var idx = 0
                    while (idx + ch <= totalShorts && frameCount < targetFrames) {
                        var mono = 0
                        for (c in 0 until ch) mono += sb.get(idx + c).toInt()
                        val x = (mono / ch) / 32768.0
                        idx += ch
                        val low = lp180.process(x)
                        val midLow = lp2000.process(x)
                        val mid = midLow - low
                        val high = x - midLow
                        hopAccLow += low * low
                        hopAccMid += mid * mid
                        hopAccHigh += high * high
                        hopSamples++
                        if (hopSamples >= hopSize) {
                            eLow[frameCount] = Math.sqrt(hopAccLow / hopSamples)
                            eMid[frameCount] = Math.sqrt(hopAccMid / hopSamples)
                            eHigh[frameCount] = Math.sqrt(hopAccHigh / hopSamples)
                            frameCount++
                            hopAccLow = 0.0; hopAccMid = 0.0; hopAccHigh = 0.0
                            hopSamples = 0
                        }
                    }
                }
                codec.releaseOutputBuffer(outIdx, false)
                if ((info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) outputDone = true
            }
        }

        if (frameCount < 180) return null
        val fps = sampleRate.toDouble() / hopSize
        val startSec = if (firstPtsUs > 0L) firstPtsUs / 1_000_000.0 else 0.0

        val rawFlux = DoubleArray(frameCount)
        val rawKick = DoubleArray(frameCount)
        for (f in 1 until frameCount) {
            val dLow = maxOf(0.0, Math.log(1.0 + 25.0 * eLow[f]) - Math.log(1.0 + 25.0 * eLow[f - 1]))
            val dMid = maxOf(0.0, Math.log(1.0 + 25.0 * eMid[f]) - Math.log(1.0 + 25.0 * eMid[f - 1]))
            val dHigh = maxOf(0.0, Math.log(1.0 + 25.0 * eHigh[f]) - Math.log(1.0 + 25.0 * eHigh[f - 1]))
            rawKick[f] = dLow
            rawFlux[f] = 0.50 * dLow + 0.35 * dMid + 0.15 * dHigh
        }

        val onset = DoubleArray(frameCount)
        val kickOnset = DoubleArray(frameCount)
        val halfWin = 7
        var mean = 0.0
        for (f in 0 until frameCount) {
            val lo = maxOf(0, f - halfWin)
            val hi = minOf(frameCount - 1, f + halfWin)
            var sum = 0.0; var ksum = 0.0
            val cnt = hi - lo + 1
            for (k in lo..hi) { sum += rawFlux[k]; ksum += rawKick[k] }
            val v = rawFlux[f] - (sum / cnt)
            val kv = rawKick[f] - (ksum / cnt)
            onset[f] = if (v > 0.0) v else 0.0
            kickOnset[f] = if (kv > 0.0) kv else 0.0
            mean += onset[f]
        }
        mean /= frameCount
        val centered = DoubleArray(frameCount)
        var varSum = 0.0
        for (f in 0 until frameCount) {
            val d = onset[f] - mean
            centered[f] = d
            varSum += d * d
        }
        val variance = varSum / frameCount
        if (variance < 1e-9) return null

        val minLag = Math.floor(fps * 60.0 / 200.0).toInt().coerceAtLeast(1)
        val maxSearchLag = minOf(frameCount / 2 - 1, Math.ceil(fps * 60.0 / 55.0).toInt() * 4)
        val maxBaseLag = minOf(maxSearchLag, Math.ceil(fps * 60.0 / 60.0).toInt())
        val acf = DoubleArray(maxSearchLag + 1)
        var peakAcf = 0.0
        for (lag in minLag..maxSearchLag) {
            val cnt = frameCount - lag
            if (cnt <= 16) break
            var corr = 0.0
            for (f in 0 until cnt) corr += centered[f] * centered[f + lag]
            val norm = (corr / cnt) / variance
            acf[lag] = norm
            if (lag <= maxBaseLag && norm > peakAcf) peakAcf = norm
        }

        return BpmWindowData(startSec, fps, onset, kickOnset, maxOf(0.0, peakAcf), acf)
    }

    private fun analyzeAudioBpm(audioFile: File): BpmDetectResult {
        if (!audioFile.exists() || !audioFile.isFile) return BpmDetectResult(null, 0, 0.0)
        val extractor = MediaExtractor()
        var codec: MediaCodec? = null
        try {
            extractor.setDataSource(audioFile.absolutePath)
            var trackIdx = -1
            var format: MediaFormat? = null
            for (i in 0 until extractor.trackCount) {
                val f = extractor.getTrackFormat(i)
                val mime = f.getString(MediaFormat.KEY_MIME) ?: ""
                if (mime.startsWith("audio/")) { trackIdx = i; format = f; break }
            }
            if (trackIdx < 0 || format == null) return BpmDetectResult(null, 0, 0.0)
            extractor.selectTrack(trackIdx)
            val mime = format.getString(MediaFormat.KEY_MIME) ?: return BpmDetectResult(null, 0, 0.0)
            val sampleRate = if (format.containsKey(MediaFormat.KEY_SAMPLE_RATE)) format.getInteger(MediaFormat.KEY_SAMPLE_RATE) else 44100
            val channels = if (format.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) format.getInteger(MediaFormat.KEY_CHANNEL_COUNT) else 2
            val durationUs = if (format.containsKey(MediaFormat.KEY_DURATION)) format.getLong(MediaFormat.KEY_DURATION) else 0L

            codec = MediaCodec.createDecoderByType(mime)
            codec.configure(format, null, null, 0)
            codec.start()

            val targetFrames = 2240 // ~26 sec at ~86 fps
            val winHalfUs = 13_000_000L
            val seekTargets = if (durationUs <= 45_000_000L) {
                listOf(0L)
            } else {
                listOf(
                    ((durationUs * 0.20).toLong() - winHalfUs).coerceAtLeast(0L),
                    ((durationUs * 0.48).toLong() - winHalfUs).coerceAtLeast(0L),
                    ((durationUs * 0.72).toLong() - winHalfUs).coerceAtLeast(0L)
                )
            }

            val windows = ArrayList<BpmWindowData>()
            for (tUs in seekTargets) {
                val wd = decodeAndAnalyzeWindow(extractor, codec, tUs, targetFrames, sampleRate, channels)
                if (wd != null) windows.add(wd)
            }
            if (windows.isEmpty()) return BpmDetectResult(null, 0, 0.0)

            val refFps = windows[0].fps
            val minLag = Math.floor(refFps * 60.0 / 200.0).toInt().coerceAtLeast(1)
            val maxLag = Math.ceil(refFps * 60.0 / 60.0).toInt()
            val totalComb = DoubleArray(maxLag + 2)
            var totalWeight = 0.0
            var maxWindowPeak = 0.0
            val hWeights = doubleArrayOf(0.50, 0.28, 0.14, 0.08)

            for (wd in windows) {
                val w = maxOf(0.05, wd.peakAcf)
                if (wd.peakAcf > maxWindowPeak) maxWindowPeak = wd.peakAcf
                totalWeight += w
                for (lag in minLag..maxLag) {
                    var sum = 0.0
                    var wSum = 0.0
                    for (h in 1..4) {
                        val hl = lag * h
                        if (hl < wd.acf.size) {
                            sum += hWeights[h - 1] * maxOf(0.0, wd.acf[hl])
                            wSum += hWeights[h - 1]
                        }
                    }
                    if (wSum > 0.0) totalComb[lag] += w * (sum / wSum)
                }
            }
            if (totalWeight <= 0.0) return BpmDetectResult(null, 0, 0.0)
            for (lag in minLag..maxLag) totalComb[lag] /= totalWeight

            var bestLag = minLag
            var bestScore = -1.0
            for (lag in minLag..maxLag) {
                val candBpm = 60.0 * refFps / lag
                val logDist = Math.log(candBpm / 120.0)
                val prior = Math.exp(-0.5 * (logDist / 0.45) * (logDist / 0.45))
                val score = totalComb[lag] * prior
                if (score > bestScore) { bestScore = score; bestLag = lag }
            }

            var baseComb = totalComb[bestLag]
            if (bestLag * 2 <= maxLag) {
                val halfBpm = 60.0 * refFps / (bestLag * 2)
                if (halfBpm >= 65.0 && totalComb[bestLag * 2] > baseComb * 1.12) {
                    bestLag *= 2; baseComb = totalComb[bestLag]
                }
            }
            val halfLag = bestLag / 2
            if (halfLag >= minLag) {
                val dblBpm = 60.0 * refFps / halfLag
                if (dblBpm <= 190.0 && totalComb[halfLag] > baseComb * 1.12) {
                    bestLag = halfLag; baseComb = totalComb[bestLag]
                }
            }

            val confidence = Math.round(maxOf(maxWindowPeak, baseComb) * 1000.0) / 1000.0
            if (confidence < 0.06) return BpmDetectResult(null, 0, confidence)

            var delta = 0.0
            if (bestLag > minLag && bestLag < maxLag) {
                val yL = totalComb[bestLag - 1]
                val yC = totalComb[bestLag]
                val yR = totalComb[bestLag + 1]
                val denom = yL - 2.0 * yC + yR
                if (Math.abs(denom) > 1e-12) {
                    delta = (0.5 * (yL - yR) / denom).coerceIn(-0.5, 0.5)
                }
            }

            val bpm = Math.round(60.0 * refFps / (bestLag + delta)).toInt().coerceIn(40, 240)
            val bins = 64
            val beatPeriod = 60.0 / bpm
            val phase = DoubleArray(bins)
            for (wd in windows) {
                for (f in wd.onset.indices) {
                    val e = 0.65 * wd.kickOnset[f] + 0.35 * wd.onset[f]
                    if (e <= 0.0) continue
                    val t = wd.startSec + f / wd.fps
                    var ph = (t % beatPeriod) / beatPeriod
                    if (ph < 0.0) ph += 1.0
                    val bi = (ph * bins).toInt() % bins
                    phase[bi] += e
                }
            }
            var bestBin = 0
            var bestBinVal = -1.0
            for (b in 0 until bins) {
                val sv = 0.25 * phase[(b + bins - 1) % bins] + 0.5 * phase[b] + 0.25 * phase[(b + 1) % bins]
                if (sv > bestBinVal) { bestBinVal = sv; bestBin = b }
            }
            val beatMs = Math.round(beatPeriod * 1000.0).toInt()
            val offsetMs = Math.round(((bestBin + 0.5) / bins) * beatPeriod * 1000.0).toInt()
                .coerceIn(0, maxOf(0, beatMs - 1))

            return BpmDetectResult(bpm, offsetMs, confidence)
        } catch (_: Exception) {
            return BpmDetectResult(null, 0, 0.0)
        } finally {
            try { codec?.stop() } catch (_: Exception) {}
            try { codec?.release() } catch (_: Exception) {}
            try { extractor.release() } catch (_: Exception) {}
        }
    }

    private fun startBpmBatch(mode: String) {
        autoTagState = "running"
        autoTagMode = mode
        autoTagCurrent = 0
        autoTagTotal = 0
        autoTagCurrentTitle = "Spouštím BPM detektor..."
        autoTagUpdated = 0
        autoTagSkipped = 0
        autoTagFailed = 0
        autoTagError = ""
        autoTagCancelRequested = false
        autoTagPauseRequested = false

        DownloadForegroundService.update(
            appContext, "autotag", "Pulse – BPM Detektor",
            "Připravuji skladby...", 0, 0, true
        )

        val pool = executor ?: return
        pool.execute {
            try {
                val snapshotAll = synchronized(jsonLock) { readJsonArray(songsJsonFile) }
                val targets = ArrayList<JSONObject>()
                for (i in 0 until snapshotAll.length()) {
                    val item = snapshotAll.getJSONObject(i)
                    val hasBpm = parseBpmOrNull(item, "bpm") != null
                    if (mode == "missing" && hasBpm) continue
                    targets.add(item)
                }
                autoTagTotal = targets.size
                for (i in targets.indices) {
                    while (autoTagPauseRequested && !autoTagCancelRequested) {
                        autoTagState = "paused"
                        DownloadForegroundService.update(
                            appContext, "autotag", "BPM Detektor pozastaven ($autoTagCurrent/$autoTagTotal)",
                            autoTagCurrentTitle, autoTagCurrent, autoTagTotal, false
                        )
                        try { Thread.sleep(200) } catch (_: Exception) {}
                    }
                    if (autoTagCancelRequested) break
                    autoTagState = "running"

                    autoTagCurrent = i + 1
                    val item = targets[i]
                    val sid = item.optString("id")
                    val title = item.optString("title", "Skladba ${i + 1}")
                    val artist = item.optString("artist", "")
                    autoTagCurrentTitle = if (artist.isNotBlank()) "$artist – $title" else title

                    DownloadForegroundService.update(
                        appContext, "autotag", "BPM Detektor ($autoTagCurrent/$autoTagTotal)",
                        autoTagCurrentTitle, autoTagCurrent, autoTagTotal, false
                    )

                    try {
                        val afStr = item.optString("audioFile", "").trim()
                        val audioFileObj = if (afStr.isNotEmpty() && afStr != "null") {
                            File(appContext.filesDir, afStr.removePrefix("/")).takeIf { it.exists() && it.isFile }
                        } else null
                        if (audioFileObj == null) {
                            autoTagSkipped++
                            continue
                        }
                        val det = analyzeAudioBpm(audioFileObj)
                        if (autoTagCancelRequested) break
                        if (det.bpm != null) {
                            synchronized(jsonLock) {
                                val arr = readJsonArray(songsJsonFile)
                                val nowMs = System.currentTimeMillis()
                                for (k in 0 until arr.length()) {
                                    val target = arr.getJSONObject(k)
                                    if (target.optString("id") == sid) {
                                        target.put("bpm", det.bpm)
                                        target.put("bpmOffsetMs", det.offsetMs)
                                        target.put("bpmSource", "audio-dsp")
                                        target.put("bpmVerified", false)
                                        target.put("bpmUpdatedAt", nowMs)
                                        break
                                    }
                                }
                                songsJsonFile.writeText(arr.toString(), StandardCharsets.UTF_8)
                            }
                            autoTagUpdated++
                        } else {
                            autoTagSkipped++
                        }
                    } catch (_: Exception) {
                        autoTagFailed++
                    }
                }
                autoTagCurrentTitle = if (autoTagCancelRequested) "Zrušeno" else "Hotovo"
                autoTagState = if (autoTagCancelRequested) "cancelled" else "done"
                autoTagPauseRequested = false
            } catch (e: Exception) {
                autoTagError = e.message ?: "Detekce BPM selhala."
                autoTagState = if (autoTagCancelRequested) "cancelled" else "error"
                autoTagPauseRequested = false
            } finally {
                if (plImportState != "running" && syncState != "running") {
                    DownloadForegroundService.stop(appContext)
                }
            }
        }
    }

    // ===================== EXPORT SONG TO DOWNLOADS WITH EMBEDDED ID3 TAGS (COVER + LYRICS + META) =====================
    private fun buildId3Frame(frameId: String, payload: ByteArray): ByteArray {
        val out = ByteArrayOutputStream(10 + payload.size)
        out.write(frameId.toByteArray(StandardCharsets.ISO_8859_1), 0, 4)
        val sz = payload.size
        out.write((sz ushr 24) and 0xFF)
        out.write((sz ushr 16) and 0xFF)
        out.write((sz ushr 8) and 0xFF)
        out.write(sz and 0xFF)
        out.write(0)
        out.write(0)
        out.write(payload)
        return out.toByteArray()
    }

    private fun buildId3TextFrame(frameId: String, text: String): ByteArray {
        val utf16 = text.toByteArray(Charsets.UTF_16LE)
        val payload = ByteArrayOutputStream(3 + utf16.size)
        payload.write(0x01) // UTF-16 with BOM
        payload.write(0xFF)
        payload.write(0xFE)
        payload.write(utf16)
        return buildId3Frame(frameId, payload.toByteArray())
    }

    private fun buildId3UsltFrame(lyrics: String): ByteArray {
        val utf16 = lyrics.toByteArray(Charsets.UTF_16LE)
        val payload = ByteArrayOutputStream(10 + utf16.size)
        payload.write(0x01) // UTF-16 with BOM
        payload.write("eng".toByteArray(StandardCharsets.ISO_8859_1))
        // Empty content descriptor (BOM + UTF-16 null terminator)
        payload.write(0xFF)
        payload.write(0xFE)
        payload.write(0x00)
        payload.write(0x00)
        // Lyrics text (BOM + UTF-16LE)
        payload.write(0xFF)
        payload.write(0xFE)
        payload.write(utf16)
        return buildId3Frame("USLT", payload.toByteArray())
    }

    private fun buildId3ApicFrame(imgBytes: ByteArray, mime: String): ByteArray {
        val mimeBytes = mime.toByteArray(StandardCharsets.ISO_8859_1)
        val payload = ByteArrayOutputStream(4 + mimeBytes.size + imgBytes.size)
        payload.write(0x00) // ISO-8859-1
        payload.write(mimeBytes)
        payload.write(0x00) // MIME null terminator
        payload.write(0x03) // Cover (front)
        payload.write(0x00) // Empty description terminator
        payload.write(imgBytes)
        return buildId3Frame("APIC", payload.toByteArray())
    }

    private fun buildId3v23HeaderAndFrames(
        title: String,
        artist: String,
        album: String,
        bpm: Int,
        lyrics: String,
        coverFile: File?
    ): ByteArray {
        val frames = ByteArrayOutputStream()
        if (title.isNotBlank()) frames.write(buildId3TextFrame("TIT2", title))
        if (artist.isNotBlank()) frames.write(buildId3TextFrame("TPE1", artist))
        if (album.isNotBlank()) frames.write(buildId3TextFrame("TALB", album))
        if (bpm > 0) frames.write(buildId3TextFrame("TBPM", bpm.toString()))
        if (lyrics.isNotBlank()) frames.write(buildId3UsltFrame(lyrics))
        if (coverFile != null && coverFile.exists() && coverFile.isFile) {
            try {
                val ext = coverFile.extension.lowercase()
                val mime = if (ext == "png") "image/png" else "image/jpeg"
                val imgBytes = if (ext == "jpg" || ext == "jpeg" || ext == "png") {
                    coverFile.readBytes()
                } else {
                    val bmp = BitmapFactory.decodeFile(coverFile.absolutePath)
                    if (bmp != null) {
                        val bos = ByteArrayOutputStream()
                        bmp.compress(Bitmap.CompressFormat.JPEG, 92, bos)
                        bmp.recycle()
                        bos.toByteArray()
                    } else ByteArray(0)
                }
                if (imgBytes.isNotEmpty()) {
                    frames.write(buildId3ApicFrame(imgBytes, if (ext == "png") "image/png" else "image/jpeg"))
                }
            } catch (_: Exception) {}
        }
        val body = frames.toByteArray()
        val sz = body.size
        val full = ByteArrayOutputStream(10 + sz)
        full.write(byteArrayOf('I'.code.toByte(), 'D'.code.toByte(), '3'.code.toByte(), 0x03, 0x00, 0x00))
        full.write((sz ushr 21) and 0x7F)
        full.write((sz ushr 14) and 0x7F)
        full.write((sz ushr 7) and 0x7F)
        full.write(sz and 0x7F)
        full.write(body)
        return full.toByteArray()
    }

    private fun computeExistingId3v2Offset(audioFile: File): Long {
        if (audioFile.length() < 10L) return 0L
        return try {
            FileInputStream(audioFile).use { fis ->
                val hdr = ByteArray(10)
                if (fis.read(hdr) < 10) return 0L
                if (hdr[0] == 'I'.code.toByte() && hdr[1] == 'D'.code.toByte() && hdr[2] == '3'.code.toByte()) {
                    val flags = hdr[5].toInt() and 0xFF
                    val size = ((hdr[6].toInt() and 0x7F) shl 21) or
                        ((hdr[7].toInt() and 0x7F) shl 14) or
                        ((hdr[8].toInt() and 0x7F) shl 7) or
                        (hdr[9].toInt() and 0x7F)
                    val footer = if ((flags and 0x10) != 0) 10 else 0
                    val total = 10L + size.toLong() + footer.toLong()
                    if (total < audioFile.length()) total else 0L
                } else 0L
            }
        } catch (_: Exception) {
            0L
        }
    }

    private fun exportSongToDownloads(songId: String): JSONObject {
        var songObj: JSONObject? = null
        synchronized(jsonLock) {
            val arr = readJsonArray(songsJsonFile)
            for (i in 0 until arr.length()) {
                val s = arr.getJSONObject(i)
                if (s.optString("id") == songId) { songObj = s; break }
            }
        }
        val song = songObj ?: return JSONObject().put("error", "Písnička nenalezena.")
        val afRel = song.optString("audioFile", "").trim()
        if (afRel.isEmpty() || afRel == "null") return JSONObject().put("error", "Písnička nemá audio soubor.")
        val audioFile = File(appContext.filesDir, afRel.removePrefix("/"))
        if (!audioFile.exists() || !audioFile.isFile) return JSONObject().put("error", "Audio soubor nebyl nalezen.")

        val title = song.optString("title", "Skladba").trim().ifEmpty { "Skladba" }
        val artist = song.optString("artist", "").trim()
        val album = song.optString("album", "").trim()
        val lyrics = song.optString("lyrics", "")
        val bpm = song.optInt("bpm", 0).coerceIn(0, 350)
        val cfRel = song.optString("coverFile", "").trim()
        val coverFile = if (cfRel.isNotEmpty() && cfRel != "null") {
            File(appContext.filesDir, cfRel.removePrefix("/")).takeIf { it.exists() && it.isFile }
        } else null

        val rawBase = if (artist.isNotEmpty()) "$artist - $title" else title
        val safeBase = rawBase.replace(Regex("[\\\\/:*?\"<>|\\r\\n]+"), " ").trim().take(120).ifEmpty { "song_$songId" }
        val ext = audioFile.extension.lowercase().ifEmpty { "mp3" }
        val isMp3 = ext == "mp3"
        val fileName = "$safeBase.$ext"
        val mime = mimeFor(fileName)

        val id3Bytes = if (isMp3) buildId3v23HeaderAndFrames(title, artist, album, bpm, lyrics, coverFile) else null
        val skipOffset = if (isMp3) computeExistingId3v2Offset(audioFile) else 0L

        fun writeExportToStream(dest: OutputStream) {
            if (id3Bytes != null) dest.write(id3Bytes)
            FileInputStream(audioFile).use { fis ->
                if (skipOffset > 0L) {
                    var rem = skipOffset
                    while (rem > 0L) {
                        val skipped = fis.skip(rem)
                        if (skipped <= 0L) break
                        rem -= skipped
                    }
                }
                val buf = ByteArray(65536)
                while (true) {
                    val r = fis.read(buf)
                    if (r <= 0) break
                    dest.write(buf, 0, r)
                }
            }
            dest.flush()
        }

        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val resolver = appContext.contentResolver
                val cv = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, fileName)
                    put(MediaStore.Downloads.MIME_TYPE, mime)
                    put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Pulse")
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv)
                    ?: return JSONObject().put("error", "Nepodařilo se vytvořit soubor ve Stažených.")
                try {
                    resolver.openOutputStream(uri)?.use { os -> writeExportToStream(os) }
                        ?: return JSONObject().put("error", "Nelze zapsat do souboru.")
                    val doneCv = ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }
                    resolver.update(uri, doneCv, null, null)
                } catch (e: Exception) {
                    try { resolver.delete(uri, null, null) } catch (_: Exception) {}
                    throw e
                }
            } else {
                @Suppress("DEPRECATION")
                val dlDir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "Pulse").apply { mkdirs() }
                val destFile = File(dlDir, fileName)
                FileOutputStream(destFile).use { os -> writeExportToStream(os) }
            }
            JSONObject()
                .put("ok", true)
                .put("fileName", fileName)
                .put("folder", "Stažené/Pulse")
                .put("tagged", isMp3)
                .put("hasCover", isMp3 && coverFile != null)
                .put("hasLyrics", isMp3 && lyrics.isNotBlank())
        } catch (e: Exception) {
            JSONObject().put("error", e.message ?: "Export písničky selhal.")
        }
    }

    private fun statusText(code: Int): String = when (code) {
        200 -> "OK"
        201 -> "Created"
        204 -> "No Content"
        206 -> "Partial Content"
        400 -> "Bad Request"
        401 -> "Unauthorized"
        403 -> "Forbidden"
        404 -> "Not Found"
        500 -> "Internal Server Error"
        else -> "OK"
    }
}
