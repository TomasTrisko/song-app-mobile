const USE_NATIVE_AUDIO = Boolean(IS_NATIVE_ANDROID && typeof window.AndroidApp.hasNativeAudio === "function" && window.AndroidApp.hasNativeAudio());

const nativeAudio = {
  playing: false,
  currentTime: 0,
  duration: 0,
  volume: 0.4,
  muted: false,
};

const isAudioPaused = () => (USE_NATIVE_AUDIO ? !nativeAudio.playing : audioEl.paused);
const getAudioTime = () => (USE_NATIVE_AUDIO ? nativeAudio.currentTime : (isFinite(audioEl.currentTime) ? audioEl.currentTime : 0));
const getAudioDuration = () => (USE_NATIVE_AUDIO ? nativeAudio.duration : (isFinite(audioEl.duration) ? audioEl.duration : 0));

function triggerHaptic(style = "light") {
  if (state.settings.hapticFeedback === false) return;
  if (IS_NATIVE_ANDROID && typeof window.AndroidApp.haptic === "function") {
    try { window.AndroidApp.haptic(style); return; } catch {}
  }
  try { if (navigator.vibrate) navigator.vibrate(style === "heavy" ? 18 : style === "medium" ? 12 : 7); } catch {}
}

function copyTextSmart(text) {
  if (IS_NATIVE_ANDROID && typeof window.AndroidApp.copyToClipboard === "function") {
    try { return Boolean(window.AndroidApp.copyToClipboard(text)); } catch {}
  }
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).catch(() => {});
    return true;
  }
  return false;
}

function shareTextSmart(text, title = "Pulse") {
  if (IS_NATIVE_ANDROID && typeof window.AndroidApp.shareText === "function") {
    try { window.AndroidApp.shareText(text, title); return; } catch {}
  }
  if (navigator.share) {
    navigator.share({ title, text }).catch(() => {});
    return;
  }
  copyTextSmart(text);
  showToast("Zkopírováno do schránky");
}

function formatListenMinutes(totalSeconds) {
  const sec = Math.max(0, Number(totalSeconds) || 0);
  if (sec < 60) return sec > 0 ? "< 1 min" : "0 min";
  const mins = Math.floor(sec / 60);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h} h ${m} min` : `${h} h`;
}

function formatRelativeTime(ts) {
  const diff = Math.max(0, Date.now() - (Number(ts) || 0));
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "právě teď";
  if (mins < 60) return `před ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `před ${hrs} h`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return "včera";
  if (days < 7) return `před ${days} dny`;
  return new Date(ts).toLocaleDateString("cs-CZ");
}

function setAndroidKeepScreenOn(keepOn) {
  if (IS_NATIVE_ANDROID && typeof window.AndroidApp.setKeepScreenOn === "function") {
    try { window.AndroidApp.setKeepScreenOn(Boolean(keepOn)); } catch {}
  }
}

function notifyAndroidPlayback(playing) {
  // When USE_NATIVE_AUDIO is active, MusicForegroundService updates MediaSession & Notification directly!
  if (!IS_NATIVE_ANDROID || USE_NATIVE_AUDIO) return;
  const song = getSongById(state.playingId);
  if (!song) {
    try { window.AndroidApp.stopPlaybackNotification(); } catch {}
    return;
  }
  const posMs = isFinite(audioEl.currentTime) ? Math.max(0, Math.floor(audioEl.currentTime * 1000)) : 0;
  const durMs = isFinite(audioEl.duration) && audioEl.duration > 0 ? Math.floor(audioEl.duration * 1000) : 0;
  const speed = isFinite(audioEl.playbackRate) && audioEl.playbackRate > 0 ? audioEl.playbackRate : 1.0;
  const cover = (showCovers() && song.coverFile) ? song.coverFile : "";
  try {
    if (typeof window.AndroidApp.updatePlaybackMedia === "function") {
      window.AndroidApp.updatePlaybackMedia(
        song.title || "Pulse",
        `${song.artist || "Neznámý interpret"}${state.instrumentalMode && song.instrumentalFile ? " • Instrumentál" : ""}`,
        song.album || "Pulse",
        cover,
        Boolean(playing),
        posMs,
        durMs,
        speed
      );
    }
  } catch {}
}

