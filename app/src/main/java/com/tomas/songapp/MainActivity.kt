package com.tomas.songapp

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.Color
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

class MainActivity : AppCompatActivity() {

    companion object {
        @Volatile
        private var sharedServer: LocalAppServer? = null
    }

    private lateinit var webView: WebView
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var pendingInstallAfterPermission = false
    private var insetTopDp = 0
    private var insetBottomDp = 0
    private var webReady = false
    @Volatile
    private var isActivityVisible = false
    private val mainHandler = Handler(Looper.getMainLooper())

    private val screenReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            when (intent?.action) {
                Intent.ACTION_SCREEN_OFF -> sleepWebViewCompletely()
                Intent.ACTION_SCREEN_ON -> if (!isFinishing && isActivityVisible) wakeWebViewAndSync()
            }
        }
    }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val callback = filePathCallback
        filePathCallback = null
        if (callback == null) return@registerForActivityResult
        if (result.resultCode == Activity.RESULT_OK && result.data != null) {
            val data = result.data!!
            val uris = mutableListOf<Uri>()
            data.clipData?.let { clip ->
                for (i in 0 until clip.itemCount) {
                    clip.getItemAt(i).uri?.let { uris.add(it) }
                }
            }
            if (uris.isEmpty()) {
                data.data?.let { uris.add(it) }
            }
            callback.onReceiveValue(if (uris.isNotEmpty()) uris.toTypedArray() else null)
        } else {
            callback.onReceiveValue(null)
        }
    }

    private val notifPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { _ -> }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Always bind physical volume buttons to Android Media Volume (STREAM_MUSIC)
        volumeControlStream = AudioManager.STREAM_MUSIC

        // True edge-to-edge layout for POCO F9 Ultra & modern tall punch-hole displays
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT

        requestNotificationPermissionIfNeeded()

        val screenFilter = IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_OFF)
            addAction(Intent.ACTION_SCREEN_ON)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(screenReceiver, screenFilter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            registerReceiver(screenReceiver, screenFilter)
        }

        // Start native ExoPlayer service early so it is ready immediately
        try {
            startService(Intent(this, MusicForegroundService::class.java).apply {
                action = MusicForegroundService.ACTION_INIT
            })
        } catch (_: Exception) {}

        val server = sharedServer ?: LocalAppServer(applicationContext).also {
            it.start()
            sharedServer = it
        }
        val port = server.port

        // Pure foreground WebView: audio runs natively in ExoPlayer (MusicForegroundService),
        // so WebView can truly sleep (0% CPU/GPU) whenever the screen is off or app is in background!
        webView = WebView(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(Color.parseColor("#0B0D12"))
            overScrollMode = View.OVER_SCROLL_NEVER
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                allowFileAccess = true
                allowContentAccess = true
                mediaPlaybackRequiresUserGesture = false
                mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
                cacheMode = WebSettings.LOAD_DEFAULT
                useWideViewPort = true
                loadWithOverviewMode = true
            }
            addJavascriptInterface(AndroidBridge(), "AndroidApp")
            webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    webReady = true
                    pushSafeInsetsToWeb()
                    pushNativeSnapshotToWeb()
                }
            }
            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(
                    view: WebView?,
                    filePathCb: ValueCallback<Array<Uri>>?,
                    fileChooserParams: FileChooserParams?
                ): Boolean {
                    filePathCallback?.onReceiveValue(null)
                    filePathCallback = filePathCb
                    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        val accept = fileChooserParams?.acceptTypes?.firstOrNull()?.trim().orEmpty()
                        type = when {
                            accept.startsWith("audio") -> "audio/*"
                            accept.startsWith("image") -> "image/*"
                            else -> "*/*"
                        }
                    }
                    return try {
                        fileChooserLauncher.launch(Intent.createChooser(intent, "Vyber soubor"))
                        true
                    } catch (_: Exception) {
                        filePathCallback = null
                        false
                    }
                }
            }
        }

        setContentView(webView)

        ViewCompat.setOnApplyWindowInsetsListener(webView) { _, insets ->
            val sys = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            val density = resources.displayMetrics.density.coerceAtLeast(1f)
            insetTopDp = Math.ceil((sys.top / density).toDouble()).toInt()
            insetBottomDp = Math.ceil((sys.bottom / density).toDouble()).toInt()
            pushSafeInsetsToWeb()
            insets
        }

        webView.loadUrl("http://127.0.0.1:$port/")

        // Forward native ExoPlayer state & stats ONLY when UI is visible (zero background WebView wakeups!)
        MusicForegroundService.onStateChanged = { stateJson ->
            if (isActivityVisible && webReady) {
                runOnUiThread {
                    if (isActivityVisible && webReady && ::webView.isInitialized) {
                        webView.evaluateJavascript(
                            "window.onNativePlayerState && window.onNativePlayerState($stateJson);",
                            null
                        )
                    }
                }
            }
        }
        MusicForegroundService.onStatsChanged = { statsJson ->
            if (isActivityVisible && webReady) {
                runOnUiThread {
                    if (isActivityVisible && webReady && ::webView.isInitialized) {
                        webView.evaluateJavascript(
                            "window.onNativeStats && window.onNativeStats($statsJson);",
                            null
                        )
                    }
                }
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                webView.evaluateJavascript(
                    "(function(){ return window.handleAndroidBack ? window.handleAndroidBack() : false; })()"
                ) { res ->
                    if (res != "true") {
                        moveTaskToBack(true)
                    }
                }
            }
        })
    }

    private fun pushSafeInsetsToWeb() {
        if (!webReady || !::webView.isInitialized) return
        val js = "document.documentElement.style.setProperty('--safe-top','${insetTopDp}px');" +
            "document.documentElement.style.setProperty('--safe-bottom','${insetBottomDp}px');"
        webView.evaluateJavascript(js, null)
    }

    private fun pushNativeSnapshotToWeb() {
        if (!webReady || !isActivityVisible || !::webView.isInitialized) return
        val svc = MusicForegroundService.instance ?: return
        val stateJson = svc.buildStateJson()
        val statsJson = svc.buildStatsJson()
        webView.evaluateJavascript(
            "window.onNativeStats && window.onNativeStats($statsJson);" +
                "window.onNativePlayerState && window.onNativePlayerState($stateJson);",
            null
        )
    }

    private fun sleepWebViewCompletely() {
        runOnUiThread {
            if (!::webView.isInitialized) return@runOnUiThread
            if (webReady) {
                webView.evaluateJavascript(
                    "window.handleAndroidBackgroundState && window.handleAndroidBackgroundState(true);",
                    null
                )
            }
            webView.onPause()
            webView.pauseTimers()
        }
    }

    private fun wakeWebViewAndSync() {
        runOnUiThread {
            if (!::webView.isInitialized) return@runOnUiThread
            webView.onResume()
            webView.resumeTimers()
            if (webReady) {
                webView.evaluateJavascript(
                    "window.handleAndroidBackgroundState && window.handleAndroidBackgroundState(false);",
                    null
                )
                pushNativeSnapshotToWeb()
            }
        }
    }

    override fun onStart() {
        super.onStart()
        isActivityVisible = true
        wakeWebViewAndSync()
    }

    override fun onResume() {
        super.onResume()
        isActivityVisible = true
        wakeWebViewAndSync()
        if (pendingInstallAfterPermission) {
            pendingInstallAfterPermission = false
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || packageManager.canRequestPackageInstalls()) {
                launchApkInstaller()
            }
        }
    }

    override fun onPause() {
        super.onPause()
        // Activity partially obscured or leaving foreground
    }

    override fun onStop() {
        super.onStop()
        isActivityVisible = false
        // ExoPlayer keeps playing natively in MusicForegroundService while WebView sleeps 100%!
        sleepWebViewCompletely()
    }

    override fun onDestroy() {
        MusicForegroundService.onStateChanged = null
        MusicForegroundService.onStatsChanged = null
        try { unregisterReceiver(screenReceiver) } catch (_: Exception) {}
        super.onDestroy()
    }

    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
            ) {
                notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
    }

    private fun performNativeHaptic(style: String) {
        try {
            val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val vm = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                vm?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            } ?: return
            if (!vibrator.hasVibrator()) return

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val effectId = when (style) {
                    "heavy" -> VibrationEffect.EFFECT_HEAVY_CLICK
                    "medium" -> VibrationEffect.EFFECT_CLICK
                    else -> VibrationEffect.EFFECT_TICK
                }
                vibrator.vibrate(VibrationEffect.createPredefined(effectId))
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val ms = when (style) { "heavy" -> 22L; "medium" -> 14L; else -> 8L }
                val amp = when (style) { "heavy" -> 140; "medium" -> 95; else -> 55 }
                vibrator.vibrate(VibrationEffect.createOneShot(ms, amp))
            } else {
                @Suppress("DEPRECATION")
                vibrator.vibrate(if (style == "heavy") 18L else 10L)
            }
        } catch (_: Exception) {}
    }

    private fun launchApkInstaller(): Boolean {
        val apkFile = File(File(cacheDir, "updates"), "SongApp-Update.apk")
        if (!apkFile.exists() || apkFile.length() == 0L) return false

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !packageManager.canRequestPackageInstalls()) {
            pendingInstallAfterPermission = true
            val permIntent = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:$packageName")
            ).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
            try { startActivity(permIntent) } catch (_: Exception) {}
            return false
        }

        val apkUri = FileProvider.getUriForFile(this, "${packageName}.fileprovider", apkFile)
        val installIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(apkUri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return try {
            startActivity(installIntent)
            true
        } catch (_: Exception) {
            false
        }
    }

    inner class AndroidBridge {
        @JavascriptInterface
        fun isNative(): Boolean = true

        @JavascriptInterface
        fun hasNativeAudio(): Boolean = true

        @JavascriptInterface
        fun setKeepScreenOn(keepOn: Boolean) {
            runOnUiThread {
                if (keepOn) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
        }

        @JavascriptInterface
        fun setSystemBarColor(r: Int, g: Int, b: Int) {
            runOnUiThread {
                try {
                    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
                        window.navigationBarColor = Color.rgb(r.coerceIn(0, 255), g.coerceIn(0, 255), b.coerceIn(0, 255))
                    }
                } catch (_: Exception) {}
            }
        }

        @JavascriptInterface
        fun haptic(style: String) {
            runOnUiThread { performNativeHaptic(style) }
        }

        @JavascriptInterface
        fun shareText(text: String, title: String) {
            runOnUiThread {
                try {
                    val sendIntent = Intent(Intent.ACTION_SEND).apply {
                        type = "text/plain"
                        putExtra(Intent.EXTRA_TEXT, text)
                        if (title.isNotBlank()) putExtra(Intent.EXTRA_SUBJECT, title)
                    }
                    startActivity(Intent.createChooser(sendIntent, title.ifBlank { "Sdílet" }))
                } catch (_: Exception) {}
            }
        }

        @JavascriptInterface
        fun copyToClipboard(text: String): Boolean {
            return try {
                val cm = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return false
                cm.setPrimaryClip(ClipData.newPlainText("Pulse", text))
                true
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun getClipboardText(): String {
            var result = ""
            val latch = CountDownLatch(1)
            mainHandler.post {
                try {
                    val cm = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                    val clip = cm?.primaryClip
                    if (clip != null && clip.itemCount > 0) {
                        result = clip.getItemAt(0).coerceToText(this@MainActivity)?.toString()?.trim() ?: ""
                    }
                } catch (_: Exception) {}
                latch.countDown()
            }
            try { latch.await(300, TimeUnit.MILLISECONDS) } catch (_: Exception) {}
            return result
        }

        @JavascriptInterface
        fun installDownloadedUpdate(): Boolean {
            var launched = false
            runOnUiThread { launched = launchApkInstaller() }
            return launched
        }

        // ---- NATIVE EXOPLAYER AUDIO ENGINE COMMANDS ----

        @JavascriptInterface
        fun nativePlaySong(songId: String, queuePlaylistId: String, recordHistory: Boolean) {
            val qPl = if (queuePlaylistId == "__KEEP__") null else queuePlaylistId
            MusicForegroundService.dispatch(this@MainActivity, startForegroundIfNeeded = true) { svc ->
                svc.playSong(songId, qPl, recordHistory = recordHistory, autoPlay = true)
            }
        }

        @JavascriptInterface
        fun nativeLoadSongPaused(songId: String, seekMs: Long, queuePlaylistId: String) {
            val qPl = if (queuePlaylistId == "__KEEP__") null else queuePlaylistId
            MusicForegroundService.dispatch(this@MainActivity, startForegroundIfNeeded = false) { svc ->
                svc.playSong(songId, qPl, recordHistory = false, autoPlay = false, seekMs = seekMs)
            }
        }

        @JavascriptInterface
        fun nativeTogglePlayPause() {
            MusicForegroundService.dispatch(this@MainActivity, startForegroundIfNeeded = true) { it.togglePlayPause() }
        }

        @JavascriptInterface
        fun nativePlay() {
            MusicForegroundService.dispatch(this@MainActivity, startForegroundIfNeeded = true) { it.resumePlayback() }
        }

        @JavascriptInterface
        fun nativePause() {
            MusicForegroundService.dispatch(this@MainActivity) { it.pausePlayback() }
        }

        @JavascriptInterface
        fun nativeNext() {
            MusicForegroundService.dispatch(this@MainActivity, startForegroundIfNeeded = true) { it.playAdjacent(1, false) }
        }

        @JavascriptInterface
        fun nativePrev() {
            MusicForegroundService.dispatch(this@MainActivity, startForegroundIfNeeded = true) { it.playAdjacent(-1, false) }
        }

        @JavascriptInterface
        fun nativeSeekTo(posMs: Long) {
            MusicForegroundService.dispatch(this@MainActivity) { it.seekTo(posMs) }
        }

        @JavascriptInterface
        fun nativeSetVolume(vol: Float) {
            MusicForegroundService.dispatch(this@MainActivity) { it.setVolume(vol) }
        }

        @JavascriptInterface
        fun nativeSetMuted(muted: Boolean) {
            MusicForegroundService.dispatch(this@MainActivity) { it.setMuted(muted) }
        }

        @JavascriptInterface
        fun nativeSetPitch(semitones: Int) {
            MusicForegroundService.dispatch(this@MainActivity) { it.setPitch(semitones) }
        }

        @JavascriptInterface
        fun nativeSetReverb(percent: Int) {
            MusicForegroundService.dispatch(this@MainActivity) { it.setReverb(percent) }
        }

        @JavascriptInterface
        fun nativeSetShuffle(enabled: Boolean) {
            MusicForegroundService.dispatch(this@MainActivity) { it.setShuffle(enabled) }
        }

        @JavascriptInterface
        fun nativeSetRepeat(mode: String) {
            MusicForegroundService.dispatch(this@MainActivity) { it.setRepeatMode(mode) }
        }

        @JavascriptInterface
        fun nativeSetSortBy(sortBy: String) {
            MusicForegroundService.dispatch(this@MainActivity) { it.setSortBy(sortBy) }
        }

        @JavascriptInterface
        fun nativeSetQueuePlaylist(plId: String) {
            MusicForegroundService.dispatch(this@MainActivity) { it.setQueuePlaylistId(plId) }
        }

        @JavascriptInterface
        fun nativeSetPauseOnDisconnect(enabled: Boolean) {
            MusicForegroundService.dispatch(this@MainActivity) { it.setPauseOnDisconnect(enabled) }
        }

        @JavascriptInterface
        fun nativeSetLightweight(lw: Boolean) {
            MusicForegroundService.dispatch(this@MainActivity) { it.setLightweightCoversOff(lw) }
        }

        @JavascriptInterface
        fun nativeSetAbLoop(aMs: Long, bMs: Long) {
            MusicForegroundService.dispatch(this@MainActivity) { it.setAbLoop(aMs, bMs) }
        }

        @JavascriptInterface
        fun nativeEnqueueUpNext(songId: String) {
            MusicForegroundService.dispatch(this@MainActivity) { it.enqueueUpNext(songId) }
        }

        @JavascriptInterface
        fun nativeRemoveUpNextAt(index: Int) {
            MusicForegroundService.dispatch(this@MainActivity) { it.removeUpNextAt(index) }
        }

        @JavascriptInterface
        fun nativeClearUpNext() {
            MusicForegroundService.dispatch(this@MainActivity) { it.clearUpNext() }
        }

        @JavascriptInterface
        fun nativeReloadLibrary() {
            MusicForegroundService.dispatch(this@MainActivity) { it.reloadLibraryFromDisk() }
        }

        @JavascriptInterface
        fun nativeOnSongDeleted(songId: String) {
            MusicForegroundService.dispatch(this@MainActivity) { it.stopAndClearIfDeleted(songId) }
        }

        @JavascriptInterface
        fun nativeGetStateJson(): String {
            var out = "{}"
            val latch = CountDownLatch(1)
            mainHandler.post {
                try {
                    MusicForegroundService.instance?.let { out = it.buildStateJson() }
                } catch (_: Exception) {}
                latch.countDown()
            }
            try { latch.await(250, TimeUnit.MILLISECONDS) } catch (_: Exception) {}
            return out
        }

        @JavascriptInterface
        fun nativeGetStatsJson(): String {
            return try {
                MusicForegroundService.instance?.buildStatsJson() ?: "{}"
            } catch (_: Exception) {
                "{}"
            }
        }
    }
}
