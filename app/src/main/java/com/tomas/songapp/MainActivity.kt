package com.tomas.songapp

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentCallbacks2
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

class BackgroundWebView(context: Context) : WebView(context) {
    @Volatile
    var keepAliveForAudio: Boolean = false

    override fun onWindowVisibilityChanged(visibility: Int) {
        if (keepAliveForAudio) {
            super.onWindowVisibilityChanged(View.VISIBLE)
        } else {
            super.onWindowVisibilityChanged(visibility)
        }
    }

    fun applyRealWindowVisibility(visible: Boolean) {
        super.onWindowVisibilityChanged(if (visible) View.VISIBLE else View.INVISIBLE)
    }
}

class MainActivity : AppCompatActivity() {

    companion object {
        @Volatile
        private var sharedServer: LocalAppServer? = null
    }

    private lateinit var webView: BackgroundWebView
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var pendingInstallAfterPermission = false
    private var insetTopDp = 0
    private var insetBottomDp = 0
    private var imeBottomDp = 0
    private var webReady = false
    @Volatile
    private var isActivityVisible = false
    @Volatile
    private var isAudioPlaying = false
    private val mainHandler = Handler(Looper.getMainLooper())
    private val sleepWebViewRunnable = Runnable {
        if (!isActivityVisible && !isAudioPlaying && ::webView.isInitialized) {
            webView.keepAliveForAudio = false
            webView.applyRealWindowVisibility(false)
            webView.onPause()
            webView.pauseTimers()
        }
    }

    private val screenReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            when (intent?.action) {
                Intent.ACTION_SCREEN_OFF -> {
                    if (isAudioPlaying && ::webView.isInitialized) {
                        mainHandler.removeCallbacks(sleepWebViewRunnable)
                        webView.keepAliveForAudio = true
                        webView.onResume()
                        webView.resumeTimers()
                        webView.applyRealWindowVisibility(true)
                        if (webReady) {
                            runOnUiThread {
                                if (::webView.isInitialized && webReady) {
                                    webView.evaluateJavascript("window.handleAndroidScreenOff && window.handleAndroidScreenOff();", null)
                                }
                            }
                        }
                    }
                    pushBackgroundModeToWeb(true)
                    if (!isAudioPlaying) scheduleWebViewSleepIfIdle()
                }
                Intent.ACTION_SCREEN_ON -> {
                    if (!isFinishing && isActivityVisible) {
                        wakeWebViewNow()
                        pushBackgroundModeToWeb(false)
                    }
                }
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

        // Bind physical volume buttons to Android Media Volume (STREAM_MUSIC)
        volumeControlStream = AudioManager.STREAM_MUSIC

        // True edge-to-edge layout for POCO F9 Ultra & modern tall punch-hole displays
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT
        window.decorView.setBackgroundColor(Color.parseColor("#0B0D12"))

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

        val server = sharedServer ?: LocalAppServer(applicationContext).also {
            it.start()
            sharedServer = it
        }
        val port = server.port

        val audioManager = getSystemService(Context.AUDIO_SERVICE) as android.media.AudioManager
        audioManager.registerAudioDeviceCallback(pulseDevices, android.os.Handler(mainLooper))
        webView = BackgroundWebView(this).apply {
            layoutParams = ViewGroup.MarginLayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(Color.parseColor("#0B0D12"))
            overScrollMode = View.OVER_SCROLL_NEVER
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                allowFileAccess = false
                allowContentAccess = true
                mediaPlaybackRequiresUserGesture = false
                mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
                cacheMode = WebSettings.LOAD_DEFAULT
                useWideViewPort = true
                loadWithOverviewMode = true
            }
            addJavascriptInterface(AndroidBridge(), "AndroidApp")
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView?, request: android.webkit.WebResourceRequest): Boolean {
                    val uri = request.url
                    return uri.scheme != "http" || uri.host != "127.0.0.1" || uri.port != port
                }
                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    webReady = true
                    pushSafeInsetsToWeb()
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
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            val density = resources.displayMetrics.density.coerceAtLeast(1f)
            insetTopDp = Math.ceil((sys.top / density).toDouble()).toInt()
            insetBottomDp = if (ime.bottom > 0) 0 else Math.ceil((sys.bottom / density).toDouble()).toInt()
            imeBottomDp = Math.ceil((ime.bottom / density).toDouble()).toInt()

