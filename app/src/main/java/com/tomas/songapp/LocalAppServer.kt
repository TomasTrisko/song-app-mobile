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
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.zip.GZIPInputStream

class LocalAppServer(private val appContext: Context) {

    private val webAssetCache = ConcurrentHashMap<String, ByteArray>()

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
    @Volatile private var syncFailed = 0
    @Volatile private var syncMergedPlaylists = 0
    @Volatile private var syncError = ""
    @Volatile private var syncSummary = ""
    @Volatile private var syncCancelRequested = false

    @Volatile private var autoTagState = "idle" // idle | running | done | error | cancelled
    @Volatile private var autoTagCurrent = 0
    @Volatile private var autoTagTotal = 0
    @Volatile private var autoTagCurrentTitle = ""
    @Volatile private var autoTagUpdated = 0
    @Volatile private var autoTagSkipped = 0
    @Volatile private var autoTagFailed = 0
    @Volatile private var autoTagError = ""
    @Volatile private var autoTagCancelRequested = false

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
                out.flush()
            } catch (_: Exception) {
            }
        }
    }

    private fun routeRequest(req: HttpRequest, out: OutputStream) {
        val m = req.method
        val p = req.path

        // Static web assets
        if (m == "GET" && (p == "/" || p == "/index.html")) {
            sendAsset(out, req, "web/index.html", "text/html; charset=utf-8"); return
        }
        if (m == "GET" && p in setOf("/style.css", "/script.js", "/icon.svg")) {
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
            val raw = synchronized(jsonLock) {
                if (statsJsonFile.exists()) statsJsonFile.readText(StandardCharsets.UTF_8).ifBlank { "{}" } else "{}"
            }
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
            val raw = synchronized(jsonLock) { songsJsonFile.readText(StandardCharsets.UTF_8).ifBlank { "[]" } }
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

            val song = JSONObject()
                .put("id", id)
                .put("title", title)
                .put("artist", body.optString("artist", "").trim())
                .put("album", body.optString("album", "").trim())
                .put("lyrics", body.optString("lyrics", ""))
                .put("moods", cleanStringJsonArray(body.optJSONArray("moods")))
                .put("favorite", body.optBoolean("favorite", false))
                .put("bpm", body.optInt("bpm", 0).coerceIn(0, 350))
                .put("audioFile", audioUrl)
                .put("coverFile", coverUrl)
                .put("createdAt", System.currentTimeMillis())
            synchronized(jsonLock) {
                val arr = readJsonArray(songsJsonFile)
                val updated = JSONArray()
                updated.put(song)
                for (i in 0 until arr.length()) updated.put(arr.get(i))
                songsJsonFile.writeText(updated.toString(), StandardCharsets.UTF_8)
            }
            sendJson(out, 201, song.toString()); return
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
                            if (body.has("title")) s.put("title", body.optString("title").trim())
                            if (body.has("artist")) s.put("artist", body.optString("artist").trim())
                            if (body.has("album")) s.put("album", body.optString("album").trim())
                            if (body.has("lyrics")) s.put("lyrics", body.optString("lyrics"))
                            if (body.has("moods")) s.put("moods", cleanStringJsonArray(body.optJSONArray("moods")))
                            if (body.has("favorite")) s.put("favorite", body.optBoolean("favorite", false))
                            if (body.has("bpm")) s.put("bpm", body.optInt("bpm", 0).coerceIn(0, 350))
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
                File(dataDir, id).deleteRecursively()
                sendJson(out, 200, """{"deleted":true}"""); return
            }
        }

        val mediaMatch = Regex("^/api/songs/([a-zA-Z0-9_-]+)/(audio|cover)$").matchEntire(p)
        if (mediaMatch != null) {
            val id = mediaMatch.groupValues[1]
            val kind = mediaMatch.groupValues[2]
            if (m == "POST") {
                val origName = req.headers["x-filename"] ?: ""
                val ext = safeExtension(origName, if (kind == "audio") ".mp3" else ".jpg")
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
                            s.put(if (kind == "audio") "audioFile" else "coverFile", "/data/$id/$destName")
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
            if (m == "DELETE" && kind == "cover") {
                File(dataDir, id).listFiles()?.filter { it.name.startsWith("cover.") }?.forEach { it.delete() }
                var target: JSONObject? = null
                synchronized(jsonLock) {
                    val arr = readJsonArray(songsJsonFile)
                    for (i in 0 until arr.length()) {
                        val s = arr.getJSONObject(i)
                        if (s.optString("id") == id) {
                            s.put("coverFile", JSONObject.NULL)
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

        // Playlists
        if (m == "GET" && p == "/api/playlists") {
            val raw = synchronized(jsonLock) { playlistsJsonFile.readText(StandardCharsets.UTF_8).ifBlank { "[]" } }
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

        // POST /api/import-url (Native YouTube / YT Music download on Android via yt-dlp!)
        if (m == "POST" && p == "/api/import-url") {
            val body = JSONObject(String(req.body, StandardCharsets.UTF_8))
            val url = body.optString("url", "").trim()
            if (!Regex("^(https?://|spotify:)", RegexOption.IGNORE_CASE).containsMatchIn(url)) {
                sendError(out, 400, "Zadej platný odkaz (YouTube nebo Spotify)")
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

        // Auto-Tag & BPM (MusicBrainz + Deezer BPM + iTunes + Native Audio DSP)
        if (m == "POST" && p == "/api/auto-tag") {
            val body = JSONObject(String(req.body, StandardCharsets.UTF_8))
            val sid = body.optString("songId", "").trim()
            var title = body.optString("title", "").trim()
            var artist = body.optString("artist", "").trim()
            var audioFileObj: File? = null
            if (sid.isNotEmpty()) {
                synchronized(jsonLock) {
                    val arr = readJsonArray(songsJsonFile)
                    for (i in 0 until arr.length()) {
                        val s = arr.getJSONObject(i)
                        if (s.optString("id") == sid) {
                            if (title.isEmpty()) {
                                title = s.optString("title", "")
                                artist = s.optString("artist", "")
                            }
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
            if (title.isEmpty()) { sendError(out, 400, "Chybí název písničky"); return }
            val res = findSongMoodsAndBpm(title, artist, false, audioFileObj)
            if (sid.isNotEmpty() && body.optBoolean("save", false)) {
                val overwrite = body.optBoolean("overwrite", false)
                val foundMoods = res.optJSONArray("moods") ?: JSONArray()
                val foundBpm = res.optInt("bpm", 0)
                synchronized(jsonLock) {
                    val arr = readJsonArray(songsJsonFile)
                    for (i in 0 until arr.length()) {
                        val s = arr.getJSONObject(i)
                        if (s.optString("id") == sid) {
                            if (foundMoods.length() > 0) {
                                val merged = JSONArray()
                                val seen = HashSet<String>()
                                if (!overwrite) {
                                    s.optJSONArray("moods")?.let { old ->
                                        for (j in 0 until old.length()) {
                                            val v = old.optString(j).trim()
                                            if (v.isNotEmpty() && seen.add(v.lowercase())) merged.put(v)
                                        }
                                    }
                                }
                                for (j in 0 until foundMoods.length()) {
                                    val v = foundMoods.optString(j).trim()
                                    if (v.isNotEmpty() && seen.add(v.lowercase())) merged.put(v)
                                }
                                s.put("moods", merged)
                            }
                            if (foundBpm > 0) s.put("bpm", foundBpm)
                            break
                        }
                    }
                    songsJsonFile.writeText(arr.toString(), StandardCharsets.UTF_8)
                }
            }
            sendJson(out, 200, res.toString())
            return
        }
        if (m == "POST" && p == "/api/auto-tag-all") {
            val body = JSONObject(String(req.body, StandardCharsets.UTF_8).ifBlank { "{}" })
            val onlyMissing = body.optBoolean("onlyMissing", false)
            val overwrite = body.optBoolean("overwrite", false)
            if (autoTagState != "running") {
                startAutoTagAll(onlyMissing, overwrite)
            }
            sendJson(out, 200, buildAutoTagStatusJson().toString())
            return
        }
        if (m == "GET" && p == "/api/auto-tag-status") {
            sendJson(out, 200, buildAutoTagStatusJson().toString())
            return
        }
        if (m == "POST" && p == "/api/auto-tag-cancel") {
            autoTagCancelRequested = true
            if (autoTagState == "running") autoTagCurrentTitle = "Ruším tagování..."
            sendJson(out, 200, buildAutoTagStatusJson().toString())
            return
        }
        if (m == "POST" && p == "/api/auto-tag-dismiss") {
            if (autoTagState != "running") {
                autoTagState = "idle"
                autoTagError = ""
                autoTagCurrentTitle = ""
            }
            sendJson(out, 200, buildAutoTagStatusJson().toString())
            return
        }

        // PC <-> Mobile Bidirectional Merge Sync (Wi-Fi LAN & Mobile Data Tunnel)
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

    private fun importFromYoutubeUrl(url: String): JSONObject {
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

    // ===================== FAST DEDUPLICATED GOOGLE TRANSLATE =====================
    private fun translateLines(inputLines: List<String>, source: String, target: String): List<String> {
        if (inputLines.isEmpty()) return emptyList()
        val uniqueList = ArrayList<String>()
        val uniqueMap = HashMap<String, Int>()
        for (line in inputLines) {
            val tr = line.trim()
            if (tr.isNotEmpty() && !uniqueMap.containsKey(tr)) {
                uniqueMap[tr] = uniqueList.size
                uniqueList.add(tr)
            }
        }
        val apiUrl = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=$source&tl=$target&dt=t"
        val translatedUnique = ArrayList<String>()
        val batch = ArrayList<String>()
        var chars = 0
        for (u in uniqueList) {
            if (batch.isNotEmpty() && chars + u.length + 1 > 3400) {
                translatedUnique.addAll(translateBatch(apiUrl, batch))
                batch.clear(); chars = 0
            }
            batch.add(u); chars += u.length + 1
        }
        if (batch.isNotEmpty()) translatedUnique.addAll(translateBatch(apiUrl, batch))

        return inputLines.map { line ->
            val tr = line.trim()
            if (tr.isEmpty()) "" else {
                val idx = uniqueMap[tr] ?: -1
                if (idx in translatedUnique.indices) translatedUnique[idx] else line
            }
        }
    }

    private fun translateBatch(apiUrl: String, chunk: List<String>): List<String> {
        if (chunk.isEmpty()) return emptyList()
        val joined = chunk.joinToString("\n")
        val translated = translateRaw(apiUrl, joined)
        val split = translated.split(Regex("\\r?\\n"))
        if (split.size == chunk.size) return split
        if (chunk.size == 1) return listOf(translated.replace(Regex("\\r?\\n"), " ").trim())
        val mid = chunk.size / 2
        return translateBatch(apiUrl, chunk.subList(0, mid)) + translateBatch(apiUrl, chunk.subList(mid, chunk.size))
    }

    private fun translateRaw(apiUrl: String, text: String): String {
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

    private fun readJsonArray(file: File): JSONArray {
        val raw = if (file.exists()) file.readText(StandardCharsets.UTF_8).trim() else "[]"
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
        val rawRange = parseRange(req.headers["range"], total)
        val start = rawRange?.first ?: 0L
        var end = rawRange?.second ?: (total - 1)
        if (rawRange != null && (mime.startsWith("audio/") || mime.startsWith("video/"))) {
            end = minOf(end, start + 1048575L, total - 1)
        }
        val len = maxOf(0L, end - start + 1)
        val code = if (rawRange != null) 206 else 200
        val sb = StringBuilder()
        sb.append("HTTP/1.1 $code ${statusText(code)}\r\n")
        sb.append("Content-Type: $mime\r\n")
        sb.append("Accept-Ranges: bytes\r\n")
        sb.append("Content-Length: $len\r\n")
        if (mime.startsWith("image/")) {
            sb.append("Cache-Control: public, max-age=31536000, immutable\r\n")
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
                    appContext.assets.open(assetPath).use { it.readBytes() }
                }
                val header = "HTTP/1.1 200 OK\r\n" +
                    "Content-Type: $mime\r\n" +
                    "Content-Length: ${bytes.size}\r\n" +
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

    private fun cleanStringJsonArray(arr: JSONArray?): JSONArray {
        val out = JSONArray()
        if (arr == null) return out
        val seen = HashSet<String>()
        for (i in 0 until arr.length()) {
            val v = arr.optString(i, "").trim()
            if (v.isNotEmpty() && seen.add(v.lowercase())) out.put(v)
        }
        return out
    }

    // ===================== NATIVE YOUTUBE SEARCH =====================
    private fun searchYoutubeNative(query: String, limit: Int): JSONObject {
        return try {
            ensureYoutubeDlInit()
            val clean = query.replace(Regex("[\"`$\\\\]"), " ").trim()
            val req = YoutubeDLRequest("ytsearch$limit:$clean").apply {
                addOption("--flat-playlist")
                addOption("--dump-json")
                addOption("--no-warnings")
                addOption("--socket-timeout", "15")
            }
            val rawOut = YoutubeDL.getInstance().execute(req).out ?: ""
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

    // ===================== PC <-> MOBILE BIDIRECTIONAL MERGE SYNC =====================
    private fun buildSyncStatusJson(): JSONObject = JSONObject()
        .put("state", syncState)
        .put("phase", syncPhase)
        .put("current", syncCurrent)
        .put("total", syncTotal)
        .put("currentItem", syncCurrentItem)
        .put("downloaded", syncDownloaded)
        .put("uploaded", syncUploaded)
        .put("failed", syncFailed)
        .put("mergedPlaylists", syncMergedPlaylists)
        .put("error", syncError)
        .put("summary", syncSummary)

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
            val looksLocal = Regex("^(?:\\d{1,3}\\.){3}\\d{1,3}(?::\\d+)?(?:/.*)?$").matches(s) ||
                s.startsWith("localhost", ignoreCase = true)
            s = (if (looksLocal) "http://" else "https://") + s
        }
        return s.trimEnd('/')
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
                    if (jsonBody != null) {
                        conn.doOutput = true
                        val bytes = jsonBody.toByteArray(StandardCharsets.UTF_8)
                        conn.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                        conn.setFixedLengthStreamingMode(bytes.size)
                        try {
                            conn.outputStream.use { it.write(bytes) }
                            val code = conn.responseCode
                            if (code in listOf(301, 302, 303, 307, 308)) {
                                val loc = conn.getHeaderField("Location")
                                conn.disconnect()
                                if (!loc.isNullOrBlank()) {
                                    currentUrl = URL(URL(currentUrl), loc).toString()
                                    continue
                                }
                            }
                            val stream = if (code in 200..299) conn.inputStream else (conn.errorStream ?: conn.inputStream)
                            val text = stream?.bufferedReader(StandardCharsets.UTF_8)?.use { it.readText() } ?: ""
                            conn.disconnect()
                            return code to text
                        } catch (e: Exception) {
                            conn.disconnect()
                            throw e
                        }
                    } else {
                        try {
                            val code = conn.responseCode
                            if (code in listOf(301, 302, 303, 307, 308)) {
                                val loc = conn.getHeaderField("Location")
                                conn.disconnect()
                                if (!loc.isNullOrBlank()) {
                                    currentUrl = URL(URL(currentUrl), loc).toString()
                                    continue
                                }
                            }
                            val stream = if (code in 200..299) conn.inputStream else (conn.errorStream ?: conn.inputStream)
                            val text = stream?.bufferedReader(StandardCharsets.UTF_8)?.use { it.readText() } ?: ""
                            conn.disconnect()
                            return code to text
                        } catch (e: Exception) {
                            conn.disconnect()
                            throw e
                        }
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

    private fun syncDownloadFile(urlStr: String, pin: String, destFile: File): Boolean {
        for (attempt in 1..3) {
            if (syncCancelRequested) return false
            var currentUrl = urlStr
            var activeConn: HttpURLConnection? = null
            try {
                var responseCode = 0
                for (hop in 0..3) {
                    val c = openSyncConnection(currentUrl, "GET", pin, 15000, 90000)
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
                    if (responseCode == 404 || responseCode == 401 || responseCode == 403) return false
                    throw IOException("HTTP $responseCode")
                }
                val expectedLen = c.contentLengthLong
                destFile.parentFile?.mkdirs()
                val tmp = File(destFile.parentFile, destFile.name + ".dl.tmp")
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
                val lenOk = written > 0L && (expectedLen <= 0L || written >= expectedLen)
                if (!syncCancelRequested && lenOk) {
                    if (destFile.exists()) destFile.delete()
                    if (!tmp.renameTo(destFile)) {
                        tmp.copyTo(destFile, overwrite = true)
                        tmp.delete()
                    }
                    return true
                } else {
                    tmp.delete()
                    if (syncCancelRequested) return false
                }
            } catch (_: Exception) {
                try { activeConn?.disconnect() } catch (_: Exception) {}
                if (attempt < 3 && !syncCancelRequested) {
                    try { Thread.sleep((attempt * 700).toLong()) } catch (_: Exception) {}
                }
            }
        }
        return false
    }

    private fun syncUploadFile(urlStr: String, pin: String, srcFile: File): Boolean {
        if (!srcFile.exists() || !srcFile.isFile) return false
        for (attempt in 1..3) {
            if (syncCancelRequested) return false
            var currentUrl = urlStr
            var activeConn: HttpURLConnection? = null
            try {
                for (hop in 0..2) {
                    val c = openSyncConnection(currentUrl, "POST", pin, 15000, 90000).apply {
                        doOutput = true
                        setRequestProperty("Content-Type", "application/octet-stream")
                        setRequestProperty("X-Filename", URLEncoder.encode(srcFile.name, "UTF-8"))
                        setFixedLengthStreamingMode(srcFile.length())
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
                    if (code in 200..299) return true
                    if (code == 401 || code == 403 || code == 404) return false
                    break
                }
            } catch (_: Exception) {
                try { activeConn?.disconnect() } catch (_: Exception) {}
            }
            if (attempt < 3 && !syncCancelRequested) {
                try { Thread.sleep((attempt * 700).toLong()) } catch (_: Exception) {}
            }
        }
        return false
    }

    private fun previewPcSync(rawUrl: String, pin: String): JSONObject {
        val pcUrl = normalizePcSyncUrl(rawUrl)
        if (pcUrl.isEmpty() || !Regex("^https?://", RegexOption.IGNORE_CASE).containsMatchIn(pcUrl)) {
            return JSONObject().put("error", "Zadej platnou adresu PC (http://... nebo https://...).")
        }
        if (pin.length < 4) return JSONObject().put("error", "Zadej 6místný PIN z aplikace Pulse na PC.")
        return try {
            val (pCode, pRaw) = syncHttpRequest("$pcUrl/api/sync/ping", "GET", pin, null, 15000)
            if (pCode !in 200..299) {
                val msg = try { JSONObject(pRaw).optString("error") } catch (_: Exception) { "" }
                return JSONObject().put("error", msg.ifBlank { "PC neodpovídá (HTTP $pCode). Zkontroluj, že je zapnutý Sync na PC a povolený Firewall." })
            }
            val pingObj = JSONObject(pRaw)
            if (!pingObj.optBoolean("pinValid", false)) {
                return JSONObject().put("error", "Neplatný PIN synchronizace.")
            }

            val (mCode, mRaw) = syncHttpRequest("$pcUrl/api/sync/manifest", "GET", pin, null, 45000)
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
            for (i in 0 until pcSongs.length()) {
                val ps = pcSongs.getJSONObject(i)
                val pid = ps.optString("id")
                val k = normSyncKey(ps.optString("title"), ps.optString("artist"))
                val found = mobById[pid] ?: if (k.isNotEmpty()) mobByKey[k] else null
                if (found != null) {
                    matched++
                    matchedMobIds.add(found.optString("id"))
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
                .put("pcApp", pingObj.optString("app", "Pulse Desktop"))
                .put("pcSongCount", pcSongs.length())
                .put("mobileSongCount", mobSongs.length())
                .put("matched", matched)
                .put("toDownload", toDownload)
                .put("toUpload", toUpload)
        } catch (e: Exception) {
            val detail = e.message ?: "zkontroluj Wi-Fi, Windows Firewall nebo tunel"
            JSONObject().put("error", "Nelze se připojit k PC: $detail")
        }
    }

    private fun startPcSync(rawUrl: String, pin: String, mode: String) {
        val pcUrl = normalizePcSyncUrl(rawUrl)
        syncState = "running"
        syncPhase = "Připojuji se k PC..."
        syncCurrent = 0
        syncTotal = 0
        syncCurrentItem = "Ověřuji spojení a PIN..."
        syncDownloaded = 0
        syncUploaded = 0
        syncFailed = 0
        syncMergedPlaylists = 0
        syncError = ""
        syncSummary = ""
        syncCancelRequested = false

        DownloadForegroundService.update(
            appContext, "sync", "Pulse – Synchronizace s PC",
            "Připojuji se k PC...", 0, 0, true
        )

        val pool = executor ?: return
        pool.execute {
            var mobSongsDirty = false
            var mobSongsRef: JSONArray? = null
            try {
                // 0. Verify ping + PIN first for clean, immediate error reporting
                val (pCode, pRaw) = syncHttpRequest("$pcUrl/api/sync/ping", "GET", pin, null, 15000)
                if (pCode !in 200..299) {
                    val err = try { JSONObject(pRaw).optString("error") } catch (_: Exception) { "" }
                    throw IOException(err.ifBlank { "PC neodpovídá (HTTP $pCode). Zkontroluj, že je zapnutý Sync na PC a povolený Firewall." })
                }
                val pingObj = JSONObject(pRaw)
                if (!pingObj.optBoolean("pinValid", false)) {
                    throw IOException("Neplatný PIN synchronizace.")
                }

                syncCurrentItem = "Načítám seznam skladeb z PC..."
                val (mCode, mRaw) = syncHttpRequest("$pcUrl/api/sync/manifest", "GET", pin, null, 60000)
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

                // Map PC <-> Mobile songs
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
                var repairedCount = 0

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
                            appContext, "sync", "Sync PC → Mobil ($step/$syncTotal)",
                            title, step, syncTotal, false
                        )
                        val sid = ps.optString("id")
                        val songDir = File(dataDir, sid).apply { mkdirs() }
                        var audioUrl: Any = JSONObject.NULL
                        var coverUrl: Any = JSONObject.NULL
                        var audioFailed = false

                        val pcAudio = ps.optString("audioFile", "").trim()
                        if (pcAudio.isNotEmpty() && pcAudio != "null") {
                            val fname = pcAudio.substringAfterLast('/')
                            if (fname.isNotEmpty()) {
                                val encName = encodeUrlPathSegment(fname)
                                if (syncDownloadFile("$pcUrl/api/sync/file/$sid/$encName", pin, File(songDir, fname))) {
                                    audioUrl = "/data/$sid/$fname"
                                } else {
                                    audioFailed = true
                                }
                            }
                        }
                        if (syncCancelRequested) break
                        if (audioFailed) {
                            syncFailed++
                            continue
                        }

                        val pcCover = ps.optString("coverFile", "").trim()
                        if (pcCover.isNotEmpty() && pcCover != "null") {
                            val fname = pcCover.substringAfterLast('/')
                            if (fname.isNotEmpty()) {
                                val encName = encodeUrlPathSegment(fname)
                                if (syncDownloadFile("$pcUrl/api/sync/file/$sid/$encName", pin, File(songDir, fname))) {
                                    coverUrl = "/data/$sid/$fname"
                                }
                            }
                        }

                        val newSong = JSONObject()
                            .put("id", sid)
                            .put("title", title)
                            .put("artist", ps.optString("artist", ""))
                            .put("album", ps.optString("album", ""))
                            .put("lyrics", ps.optString("lyrics", ""))
                            .put("moods", cleanStringJsonArray(ps.optJSONArray("moods")))
                            .put("favorite", ps.optBoolean("favorite", false))
                            .put("bpm", ps.optInt("bpm", 0).coerceIn(0, 350))
                            .put("audioFile", audioUrl)
                            .put("coverFile", coverUrl)
                            .put("createdAt", System.currentTimeMillis())

                        mobSongs.put(newSong)
                        pcToMobId[sid] = sid
                        mobToPcId[sid] = sid
                        syncDownloaded++
                        mobSongsDirty = true
                        unsavedDownloads++

                        // Persist incrementally every 5 songs so progress is never lost
                        if (unsavedDownloads >= 5) {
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
                            appContext, "sync", "Sync Mobil → PC ($step/$syncTotal)",
                            title, step, syncTotal, false
                        )
                        val mid = ms.optString("id")
                        val metaPayload = JSONObject()
                            .put("id", mid)
                            .put("title", title)
                            .put("artist", ms.optString("artist", ""))
                            .put("album", ms.optString("album", ""))
                            .put("lyrics", ms.optString("lyrics", ""))
                            .put("moods", cleanStringJsonArray(ms.optJSONArray("moods")))
                            .put("favorite", ms.optBoolean("favorite", false))
                            .put("bpm", ms.optInt("bpm", 0).coerceIn(0, 350))
                        val (uCode, _) = syncHttpRequest("$pcUrl/api/sync/upload-song", "POST", pin, metaPayload.toString(), 30000)
                        if (uCode in 200..299) {
                            var audioUploadOk = true
                            val mAudio = ms.optString("audioFile", "").trim()
                            if (mAudio.isNotEmpty() && mAudio != "null") {
                                val f = File(appContext.filesDir, mAudio.removePrefix("/"))
                                if (f.exists()) {
                                    audioUploadOk = syncUploadFile("$pcUrl/api/sync/upload-file/$mid/audio", pin, f)
                                }
                            }
                            val mCover = ms.optString("coverFile", "").trim()
                            if (mCover.isNotEmpty() && mCover != "null") {
                                val f = File(appContext.filesDir, mCover.removePrefix("/"))
                                if (f.exists()) syncUploadFile("$pcUrl/api/sync/upload-file/$mid/cover", pin, f)
                            }
                            if (audioUploadOk) {
                                pcToMobId[mid] = mid
                                mobToPcId[mid] = mid
                                syncUploaded++
                            } else {
                                syncFailed++
                            }
                        } else {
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

                // 3. Auto-repair missing audio/cover on matched pairs & merge metadata (BPM, lyrics, album), playlists & stats
                syncPhase = "Slučuji BPM, playlisty a statistiky"
                syncCurrent = syncTotal
                syncCurrentItem = "Dokončuji sloučení..."
                DownloadForegroundService.update(
                    appContext, "sync", "Pulse – Slučuji metadata",
                    "BPM, playlisty a statistiky...", syncTotal, syncTotal, false
                )

                val pcSongUpdates = JSONArray()
                for ((ps, ms) in matchedPairs) {
                    if (syncCancelRequested) break
                    val pid = ps.optString("id")
                    val mid = ms.optString("id")

                    // Repair missing audio/cover on Mobile if PC has it
                    if (doDownload) {
                        val mAudioRel = ms.optString("audioFile", "").trim()
                        val mAudioFile = if (mAudioRel.isNotEmpty() && mAudioRel != "null") File(appContext.filesDir, mAudioRel.removePrefix("/")) else null
                        val pcAudio = ps.optString("audioFile", "").trim()
                        if ((mAudioFile == null || !mAudioFile.exists()) && pcAudio.isNotEmpty() && pcAudio != "null") {
                            val fname = pcAudio.substringAfterLast('/')
                            if (fname.isNotEmpty()) {
                                val songDir = File(dataDir, mid).apply { mkdirs() }
                                val encName = encodeUrlPathSegment(fname)
                                if (syncDownloadFile("$pcUrl/api/sync/file/$pid/$encName", pin, File(songDir, fname))) {
                                    ms.put("audioFile", "/data/$mid/$fname")
                                    repairedCount++
                                }
                            }
                        }
                        val mCoverRel = ms.optString("coverFile", "").trim()
                        val mCoverFile = if (mCoverRel.isNotEmpty() && mCoverRel != "null") File(appContext.filesDir, mCoverRel.removePrefix("/")) else null
                        val pcCover = ps.optString("coverFile", "").trim()
                        if ((mCoverFile == null || !mCoverFile.exists()) && pcCover.isNotEmpty() && pcCover != "null") {
                            val fname = pcCover.substringAfterLast('/')
                            if (fname.isNotEmpty()) {
                                val songDir = File(dataDir, mid).apply { mkdirs() }
                                val encName = encodeUrlPathSegment(fname)
                                if (syncDownloadFile("$pcUrl/api/sync/file/$pid/$encName", pin, File(songDir, fname))) {
                                    ms.put("coverFile", "/data/$mid/$fname")
                                }
                            }
                        }
                    }

                    // Repair missing audio/cover on PC if Mobile has it
                    if (doUpload) {
                        val pcAudio = ps.optString("audioFile", "").trim()
                        val mAudioRel = ms.optString("audioFile", "").trim()
                        if ((pcAudio.isEmpty() || pcAudio == "null") && mAudioRel.isNotEmpty() && mAudioRel != "null") {
                            val f = File(appContext.filesDir, mAudioRel.removePrefix("/"))
                            if (f.exists() && syncUploadFile("$pcUrl/api/sync/upload-file/$pid/audio", pin, f)) {
                                repairedCount++
                            }
                        }
                        val pcCover = ps.optString("coverFile", "").trim()
                        val mCoverRel = ms.optString("coverFile", "").trim()
                        if ((pcCover.isEmpty() || pcCover == "null") && mCoverRel.isNotEmpty() && mCoverRel != "null") {
                            val f = File(appContext.filesDir, mCoverRel.removePrefix("/"))
                            if (f.exists()) syncUploadFile("$pcUrl/api/sync/upload-file/$pid/cover", pin, f)
                        }
                    }

                    val pcLrc = ps.optString("lyrics", "").trim()
                    val mobLrc = ms.optString("lyrics", "").trim()
                    val bestLrc = when {
                        pcLrc.contains(Regex("\\[\\d{1,2}:\\d{2}")) && !mobLrc.contains(Regex("\\[\\d{1,2}:\\d{2}")) -> pcLrc
                        mobLrc.contains(Regex("\\[\\d{1,2}:\\d{2}")) && !pcLrc.contains(Regex("\\[\\d{1,2}:\\d{2}")) -> mobLrc
                        mobLrc.length > pcLrc.length -> mobLrc
                        else -> pcLrc
                    }
                    val pcAlbum = ps.optString("album", "").trim()
                    val mobAlbum = ms.optString("album", "").trim()
                    val bestAlbum = mobAlbum.ifBlank { pcAlbum }
                    val pcBpm = ps.optInt("bpm", 0).coerceIn(0, 350)
                    val mobBpm = ms.optInt("bpm", 0).coerceIn(0, 350)
                    val bestBpm = when (mode) {
                        "mobile_to_pc" -> if (mobBpm > 0) mobBpm else pcBpm
                        else -> if (pcBpm > 0) pcBpm else mobBpm
                    }

                    if (doDownload) {
                        if (bestBpm > 0) ms.put("bpm", bestBpm)
                        if (bestLrc.isNotEmpty()) ms.put("lyrics", bestLrc)
                        if (bestAlbum.isNotEmpty()) ms.put("album", bestAlbum)
                    }

                    // Only send actual deltas back to PC so merge-meta stays fast and lightweight
                    if (doUpload) {
                        val upd = JSONObject().put("id", pid)
                        var hasDelta = false
                        if (bestBpm > 0 && bestBpm != pcBpm) { upd.put("bpm", bestBpm); hasDelta = true }
                        if (bestLrc.isNotEmpty() && bestLrc != pcLrc) { upd.put("lyrics", bestLrc); hasDelta = true }
                        if (bestAlbum.isNotEmpty() && pcAlbum.isEmpty()) { upd.put("album", bestAlbum); hasDelta = true }
                        if (hasDelta) pcSongUpdates.put(upd)
                    }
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
                    }
                    mobSongsDirty = false
                }

                val summaryParts = ArrayList<String>()
                if (doDownload) summaryParts.add("staženo z PC: $syncDownloaded")
                if (doUpload) summaryParts.add("nahráno na PC: $syncUploaded")
                if (repairedCount > 0) summaryParts.add("opraveno: $repairedCount")
                summaryParts.add("playlistů: $syncMergedPlaylists")
                if (syncFailed > 0) summaryParts.add("selhalo: $syncFailed")
                val summaryStr = summaryParts.joinToString(", ").replaceFirstChar { it.uppercase() }

                // Push merged meta back to PC ONLY when uploading or merging (never overwrite PC in pc_to_mobile mode!)
                if (doUpload) {
                    val pushPayload = JSONObject()
                        .put("songUpdates", pcSongUpdates)
                        .put("playlists", mergedPcPlaylists)
                        .put("stats", mergedPcStats)
                        .put("summary", summaryStr)
                    val (mmCode, mmRaw) = syncHttpRequest("$pcUrl/api/sync/merge-meta", "POST", pin, pushPayload.toString(), 60000)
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

    // ===================== ONLINE AUTO-TAG & BPM (MUSICBRAINZ + DEEZER + ITUNES) =====================
    private fun buildAutoTagStatusJson(): JSONObject = JSONObject()
        .put("state", autoTagState)
        .put("current", autoTagCurrent)
        .put("total", autoTagTotal)
        .put("currentTitle", autoTagCurrentTitle)
        .put("updated", autoTagUpdated)
        .put("skipped", autoTagSkipped)
        .put("failed", autoTagFailed)
        .put("error", autoTagError)

    private fun cleanAutoTagPrimaryArtist(artist: String): String {
        val a = artist.replace(Regex("\\s*-\\s*Topic$"), "").trim()
        if (a.isEmpty()) return ""
        val first = a.split(Regex("\\s*(?:,|;|&|\\bfeat\\.?\\b|\\bft\\.?\\b|\\bwith\\b|/)\\s*", RegexOption.IGNORE_CASE))
            .firstOrNull().orEmpty().trim()
        return first.replace(Regex("\\s*\\([^)]*\\)"), "").trim()
    }

    private fun cleanAutoTagTitle(title: String): String {
        var t = title.replace(Regex("\\s*[\\(\\[][^\\)\\]]*[\\)\\]]"), " ")
        t = t.replace(Regex("\\s+(?:feat\\.?|ft\\.?|with)\\s+.*$", RegexOption.IGNORE_CASE), "")
        t = t.split(Regex("\\s*[|｜]\\s*")).firstOrNull().orEmpty()
        t = t.split(Regex("\\s+l\\s+")).firstOrNull().orEmpty()
        return t.replace(Regex("\\s+"), " ").trim()
    }

    private data class LocalAudioFeatures(val bpm: Int, val rms: Double, val zcr: Double, val beatStrength: Double)

    private fun analyzeLocalAudioFeatures(audioFile: File?): LocalAudioFeatures {
        if (audioFile == null || !audioFile.exists() || !audioFile.isFile) return LocalAudioFeatures(0, 0.0, 0.0, 0.0)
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
            if (trackIdx < 0 || format == null) return LocalAudioFeatures(0, 0.0, 0.0, 0.0)
            extractor.selectTrack(trackIdx)
            val mime = format.getString(MediaFormat.KEY_MIME) ?: return LocalAudioFeatures(0, 0.0, 0.0, 0.0)
            var sampleRate = if (format.containsKey(MediaFormat.KEY_SAMPLE_RATE)) format.getInteger(MediaFormat.KEY_SAMPLE_RATE) else 44100
            var channels = if (format.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) format.getInteger(MediaFormat.KEY_CHANNEL_COUNT) else 2
            val durationUs = if (format.containsKey(MediaFormat.KEY_DURATION)) format.getLong(MediaFormat.KEY_DURATION) else 0L
            if (durationUs > 40_000_000L) {
                extractor.seekTo(18_000_000L, MediaExtractor.SEEK_TO_CLOSEST_SYNC)
            }

            codec = MediaCodec.createDecoderByType(mime)
            codec.configure(format, null, null, 0)
            codec.start()

            val targetFrames = 1500 // ~35 sec at ~43 fps
            val energyList = DoubleArray(targetFrames)
            var frameCount = 0
            var hopSize = maxOf(256, (sampleRate * 0.0232).toInt())
            var hopAccSq = 0.0
            var hopSamples = 0
            var totalSq = 0.0
            var totalSamples = 0L
            var totalZcr = 0L
            var prevS = 0

            val info = MediaCodec.BufferInfo()
            var inputDone = false
            var outputDone = false
            var loops = 0

            while (!outputDone && frameCount < targetFrames && loops < 6000) {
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
                            codec.queueInputBuffer(inIdx, 0, sz, extractor.sampleTime, 0)
                            extractor.advance()
                        }
                    }
                }
                val outIdx = codec.dequeueOutputBuffer(info, 5000)
                if (outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                    val of = codec.outputFormat
                    if (of.containsKey(MediaFormat.KEY_SAMPLE_RATE)) {
                        sampleRate = of.getInteger(MediaFormat.KEY_SAMPLE_RATE)
                        hopSize = maxOf(256, (sampleRate * 0.0232).toInt())
                    }
                    if (of.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) channels = maxOf(1, of.getInteger(MediaFormat.KEY_CHANNEL_COUNT))
                } else if (outIdx >= 0) {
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
                            mono /= ch
                            idx += ch
                            val v = mono / 32768.0
                            hopAccSq += v * v
                            totalSq += v * v
                            totalSamples++
                            if ((mono >= 0 && prevS < 0) || (mono < 0 && prevS >= 0)) totalZcr++
                            prevS = mono
                            hopSamples++
                            if (hopSamples >= hopSize) {
                                energyList[frameCount++] = Math.sqrt(hopAccSq / hopSamples)
                                hopAccSq = 0.0
                                hopSamples = 0
                            }
                        }
                    }
                    codec.releaseOutputBuffer(outIdx, false)
                    if ((info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) outputDone = true
                }
            }

            if (frameCount < 100 || totalSamples < 1000L) return LocalAudioFeatures(0, 0.0, 0.0, 0.0)
            val rms = Math.sqrt(totalSq / totalSamples)
            val zcr = totalZcr.toDouble() / totalSamples

            val onset = DoubleArray(frameCount)
            var onsetMean = 0.0
            for (f in 1 until frameCount) {
                val d = Math.log(1.0 + 20.0 * energyList[f]) - Math.log(1.0 + 20.0 * energyList[f - 1])
                onset[f] = if (d > 0.0) d else 0.0
                onsetMean += onset[f]
            }
            onsetMean /= frameCount
            var onsetVar = 0.0
            for (f in 0 until frameCount) {
                val dv = onset[f] - onsetMean
                onset[f] = dv
                onsetVar += dv * dv
            }
            if (onsetVar < 1e-9) return LocalAudioFeatures(0, rms, zcr, 0.0)

            val fps = sampleRate.toDouble() / hopSize
            val minLag = Math.floor(fps * 60.0 / 185.0).toInt().coerceAtLeast(1)
            val maxLag = minOf(frameCount / 2 - 1, Math.ceil(fps * 60.0 / 68.0).toInt())
            var bestScore = -1.0
            var bestLag = minLag
            var rawMaxCorr = 0.0

            for (lag in minLag..maxLag) {
                var corr = 0.0
                val cnt = frameCount - lag
                for (f in 0 until cnt) corr += onset[f] * onset[f + lag]
                val normCorr = (corr / cnt) / (onsetVar / frameCount)
                if (normCorr > rawMaxCorr) rawMaxCorr = normCorr
                val candBpm = 60.0 * fps / lag
                val logDist = Math.log(candBpm / 118.0)
                val prior = Math.exp(-0.5 * (logDist / 0.42) * (logDist / 0.42))
                var harm = 0.0
                if (lag * 2 < frameCount / 2) {
                    var c2 = 0.0
                    val cnt2 = frameCount - lag * 2
                    for (f in 0 until cnt2) c2 += onset[f] * onset[f + lag * 2]
                    harm = (c2 / cnt2) / (onsetVar / frameCount)
                }
                val score = (normCorr + 0.35 * maxOf(0.0, harm)) * prior
                if (score > bestScore) { bestScore = score; bestLag = lag }
            }
            var bpm = Math.round(60.0 * fps / bestLag).toInt()
            while (bpm in 1..71) bpm *= 2
            while (bpm > 182) bpm = Math.round(bpm / 2.0).toInt()
            return LocalAudioFeatures(bpm, rms, zcr, maxOf(0.0, rawMaxCorr))
        } catch (_: Exception) {
            return LocalAudioFeatures(0, 0.0, 0.0, 0.0)
        } finally {
            try { codec?.stop() } catch (_: Exception) {}
            try { codec?.release() } catch (_: Exception) {}
            try { extractor.release() } catch (_: Exception) {}
        }
    }

    private fun findSongMoodsAndBpm(
        title: String,
        artist: String,
        respectRateLimit: Boolean,
        audioFile: File? = null
    ): JSONObject {
        val cleanTitle = cleanAutoTagTitle(title).ifEmpty { title.trim() }
        val cleanArtist = cleanAutoTagPrimaryArtist(artist)

        val rawTags = LinkedHashSet<String>()
        val sources = LinkedHashSet<String>()
        var bpm = 0
        var audioRms = 0.0
        var audioZcr = 0.0
        var audioBeat = 0.0

        fun addRawTag(v: String?) {
            val c = v?.trim()?.lowercase().orEmpty()
            if (c.length in 2..40) rawTags.add(c)
        }

        // 1. Deezer API (BPM + genre, with title-only fallback)
        if (cleanTitle.isNotEmpty()) {
            try {
                val queries = ArrayList<String>()
                if (cleanArtist.isNotEmpty()) queries.add("$cleanArtist $cleanTitle")
                queries.add(cleanTitle)
                var firstHit: JSONObject? = null
                for (dzQ in queries) {
                    val dzRaw = httpGet("https://api.deezer.com/search?q=${urlEnc(dzQ)}&limit=3", emptyMap(), 6500)
                    if (dzRaw != null) {
                        val data = JSONObject(dzRaw).optJSONArray("data")
                        if (data != null && data.length() > 0) {
                            firstHit = data.getJSONObject(0)
                            break
                        }
                    }
                }
                if (firstHit != null) {
                    val trackId = firstHit.optLong("id", 0L)
                    if (trackId > 0L) {
                        val trRaw = httpGet("https://api.deezer.com/track/$trackId", emptyMap(), 6500)
                        if (trRaw != null) {
                            val trObj = JSONObject(trRaw)
                            val b = trObj.optDouble("bpm", 0.0)
                            if (b > 30.0) {
                                bpm = Math.round(b).toInt()
                                sources.add("Deezer")
                            }
                            val albId = trObj.optJSONObject("album")?.optLong("id", 0L)
                                ?: firstHit.optJSONObject("album")?.optLong("id", 0L) ?: 0L
                            if (albId > 0L) {
                                val alRaw = httpGet("https://api.deezer.com/album/$albId", emptyMap(), 6000)
                                if (alRaw != null) {
                                    val gArr = JSONObject(alRaw).optJSONObject("genres")?.optJSONArray("data")
                                    if (gArr != null) {
                                        for (i in 0 until gArr.length()) {
                                            addRawTag(gArr.optJSONObject(i)?.optString("name"))
                                        }
                                        if (gArr.length() > 0) sources.add("Deezer")
                                    }
                                }
                            }
                        }
                    }
                }
            } catch (_: Exception) {}

            // 2. MusicBrainz API (community listener tags)
            try {
                if (respectRateLimit) Thread.sleep(850)
                val escT = cleanTitle.replace("\"", "")
                val escA = cleanArtist.replace("\"", "")
                val mbQ = if (escA.isNotEmpty()) "recording:\"$escT\" AND artist:\"$escA\"" else "recording:\"$escT\""
                val mbHeaders = hashMapOf(
                    "User-Agent" to "PulseMusicPlayer/3.1 (https://github.com/pulse-music)",
                    "Accept" to "application/json"
                )
                val mbRaw = httpGet("https://musicbrainz.org/ws/2/recording/?query=${urlEnc(mbQ)}&limit=3&fmt=json", mbHeaders, 6500)
                if (mbRaw != null) {
                    val recs = JSONObject(mbRaw).optJSONArray("recordings")
                    if (recs != null && recs.length() > 0) {
                        var gotMbTag = false
                        var firstArtistId = ""
                        for (i in 0 until minOf(2, recs.length())) {
                            val rec = recs.optJSONObject(i) ?: continue
                            if (firstArtistId.isEmpty()) {
                                firstArtistId = rec.optJSONArray("artist-credit")?.optJSONObject(0)
                                    ?.optJSONObject("artist")?.optString("id", "").orEmpty()
                            }
                            val tags = rec.optJSONArray("tags") ?: continue
                            val list = ArrayList<Pair<String, Int>>()
                            for (j in 0 until tags.length()) {
                                val tg = tags.optJSONObject(j) ?: continue
                                val nm = tg.optString("name", "").trim()
                                if (nm.isNotEmpty()) list.add(nm to tg.optInt("count", 1))
                            }
                            list.sortedByDescending { it.second }.take(8).forEach {
                                addRawTag(it.first); gotMbTag = true
                            }
                        }
                        if (!gotMbTag && firstArtistId.isNotEmpty()) {
                            if (respectRateLimit) Thread.sleep(850)
                            val artRaw = httpGet("https://musicbrainz.org/ws/2/artist/$firstArtistId?inc=tags&fmt=json", mbHeaders, 6500)
                            if (artRaw != null) {
                                val tags = JSONObject(artRaw).optJSONArray("tags")
                                if (tags != null) {
                                    val list = ArrayList<Pair<String, Int>>()
                                    for (j in 0 until tags.length()) {
                                        val tg = tags.optJSONObject(j) ?: continue
                                        val nm = tg.optString("name", "").trim()
                                        if (nm.isNotEmpty()) list.add(nm to tg.optInt("count", 1))
                                    }
                                    list.sortedByDescending { it.second }.take(8).forEach {
                                        addRawTag(it.first); gotMbTag = true
                                    }
                                }
                            }
                        }
                        if (gotMbTag) sources.add("MusicBrainz")
                    }
                }
            } catch (_: Exception) {}

            // 3. iTunes Search API fallback (with title-only retry)
            if (rawTags.size < 2) {
                try {
                    val queries = ArrayList<String>()
                    if (cleanArtist.isNotEmpty()) queries.add("$cleanArtist $cleanTitle")
                    queries.add(cleanTitle)
                    for (itQ in queries) {
                        val itRaw = httpGet("https://itunes.apple.com/search?term=${urlEnc(itQ)}&entity=song&limit=2", emptyMap(), 6000)
                        if (itRaw != null) {
                            val res = JSONObject(itRaw).optJSONArray("results")
                            if (res != null && res.length() > 0) {
                                val g = res.optJSONObject(0)?.optString("primaryGenreName", "").orEmpty()
                                if (g.isNotEmpty()) {
                                    addRawTag(g)
                                    sources.add("iTunes")
                                    break
                                }
                            }
                        }
                    }
                } catch (_: Exception) {}
            }
        }

        // 4. Native Android MediaCodec Audio DSP (BPM + RMS Energy + Brightness) when BPM or tags are missing
        if (audioFile != null && (bpm <= 0 || rawTags.size < 2)) {
            val feat = analyzeLocalAudioFeatures(audioFile)
            if (bpm <= 0 && feat.bpm > 0) bpm = feat.bpm
            audioRms = feat.rms
            audioZcr = feat.zcr
            audioBeat = feat.beatStrength
            if (feat.bpm > 0 || feat.rms > 0.0) sources.add("Audio DSP")
        }

        val titleLower = "$title $artist".lowercase()
        if (Regex("phonk").containsMatchIn(titleLower)) addRawTag("phonk")
        if (Regex("lo-?fi|chillhop").containsMatchIn(titleLower)) addRawTag("lofi")
        if (Regex("slowed|reverb").containsMatchIn(titleLower)) { addRawTag("chill"); addRawTag("night") }
        if (Regex("nightcore|sped\\s*up").containsMatchIn(titleLower)) { addRawTag("nightcore"); addRawTag("energetic") }
        if (Regex("soundtrack|ost|fnaf|doors|arcane|league\\s*of\\s*legends|undertale|hazbin").containsMatchIn(titleLower)) { addRawTag("soundtrack"); addRawTag("gaming") }

        val scores = linkedMapOf(
            "Phonk" to 0, "Lofi" to 0, "Chill" to 0, "Noční jízda" to 0, "Smutné" to 0,
            "Gym" to 0, "Energie" to 0, "Party" to 0, "Focus" to 0, "Gaming" to 0
        )
        fun addScore(k: String, d: Int) { scores[k] = (scores[k] ?: 0) + d }

        for (t in rawTags) {
            if (Regex("phonk|memphis").containsMatchIn(t)) { addScore("Phonk", 5); addScore("Gym", 2) }
            if (Regex("lo-?fi|chillhop|study\\s*beat").containsMatchIn(t)) { addScore("Lofi", 5); addScore("Chill", 2); addScore("Focus", 2) }
            if (Regex("chill|ambient|downtempo|dream|calm|relax|soft|acoustic|bossa|lounge|folk|easy\\s*listening").containsMatchIn(t)) addScore("Chill", 4)
            if (Regex("synthwave|retrowave|darkwave|vaporwave|night|midnight|cyberpunk|outrun|coldwave|atmospheric|shoegaze|dark\\s*pop|trap\\s*soul|alt\\s*r&b").containsMatchIn(t)) addScore("Noční jízda", 4)
            if (Regex("sad|melanchol|emo|depress|heartbreak|ballad|slowcore|post-punk|gothic|grunge").containsMatchIn(t)) addScore("Smutné", 4)
            if (Regex("workout|gym|hardstyle|hardcore|metal|thrash|drill|aggressive|rage|industrial|hard\\s*rock").containsMatchIn(t)) { addScore("Gym", 4); addScore("Energie", 3) }
            if (Regex("energetic|upbeat|hype|drum\\s*and\\s*bass|dnb|dubstep|punk|rock|alternative|rap|hip[\\s/-]?hop|trap|indie").containsMatchIn(t)) addScore("Energie", 3)
            if (Regex("party|dance|club|house|disco|eurodance|reggaeton|funk|latin|edm|eurovision").containsMatchIn(t)) { addScore("Party", 4); addScore("Energie", 1) }
            if (Regex("study|focus|instrumental|classical|piano|soundtrack|score|minimal|post-rock|jazz|musicals|film").containsMatchIn(t)) addScore("Focus", 3)
            if (Regex("gaming|video\\s*game|chiptune|glitch|future\\s*bass|hyperpop|nightcore|synthpop|electro").containsMatchIn(t)) { addScore("Gaming", 3); addScore("Energie", 1) }
            if (Regex("^pop$|dance\\s*pop|k-?pop|french\\s*pop|europop").containsMatchIn(t)) {
                if (bpm >= 114) { addScore("Party", 3); addScore("Energie", 2) } else if (bpm in 1..95) { addScore("Chill", 2); addScore("Noční jízda", 2) } else { addScore("Energie", 2); addScore("Party", 2) }
            }
            if (Regex("r&b|rnb|soul").containsMatchIn(t)) {
                if (bpm in 1..105) { addScore("Chill", 3); addScore("Noční jízda", 2) } else addScore("Chill", 2)
            }
            if (Regex("electronic").containsMatchIn(t)) {
                if (bpm >= 126) { addScore("Energie", 3); addScore("Gaming", 2) } else if (bpm in 1..105) addScore("Noční jízda", 3) else { addScore("Party", 2); addScore("Energie", 2) }
            }
        }

        if (bpm >= 140) { addScore("Energie", 3); addScore("Gym", 2) }
        else if (bpm >= 120) { addScore("Energie", 2); addScore("Party", 2) }
        else if (bpm in 96..119) { addScore("Noční jízda", 2); addScore("Chill", 1) }
        else if (bpm in 1..95) { addScore("Chill", 3); addScore("Noční jízda", 1) }

        if (audioRms > 0.0) {
            if (audioRms >= 0.24 && bpm >= 118) { addScore("Energie", 2); addScore("Gym", 2) }
            else if (audioRms >= 0.22 && audioBeat >= 0.35) { addScore("Energie", 2); addScore("Party", 1) }
            else if (audioRms <= 0.13) { addScore("Chill", 2); if (bpm in 1..94) addScore("Smutné", 2) else addScore("Focus", 1) }
            if (audioZcr >= 0.16 && audioRms >= 0.18) { addScore("Energie", 1); addScore("Gaming", 1) }
            if (audioZcr <= 0.095 && bpm in 1..105) { addScore("Noční jízda", 2); addScore("Chill", 1) }
        }

        var picked = scores.entries.filter { it.value >= 2 }.sortedByDescending { it.value }.take(3).map { it.key }
        if (picked.isEmpty()) {
            picked = scores.entries.filter { it.value > 0 }.sortedByDescending { it.value }.take(2).map { it.key }
        }

        val moodsArr = JSONArray()
        picked.forEach { moodsArr.put(it) }
        val rawArr = JSONArray()
        rawTags.take(8).forEach { rawArr.put(it) }

        return JSONObject()
            .put("moods", moodsArr)
            .put("bpm", bpm)
            .put("rawTags", rawArr)
            .put("source", sources.joinToString(" + "))
    }

    private fun startAutoTagAll(onlyMissing: Boolean, overwrite: Boolean) {
        autoTagState = "running"
        autoTagCurrent = 0
        autoTagTotal = 0
        autoTagCurrentTitle = "Spouštím automatické tagování..."
        autoTagUpdated = 0
        autoTagSkipped = 0
        autoTagFailed = 0
        autoTagError = ""
        autoTagCancelRequested = false

        DownloadForegroundService.update(
            appContext, "autotag", "Pulse – Auto-tag (Nálady & BPM)",
            "Připravuji skladby...", 0, 0, true
        )

        val pool = executor ?: return
        pool.execute {
            try {
                val snapshot = synchronized(jsonLock) { readJsonArray(songsJsonFile) }
                autoTagTotal = snapshot.length()
                for (i in 0 until snapshot.length()) {
                    if (autoTagCancelRequested) break
                    autoTagCurrent = i + 1
                    val item = snapshot.getJSONObject(i)
                    val sid = item.optString("id")
                    val title = item.optString("title", "Skladba ${i + 1}")
                    val artist = item.optString("artist", "")
                    autoTagCurrentTitle = if (artist.isNotBlank()) "$artist – $title" else title

                    DownloadForegroundService.update(
                        appContext, "autotag", "Auto-tag ($autoTagCurrent/$autoTagTotal)",
                        autoTagCurrentTitle, autoTagCurrent, autoTagTotal, false
                    )

                    val hasMoods = (item.optJSONArray("moods")?.length() ?: 0) > 0
                    val hasBpm = item.optInt("bpm", 0) > 0
                    if (onlyMissing && hasMoods && hasBpm) {
                        autoTagSkipped++
                        continue
                    }

                    try {
                        val afStr = item.optString("audioFile", "").trim()
                        val audioFileObj = if (afStr.isNotEmpty() && afStr != "null") {
                            File(appContext.filesDir, afStr.removePrefix("/")).takeIf { it.exists() && it.isFile }
                        } else null
                        val res = findSongMoodsAndBpm(title, artist, true, audioFileObj)
                        if (autoTagCancelRequested) break
                        val foundMoods = res.optJSONArray("moods") ?: JSONArray()
                        val foundBpm = res.optInt("bpm", 0)
                        if (foundMoods.length() > 0 || foundBpm > 0) {
                            synchronized(jsonLock) {
                                val arr = readJsonArray(songsJsonFile)
                                for (k in 0 until arr.length()) {
                                    val target = arr.getJSONObject(k)
                                    if (target.optString("id") == sid) {
                                        if (foundMoods.length() > 0) {
                                            val merged = JSONArray()
                                            val seen = HashSet<String>()
                                            if (!overwrite) {
                                                target.optJSONArray("moods")?.let { old ->
                                                    for (j in 0 until old.length()) {
                                                        val v = old.optString(j).trim()
                                                        if (v.isNotEmpty() && seen.add(v.lowercase())) merged.put(v)
                                                    }
                                                }
                                            }
                                            for (j in 0 until foundMoods.length()) {
                                                val v = foundMoods.optString(j).trim()
                                                if (v.isNotEmpty() && seen.add(v.lowercase())) merged.put(v)
                                            }
                                            target.put("moods", merged)
                                        }
                                        if (foundBpm > 0 && (overwrite || target.optInt("bpm", 0) <= 0)) {
                                            target.put("bpm", foundBpm)
                                        }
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
            } catch (e: Exception) {
                autoTagError = e.message ?: "Auto-tagování selhalo."
                autoTagState = if (autoTagCancelRequested) "cancelled" else "error"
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
