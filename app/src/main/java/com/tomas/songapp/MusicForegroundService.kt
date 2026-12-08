package com.tomas.songapp

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.AudioManager
import android.media.audiofx.EnvironmentalReverb
import android.media.audiofx.PresetReverb
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.support.v4.media.MediaMetadataCompat
import android.support.v4.media.session.MediaSessionCompat
import android.support.v4.media.session.PlaybackStateCompat
import androidx.annotation.OptIn
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.media.app.NotificationCompat.MediaStyle
import androidx.media3.common.AudioAttributes
import androidx.media3.common.AuxEffectInfo
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionParameters
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.nio.charset.StandardCharsets
import java.security.SecureRandom
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt

@OptIn(UnstableApi::class)
class MusicForegroundService : Service() {

    companion object {
        const val CHANNEL_ID = "song_app_playback"
        const val NOTIF_ID = 1001
        const val ACTION_INIT = "com.tomas.songapp.INIT_ENGINE"
        const val ACTION_STOP = "com.tomas.songapp.STOP_PLAYBACK"
        const val ACTION_PREV = "com.tomas.songapp.MEDIA_PREV"
        const val ACTION_TOGGLE = "com.tomas.songapp.MEDIA_TOGGLE"
        const val ACTION_NEXT = "com.tomas.songapp.MEDIA_NEXT"

        @Volatile
        var instance: MusicForegroundService? = null
            private set

        @Volatile
        var onStateChanged: ((String) -> Unit)? = null

        @Volatile
        var onStatsChanged: ((String) -> Unit)? = null

        private val mainHandler = Handler(Looper.getMainLooper())
        private val pendingActions = CopyOnWriteArrayList<(MusicForegroundService) -> Unit>()

        fun dispatch(context: Context, startForegroundIfNeeded: Boolean = false, block: (MusicForegroundService) -> Unit) {
            mainHandler.post {
                val svc = instance
                if (svc != null) {
                    block(svc)
                } else {
                    pendingActions.add(block)
                    val intent = Intent(context.applicationContext, MusicForegroundService::class.java).apply {
                        action = ACTION_INIT
                    }
                    try {
                        if (startForegroundIfNeeded && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            intent.putExtra("fg", true)
                            ContextCompat.startForegroundService(context.applicationContext, intent)
                        } else {
                            context.applicationContext.startService(intent)
                        }
                    } catch (_: Exception) {
                        try {
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                                intent.putExtra("fg", true)
                                ContextCompat.startForegroundService(context.applicationContext, intent)
                            }
                        } catch (_: Exception) {}
                    }
                }
            }
        }
    }

    private data class SongEntry(
        val id: String,
        val title: String,
        val artist: String,
        val album: String,
        val audioFile: String,
        val coverFile: String
    )

    private data class SongStat(
        var playCount: Int = 0,
        var totalSeconds: Long = 0L,
        var lastPlayedAt: Long = 0L
    )

    private val handler = Handler(Looper.getMainLooper())
    private val rng = SecureRandom()
    private val ioLock = Any()

    private lateinit var dataDir: File
    private lateinit var songsFile: File
    private lateinit var playlistsFile: File
    private lateinit var statsFile: File
    private lateinit var shuffleFile: File
    private lateinit var settingsFile: File

    private lateinit var exoPlayer: ExoPlayer
    private lateinit var mediaSession: MediaSessionCompat
    private lateinit var audioManager: AudioManager
    private var preMuteStreamVolume: Int = 5

    private val volumeReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action == "android.media.VOLUME_CHANGED_ACTION") {
                if (::exoPlayer.isInitialized && ::audioManager.isInitialized) {
                    syncExoVolumeWithDevice()
                    emitStateChanged()
                }
            }
        }
    }

    private var envReverb: EnvironmentalReverb? = null
    private var presetReverb: PresetReverb? = null

    private var songsList: List<SongEntry> = emptyList()
    private var songMap: Map<String, SongEntry> = emptyMap()
    private var playlistSongIds: Map<String, List<String>> = emptyMap()
    private val statsMap = LinkedHashMap<String, SongStat>()

    // Playback state
    private var currentSongId: String? = null
    private var queuePlaylistId: String? = null
    private var sortBy: String = "newest"
    private var shuffleEnabled: Boolean = false
    private var repeatMode: String = "off" // off | all | one
    private var pitchSemitones: Int = 0
    private var reverbPercent: Int = 0
    private var volumeLevel: Float = 0.4f
    private var isMuted: Boolean = false
    private var pauseOnDisconnect: Boolean = true
    private var lightweightCoversOff: Boolean = false
    private var loopAMs: Long = -1L
    private var loopBMs: Long = -1L

    // 100% Full-Cycle Shuffle Bag + 80% Cross-Cycle Cooldown + Bidirectional History
    private val shuffleHistory = ArrayList<String>()
    private var shuffleCursor: Int = -1
    private val shuffleBags = HashMap<String, MutableList<String>>()
    private val upNextQueue = ArrayList<String>()

    // Listening time accumulator (accurate real playback seconds)
    private var listenStartWallMs: Long = 0L
    private var listenSongId: String? = null
    private var playCountedForSongId: String? = null

    // Notification / cover cache
    private var isInForeground = false
    private var cachedCoverPath = ""
    private var cachedCoverBitmap: Bitmap? = null

    private val abLoopTicker = object : Runnable {
        override fun run() {
            if (loopAMs >= 0L && loopBMs > loopAMs && exoPlayer.isPlaying) {
                if (exoPlayer.currentPosition >= loopBMs) {
                    exoPlayer.seekTo(loopAMs)
                }
                handler.postDelayed(this, 220L)
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        dataDir = File(filesDir, "data").apply { if (!exists()) mkdirs() }
        songsFile = File(dataDir, "songs.json")
        playlistsFile = File(dataDir, "playlists.json")
        statsFile = File(dataDir, "stats.json")
        shuffleFile = File(dataDir, "shuffle_state.json")
        settingsFile = File(dataDir, "settings.json")

        createChannel()
        reloadLibraryFromDisk()
        loadStatsFromDisk()
        loadShuffleFromDisk()
        loadInitialPrefsFromSettings()

        audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager

        // No audio ducking on system notifications (handleAudioFocus = false),
        // native automatic pause on headphone/BT disconnect (setHandleAudioBecomingNoisy),
        // and native ExoPlayer WakeLock (WAKE_MODE_LOCAL)
        val audioAttrs = AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
            .build()

        exoPlayer = ExoPlayer.Builder(this)
            .setAudioAttributes(audioAttrs, false)
            .build()
            .apply {
                setHandleAudioBecomingNoisy(pauseOnDisconnect)
                setWakeMode(C.WAKE_MODE_LOCAL)
            }

        applyOffloadPreference()
        syncExoVolumeWithDevice()

        val volFilter = IntentFilter("android.media.VOLUME_CHANGED_ACTION")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(volumeReceiver, volFilter, Context.RECEIVER_EXPORTED)
        } else {
            registerReceiver(volumeReceiver, volFilter)
        }

        exoPlayer.addListener(object : Player.Listener {
            override fun onPlaybackStateChanged(playbackState: Int) {
                if (playbackState == Player.STATE_ENDED) {
                    flushListeningTime(saveToDisk = true)
                    handleTrackEnded()
                } else if (playbackState == Player.STATE_READY) {
                    updateMediaSessionAndNotification()
                    emitStateChanged()
                }
            }

            override fun onIsPlayingChanged(isPlaying: Boolean) {
                if (isPlaying) {
                    startListeningClock()
                    if (loopAMs >= 0L && loopBMs > loopAMs) {
                        handler.removeCallbacks(abLoopTicker)
                        handler.postDelayed(abLoopTicker, 220L)
                    }
                } else {
                    flushListeningTime(saveToDisk = true)
                    handler.removeCallbacks(abLoopTicker)
                    persistLastPositionQuick()
                }
                updateMediaSessionAndNotification()
                emitStateChanged()
            }

            override fun onAudioSessionIdChanged(audioSessionId: Int) {
                if (reverbPercent > 0) {
                    applyNativeReverb()
                }
            }
        })

        mediaSession = MediaSessionCompat(this, "PulseMediaSession").apply {
            setCallback(object : MediaSessionCompat.Callback() {
                override fun onPlay() { resumePlayback() }
                override fun onPause() { pausePlayback() }
                override fun onSkipToNext() { playAdjacent(1, false) }
                override fun onSkipToPrevious() { playAdjacent(-1, false) }
                override fun onSeekTo(pos: Long) { seekTo(pos) }
            })
            isActive = true
        }

        instance = this
        // Drain any commands queued before service creation finished
        val queued = ArrayList(pendingActions)
        pendingActions.clear()
        for (cmd in queued) {
            try { cmd(this) } catch (_: Exception) {}
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.getBooleanExtra("fg", false) == true && !isInForeground) {
            val song = currentSongId?.let { songMap[it] }
            val notif = buildNotification(
                song?.title?.ifBlank { "Pulse" } ?: "Pulse",
                song?.artist?.ifBlank { "Připraveno k přehrávání" } ?: "Připraveno k přehrávání",
                null,
                exoPlayer.isPlaying
            )
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
                } else {
                    startForeground(NOTIF_ID, notif)
                }
                isInForeground = true
            } catch (_: Exception) {}
        }
        when (intent?.action) {
            ACTION_PREV -> playAdjacent(-1, false)
            ACTION_TOGGLE -> togglePlayPause()
            ACTION_NEXT -> playAdjacent(1, false)
            ACTION_STOP -> {
                flushListeningTime(saveToDisk = true)
                persistShuffleToDisk()
                exoPlayer.stop()
                releaseReverbEffects()
                mediaSession.isActive = false
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    stopForeground(STOP_FOREGROUND_REMOVE)
                } else {
                    @Suppress("DEPRECATION")
                    stopForeground(true)
                }
                isInForeground = false
                stopSelf()
                return START_NOT_STICKY
            }
        }
        return START_STICKY
    }

    override fun onDestroy() {
        instance = null
        try { unregisterReceiver(volumeReceiver) } catch (_: Exception) {}
        handler.removeCallbacksAndMessages(null)
        flushListeningTime(saveToDisk = true)
        persistShuffleToDisk()
        releaseReverbEffects()
        try { exoPlayer.release() } catch (_: Exception) {}
        try {
            mediaSession.isActive = false
            mediaSession.release()
        } catch (_: Exception) {}
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    // ===================== PUBLIC NATIVE COMMAND API (CALLED ON MAIN THREAD) =====================

    fun reloadLibraryFromDisk() {
        synchronized(ioLock) {
            val loadedSongs = ArrayList<SongEntry>()
            val map = LinkedHashMap<String, SongEntry>()
            try {
                if (songsFile.exists()) {
                    val arr = JSONArray(songsFile.readText(StandardCharsets.UTF_8).ifBlank { "[]" })
                    for (i in 0 until arr.length()) {
                        val o = arr.optJSONObject(i) ?: continue
                        val id = o.optString("id", "").trim()
                        if (id.isEmpty()) continue
                        val entry = SongEntry(
                            id = id,
                            title = o.optString("title", "Bez názvu"),
                            artist = o.optString("artist", ""),
                            album = o.optString("album", ""),
                            audioFile = if (o.isNull("audioFile")) "" else o.optString("audioFile", ""),
                            coverFile = if (o.isNull("coverFile")) "" else o.optString("coverFile", "")
                        )
                        loadedSongs.add(entry)
                        map[id] = entry
                    }
                }
            } catch (_: Exception) {}

            val plMap = HashMap<String, List<String>>()
            try {
                if (playlistsFile.exists()) {
                    val arr = JSONArray(playlistsFile.readText(StandardCharsets.UTF_8).ifBlank { "[]" })
                    for (i in 0 until arr.length()) {
                        val o = arr.optJSONObject(i) ?: continue
                        val pid = o.optString("id", "").trim()
                        if (pid.isEmpty()) continue
                        val idsArr = o.optJSONArray("songIds")
                        val ids = ArrayList<String>()
                        if (idsArr != null) {
                            for (j in 0 until idsArr.length()) {
                                val sid = idsArr.optString(j, "").trim()
                                if (sid.isNotEmpty() && map.containsKey(sid)) ids.add(sid)
                            }
                        }
                        plMap[pid] = ids
                    }
                }
            } catch (_: Exception) {}

            songsList = loadedSongs
            songMap = map
            playlistSongIds = plMap

            // Clean deleted songs from shuffle history & bags
            if (shuffleHistory.isNotEmpty()) {
                var removedBefore = 0
                val kept = ArrayList<String>(shuffleHistory.size)
                for (i in shuffleHistory.indices) {
                    val sid = shuffleHistory[i]
                    if (map.containsKey(sid)) kept.add(sid)
                    else if (i <= shuffleCursor) removedBefore++
                }
                shuffleHistory.clear()
                shuffleHistory.addAll(kept)
                shuffleCursor = min(shuffleHistory.size - 1, shuffleCursor - removedBefore)
            }
            for ((_, bag) in shuffleBags) {
                bag.retainAll { map.containsKey(it) }
            }
            upNextQueue.retainAll { map.containsKey(it) }
        }
    }

    fun playSong(songId: String, queuePlId: String?, recordHistory: Boolean = true, autoPlay: Boolean = true, seekMs: Long = 0L) {
        if (!songMap.containsKey(songId)) reloadLibraryFromDisk()
        val song = songMap[songId] ?: return
        if (song.audioFile.isBlank()) return

        if (queuePlId != null) {
            queuePlaylistId = queuePlId.ifBlank { null }
        }

        if (currentSongId == songId && autoPlay && seekMs <= 0L) {
            if (exoPlayer.isPlaying) pausePlayback() else resumePlayback()
            return
        }

        flushListeningTime(saveToDisk = true)
        currentSongId = songId
        playCountedForSongId = null
        loopAMs = -1L
        loopBMs = -1L
        handler.removeCallbacks(abLoopTicker)

        if (recordHistory) {
            recordShuffleHistory(songId)
        }

        val file = resolveLocalFile(song.audioFile)
        val mediaItem = if (file != null && file.exists()) {
            MediaItem.fromUri(Uri.fromFile(file))
        } else {
            return
        }

        exoPlayer.setMediaItem(mediaItem)
        exoPlayer.prepare()
        if (seekMs > 0L) exoPlayer.seekTo(seekMs)
        applyPitchInternal()
        applyOffloadPreference()
        applyNativeReverb()
        syncExoVolumeWithDevice()
        if (autoPlay) {
            exoPlayer.play()
        } else {
            exoPlayer.pause()
        }
        updateMediaSessionAndNotification()
        emitStateChanged()
    }

    fun resumePlayback() {
        if (currentSongId == null) return
        syncExoVolumeWithDevice()
        if (exoPlayer.playbackState == Player.STATE_IDLE || exoPlayer.playbackState == Player.STATE_ENDED) {
            exoPlayer.seekTo(0L)
            exoPlayer.prepare()
        }
        exoPlayer.play()
    }

    fun pausePlayback() {
        exoPlayer.pause()
    }

    fun togglePlayPause() {
        if (currentSongId == null) return
        if (exoPlayer.isPlaying) pausePlayback() else resumePlayback()
    }

    fun seekTo(posMs: Long) {
        if (currentSongId == null) return
        val dur = safeDurationMs()
        val target = if (dur > 0L) posMs.coerceIn(0L, dur) else posMs.coerceAtLeast(0L)
        exoPlayer.seekTo(target)
        updateMediaSessionAndNotification()
        emitStateChanged()
    }

    fun setVolume(vol: Float) {
        try {
            val maxV = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
            val target = (vol.coerceIn(0f, 1f) * maxV).roundToInt().coerceIn(0, maxV)
            if (target > 0) preMuteStreamVolume = target
            audioManager.setStreamVolume(AudioManager.STREAM_MUSIC, target, 0)
        } catch (_: Exception) {}
        syncExoVolumeWithDevice()
        emitStateChanged()
    }

    fun setMuted(muted: Boolean) {
        try {
            val maxV = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
            val cur = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC)
            if (muted) {
                if (cur > 0) preMuteStreamVolume = cur
                audioManager.setStreamVolume(AudioManager.STREAM_MUSIC, 0, 0)
            } else {
                val restore = if (preMuteStreamVolume > 0) preMuteStreamVolume else (maxV / 3).coerceAtLeast(1)
                audioManager.setStreamVolume(AudioManager.STREAM_MUSIC, restore.coerceIn(1, maxV), 0)
            }
        } catch (_: Exception) {}
        syncExoVolumeWithDevice()
        emitStateChanged()
    }

    fun setPitch(semitones: Int) {
        pitchSemitones = semitones.coerceIn(-12, 12)
        applyPitchInternal()
        applyOffloadPreference()
        updateMediaSessionAndNotification()
        emitStateChanged()
    }

    fun setReverb(percent: Int) {
        reverbPercent = percent.coerceIn(0, 100)
        applyOffloadPreference()
        applyNativeReverb()
        emitStateChanged()
    }

    fun setShuffle(enabled: Boolean) {
        shuffleEnabled = enabled
        if (enabled) ensureCurrentInShuffleHistory()
        emitStateChanged()
    }

    fun setRepeatMode(mode: String) {
        repeatMode = if (mode in listOf("off", "all", "one")) mode else "off"
        emitStateChanged()
    }

    fun setSortBy(sort: String) {
        sortBy = sort
    }

    fun setQueuePlaylistId(plId: String?) {
        queuePlaylistId = plId?.ifBlank { null }
    }

    fun setPauseOnDisconnect(enabled: Boolean) {
        pauseOnDisconnect = enabled
        exoPlayer.setHandleAudioBecomingNoisy(enabled)
    }

    fun setLightweightCoversOff(off: Boolean) {
        lightweightCoversOff = off
        if (currentSongId != null) updateMediaSessionAndNotification()
    }

    fun setAbLoop(aMs: Long, bMs: Long) {
        loopAMs = aMs
        loopBMs = bMs
        handler.removeCallbacks(abLoopTicker)
        if (loopAMs >= 0L && loopBMs > loopAMs && exoPlayer.isPlaying) {
            handler.postDelayed(abLoopTicker, 220L)
        }
        emitStateChanged()
    }

    fun enqueueUpNext(songId: String) {
        if (songMap.containsKey(songId)) {
            upNextQueue.add(songId)
            emitStateChanged()
        }
    }

    fun removeUpNextAt(index: Int) {
        if (index in upNextQueue.indices) {
            upNextQueue.removeAt(index)
            emitStateChanged()
        }
    }

    fun clearUpNext() {
        upNextQueue.clear()
        emitStateChanged()
    }

    fun stopAndClearIfDeleted(deletedId: String) {
        reloadLibraryFromDisk()
        if (currentSongId == deletedId) {
            flushListeningTime(saveToDisk = true)
            exoPlayer.stop()
            currentSongId = null
            loopAMs = -1L
            loopBMs = -1L
            if (isInForeground) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    stopForeground(STOP_FOREGROUND_REMOVE)
                } else {
                    @Suppress("DEPRECATION")
                    stopForeground(true)
                }
                isInForeground = false
            }
            emitStateChanged()
        }
    }

    fun playAdjacent(step: Int, isAutoEnd: Boolean = false) {
        if (isAutoEnd && repeatMode == "one" && currentSongId != null) {
            playCountedForSongId = null
            exoPlayer.seekTo(0L)
            exoPlayer.play()
            return
        }
        if (step > 0 && upNextQueue.isNotEmpty()) {
            while (upNextQueue.isNotEmpty()) {
                val nextId = upNextQueue.removeAt(0)
                val s = songMap[nextId]
                if (s != null && s.audioFile.isNotBlank()) {
                    playSong(nextId, null, recordHistory = true, autoPlay = true)
                    return
                }
            }
        }

        val playable = getPlayableQueue()
        if (playable.isEmpty()) return

        if (shuffleEnabled) {
            ensureCurrentInShuffleHistory()
            if (step < 0) {
                // Step backward through remembered shuffle history
                for (i in (shuffleCursor - 1) downTo 0) {
                    val prevId = shuffleHistory[i]
                    val s = songMap[prevId]
                    if (prevId != currentSongId && s != null && s.audioFile.isNotBlank()) {
                        shuffleCursor = i
                        persistShuffleToDisk()
                        playSong(prevId, null, recordHistory = false, autoPlay = true)
                        return
                    }
                }
                if (currentSongId != null && exoPlayer.currentPosition > 2500L) {
                    exoPlayer.seekTo(0L)
                    emitStateChanged()
                    return
                }
                val pick = pickNextShuffleSong(playable)
                if (pick != null) {
                    shuffleHistory.add(0, pick.id)
                    shuffleCursor = 0
                    persistShuffleToDisk()
                    playSong(pick.id, null, recordHistory = false, autoPlay = true)
                }
                return
            }

            if (step > 0) {
                // Step forward through previously backed-up history first
                for (i in (shuffleCursor + 1) until shuffleHistory.size) {
                    val nextId = shuffleHistory[i]
                    val s = songMap[nextId]
                    if (nextId != currentSongId && s != null && s.audioFile.isNotBlank()) {
                        shuffleCursor = i
                        persistShuffleToDisk()
                        playSong(nextId, null, recordHistory = false, autoPlay = true)
                        return
                    }
                }
                val pick = pickNextShuffleSong(playable)
                if (pick != null) {
                    playSong(pick.id, null, recordHistory = true, autoPlay = true)
                }
                return
            }
        }

        val curIdx = playable.indexOfFirst { it.id == currentSongId }
        var nextIdx = if (curIdx < 0) 0 else curIdx + step
        if (nextIdx >= playable.size) {
            if (repeatMode == "all" || !isAutoEnd) nextIdx = 0 else return
        }
        if (nextIdx < 0) nextIdx = playable.size - 1
        playSong(playable[nextIdx].id, null, recordHistory = true, autoPlay = true)
    }

    fun buildStateJson(): String {
        syncExoVolumeWithDevice()
        val dur = safeDurationMs()
        val pos = if (currentSongId != null) exoPlayer.currentPosition.coerceAtLeast(0L) else 0L
        val qArr = JSONArray()
        for (id in upNextQueue) qArr.put(id)
        return JSONObject()
            .put("playingId", currentSongId ?: JSONObject.NULL)
            .put("playing", exoPlayer.isPlaying)
            .put("positionMs", pos)
            .put("durationMs", dur)
            .put("shuffle", shuffleEnabled)
            .put("repeatMode", repeatMode)
            .put("pitch", pitchSemitones)
            .put("reverb", reverbPercent)
            .put("volume", volumeLevel.toDouble())
            .put("muted", isMuted)
            .put("loopAMs", loopAMs)
            .put("loopBMs", loopBMs)
            .put("queuePlaylistId", queuePlaylistId ?: JSONObject.NULL)
            .put("upNextQueue", qArr)
            .toString()
    }

    fun buildStatsJson(): String {
        // Include live in-progress seconds without mutating persisted baseline
        val liveExtraSec = if (listenStartWallMs > 0L && listenSongId != null) {
            ((System.currentTimeMillis() - listenStartWallMs) / 1000L).coerceIn(0L, 7200L)
        } else 0L
        val root = JSONObject()
        synchronized(ioLock) {
            for ((sid, st) in statsMap) {
                val extra = if (sid == listenSongId) liveExtraSec else 0L
                val o = JSONObject()
                    .put("playCount", st.playCount)
                    .put("totalSeconds", st.totalSeconds + extra)
                    .put("lastPlayedAt", st.lastPlayedAt)
                root.put(sid, o)
            }
            if (listenSongId != null && !statsMap.containsKey(listenSongId) && liveExtraSec > 0L) {
                root.put(
                    listenSongId!!,
                    JSONObject()
                        .put("playCount", 1)
                        .put("totalSeconds", liveExtraSec)
                        .put("lastPlayedAt", System.currentTimeMillis())
                )
            }
        }
        return root.toString()
    }

    // ===================== INTERNAL AUDIO ENGINE, REVERB, SHUFFLE & STATS =====================

    private fun handleTrackEnded() {
        playAdjacent(1, isAutoEnd = true)
    }

    private fun applyPitchInternal() {
        val rate = 2.0.pow(pitchSemitones / 12.0).toFloat().coerceIn(0.5f, 2.0f)
        exoPlayer.playbackParameters = PlaybackParameters(rate, rate)
    }

    private fun syncExoVolumeWithDevice() {
        try {
            if (!::audioManager.isInitialized) return
            val cur = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC)
            val maxV = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
            if (cur > 0) preMuteStreamVolume = cur
            volumeLevel = (cur.toFloat() / maxV.toFloat()).coerceIn(0f, 1f)
            isMuted = (cur == 0)
            if (::exoPlayer.isInitialized) {
                // Unity gain (1.0f) so Android STREAM_MUSIC controls volume natively,
                // and explicit 0.0f when device media volume is 0 for guaranteed silence.
                exoPlayer.volume = if (cur == 0) 0f else 1f
            }
        } catch (_: Exception) {}
    }

    private fun applyOffloadPreference() {
        try {
            // Keep Audio Offload disabled so audio always routes through Android AudioFlinger
            // and strictly respects the phone's STREAM_MUSIC volume (avoids Xiaomi/HyperOS DSP full-volume bug).
            val prefs = TrackSelectionParameters.AudioOffloadPreferences.Builder()
                .setAudioOffloadMode(TrackSelectionParameters.AudioOffloadPreferences.AUDIO_OFFLOAD_MODE_DISABLED)
                .build()
            exoPlayer.trackSelectionParameters = exoPlayer.trackSelectionParameters
                .buildUpon()
                .setAudioOffloadPreferences(prefs)
                .build()
        } catch (_: Exception) {}
    }

    private fun applyNativeReverb() {
        if (reverbPercent <= 0) {
            releaseReverbEffects()
            try { exoPlayer.clearAuxEffectInfo() } catch (_: Exception) {}
            return
        }
        val sessionId = exoPlayer.audioSessionId
        if (sessionId == C.AUDIO_SESSION_ID_UNSET || sessionId <= 0) return

        val sendLevel = (reverbPercent / 100f).coerceIn(0f, 1f)
        try {
            if (envReverb == null) {
                envReverb = EnvironmentalReverb(0, sessionId)
            }
            envReverb?.let { rev ->
                rev.roomLevel = (-1000 + reverbPercent * 10).coerceIn(-1000, 0).toShort()
                rev.reverbLevel = (-1400 + reverbPercent * 21).coerceIn(-1400, 700).toShort()
                rev.decayTime = (800 + reverbPercent * 22).coerceIn(800, 3000)
                rev.diffusion = 800
                rev.density = 800
                rev.enabled = true
                exoPlayer.setAuxEffectInfo(AuxEffectInfo(rev.id, sendLevel))
                return
            }
        } catch (_: Exception) {
            try { envReverb?.release() } catch (_: Exception) {}
            envReverb = null
        }

        // Fallback to PresetReverb on ROMs that don't expose EnvironmentalReverb
        try {
            if (presetReverb == null) {
                presetReverb = PresetReverb(0, sessionId)
            }
            presetReverb?.let { pr ->
                pr.preset = when {
                    reverbPercent >= 65 -> PresetReverb.PRESET_LARGEHALL
                    reverbPercent >= 35 -> PresetReverb.PRESET_MEDIUMHALL
                    else -> PresetReverb.PRESET_SMALLROOM
                }
                pr.enabled = true
                exoPlayer.setAuxEffectInfo(AuxEffectInfo(pr.id, sendLevel))
            }
        } catch (_: Exception) {
            try { presetReverb?.release() } catch (_: Exception) {}
            presetReverb = null
        }
    }

    private fun releaseReverbEffects() {
        try { envReverb?.enabled = false; envReverb?.release() } catch (_: Exception) {}
        envReverb = null
        try { presetReverb?.enabled = false; presetReverb?.release() } catch (_: Exception) {}
        presetReverb = null
    }

    private fun getPlayableQueue(): List<SongEntry> {
        val plId = queuePlaylistId
        val base = if (!plId.isNullOrBlank()) {
            val ids = playlistSongIds[plId] ?: emptyList()
            ids.mapNotNull { songMap[it] }
        } else {
            when (sortBy) {
                "title" -> songsList.sortedBy { it.title.lowercase() }
                "artist" -> songsList.sortedBy { it.artist.lowercase() }
                else -> songsList
            }
        }
        return base.filter { it.audioFile.isNotBlank() }
    }

    private fun queueKey(): String = queuePlaylistId ?: "__all__"

    private fun markPlayedInBag(id: String) {
        val k = queueKey()
        val bag = shuffleBags.getOrPut(k) { ArrayList() }
        if (!bag.contains(id)) bag.add(id)
    }

    private fun recordShuffleHistory(id: String) {
        markPlayedInBag(id)
        if (shuffleCursor >= 0 && shuffleCursor < shuffleHistory.size && shuffleHistory[shuffleCursor] == id) {
            persistShuffleToDisk()
            return
        }
        if (shuffleCursor >= 0 && shuffleCursor < shuffleHistory.size - 1) {
            while (shuffleHistory.size > shuffleCursor + 1) {
                shuffleHistory.removeAt(shuffleHistory.size - 1)
            }
        }
        shuffleHistory.add(id)
        val maxHist = max(500, songsList.size * 2)
        if (shuffleHistory.size > maxHist) {
            val drop = shuffleHistory.size - maxHist
            repeat(drop) { shuffleHistory.removeAt(0) }
        }
        shuffleCursor = shuffleHistory.size - 1
        persistShuffleToDisk()
    }

    private fun ensureCurrentInShuffleHistory() {
        val cid = currentSongId ?: return
        if (shuffleCursor < 0 || shuffleCursor >= shuffleHistory.size || shuffleHistory[shuffleCursor] != cid) {
            recordShuffleHistory(cid)
        }
    }

    // 100% Full-Cycle Shuffle Bag + 80% Cross-Cycle Cooldown (zero starvation, persisted across restarts)
    private fun pickNextShuffleSong(playable: List<SongEntry>): SongEntry? {
        val n = playable.size
        if (n <= 1) return playable.firstOrNull()
        val k = queueKey()
        val playableIds = playable.map { it.id }.toHashSet()
        val bagSet = (shuffleBags[k] ?: mutableListOf()).filter { playableIds.contains(it) }.toHashSet()
        currentSongId?.let { if (playableIds.contains(it)) bagSet.add(it) }

        var unplayed = playable.filter { !bagSet.contains(it.id) }
        if (unplayed.isEmpty()) {
            bagSet.clear()
            shuffleBags[k] = ArrayList()
            unplayed = playable
        }

        val noRepeatWindow = min(n - 1, max(1, floor(n * 0.8).toInt()))
        val recent = HashSet<String>()
        currentSongId?.let { if (playableIds.contains(it)) recent.add(it) }
        val startIdx = if (shuffleCursor >= 0) min(shuffleCursor, shuffleHistory.size - 1) else shuffleHistory.size - 1
        var idx = startIdx
        while (idx >= 0 && recent.size < noRepeatWindow) {
            val sid = shuffleHistory[idx]
            if (playableIds.contains(sid)) recent.add(sid)
            idx--
        }

        var cands = unplayed.filter { !recent.contains(it.id) }
        if (cands.isEmpty()) cands = unplayed.filter { it.id != currentSongId }
        if (cands.isEmpty()) cands = playable.filter { !recent.contains(it.id) }
        if (cands.isEmpty()) cands = playable.filter { it.id != currentSongId }
        val pool = if (cands.isNotEmpty()) cands else playable
        val pick = pool[rng.nextInt(pool.size)]
        bagSet.add(pick.id)
        shuffleBags[k] = ArrayList(bagSet)
        persistShuffleToDisk()
        return pick
    }

    private fun startListeningClock() {
        val sid = currentSongId ?: return
        listenSongId = sid
        listenStartWallMs = System.currentTimeMillis()
        if (playCountedForSongId != sid) {
            playCountedForSongId = sid
            synchronized(ioLock) {
                val st = statsMap.getOrPut(sid) { SongStat() }
                st.playCount++
                st.lastPlayedAt = System.currentTimeMillis()
            }
            saveStatsToDisk()
            onStatsChanged?.invoke(buildStatsJson())
        }
    }

    private fun flushListeningTime(saveToDisk: Boolean) {
        val sid = listenSongId
        val startMs = listenStartWallMs
        listenStartWallMs = 0L
        if (sid == null || startMs <= 0L) return
        val elapsedSec = ((System.currentTimeMillis() - startMs) / 1000L).coerceIn(0L, 7200L)
        if (elapsedSec > 0L) {
            synchronized(ioLock) {
                val st = statsMap.getOrPut(sid) { SongStat() }
                st.totalSeconds += elapsedSec
                st.lastPlayedAt = System.currentTimeMillis()
            }
            if (saveToDisk) {
                saveStatsToDisk()
                onStatsChanged?.invoke(buildStatsJson())
            }
        }
    }

    private fun loadStatsFromDisk() {
        synchronized(ioLock) {
            statsMap.clear()
            try {
                if (!statsFile.exists()) return
                val obj = JSONObject(statsFile.readText(StandardCharsets.UTF_8).ifBlank { "{}" })
                val keys = obj.keys()
                while (keys.hasNext()) {
                    val sid = keys.next()
                    val o = obj.optJSONObject(sid) ?: continue
                    statsMap[sid] = SongStat(
                        playCount = o.optInt("playCount", 0),
                        totalSeconds = o.optLong("totalSeconds", 0L),
                        lastPlayedAt = o.optLong("lastPlayedAt", 0L)
                    )
                }
            } catch (_: Exception) {}
        }
    }

    private fun saveStatsToDisk() {
        synchronized(ioLock) {
            try {
                val root = JSONObject()
                for ((sid, st) in statsMap) {
                    root.put(
                        sid,
                        JSONObject()
                            .put("playCount", st.playCount)
                            .put("totalSeconds", st.totalSeconds)
                            .put("lastPlayedAt", st.lastPlayedAt)
                    )
                }
                val tmp = File(dataDir, "stats.json.tmp")
                tmp.writeText(root.toString(), StandardCharsets.UTF_8)
                if (!tmp.renameTo(statsFile)) {
                    statsFile.writeText(root.toString(), StandardCharsets.UTF_8)
                    tmp.delete()
                }
            } catch (_: Exception) {}
        }
    }

    private fun loadShuffleFromDisk() {
        synchronized(ioLock) {
            try {
                if (!shuffleFile.exists()) return
                val obj = JSONObject(shuffleFile.readText(StandardCharsets.UTF_8).ifBlank { "{}" })
                val hArr = obj.optJSONArray("history")
                if (hArr != null) {
                    shuffleHistory.clear()
                    for (i in 0 until hArr.length()) {
                        val sid = hArr.optString(i, "")
                        if (sid.isNotEmpty() && songMap.containsKey(sid)) shuffleHistory.add(sid)
                    }
                    val c = obj.optInt("cursor", shuffleHistory.size - 1)
                    shuffleCursor = if (shuffleHistory.isNotEmpty()) c.coerceIn(0, shuffleHistory.size - 1) else -1
                }
                val bObj = obj.optJSONObject("bags")
                if (bObj != null) {
                    shuffleBags.clear()
                    val keys = bObj.keys()
                    while (keys.hasNext()) {
                        val k = keys.next()
                        val a = bObj.optJSONArray(k) ?: continue
                        val list = ArrayList<String>()
                        for (i in 0 until a.length()) {
                            val sid = a.optString(i, "")
                            if (sid.isNotEmpty() && songMap.containsKey(sid)) list.add(sid)
                        }
                        shuffleBags[k] = list
                    }
                }
            } catch (_: Exception) {}
        }
    }

    private fun persistShuffleToDisk() {
        synchronized(ioLock) {
            try {
                val hArr = JSONArray()
                for (id in shuffleHistory) hArr.put(id)
                val bObj = JSONObject()
                for ((k, list) in shuffleBags) {
                    val a = JSONArray()
                    for (id in list) a.put(id)
                    bObj.put(k, a)
                }
                val root = JSONObject()
                    .put("history", hArr)
                    .put("cursor", shuffleCursor)
                    .put("bags", bObj)
                val tmp = File(dataDir, "shuffle_state.json.tmp")
                tmp.writeText(root.toString(), StandardCharsets.UTF_8)
                if (!tmp.renameTo(shuffleFile)) {
                    shuffleFile.writeText(root.toString(), StandardCharsets.UTF_8)
                    tmp.delete()
                }
            } catch (_: Exception) {}
        }
    }

    private fun loadInitialPrefsFromSettings() {
        try {
            if (!settingsFile.exists()) return
            val s = JSONObject(settingsFile.readText(StandardCharsets.UTF_8).ifBlank { "{}" })
            pauseOnDisconnect = s.optBoolean("pauseOnDisconnect", true)
            lightweightCoversOff = s.optBoolean("lightweightMode", false)
            sortBy = s.optString("sortBy", "newest")
            if (s.optBoolean("rememberAudioFx", true)) {
                pitchSemitones = s.optInt("lastPitch", 0).coerceIn(-12, 12)
                reverbPercent = s.optInt("lastReverb", 0).coerceIn(0, 100)
            }
            if (s.optBoolean("rememberPlaybackModes", true)) {
                shuffleEnabled = s.optBoolean("lastShuffle", false)
                repeatMode = s.optString("lastRepeat", "off")
            }
        } catch (_: Exception) {}
    }

    private fun persistLastPositionQuick() {
        val cid = currentSongId ?: return
        try {
            val prefs = getSharedPreferences("songapp_persistent_prefs", Context.MODE_PRIVATE)
            val raw = prefs.getString("settings_json", null)
                ?: if (settingsFile.exists()) settingsFile.readText(StandardCharsets.UTF_8) else "{}"
            val obj = JSONObject(raw.ifBlank { "{}" })
            if (!obj.optBoolean("rememberPlaybackState", true)) return
            obj.put("lastSongId", cid)
            obj.put("lastSongTime", (exoPlayer.currentPosition / 1000L).coerceAtLeast(0L))
            val out = obj.toString()
            prefs.edit().putString("settings_json", out).apply()
            settingsFile.writeText(out, StandardCharsets.UTF_8)
        } catch (_: Exception) {}
    }

    private fun resolveLocalFile(relPath: String): File? {
        if (relPath.isBlank()) return null
        val clean = relPath.substringBefore('?').removePrefix("/")
        return File(filesDir, clean)
    }

    private fun safeDurationMs(): Long {
        val d = exoPlayer.duration
        return if (d != C.TIME_UNSET && d > 0L) d else 0L
    }

    private fun emitStateChanged() {
        onStateChanged?.invoke(buildStateJson())
    }

    // ===================== MEDIA SESSION & NOTIFICATION =====================

    private fun loadCoverBitmap(coverUrlPath: String): Bitmap? {
        if (lightweightCoversOff || coverUrlPath.isBlank()) {
            cachedCoverPath = ""
            cachedCoverBitmap = null
            return null
        }
        if (coverUrlPath == cachedCoverPath && cachedCoverBitmap != null) {
            return cachedCoverBitmap
        }
        val file = resolveLocalFile(coverUrlPath)
        if (file == null || !file.exists() || !file.isFile) {
            cachedCoverPath = coverUrlPath
            cachedCoverBitmap = null
            return null
        }
        return try {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeFile(file.absolutePath, bounds)
            var sample = 1
            val maxDim = maxOf(bounds.outWidth, bounds.outHeight)
            while (maxDim / sample > 512) sample *= 2
            val opts = BitmapFactory.Options().apply { inSampleSize = sample }
            val bmp = BitmapFactory.decodeFile(file.absolutePath, opts)
            cachedCoverPath = coverUrlPath
            cachedCoverBitmap = bmp
            bmp
        } catch (_: Exception) {
            null
        }
    }

    private fun updateMediaSessionAndNotification() {
        val song = currentSongId?.let { songMap[it] } ?: return
        val title = song.title.ifBlank { "Pulse" }
        val artist = song.artist.ifBlank { "Neznámý interpret" }
        val album = song.album.ifBlank { "Pulse" }
        val playing = exoPlayer.isPlaying
        val posMs = exoPlayer.currentPosition.coerceAtLeast(0L)
        val durMs = safeDurationMs()
        val speed = exoPlayer.playbackParameters.speed.coerceIn(0.25f, 3.0f)
        val coverBmp = loadCoverBitmap(song.coverFile)

        if (!mediaSession.isActive) mediaSession.isActive = true

        val metaBuilder = MediaMetadataCompat.Builder()
            .putString(MediaMetadataCompat.METADATA_KEY_TITLE, title)
            .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, artist)
            .putString(MediaMetadataCompat.METADATA_KEY_ALBUM, album)
            .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, durMs)
        if (coverBmp != null) {
            metaBuilder.putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, coverBmp)
            metaBuilder.putBitmap(MediaMetadataCompat.METADATA_KEY_DISPLAY_ICON, coverBmp)
        }
        mediaSession.setMetadata(metaBuilder.build())

        val actions = PlaybackStateCompat.ACTION_PLAY or
            PlaybackStateCompat.ACTION_PAUSE or
            PlaybackStateCompat.ACTION_PLAY_PAUSE or
            PlaybackStateCompat.ACTION_SKIP_TO_NEXT or
            PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS or
            PlaybackStateCompat.ACTION_SEEK_TO

        val stateCode = if (playing) PlaybackStateCompat.STATE_PLAYING else PlaybackStateCompat.STATE_PAUSED
        val stateObj = PlaybackStateCompat.Builder()
            .setActions(actions)
            .setState(stateCode, posMs, if (playing) speed else 0f)
            .build()
        mediaSession.setPlaybackState(stateObj)

        val notification = buildNotification(title, artist, coverBmp, playing)
        try {
            if (!isInForeground || playing) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    startForeground(NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
                } else {
                    startForeground(NOTIF_ID, notification)
                }
                isInForeground = true
            } else {
                val nm = getSystemService(NotificationManager::class.java)
                nm?.notify(NOTIF_ID, notification)
            }
        } catch (_: Exception) {}
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Pulse – Přehrávání hudby",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Ovládání přehrávání hudby Pulse na zamykací obrazovce a v oznamovací liště"
                setShowBadge(false)
            }
            val nm = getSystemService(NotificationManager::class.java)
            nm?.createNotificationChannel(channel)
        }
    }

    private fun actionPendingIntent(action: String, reqCode: Int): PendingIntent {
        val intent = Intent(this, MusicForegroundService::class.java).apply { this.action = action }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        return PendingIntent.getService(this, reqCode, intent, flags)
    }

    private fun buildNotification(title: String, artist: String, cover: Bitmap?, playing: Boolean): Notification {
        val openIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val piFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val contentPendingIntent = PendingIntent.getActivity(this, 0, openIntent, piFlags)

        val style = MediaStyle()
            .setMediaSession(mediaSession.sessionToken)
            .setShowActionsInCompactView(0, 1, 2)

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setLargeIcon(cover)
            .setContentTitle(title)
            .setContentText(artist)
            .setOngoing(playing)
            .setSilent(true)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setCategory(NotificationCompat.CATEGORY_TRANSPORT)
            .setStyle(style)
            .setContentIntent(contentPendingIntent)
            .addAction(R.drawable.ic_prev, "Předchozí", actionPendingIntent(ACTION_PREV, 1))
            .addAction(
                if (playing) R.drawable.ic_pause else R.drawable.ic_play,
                if (playing) "Pauza" else "Hrát",
                actionPendingIntent(ACTION_TOGGLE, 2)
            )
            .addAction(R.drawable.ic_next, "Další", actionPendingIntent(ACTION_NEXT, 3))
            .build()
    }
}