            val lp = webView.layoutParams as? ViewGroup.MarginLayoutParams
            if (lp != null && lp.bottomMargin != ime.bottom) {
                lp.bottomMargin = ime.bottom
                webView.layoutParams = lp
            }
            pushSafeInsetsToWeb()
            insets
        }

        webView.loadUrl("http://127.0.0.1:$port/")

        MusicForegroundService.onMediaAction = { act ->
            runOnUiThread {
                if (::webView.isInitialized && webReady) {
                    if (act == "play" || act == "toggle" || act == "next" || act == "prev") {
                        wakeWebViewNow()
                    }
                    webView.evaluateJavascript("window.handleAndroidMediaAction && window.handleAndroidMediaAction('$act');", null)
                }
            }
        }
        MusicForegroundService.onSeekTo = { posMs ->
            runOnUiThread {
                if (::webView.isInitialized && webReady) {
                    webView.evaluateJavascript("window.handleAndroidSeekTo && window.handleAndroidSeekTo($posMs);", null)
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
        val kbOpen = if (imeBottomDp > 0) "true" else "false"
        val js = "document.documentElement.style.setProperty('--safe-top','${insetTopDp}px');" +
            "document.documentElement.style.setProperty('--safe-bottom','${insetBottomDp}px');" +
            "document.documentElement.style.setProperty('--ime-bottom','${imeBottomDp}px');" +
            "document.body.classList.toggle('keyboard-open',$kbOpen);" +
            "window.handleAndroidKeyboardHeight && window.handleAndroidKeyboardHeight($imeBottomDp);"
        webView.evaluateJavascript(js, null)
    }

    private fun pushBackgroundModeToWeb(isBg: Boolean) {
        if (!webReady || !::webView.isInitialized) return
        runOnUiThread {
            if (::webView.isInitialized && webReady) {
                webView.evaluateJavascript(
                    "window.handleAndroidBackgroundState && window.handleAndroidBackgroundState(${if (isBg) "true" else "false"});",
                    null
                )
            }
        }
    }

    private fun wakeWebViewNow() {
        mainHandler.removeCallbacks(sleepWebViewRunnable)
        if (!::webView.isInitialized) return
        webView.keepAliveForAudio = true
        webView.onResume()
        webView.resumeTimers()
        webView.applyRealWindowVisibility(true)
    }

    private fun scheduleWebViewSleepIfIdle() {
        mainHandler.removeCallbacks(sleepWebViewRunnable)
        if (!isActivityVisible && !isAudioPlaying) {
            mainHandler.postDelayed(sleepWebViewRunnable, 450L)
        }
    }

    override fun onStart() {
        super.onStart()
        isActivityVisible = true
        wakeWebViewNow()
        pushBackgroundModeToWeb(false)
    }

    override fun onResume() {
        super.onResume()
        isActivityVisible = true
        wakeWebViewNow()
        pushBackgroundModeToWeb(false)
        if (webReady && ::webView.isInitialized) {
            webView.evaluateJavascript("window.handleAndroidResume && window.handleAndroidResume();", null)
        }
        if (pendingInstallAfterPermission) {
            pendingInstallAfterPermission = false
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || packageManager.canRequestPackageInstalls()) {
                launchApkInstaller()
            }
        }
    }

    override fun onPause() {
        super.onPause()
    }

    override fun onStop() {
        super.onStop()
        isActivityVisible = false
        if (isAudioPlaying && ::webView.isInitialized) {
            mainHandler.removeCallbacks(sleepWebViewRunnable)
            webView.keepAliveForAudio = true
            webView.onResume()
            webView.resumeTimers()
            webView.applyRealWindowVisibility(true)
            if (webReady) {
                webView.evaluateJavascript("window.handleAndroidScreenOff && window.handleAndroidScreenOff();", null)
            }
        }
        pushBackgroundModeToWeb(true)
        if (!isAudioPlaying) {
            scheduleWebViewSleepIfIdle()
        }
    }

    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        if (level >= ComponentCallbacks2.TRIM_MEMORY_BACKGROUND) {
            sharedServer?.trimMemory()
            if (!isActivityVisible && !isAudioPlaying && ::webView.isInitialized) {
                try { webView.clearCache(false) } catch (_: Exception) {}
            }
        }
    }

    private val pulseDevices = object : android.media.AudioDeviceCallback() {
        override fun onAudioDevicesAdded(addedDevices: Array<out android.media.AudioDeviceInfo>) {
            if (webReady && addedDevices.any { it.isSink && it.type == android.media.AudioDeviceInfo.TYPE_BLUETOOTH_A2DP }) {
                webView.evaluateJavascript("window.pulseBluetooth?.()", null)
            }
        }
    }

    override fun onDestroy() {
        (getSystemService(Context.AUDIO_SERVICE) as android.media.AudioManager).unregisterAudioDeviceCallback(pulseDevices)
        mainHandler.removeCallbacks(sleepWebViewRunnable)
        if (::webView.isInitialized) webView.keepAliveForAudio = false
        MusicForegroundService.onMediaAction = null
        MusicForegroundService.onSeekTo = null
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
        @Suppress("DEPRECATION")
        val verified = runCatching {
            val flags = android.content.pm.PackageManager.GET_SIGNATURES
            val installed = packageManager.getPackageInfo(packageName, flags)
            val update = packageManager.getPackageArchiveInfo(apkFile.absolutePath, flags)
            update != null && update.packageName == packageName &&
                update.versionCode > installed.versionCode &&
                !installed.signatures.isNullOrEmpty() &&
                installed.signatures?.toSet() == update.signatures?.toSet()
        }.getOrDefault(false)
        if (!verified) {
            android.widget.Toast.makeText(this, "Nelze ověřit podpis nebo verzi aktualizace.", android.widget.Toast.LENGTH_LONG).show()
            return false
        }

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
        fun wifiCharging(): Boolean {
            val network = getSystemService(Context.CONNECTIVITY_SERVICE) as android.net.ConnectivityManager
            val battery = getSystemService(Context.BATTERY_SERVICE) as android.os.BatteryManager
            return battery.isCharging && network.getNetworkCapabilities(network.activeNetwork)
                ?.hasTransport(android.net.NetworkCapabilities.TRANSPORT_WIFI) == true
        }
        @JavascriptInterface
        fun isNative(): Boolean = true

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
        fun setPauseOnDisconnect(enabled: Boolean) {
            MusicForegroundService.pauseOnDisconnect = enabled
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
        fun shareImage(dataUrl: String, fileName: String): Boolean {
            return try {
                val b64 = dataUrl.substringAfter("base64,", "")
                if (b64.isBlank()) return false
                val imgBytes = android.util.Base64.decode(b64, android.util.Base64.DEFAULT)
                if (imgBytes.isEmpty()) return false
                val safeRaw = fileName.replace(Regex("[^a-zA-Z0-9._ -]"), "_").trim().ifBlank { "pulse-card.png" }
                val safeName = if (safeRaw.lowercase().endsWith(".png")) safeRaw else "$safeRaw.png"
                val dir = File(cacheDir, "shared_cards").apply { mkdirs() }
                val existing = dir.listFiles()?.sortedBy { it.lastModified() } ?: emptyList()
                if (existing.size >= 5) {
                    existing.take(existing.size - 4).forEach { runCatching { it.delete() } }
                }
                val outFile = File(dir, safeName)
                outFile.writeBytes(imgBytes)
                val uri = FileProvider.getUriForFile(this@MainActivity, "${packageName}.fileprovider", outFile)
                runOnUiThread {
                    try {
                        val sendIntent = Intent(Intent.ACTION_SEND).apply {
                            type = "image/png"
                            putExtra(Intent.EXTRA_STREAM, uri)
                            clipData = ClipData.newRawUri("Pulse", uri)
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                        val chooser = Intent.createChooser(sendIntent, "Sdílet kartu")
                        chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        startActivity(chooser)
                    } catch (_: Exception) {}
                }
                true
            } catch (_: Exception) {
                false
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
        fun updatePlaybackMedia(
            title: String,
            artist: String,
            album: String,
            coverPath: String,
            playing: Boolean,
            positionMs: Long,
            durationMs: Long,
            speed: Float
        ) {
            isAudioPlaying = playing
            runOnUiThread {
                if (playing) {
                    mainHandler.removeCallbacks(sleepWebViewRunnable)
                    if (::webView.isInitialized) webView.keepAliveForAudio = true
                } else if (!isActivityVisible) {
                    scheduleWebViewSleepIfIdle()
                }
            }
            val intent = Intent(this@MainActivity, MusicForegroundService::class.java).apply {
                action = MusicForegroundService.ACTION_UPDATE
                putExtra(MusicForegroundService.EXTRA_TITLE, title)
                putExtra(MusicForegroundService.EXTRA_ARTIST, artist)
                putExtra(MusicForegroundService.EXTRA_ALBUM, album)
                putExtra(MusicForegroundService.EXTRA_COVER, coverPath)
                putExtra(MusicForegroundService.EXTRA_PLAYING, playing)
                putExtra(MusicForegroundService.EXTRA_POSITION_MS, positionMs)
                putExtra(MusicForegroundService.EXTRA_DURATION_MS, durationMs)
                putExtra(MusicForegroundService.EXTRA_SPEED, speed)
            }
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    ContextCompat.startForegroundService(this@MainActivity, intent)
                } else {
                    startService(intent)
                }
            } catch (_: Exception) {}
        }

        @JavascriptInterface
        fun stopPlaybackNotification() {
            isAudioPlaying = false
            runOnUiThread {
                if (!isActivityVisible) scheduleWebViewSleepIfIdle()
            }
            try {
                startService(Intent(this@MainActivity, MusicForegroundService::class.java).apply {
                    action = MusicForegroundService.ACTION_STOP
                })
            } catch (_: Exception) {}
        }

        @JavascriptInterface
        fun installDownloadedUpdate(): Boolean {
            var launched = false
            runOnUiThread { launched = launchApkInstaller() }
            return launched
        }
    }
}
