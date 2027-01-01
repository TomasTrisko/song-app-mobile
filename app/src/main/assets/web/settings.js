let saveSettingsTimer = null;
function pushSettingsToServer() {
  if (!state.serverAvailable) return;
  fetch("/api/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(state.settings),
    keepalive: true,
  }).catch(() => {});
}

function saveSettings(immediate = false) {
  try { localStorage.setItem("songapp_mobile_settings", JSON.stringify(state.settings)); } catch {}
  if (!state.serverAvailable) return;
  clearTimeout(saveSettingsTimer);
  if (immediate) {
    pushSettingsToServer();
  } else {
    saveSettingsTimer = setTimeout(pushSettingsToServer, 180);
  }
}

function applyLyricsFontSize() {
  const sz = state.settings.lyricsFontSize || "md";
  document.body.classList.toggle("lyrics-sm", sz === "sm");
  document.body.classList.toggle("lyrics-lg", sz === "lg");
}

function applyAmoledBlack() {
  document.body.classList.toggle("amoled-black", Boolean(state.settings.amoledBlack));
}

function formatBytesMb(bytes) {
  const b = Math.max(0, Number(bytes) || 0);
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

function renderStorageInfoUI(d) {
  if (!d) return;
  if ($("storageSizeBadge")) $("storageSizeBadge").textContent = formatBytesMb(d.totalBytes);
  const orphTxt = d.orphanCount > 0
    ? `${d.orphanCount} osiřelých souborů (${formatBytesMb(d.orphanBytes)} k uvolnění)`
    : "Žádné osiřelé soubory";
  if ($("storageDetailDesc")) {
    $("storageDetailDesc").textContent = `Audio: ${formatBytesMb(d.audioBytes)} • Covery: ${formatBytesMb(d.coverBytes)} • ${orphTxt}`;
  }
  const btn = $("cleanupStorageBtn");
  if (btn) btn.disabled = d.orphanCount === 0;
}

async function refreshStorageInfo() {
  if (!state.serverAvailable) return;
  try {
    const res = await fetch("/api/storage-info");
    if (res.ok) renderStorageInfoUI(await res.json());
  } catch {}
}

async function runStorageCleanup() {
  if (!state.serverAvailable) { showToast("Údržba úložiště vyžaduje lokální server.", true); return; }
  const btn = $("cleanupStorageBtn");
  if (btn) { btn.disabled = true; btn.textContent = "Čistím..."; }
  try {
    const res = await fetch("/api/storage-cleanup", { method: "POST" });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || "Chyba při čištění");
    renderStorageInfoUI(d);
    triggerHaptic("medium");
    if (d.deletedCount > 0) showToast(`Vyčištěno ${d.deletedCount} souborů (uvolněno ${formatBytesMb(d.freedBytes)})`);
    else showToast("Úložiště je čisté — žádné osiřelé soubory");
  } catch (err) {
    showToast(err.message || "Chyba při čištění úložiště", true);
  } finally {
    if (btn) btn.textContent = "Vyčistit nepoužívané soubory";
  }
}

const LW_PRESETS = {
  ultra: { lwKeepCovers: false, lwStaticColors: false, lwVisualizer: "off", lwTextOnlyFs: true, lwKeepAnimations: false, lwKeepFsBlur: false, lwCompactList: true, lwLyricInterval: 450 },
  balanced: { lwKeepCovers: true, lwStaticColors: true, lwVisualizer: "off", lwTextOnlyFs: false, lwKeepAnimations: false, lwKeepFsBlur: false, lwCompactList: false, lwLyricInterval: 250 },
  visual: { lwKeepCovers: true, lwStaticColors: true, lwVisualizer: "simple15", lwTextOnlyFs: false, lwKeepAnimations: true, lwKeepFsBlur: true, lwCompactList: false, lwLyricInterval: 100 },
};

function detectActiveLwPreset() {
  const s = state.settings;
  if (!s.lightweightMode) return "";
  for (const [k, p] of Object.entries(LW_PRESETS)) {
    const match = Boolean(s.lwKeepCovers) === p.lwKeepCovers
      && Boolean(s.lwStaticColors) === p.lwStaticColors
      && (s.lwVisualizer || "off") === p.lwVisualizer
      && Boolean(s.lwTextOnlyFs) === p.lwTextOnlyFs
      && Boolean(s.lwKeepAnimations) === p.lwKeepAnimations
      && Boolean(s.lwKeepFsBlur) === p.lwKeepFsBlur
      && Boolean(s.lwCompactList) === p.lwCompactList
      && Number(s.lwLyricInterval || 250) === p.lwLyricInterval;
    if (match) return k;
  }
  return "custom";
}