let nativePollTimer = null;
function stopNativePoll() {
  if (nativePollTimer) { clearInterval(nativePollTimer); nativePollTimer = null; }
}
function startNativePoll() {
  if (!USE_NATIVE_AUDIO || state.isBackground || document.hidden || !nativeAudio.playing || nativePollTimer) return;
  const lyricsActive = state.fsLyricsOpen || (state.npOpen && state.npTab === "lyrics");
  const lwStep = Number(state.settings.lwLyricInterval || 250);
  const stepMs = state.settings.lightweightMode ? (lyricsActive ? lwStep : Math.max(lwStep, 550)) : 250;
  nativePollTimer = setInterval(() => {
    if (state.isBackground || document.hidden || !nativeAudio.playing) { stopNativePoll(); return; }
    try {
      const raw = window.AndroidApp.nativeGetStateJson();
      if (raw && raw.startsWith("{")) {
        const st = JSON.parse(raw);
        if (typeof st.positionMs === "number") nativeAudio.currentTime = st.positionMs / 1000;
        if (typeof st.durationMs === "number" && st.durationMs > 0) nativeAudio.duration = st.durationMs / 1000;
        if (typeof st.playing === "boolean" && st.playing !== nativeAudio.playing) {
          window.onNativePlayerState(st);
          return;
        }
        updateSeekbarUI();
        updateActiveLyric(true);
      }
    } catch {}
  }, stepMs);
}

window.onNativePlayerState = function (st) {
  if (!st || typeof st !== "object") return;
  const prevSongId = state.playingId;
  const newSongId = st.playingId || null;
  const songChanged = prevSongId !== newSongId;

  nativeAudio.playing = Boolean(st.playing);
  if (typeof st.positionMs === "number") nativeAudio.currentTime = Math.max(0, st.positionMs / 1000);
  if (typeof st.durationMs === "number" && st.durationMs >= 0) nativeAudio.duration = st.durationMs / 1000;
  if (typeof st.volume === "number") nativeAudio.volume = st.volume;
  if (typeof st.muted === "boolean") nativeAudio.muted = st.muted;

  state.playingId = newSongId;
  if (songChanged && prevSongId && newSongId && sleepTimerTrackOnly) {
    sleepTimerTrackOnly = false;
    renderSleepTimerUI();
    pausePlaybackForTimer();
    showToast("Časovač vypnutí: přehrávání zastaveno");
  }
  if (songChanged && newSongId) {
    state.selectedId = newSongId;
    state.parsedLyrics = null;
    state.renderedLyricsKey = "";
    state.activeLyricIdx = -1;
    cachedDetailLyricNodes = [];
  }
  if (typeof st.shuffle === "boolean") state.shuffle = st.shuffle;
  if (typeof st.repeatMode === "string") state.repeatMode = st.repeatMode;
  if (typeof st.pitch === "number") state.pitchSemitones = st.pitch;
  if (typeof st.reverb === "number") state.reverbPercent = st.reverb;
  if (typeof st.loopAMs === "number") state.loopA = st.loopAMs >= 0 ? st.loopAMs / 1000 : null;
  if (typeof st.loopBMs === "number") state.loopB = st.loopBMs >= 0 ? st.loopBMs / 1000 : null;
  if (st.queuePlaylistId !== undefined) state.playQueuePlaylistId = st.queuePlaylistId || null;
  if (Array.isArray(st.upNextQueue)) state.upNextQueue = st.upNextQueue;

  if (state.isBackground) {
    uiDirtyFromBackground = true;
    stopNativePoll();
    return;
  }

  const song = getSongById(state.playingId || state.selectedId);
  if (songChanged && song) {
    applyDynamicColor(song);
    if (state.npOpen && state.npTab === "lyrics") scheduleAutoTranslate(song);
    if (state.fsLyricsOpen) scheduleAutoTranslate(song);
  }
  syncSongListPlayingStates();
  renderPlayer();
  if (state.npOpen || songChanged) renderNowPlaying();
  if (state.fsLyricsOpen) renderFsLyrics(songChanged);
  syncFxControlsOnly();
  syncVolumeUI(nativeAudio.muted ? 0 : nativeAudio.volume);
  updateSeekbarUI();
  updateActiveLyric(false);

  if (nativeAudio.playing) {
    startNativePoll();
    startAnimationLoop();
  } else {
    stopNativePoll();
  }
};

window.onNativeStats = function (obj) {
  if (!obj || typeof obj !== "object") return;
  state.stats = obj;
  updateSettingsStatsPreview();
  if (state.libraryMode === "top" || state.libraryMode === "recent") renderLibrary();
  if ($("statsSheet")?.classList.contains("open")) renderStatsSheet();
};