function renderLwStatusStrip() {
  const s = state.settings;
  const lw = Boolean(s.lightweightMode);
  if ($("navBadgeLw")) $("navBadgeLw").style.display = lw ? "inline-flex" : "none";
  const activePreset = detectActiveLwPreset();
  $("lwPresetChips")?.querySelectorAll("[data-lw-preset]").forEach((b) => {
    b.classList.toggle("active", b.dataset.lwPreset === activePreset);
  });
  const strip = $("lwStatusStrip");
  if (!strip) return;
  if (!lw) {
    strip.innerHTML = `<span class="lw-status-pill">Stav: Plný vizuál (${Number(s.visualizerFps || 30)} FPS)</span><span class="lw-status-pill">Klepnutím na profil zapneš LW</span>`;
    return;
  }
  const pills = [
    [s.lwVisualizer === "simple15" ? "Canvas: 15 FPS" : "Canvas: Vypnut", s.lwVisualizer !== "simple15"],
    [s.lwKeepCovers ? "Covery: Statické" : "Covery: Skryté", !s.lwKeepCovers],
    [s.lwStaticColors ? "Barvy: 1× statické" : "Barvy: Výchozí", !s.lwStaticColors],
    [s.lwKeepAnimations ? "Přechody: Lehké" : "Animace: 0 %", !s.lwKeepAnimations],
    [s.lwTextOnlyFs ? "FS: AMOLED Text-only" : (s.lwKeepFsBlur ? "FS: Statický blur" : "FS: Čistý"), !s.lwKeepFsBlur],
    [`Lyrics: ${Number(s.lwLyricInterval || 250)} ms`, Number(s.lwLyricInterval || 250) >= 250],
  ];
  strip.innerHTML = pills.map(([txt, eco]) => `<span class="lw-status-pill ${eco ? "eco" : ""}">${txt}</span>`).join("");
}

function applyLwPreset(name) {
  const p = LW_PRESETS[name];
  if (!p) return;
  Object.assign(state.settings, p, { lightweightMode: true });
  applyLightweightMode();
  saveSettings(true);
  triggerHaptic("medium");
  const labels = { ultra: "Ultra úspora", balanced: "Vyvážený LW", visual: "Lehký vizuál" };
  showToast(`Lightweight profil: ${labels[name] || name}`);
}

function applyAppearanceSettings() {
  const s = state.settings;
  document.body.classList.toggle("amoled-black", Boolean(s.amoledBlack));
  document.body.classList.toggle("ui-compact", s.uiDensity === "compact");
  document.body.classList.toggle("hide-time-badges", s.showPlayTimeBadges === false);
  document.body.classList.toggle("hide-lyric-times", s.showLyricTimestamps === false);
  if (state.fsLyricsOpen) setAndroidKeepScreenOn(s.keepScreenAwake !== false);
}

// Sleep Timer (Mobile: supports both Native ExoPlayer & HTML Audio)
let sleepTimerEndTs = 0, sleepTimerTrackOnly = false, sleepTimerTickId = null;
function pausePlaybackForTimer() {
  if (USE_NATIVE_AUDIO) {
    try { window.AndroidApp.nativePause(); } catch {}
  } else if (!audioEl.paused) {
    markIntentionalPause();
    audioEl.pause();
  }
}

function renderSleepTimerUI() {
  const badge = $("sleepTimerBadge"), desc = $("sleepTimerStatusDesc"), navB = $("navBadgeSleep");
  const chips = $("sleepTimerChips");
  if (sleepTimerTrackOnly) {
    if (badge) badge.textContent = "Po skladbě";
    if (desc) desc.textContent = "Přehrávání se zastaví po dohrání aktuální písničky.";
    if (navB) { navB.textContent = "1×"; navB.style.display = "inline-flex"; }
    chips?.querySelectorAll("[data-sleep-min]").forEach((b) => b.classList.toggle("active", b.dataset.sleepMin === "track"));
    return;
  }
  if (sleepTimerEndTs > Date.now()) {
    const remSec = Math.max(1, Math.ceil((sleepTimerEndTs - Date.now()) / 1000));
    const m = Math.floor(remSec / 60), sc = remSec % 60;
    const fmt = `${m}:${String(sc).padStart(2, "0")}`;
    if (badge) badge.textContent = fmt;
    if (desc) desc.textContent = `Hudba se automaticky zastaví za ${fmt}.`;
    if (navB) { navB.textContent = `${Math.max(1, Math.ceil(remSec / 60))}m`; navB.style.display = "inline-flex"; }
    return;
  }
  if (badge) badge.textContent = "Vypnuto";
  if (desc) desc.textContent = "Časovač není aktivní.";
  if (navB) navB.style.display = "none";
  chips?.querySelectorAll("[data-sleep-min]").forEach((b) => b.classList.toggle("active", b.dataset.sleepMin === "0"));
}