let uiDirtyFromBackground = false;
let userPauseUntilTs = 0;
let screenOffProtectUntilTs = 0;
let screenOffRecoverTries = 0;

function markIntentionalPause() {
  userPauseUntilTs = Date.now() + 2500;
  screenOffProtectUntilTs = 0;
}

window.handleAndroidScreenOff = function () {
  if (USE_NATIVE_AUDIO) return;
  if (state.playingId && !audioEl.paused && Date.now() > userPauseUntilTs) {
    screenOffProtectUntilTs = Date.now() + 2500;
    screenOffRecoverTries = 0;
    // Proactively keep Web Audio & Bluetooth stream alive across screen lock
    setTimeout(() => {
      if (Date.now() < screenOffProtectUntilTs && Date.now() > userPauseUntilTs) {
        if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
        if (audioEl.paused && !audioEl.ended && state.playingId) audioEl.play().catch(() => {});
      }
    }, 180);
    setTimeout(() => {
      if (Date.now() < screenOffProtectUntilTs && Date.now() > userPauseUntilTs) {
        if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
        if (audioEl.paused && !audioEl.ended && state.playingId) audioEl.play().catch(() => {});
      }
    }, 520);
  }
};

window.handleAndroidBackgroundState = function (isBg) {
  const bg = Boolean(isBg);
  if (state.isBackground === bg) return;
  state.isBackground = bg;
  const autoLw = state.settings.autoBackgroundLw !== false;
  document.body.classList.toggle("auto-lightweight", bg && autoLw);
  document.body.classList.toggle("app-background", bg);
  if (bg) {
    saveUiSession();
    stopNativePoll();
    if (!USE_NATIVE_AUDIO) {
      if (state.playingId && !audioEl.paused && Date.now() > userPauseUntilTs) {
        screenOffProtectUntilTs = Math.max(screenOffProtectUntilTs, Date.now() + 2200);
        screenOffRecoverTries = 0;
      }
      persistPlaybackPosition(true);
      persistShuffleState(true);
      // Do NOT disconnect/reconnect active Web Audio graph on background/screen-off while playing
      // (causes Bluetooth A2DP dropouts on Android WebView). Stopping rAF already eliminates FFT cost.
      if (audioEl.paused) {
        updateAudioGraphRouting();
        suspendAudioGraphSoon(true);
      }
    }
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    clearVisualizers();
    ["bgVisualizerCanvas", "npVisualizerCanvas", "fsVisualizerCanvas"].forEach(releaseCanvas);
  } else {
    if (USE_NATIVE_AUDIO) {
      try {
        const s = JSON.parse(window.AndroidApp.nativeGetStateJson());
        if (s) window.onNativePlayerState(s);
      } catch {}
      try {
        const st = JSON.parse(window.AndroidApp.nativeGetStatsJson());
        if (st) window.onNativeStats(st);
      } catch {}
    } else {
      persistShuffleState(true);
      if (audioEl.paused) updateAudioGraphRouting();
      else if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    }
    if (uiDirtyFromBackground) {
      uiDirtyFromBackground = false;
      const curSong = getSongById(state.playingId || state.selectedId);
      if (curSong) applyDynamicColor(curSong);
      syncSongListPlayingStates();
      renderPlayer();
      if (state.npOpen) renderNowPlaying();
      if (state.fsLyricsOpen) renderFsLyrics(true);
      syncFxControlsOnly();
    }
    updateSeekbarUI();
    updateActiveLyric(false);
    if (!isAudioPaused() && !state.settings.lightweightMode) {
      if (!USE_NATIVE_AUDIO && needsAudioGraphNow()) ensureAudioGraph();
      if (USE_NATIVE_AUDIO) startNativePoll();
      startAnimationLoop();
    } else if (!isAudioPaused() && USE_NATIVE_AUDIO) {
      startNativePoll();
    }
  }
};