function setSleepTimer(mode) {
  clearInterval(sleepTimerTickId); sleepTimerTickId = null;
  sleepTimerEndTs = 0; sleepTimerTrackOnly = false;
  triggerHaptic("light");
  if (mode === "track") {
    sleepTimerTrackOnly = true;
    renderSleepTimerUI();
    showToast("Časovač: hudba se zastaví po této skladbě");
    return;
  }
  const mins = Number(mode) || 0;
  if (mins <= 0) {
    renderSleepTimerUI();
    showToast("Časovač vypnutí zrušen");
    return;
  }
  sleepTimerEndTs = Date.now() + mins * 60000;
  $("sleepTimerChips")?.querySelectorAll("[data-sleep-min]").forEach((b) => b.classList.toggle("active", b.dataset.sleepMin === String(mins)));
  renderSleepTimerUI();
  showToast(`Časovač nastaven na ${mins} min`);
  sleepTimerTickId = setInterval(() => {
    if (Date.now() >= sleepTimerEndTs) {
      clearInterval(sleepTimerTickId); sleepTimerTickId = null; sleepTimerEndTs = 0;
      renderSleepTimerUI();
      pausePlaybackForTimer();
      showToast("Časovač vypnutí: přehrávání zastaveno");
    } else {
      renderSleepTimerUI();
    }
  }, 1000);
}

// Settings Category Tabs, Search & JSON Backup
let activeSettingsTab = "appearance";
function setSettingsTab(tab) {
  activeSettingsTab = tab || "appearance";
  const main = $("settingsMain");
  $("settingsCatTabs")?.querySelectorAll("[data-settings-tab]").forEach((b) => b.classList.toggle("active", b.dataset.settingsTab === activeSettingsTab));
  if (main) {
    main.classList.remove("show-all");
    main.querySelectorAll("[data-settings-pane]").forEach((p) => p.classList.toggle("active", p.dataset.settingsPane === activeSettingsTab));
    main.scrollTop = 0;
  }
  window.SlidingPill?.update($("settingsCatTabs"));
}

function filterSettingsSearch(rawQ) {
  const q = String(rawQ || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const main = $("settingsMain"), empty = $("settingsSearchEmpty"), clr = $("settingsSearchClearBtn");
  if (!main) return;
  if (clr) clr.style.display = q ? "inline-flex" : "none";
  if (!q) {
    main.classList.remove("searching");
    main.querySelectorAll(".search-hidden").forEach((el) => el.classList.remove("search-hidden"));
    main.querySelectorAll("details.settings-advanced[data-search-opened='1']").forEach((d) => {
      d.open = false;
      delete d.dataset.searchOpened;
    });
    if (empty) empty.style.display = "none";
    setSettingsTab(activeSettingsTab);
    return;
  }
  main.classList.add("searching");
  let totalVisible = 0;
  main.querySelectorAll("[data-settings-pane]").forEach((pane) => {
    let paneHits = 0;
    pane.querySelectorAll("details.settings-advanced").forEach((d) => {
      d.classList.remove("search-hidden");
      if (!d.open) d.dataset.searchOpened = "1";
    });
    pane.querySelectorAll(".settings-card, .lw-hero-card").forEach((box) => {
      const rows = box.querySelectorAll(".setting-row, .sleep-timer-card, .cover-grad-box, .form-field");
      if (rows.length) {
        let boxHits = 0;
        rows.forEach((row) => {
          const hay = (row.textContent || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
          const ok = hay.includes(q);
          row.classList.toggle("search-hidden", !ok);
          if (ok) boxHits++;
        });
        box.classList.toggle("search-hidden", boxHits === 0);
        paneHits += boxHits;
      } else {
        const hay = (box.textContent || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        const ok = hay.includes(q);
        box.classList.toggle("search-hidden", !ok);
        if (ok) paneHits++;
      }
    });
    pane.querySelectorAll("details.settings-advanced").forEach((d) => {
      const innerBoxes = d.querySelectorAll(".settings-card");
      const anyMatch = Array.from(innerBoxes).some((b) => !b.classList.contains("search-hidden"))
        || (innerBoxes.length === 0 && (d.textContent || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(q));
      d.classList.toggle("search-hidden", !anyMatch);
      if (anyMatch) d.open = true;
      else if (d.dataset.searchOpened === "1") { d.open = false; delete d.dataset.searchOpened; }
    });
    pane.classList.toggle("search-hidden", paneHits === 0);
    totalVisible += paneHits;
  });
  if (empty) empty.style.display = totalVisible === 0 ? "block" : "none";
}

function exportSettingsJson() {
  try {
    const blob = new Blob([JSON.stringify(state.settings, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `pulse-mobile-settings-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    triggerHaptic("medium");
    showToast("Nastavení exportováno do JSON");
  } catch { showToast("Export nastavení selhal", true); }
}

function importSettingsJson(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result || "{}"));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Neplatný JSON");
      state.settings = {
        ...DEFAULT_SETTINGS,
        ...parsed,
        songGradients: parsed.songGradients && typeof parsed.songGradients === "object" ? parsed.songGradients : {},
        lyricCardPrefs: { ...DEFAULT_SETTINGS.lyricCardPrefs, ...(parsed.lyricCardPrefs && typeof parsed.lyricCardPrefs === "object" ? parsed.lyricCardPrefs : {}) },
      };
      applyInitialSettings();
      saveSettings(true);
      renderCoverGradientPicker();
      triggerHaptic("medium");
      showToast("Nastavení úspěšně importováno");
    } catch { showToast("Neplatný soubor s nastavením", true); }
  };
  reader.readAsText(file);
}

function applyLightweightMode() {
  const lw = Boolean(state.settings.lightweightMode);
  const staticColors = Boolean(state.settings.lwStaticColors);
  const viz15 = state.settings.lwVisualizer === "simple15";
  const textOnlyFs = Boolean(state.settings.lwTextOnlyFs);
  document.body.classList.toggle("lightweight", lw);
  document.body.classList.toggle("lw-keep-covers", Boolean(state.settings.lwKeepCovers));
  document.body.classList.toggle("lw-static-colors", staticColors);
  document.body.classList.toggle("lw-viz-15", viz15);
  document.body.classList.toggle("lw-text-only-fs", textOnlyFs);
  document.body.classList.toggle("lw-keep-anim", Boolean(state.settings.lwKeepAnimations));
  document.body.classList.toggle("lw-keep-fs-blur", Boolean(state.settings.lwKeepFsBlur));
  document.body.classList.toggle("lw-compact-list", Boolean(state.settings.lwCompactList));
  if (USE_NATIVE_AUDIO) { try { window.AndroidApp.nativeSetLightweight(lw); } catch {} }
  // IMPORTANT: Reverb, EQ & Loudness Normalization stay 100% enabled and active in Lightweight mode!

  if (lw) {
    if (!staticColors) closeFsGradPopover();
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    clearVisualizers();
    ["bgVisualizerCanvas", "npVisualizerCanvas", "fsVisualizerCanvas"].forEach(releaseCanvas);
    if (!USE_NATIVE_AUDIO) updateAudioGraphRouting();
    if (staticColors) {
      lastAppliedColorKey = "";
      applyDynamicColor(getSongById(state.playingId || state.selectedId));
    } else {
      resetDefaultAccent();
    }
    if (viz15 && !isAudioPaused() && !state.isBackground) {
      if (!USE_NATIVE_AUDIO) ensureAudioGraph();
      startAnimationLoop();
    }
  } else {
    vizSizeCache.delete("fsVisualizerCanvas");
    lastAppliedColorKey = "";
    applyDynamicColor(getSongById(state.playingId || state.selectedId));
    if (!isAudioPaused() && !state.isBackground) {
      if (!USE_NATIVE_AUDIO) ensureAudioGraph();
      startAnimationLoop();
    }
  }
  if (USE_NATIVE_AUDIO && nativeAudio.playing) { stopNativePoll(); startNativePoll(); }
  applyReverb();
  applyEqPreset();
  applyLoudnessNormalization();
  syncSettingsControls();
  renderLwStatusStrip();
  syncFsVizLabel();
  renderAllSongLists();
  renderPlayer();
  renderNowPlaying();
  if (state.fsLyricsOpen) {
    renderFsLyrics(true);
    syncFsActiveLyric(state.activeLyricIdx, true);
  }
  updateMediaSession();
}

function syncSettingsControls() {
  const s = state.settings;
  $("setLightweightMode").checked = Boolean(s.lightweightMode);
  $("setAutoBackgroundLw").checked = s.autoBackgroundLw !== false;
  $("setLwKeepCovers").checked = Boolean(s.lwKeepCovers);
  $("setLwStaticColors").checked = Boolean(s.lwStaticColors);
  $("setLwVisualizerLabel").textContent = optionLabel("lwVisualizer", s.lwVisualizer || "off");
  $("setLwTextOnlyFs").checked = Boolean(s.lwTextOnlyFs);
  $("setLwKeepAnimations").checked = Boolean(s.lwKeepAnimations);
  $("setLwKeepFsBlur").checked = Boolean(s.lwKeepFsBlur);
  $("setLwCompactList").checked = Boolean(s.lwCompactList);
  $("setLwLyricIntervalLabel").textContent = optionLabel("lwLyricInterval", String(Number(s.lwLyricInterval || 250)));
  $("setLwAutoOnLagLabel").textContent = optionLabel("lwAutoOnLag", s.lwAutoOnLag || "throttle");
  $("setAmoledBlack").checked = Boolean(s.amoledBlack);
  $("setUiDensityLabel").textContent = optionLabel("uiDensity", s.uiDensity || "comfortable");
  $("setShowPlayTimeBadges").checked = s.showPlayTimeBadges !== false;
  $("setShowBpmBadges").checked = Boolean(s.showBpmBadges);
  $("setThemeModeLabel").textContent = optionLabel("themeMode", s.themeMode || "color-dynamic-dark");
  $("setVisualizerModeLabel").textContent = optionLabel("visualizerMode", s.visualizerMode || "background");
  $("setVisualizerStyleLabel").textContent = optionLabel("visualizerStyle", s.visualizerStyle || "waves");
  $("setVisualizerFpsLabel").textContent = optionLabel("visualizerFps", String(Number(s.visualizerFps || 30)));
  $("setLyricsFontSizeLabel").textContent = optionLabel("lyricsFontSize", s.lyricsFontSize || "md");
  $("setEqPresetLabel").textContent = optionLabel("eqPreset", s.eqPreset || "flat");
  $("setLoudnessNormalize").checked = Boolean(s.loudnessNormalize);
  $("setSmoothFadePause").checked = Boolean(s.smoothFadePause);
  $("setAutoPlayNext").checked = s.autoPlayNext !== false;
  $("setFsDefaultStyleLabel").textContent = optionLabel("fsDefaultStyle", s.fsDefaultStyle || "lyrics");
  $("setFsUpNextEnabled").checked = s.fsUpNextEnabled !== false;
  $("setFsUpNextLeadLabel").textContent = optionLabel("fsUpNextLeadSec", String(Number(s.fsUpNextLeadSec || 18)));
  if ($("rowFsUpNextLead")) $("rowFsUpNextLead").style.opacity = s.fsUpNextEnabled === false ? "0.48" : "";
  $("setKeepScreenAwake").checked = s.keepScreenAwake !== false;
  $("setShowLyricTimestamps").checked = s.showLyricTimestamps !== false;
  $("setDefaultVolume").value = Number(s.defaultVolume ?? 40);
  $("setDefaultVolLabel").textContent = `${Number(s.defaultVolume ?? 40)}%`;
  $("setSkipSecondsLabel").textContent = optionLabel("skipSeconds", String(Number(s.skipSeconds || 5)));
  $("setPauseOnDisconnect").checked = s.pauseOnDisconnect !== false;
  $("setHapticFeedback").checked = s.hapticFeedback !== false;
  $("setClipboardUrlPrompt").checked = Boolean(s.clipboardUrlPrompt);
  $("setMediaSession").checked = Boolean(s.mediaSession);
  $("setRememberVolume").checked = Boolean(s.rememberVolume);
  $("setRememberAudioFx").checked = Boolean(s.rememberAudioFx);
  $("setRememberPlaybackModes").checked = Boolean(s.rememberPlaybackModes);
  $("setRememberPlaybackState").checked = Boolean(s.rememberPlaybackState);
  $("setAutoScrollLyrics").checked = Boolean(s.autoScrollLyrics);
  $("setDefaultTranslationModeLabel").textContent = optionLabel("defaultTranslationMode", s.defaultTranslationMode || "both");
  $("setCheckDuplicates").checked = s.checkDuplicates !== false;
  $("setConfirmDelete").checked = Boolean(s.confirmDelete);
  $("setGithubRepo").value = s.githubRepo || "";
  $("setGithubToken").value = s.githubToken || "";
  $("sortTriggerLabel").textContent = optionLabel("sortBy", s.sortBy || "newest");
  $("translateLangLabel").textContent = optionLabel("translateLang", state.selectedTranslateLang || "cs");
  if (typeof PulseHome !== "undefined" && PulseHome.config) {
    const cs = $("setPulseCardSize"), csl = $("setPulseCardSizeLabel"), csc = $("setPulseCompactCards");
    if (cs) cs.value = String(PulseHome.config.size || 145);
    if (csl) csl.textContent = PulseHome.config.customSize ? `${PulseHome.config.size} px` : "Výchozí";
    if (csc) csc.checked = Boolean(PulseHome.config.compact);
  }
  renderLwStatusStrip();
  renderSleepTimerUI();
}

function applyInitialSettings() {
  const s = state.settings;
  if (USE_NATIVE_AUDIO) {
    // Device STREAM_MUSIC controls real volume; do NOT override user's phone volume on startup!
    try {
      window.AndroidApp.nativeSetPauseOnDisconnect(s.pauseOnDisconnect !== false);
      window.AndroidApp.nativeSetSortBy(s.sortBy || "newest");
    } catch {}
  } else {
    const vol = Math.max(0, Math.min(100, Number((s.rememberVolume ? s.lastVolume : s.defaultVolume) ?? 40))) / 100;
    audioEl.volume = vol;
    audioEl.muted = vol === 0;
    syncVolumeUI(vol);
    if (IS_NATIVE_ANDROID && typeof window.AndroidApp.setPauseOnDisconnect === "function") {
      try { window.AndroidApp.setPauseOnDisconnect(s.pauseOnDisconnect !== false); } catch {}
    }
  }

  state.pitchSemitones = s.rememberAudioFx ? Number(s.lastPitch || 0) : 0;
  state.reverbPercent = s.rememberAudioFx ? Number(s.lastReverb || 0) : 0;
  applyPitchRate();
  applyReverb();
  applyPlayerStyle();
  applyFsStyle();
  syncFsVizLabel();

  state.shuffle = s.rememberPlaybackModes ? Boolean(s.lastShuffle) : false;
  state.repeatMode = s.rememberPlaybackModes && ["off", "all", "one"].includes(s.lastRepeat) ? s.lastRepeat : "off";
  if (USE_NATIVE_AUDIO) {
    try {
      window.AndroidApp.nativeSetShuffle(state.shuffle);
      window.AndroidApp.nativeSetRepeat(state.repeatMode);
    } catch {}
  }
  applyAppearanceSettings();
  applyLyricsFontSize();
  syncSettingsControls();
  applyLightweightMode();
}

let lastSavedPosTs = 0;
function persistPlaybackPosition(force = false) {
  if (!state.settings.rememberPlaybackState || !state.playingId) return;
  const now = Date.now();
  if (!force && now - lastSavedPosTs < 15000) return;
  lastSavedPosTs = now;
  state.settings.lastSongId = state.playingId;
  state.settings.lastSongTime = Math.floor(getAudioTime() || 0);
  try { localStorage.setItem("songapp_mobile_settings", JSON.stringify(state.settings)); } catch {}
  if (force) saveSettings(true);
}

// ===================== UI SESSION PERSISTENCE =====================
const UI_SESSION_KEY = "pulse_mobile_ui_session";
let uiSessionReady = false;

function captureUiSession() {
  let activeSheet = null;
  if ($("statsSheet")?.classList.contains("open")) activeSheet = "stats";
  else if ($("syncSheet")?.classList.contains("open")) activeSheet = "sync";
  else if ($("patchNotesSheet")?.classList.contains("open")) activeSheet = "patchNotes";
  else if (document.getElementById("lyricCardSheet")?.classList.contains("open")) activeSheet = "lyricCard";
  return {
    activeTab: state.activeTab || "Library",
    activePlaylistId: state.activePlaylistId || null,
    selectedId: state.selectedId || null,
    playingId: state.playingId || null,
    npOpen: Boolean(state.npOpen),
    npTab: state.npTab || "player",
    fsLyricsOpen: Boolean(state.fsLyricsOpen),
    fsStyle: state.settings.fsStyle || "lyrics",
    fsGradOpen: Boolean($("fsGradPopover")?.classList.contains("open")),
    activeSheet,
    statsTab: state.statsActiveTab || "overview",
  };
}