window.handleAndroidMediaAction = function (act) {
  if(act.startsWith('car:'))return window.pulseCar?.(act.slice(4));
  if (USE_NATIVE_AUDIO) return; // Handled directly by MusicForegroundService
  if (act === "play") {
    if (!state.playingId) return;
    userPauseUntilTs = 0;
    ensureAudioGraph();
    audioEl.play().catch(() => {});
  } else if (act === "pause" || act === "noisy_pause") {
    markIntentionalPause();
    audioEl.pause();
  } else if (act === "toggle") {
    if (!state.playingId) return;
    ensureAudioGraph();
    if (audioEl.paused) {
      userPauseUntilTs = 0;
      audioEl.play().catch(() => {});
    } else {
      markIntentionalPause();
      audioEl.pause();
    }
  } else if (act === "next") {
    playAdjacent(1);
  } else if (act === "prev") {
    playAdjacent(-1);
  }
};

window.handleAndroidMediaSeek = function (posMs) {
  if (USE_NATIVE_AUDIO) return;
  if (!state.playingId || !isFinite(audioEl.duration) || audioEl.duration <= 0) return;
  const sec = Math.max(0, Math.min(audioEl.duration, Number(posMs) / 1000));
  audioEl.currentTime = sec;
  notifyAndroidPlayback(!audioEl.paused);
  if (state.isBackground) return;
  updateSeekbarUI();
  updateActiveLyric(true);
};
window.handleAndroidSeekTo = window.handleAndroidMediaSeek;

function scrollFocusedInputAboveKeyboard() {
  const el = document.activeElement;
  if (!el || !el.matches || !el.matches("input, textarea, select")) return;
  try {
    el.scrollIntoView({ behavior: "smooth", block: "center" });
  } catch {
    try { el.scrollIntoView(false); } catch {}
  }
}

window.handleAndroidKeyboardHeight = function (imeDp) {
  if (Number(imeDp) > 0) {
    setTimeout(scrollFocusedInputAboveKeyboard, 60);
    setTimeout(scrollFocusedInputAboveKeyboard, 220);
  }
};

document.addEventListener("focusin", (e) => {
  const t = e.target;
  if (t && t.matches && t.matches("input, textarea")) {
    setTimeout(scrollFocusedInputAboveKeyboard, 140);
    setTimeout(scrollFocusedInputAboveKeyboard, 340);
  }
});

window.handleAndroidResume = function () {
  if (state.serverAvailable) {
    pollPlaylistImportStatus(true);
    pollSyncStatus(true);
    pollAutoTagStatus(true);
  }
};

window.handleAndroidBack = function () {
  const sheets = [
    "bpmTesterSheet",
    "lyricCardSheet",
    "quizSheet",
    "tournamentSheet",
    "lyricActionSheet",
    "queueSheet",
    "customSelectSheet",
    "duplicateModal",
    "deleteModal",
    "syncSheet",
    "statsSheet",
    "smartPlaylistSheet",
    "patchNotesSheet",
    "playlistImportSheet",
    "addToPlaylistModal",
    "playlistModal",
    "songModal",
    "actionSheet",
    "mainMenuSheet",
  ];
  for (const id of sheets) {
    const el = $(id);
    if (el && el.classList.contains("open")) {
      if (id === "songModal") closeSongModal();
      else if (id === "tournamentSheet" && window.pulseFun) window.pulseFun.closeTournament();
      else if (id === "quizSheet" && window.pulseFun) window.pulseFun.closeQuiz();
      else if (id === "lyricCardSheet" && window.pulseFun) window.pulseFun.closeLyricCard();
      else if (id === "bpmTesterSheet" && window.pulseFun) window.pulseFun.closeBpmTester();
      else el.classList.remove("open");
      return true;
    }
  }
  if (state.fsLyricsOpen) { closeFsLyrics(); return true; }
  if (state.npOpen) { closeNowPlaying(); return true; }
  if (state.searchOpen) { closeSearchDrawer(); return true; }
  if (state.activeTab === "Playlists" && state.activePlaylistId) { closePlaylistDetail(); return true; }
  if (state.activeTab !== "Library") { switchTab("Library"); return true; }
  return false;
};

// ===================== APP INFO, UPDATER & PATCH NOTES =====================
async function loadNetworkInfo() {
  try {
    const res = await fetch("/api/app-info");
    if (!res.ok) return;
    const info = await res.json();
    if (info.versionName) $("appVersionBadge").textContent = `v${info.versionName}`;
    if (info.githubRepo && !state.settings.githubRepo) {
      state.settings.githubRepo = info.githubRepo;
      $("setGithubRepo").value = info.githubRepo;
    }
  } catch {}
}

function setCheckUpdateBtnState(loading) {
  const btn = $("checkUpdateBtn");
  btn.disabled = loading;
  btn.innerHTML = loading
    ? `<span>Kontroluji...</span>`
    : `${ICONS.refresh(15)}<span>Zkontrolovat aktualizace</span>`;
}

let updatePollTimer = null;
function setUpdateUi(text, progress = null, showInstall = false) {
  $("updateStatusBox").style.display = "flex";
  $("updateStatusText").textContent = text;
  $("updateProgressTrack").style.display = progress !== null ? "block" : "none";
  if (progress !== null) $("updateProgressFill").style.width = `${progress}%`;
  $("installUpdateBtn").style.display = showInstall ? "inline-flex" : "none";
}

function triggerApkInstall() {
  if (IS_NATIVE_ANDROID && typeof window.AndroidApp.installDownloadedUpdate === "function") {
    window.AndroidApp.installDownloadedUpdate();
  } else {
    showToast("Instalace APK funguje přímo na Android mobilu.", true);
  }
}

function startUpdatePolling(latestVersion) {
  clearInterval(updatePollTimer);
  updatePollTimer = setInterval(async () => {
    try {
      const r = await fetch("/api/update-status");
      if (!r.ok) return;
      const st = await r.json();
      if (st.state === "downloading") {
        const mbTxt = st.totalMb > 0 ? ` (${st.downloadedMb} / ${st.totalMb} MB)` : st.downloadedMb > 0 ? ` (${st.downloadedMb} MB)` : "";
        setUpdateUi(`Stahuji aktualizaci v${latestVersion}... ${st.progress}%${mbTxt}`, st.progress, false);
      } else if (st.state === "ready") {
        clearInterval(updatePollTimer);
        setUpdateUi(`Aktualizace v${latestVersion} stažena. Spouštím instalaci...`, 100, true);
        setCheckUpdateBtnState(false);
        triggerApkInstall();
      } else if (st.state === "error") {
        clearInterval(updatePollTimer);
        setUpdateUi(`Chyba stahování: ${st.error || "neznámá chyba"}`, null, false);
        setCheckUpdateBtnState(false);
      }
    } catch {}
  }, 500);
}

async function checkForUpdates() {
  const repo = ($("setGithubRepo").value || state.settings.githubRepo || "").trim();
  const token = ($("setGithubToken").value || state.settings.githubToken || "").trim();
  if (!repo) {
    setUpdateUi("Nejprve vyplň GitHub repozitář (uzivatel/nazev) níže v Nastavení GitHub zdroje.", null, false);
    document.querySelector(".update-config-details")?.setAttribute("open", "open");
    return;
  }
  setCheckUpdateBtnState(true);
  setUpdateUi("Kontroluji novou verzi na GitHubu...", null, false);
  try {
    const res = await fetch("/api/check-update", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ repo, token }),
    });
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error || "Kontrola aktualizací se nezdařila.");

    if (!data.hasUpdate) {
      setUpdateUi(`Máš nejnovější verzi (v${data.currentVersion}).`, null, false);
      setCheckUpdateBtnState(false);
      showToast("Aplikace je aktuální");
      return;
    }

    const sizeTxt = data.apkSizeMb > 0 ? ` (${data.apkSizeMb} MB)` : "";
    setUpdateUi(`Nalezena nová verze v${data.latestVersion}${sizeTxt}. Zahajuji stahování...`, 0, false);
    showToast(`Stahuji aktualizaci v${data.latestVersion}...`);

    const dlRes = await fetch("/api/download-update", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apkUrl: data.apkUrl, token, useApiAsset: Boolean(data.useApiAsset) }),
    });
    if (!dlRes.ok) throw new Error("Nepodařilo se spustit stahování aktualizace.");
    startUpdatePolling(data.latestVersion);
  } catch (err) {
    setUpdateUi(`Chyba: ${err.message || "Nepodařilo se zkontrolovat aktualizace."}`, null, false);
    setCheckUpdateBtnState(false);
  }
}

function openPatchNotes() {
  $("patchNotesBody").innerHTML = PATCH_NOTES.map((entry) => `
    <div class="patch-card">
      <div class="patch-head">
        <span class="patch-ver">${escapeHtml(entry.version)}</span>
        <span class="patch-date">${escapeHtml(entry.date)}</span>
      </div>
      <ul class="patch-list">
        ${entry.items.map((item) => `<li>${item}</li>`).join("")}
      </ul>
    </div>
  `).join("");
  $("patchNotesSheet").classList.add("open");
}

