function saveUiSession() {
  if (!uiSessionReady) return;
  try { localStorage.setItem(UI_SESSION_KEY, JSON.stringify(captureUiSession())); } catch {}
}

function restoreUiSession() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(UI_SESSION_KEY) || "null"); } catch {}
  if (!s || typeof s !== "object") return;
  if (s.statsTab) state.statsActiveTab = s.statsTab;
  if (["Library", "Playlists", "Settings"].includes(s.activeTab) && s.activeTab !== state.activeTab) {
    switchTab(s.activeTab);
  }
  if (s.activeTab === "Playlists" && s.activePlaylistId && state.playlists.some((p) => p.id === s.activePlaylistId)) {
    openPlaylistDetail(s.activePlaylistId);
  }
  if (!state.selectedId && s.selectedId && getSongById(s.selectedId)) {
    state.selectedId = s.selectedId;
  } else if (!state.selectedId && s.playingId && getSongById(s.playingId)) {
    state.selectedId = s.playingId;
  }
  const song = getSongById(state.playingId || state.selectedId);
  if (song) {
    applyDynamicColor(song);
    renderPlayer();
  }
  if (s.npOpen && song) {
    openNowPlaying(s.npTab || "player");
  }
  if (s.fsLyricsOpen && song) {
    openFsLyrics(s.fsStyle || state.settings.fsDefaultStyle || "lyrics");
    if (s.fsGradOpen && allowCoverColors()) {
      $("fsGradPopover")?.classList.add("open");
      $("fsColorsBtn")?.classList.add("active");
      renderCoverGradientPicker();
    }
  } else if (s.activeSheet === "stats") {
    openStatsSheet();
  } else if (s.activeSheet === "sync") {
    openSyncSheet();
  } else if (s.activeSheet === "patchNotes") {
    openPatchNotes();
  } else if (s.activeSheet === "lyricCard" && song && window.pulseFun?.openLyricCard) {
    window.pulseFun.openLyricCard(song);
  }
}

// ===================== LOAD INITIAL DATA =====================
async function loadAppData() {
  const localRaw = loadRawLocalSettings();
  try {
    const [songsRes, plRes, setRes, statsRes] = await Promise.all([
      fetch("/api/songs"),
      fetch("/api/playlists").catch(() => null),
      fetch("/api/settings").catch(() => null),
      fetch("/api/stats").catch(() => null),
    ]);
    if (!songsRes.ok) throw new Error();
    state.songs = await songsRes.json();
    state.playlists = plRes && plRes.ok ? await plRes.json() : [];
    if (statsRes && statsRes.ok) {
      try { state.stats = pulseStats.recover((await statsRes.json()) || {}); } catch {}
    }
    state.serverAvailable = true;
    $("offlineBanner").style.display = "none";

    if (setRes && setRes.ok) {
      const serverSet = await setRes.json();
      if (serverSet && typeof serverSet === "object" && Object.keys(serverSet).length > 0) {
        // Server (settings.json + SharedPreferences) is authoritative so settings persist across restarts & APK updates!
        const mergedSongGrads = { ...(localRaw.songGradients && typeof localRaw.songGradients === "object" ? localRaw.songGradients : {}), ...(serverSet.songGradients && typeof serverSet.songGradients === "object" ? serverSet.songGradients : {}) };
        const mergedLcPrefs = {
          ...DEFAULT_SETTINGS.lyricCardPrefs,
          ...(localRaw.lyricCardPrefs && typeof localRaw.lyricCardPrefs === "object" ? localRaw.lyricCardPrefs : {}),
          ...(serverSet.lyricCardPrefs && typeof serverSet.lyricCardPrefs === "object" ? serverSet.lyricCardPrefs : {}),
        };
        state.settings = { ...DEFAULT_SETTINGS, ...localRaw, ...serverSet, songGradients: mergedSongGrads, lyricCardPrefs: mergedLcPrefs };
        try { localStorage.setItem("songapp_mobile_settings", JSON.stringify(state.settings)); } catch {}
      } else {
        const lc = localRaw.lyricCardPrefs && typeof localRaw.lyricCardPrefs === "object" ? localRaw.lyricCardPrefs : {};
        state.settings = { ...DEFAULT_SETTINGS, ...localRaw, lyricCardPrefs: { ...DEFAULT_SETTINGS.lyricCardPrefs, ...lc } };
        if (Object.keys(localRaw).length > 0) saveSettings(true);
      }
    }
  } catch {
    state.serverAvailable = false;
    $("offlineBanner").style.display = "block";
    if ("caches" in window) {
      try {
        const c = await caches.open(OFFLINE_CACHE);
        const sR = await c.match("/api/songs");
        const pR = await c.match("/api/playlists");
        if (sR) state.songs = await sR.json();
        if (pR) state.playlists = await pR.json();
      } catch {}
    }
  }

  rebuildSongIndex();
  restoreShuffleState();
  applyInitialSettings();
  updateSettingsStatsPreview();
  renderAllSongLists();
  updateAutoTagCoverageBadge();
  loadNetworkInfo();
  if (state.serverAvailable) {
    pollPlaylistImportStatus(true);
    pollSyncStatus(true);
    pollAutoTagStatus(true);
  }

  let nativeAlreadyLoaded = false;
  if (USE_NATIVE_AUDIO) {
    try {
      window.AndroidApp.nativeReloadLibrary();
      const raw = window.AndroidApp.nativeGetStateJson();
      if (raw && raw.startsWith("{")) {
        const st = JSON.parse(raw);
        if (st && st.playingId) {
          nativeAlreadyLoaded = true;
          window.onNativePlayerState(st);
        }
      }
    } catch {}
  }

  // Restore last song and position if enabled (and ExoPlayer isn't already playing something)
  if (!nativeAlreadyLoaded && state.settings.rememberPlaybackState && state.settings.lastSongId) {
    const last = getSongById(state.settings.lastSongId);
    if (last && last.audioFile) {
      state.playingId = last.id;
      state.selectedId = last.id;
      if (USE_NATIVE_AUDIO) {
        const seekMs = Math.max(0, Math.round(Number(state.settings.lastSongTime || 0) * 1000));
        try { window.AndroidApp.nativeLoadSongPaused(last.id, seekMs, ""); } catch {}
      } else {
        recordShuffleHistory(last.id);
        audioEl.src = last.audioFile;
        audioEl.addEventListener("loadedmetadata", () => {
          const t = Number(state.settings.lastSongTime || 0);
          if (t > 0 && isFinite(audioEl.duration) && t < audioEl.duration - 1) {
            audioEl.currentTime = t;
          }
          updateSeekbarUI();
        }, { once: true });
      }
      applyDynamicColor(last);
      renderPlayer();
      renderNowPlaying();
    }
  }

  restoreUiSession();
  uiSessionReady = true;
  observeUiSessionTargets();
  window.SlidingPill?.updateAll(true);
  saveUiSession();

  // Smoothly dismiss launch animation once ready
  setTimeout(dismissLaunchSplash, 140);
}

// ===================== SMOOTH INTERACTIVE TOUCH SWIPE GESTURES =====================
// 1. Mini-player horizontal interactive swipe -> tracks finger smoothly, switches next / prev track
(function attachMiniPlayerSwipe() {
  const el = $("miniPlayer");
  let sx = 0, sy = 0, curDx = 0, locked = null;
  el.addEventListener("touchstart", (e) => {
    if (e.touches.length !== 1) { locked = "ignore"; return; }
    sx = e.touches[0].clientX;
    sy = e.touches[0].clientY;
    curDx = 0;
    locked = null;
  }, { passive: true });
  el.addEventListener("touchmove", (e) => {
    if (locked === "ignore" || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - sx;
    const dy = e.touches[0].clientY - sy;
    if (locked === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.25) {
        locked = "h";
        el.classList.add("dragging");
      } else {
        locked = "ignore";
        return;
      }
    }
    if (locked === "h") {
      curDx = Math.max(-120, Math.min(120, dx * 0.72));
      el.style.transform = `translateX(calc(-50% + ${curDx}px))`;
      el.style.opacity = String(Math.max(0.58, 1 - Math.abs(curDx) / 220));
    }
  }, { passive: true });
  const resetMini = () => {
    el.classList.remove("dragging");
    el.style.transform = "";
    el.style.opacity = "";
    locked = null;
    curDx = 0;
  };
  el.addEventListener("touchend", () => {
    if (locked === "h" && Math.abs(curDx) > 46) {
      const dir = curDx < 0 ? 1 : -1;
      el.classList.remove("dragging");
      el.style.transform = `translateX(calc(-50% + ${dir < 0 ? 52 : -52}px))`;
      el.style.opacity = "0.4";
      triggerHaptic("light");
      playAdjacent(dir);
      setTimeout(() => { el.style.transform = ""; el.style.opacity = ""; }, 130);
      locked = null; curDx = 0;
      return;
    }
    resetMini();
  }, { passive: true });
  el.addEventListener("touchcancel", resetMini, { passive: true });
})();

// 2. Now Playing interactive gestures (vertical scale-drag minimize + horizontal live panel swipe)
(function attachNowPlayingGestures() {
  const sheet = $("nowPlayingSheet");
  const tabOrder = ["player", "lyrics", "fx"];
  const panelIds = { player: "npTabPlayer", lyrics: "npTabLyrics", fx: "npTabFx" };
  let startX = 0, startY = 0, startTs = 0;
  let mode = null;
  let currentDy = 0, currentDx = 0;

  function canDragDownFrom(target) {
    if (target.closest('input[type="range"], button, select, textarea')) return false;
    const scrollBox = target.closest(".lyrics-scroll, .np-fx-panel");
    if (scrollBox && scrollBox.scrollTop > 2) return false;
    return true;
  }

  function activePanelEl() {
    return $(panelIds[state.npTab]);
  }

  sheet.addEventListener("touchstart", (e) => {
    if (!state.npOpen || e.touches.length !== 1) { mode = "ignore"; return; }
    if (e.target.closest('input[type="range"]')) { mode = "ignore"; return; }
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    startTs = performance.now();
    currentDy = 0;
    currentDx = 0;
    mode = null;
  }, { passive: true });

  sheet.addEventListener("touchmove", (e) => {
    if (mode === "ignore" || !state.npOpen || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - startX;
    const dy = e.touches[0].clientY - startY;

    if (mode === null) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (dy > 0 && Math.abs(dy) > Math.abs(dx) * 1.15 && canDragDownFrom(e.target)) {
        mode = "vertical";
        sheet.classList.add("dragging");
      } else if (Math.abs(dx) > Math.abs(dy) * 1.2) {
        mode = "horizontal";
        activePanelEl()?.classList.add("dragging");
      } else {
        mode = "ignore";
        return;
      }
    }

    if (mode === "vertical") {
      currentDy = Math.max(0, dy);
      const prog = Math.min(1, currentDy / 420);
      const scale = 1 - prog * 0.045;
      sheet.style.transform = `translateY(${currentDy}px) scale(${scale.toFixed(4)})`;
      sheet.style.borderRadius = `${Math.round(prog * 28)}px`;
      sheet.style.opacity = String(Math.max(0.42, 1 - prog * 0.55));
    } else if (mode === "horizontal") {
      const curIdx = tabOrder.indexOf(state.npTab);
      const atEdge = (dx > 0 && curIdx === 0) || (dx < 0 && curIdx === tabOrder.length - 1);
      currentDx = atEdge ? dx * 0.18 : Math.max(-135, Math.min(135, dx * 0.52));
      const panel = activePanelEl();
      if (panel) {
        panel.style.transform = `translateX(${currentDx}px)`;
        panel.style.opacity = String(Math.max(0.55, 1 - Math.abs(currentDx) / 280));
      }
    }
  }, { passive: true });

  function resetAll() {
    sheet.classList.remove("dragging");
    sheet.style.transform = "";
    sheet.style.opacity = "";
    sheet.style.borderRadius = "";
    const panel = activePanelEl();
    if (panel) {
      panel.classList.remove("dragging");
      panel.style.transform = "";
      panel.style.opacity = "";
    }
    mode = null;
    currentDy = 0;
    currentDx = 0;
  }

  function finishGesture(e) {
    const dt = Math.max(1, performance.now() - startTs);
    if (mode === "vertical") {
      const velocity = currentDy / dt;
      sheet.classList.remove("dragging");
      if (currentDy > 105 || (currentDy > 44 && velocity > 0.5)) {
        triggerHaptic("light");
        closeNowPlaying();
      } else {
        sheet.style.transform = "";
        sheet.style.opacity = "";
        sheet.style.borderRadius = "";
      }
    } else if (mode === "horizontal" && e.changedTouches && e.changedTouches[0]) {
      const rawDx = e.changedTouches[0].clientX - startX;
      const rawDy = e.changedTouches[0].clientY - startY;
      const velocity = Math.abs(rawDx) / dt;
      const panel = activePanelEl();
      if (panel) { panel.classList.remove("dragging"); panel.style.transform = ""; panel.style.opacity = ""; }
      if ((Math.abs(rawDx) > 52 || (Math.abs(rawDx) > 28 && velocity > 0.45)) && Math.abs(rawDx) > Math.abs(rawDy) * 1.2) {
        const curIdx = tabOrder.indexOf(state.npTab);
        if (rawDx < 0 && curIdx < tabOrder.length - 1) {
          triggerHaptic("light");
          setNpTab(tabOrder[curIdx + 1]);
        } else if (rawDx > 0 && curIdx > 0) {
          triggerHaptic("light");
          setNpTab(tabOrder[curIdx - 1]);
        }
      }
    }
    mode = null;
    currentDy = 0;
    currentDx = 0;
  }

  sheet.addEventListener("touchend", finishGesture, { passive: true });
  sheet.addEventListener("touchcancel", resetAll, { passive: true });
})();

// 3. Main App Shell horizontal swipe between Library <-> Playlists <-> Settings
(function attachMainTabSwipe() {
  const shell = $("appShell");
  if (!shell) return;
  const order = ["Library", "Playlists", "Settings"];
  let sx = 0, sy = 0, st = 0, locked = null;
  shell.addEventListener("touchstart", (e) => {
    if (state.npOpen || state.fsLyricsOpen || state.searchOpen || e.touches.length !== 1) { locked = "ignore"; return; }
    if (e.target.closest("#miniPlayer, input, textarea, .chip-row, .sub-toolbar")) { locked = "ignore"; return; }
    sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = performance.now(); locked = null;
  }, { passive: true });
  shell.addEventListener("touchmove", (e) => {
    if (locked !== null || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - sx, dy = e.touches[0].clientY - sy;
    if (Math.abs(dx) < 14 && Math.abs(dy) < 14) return;
    locked = Math.abs(dx) > Math.abs(dy) * 1.45 ? "h" : "ignore";
  }, { passive: true });
  shell.addEventListener("touchend", (e) => {
    if (locked === "h" && e.changedTouches?.[0]) {
      const dx = e.changedTouches[0].clientX - sx;
      const dt = Math.max(1, performance.now() - st);
      if (Math.abs(dx) > 68 || (Math.abs(dx) > 38 && Math.abs(dx) / dt > 0.48)) {
        const idx = order.indexOf(state.activeTab);
        if (dx < 0 && idx < order.length - 1) { triggerHaptic("light"); switchTab(order[idx + 1]); }
        else if (dx > 0 && idx > 0) { triggerHaptic("light"); switchTab(order[idx - 1]); }
      }
    }
    locked = null;
  }, { passive: true });
})();

// 4. Universal Bottom-Sheet interactive drag-down-to-close + Fullscreen left dock edge swipe
(function attachSheetAndFsSwipes() {
  let activeOverlay = null, activeSheet = null, sy = 0, st = 0, curDy = 0;
  document.addEventListener("touchstart", (e) => {
    if (e.touches.length !== 1) return;
    const handle = e.target.closest(".sheet-handle, .sheet-head");
    if (!handle) return;
    const ov = handle.closest(".sheet-overlay.open");
    const sh = handle.closest(".sheet");
    if (!ov || !sh) return;
    activeOverlay = ov; activeSheet = sh;
    sy = e.touches[0].clientY; st = performance.now(); curDy = 0;
    sh.classList.add("dragging");
  }, { passive: true });
  document.addEventListener("touchmove", (e) => {
    if (!activeSheet || e.touches.length !== 1) return;
    curDy = Math.max(0, e.touches[0].clientY - sy);
    activeSheet.style.transform = `translateY(${curDy}px)`;
  }, { passive: true });
  const endSheetDrag = () => {
    if (!activeSheet || !activeOverlay) return;
    const dt = Math.max(1, performance.now() - st);
    activeSheet.classList.remove("dragging");
    activeSheet.style.transform = "";
    if (curDy > 90 || (curDy > 38 && curDy / dt > 0.45)) {
      triggerHaptic("light");
      const id = activeOverlay.id;
      if (id === "songModal") closeSongModal();
      else if (id === "tournamentSheet" && window.pulseFun) window.pulseFun.closeTournament();
      else if (id === "quizSheet" && window.pulseFun) window.pulseFun.closeQuiz();
      else if (id === "lyricCardSheet" && window.pulseFun) window.pulseFun.closeLyricCard();
      else if (id === "bpmTesterSheet" && window.pulseFun) window.pulseFun.closeBpmTester();
      else activeOverlay.classList.remove("open");
    }
    activeOverlay = null; activeSheet = null; curDy = 0;
  };
  document.addEventListener("touchend", endSheetDrag, { passive: true });
  document.addEventListener("touchcancel", endSheetDrag, { passive: true });

  // Fullscreen left edge swipe to open/close left dock
  const fsOv = $("fsLyricsOverlay");
  if (fsOv) {
    let fsx = 0, fsy = 0, validEdge = false;
    fsOv.addEventListener("touchstart", (e) => {
      if (!state.fsLyricsOpen || e.touches.length !== 1) { validEdge = false; return; }
      fsx = e.touches[0].clientX; fsy = e.touches[0].clientY;
      const dock = $("fsSideDock");
      validEdge = fsx < 48 || (dock && !dock.classList.contains("collapsed") && fsx < 180);
    }, { passive: true });
    fsOv.addEventListener("touchend", (e) => {
      if (!validEdge || !e.changedTouches?.[0]) return;
      const dx = e.changedTouches[0].clientX - fsx;
      const dy = e.changedTouches[0].clientY - fsy;
      if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        const dock = $("fsSideDock");
        if (dock) {
          const nextCollapsed = dx < 0;
          dock.classList.toggle("collapsed", nextCollapsed);
          try { localStorage.setItem("pulse_fs_dock_collapsed", nextCollapsed ? "1" : "0"); } catch {}
          triggerHaptic("light");
        }
      }
      validEdge = false;
    }, { passive: true });
  }
})();

// ===================== EVENT BINDINGS =====================
$("bottomNav").addEventListener("click", (e) => {
  const tab = e.target.closest(".nav-tab");
  if (tab) switchTab(tab.dataset.tab);
});

on("lwPill", "click", () => switchTab("Settings"));
["openSearchBtn", "openSearchBtnPl"].forEach((id) => on(id, "click", openSearchDrawer));
on("closeSearchBtn", "click", closeSearchDrawer);
["openMenuBtn", "openMenuBtnPl"].forEach((id) => on(id, "click", openMainMenu));
on("closeMainMenuBtn", "click", closeMainMenu);
on("mainMenuSheet", "click", (e) => { if (e.target === $("mainMenuSheet")) closeMainMenu(); });
on("mainMenuList", "click", (e) => {
  const btn = e.target.closest("[data-menu]");
  if (!btn) return;
  const act = btn.dataset.menu;
  closeMainMenu();
  if (act === "add-song") openAddModal();
  if (act === "home-overview") PulseHome?.openHome?.();
  if (act === "doctor") { if (typeof pulseDoctor === "function") pulseDoctor(); }
  if (act === "bulk-edit") Discovery?.bulk?.();
  if (act === "wrapped") { if (typeof pulseWrapped === "function") pulseWrapped(); }
  if (act === "mix") { if (typeof PulseMix !== "undefined") PulseMix.settings(); }
  if (act === "connect") { if (typeof PulseConnect !== "undefined") PulseConnect.open(); }
  if (act === "mobile-tools") { if (typeof window.pulseOpenMobilePanel === "function") window.pulseOpenMobilePanel(); }
  if (act === "import-playlist") openPlaylistImportSheet();
  if (act === "sync-pc") openSyncSheet();
  if (act === "smart-playlist") openSmartPlaylistSheet(null);
  if (act === "stats") openStatsSheet();
  if (act === "tournament") window.pulseFun?.openTournament();
  if (act === "quiz") window.pulseFun?.openQuiz();
  if (act === "toggle-view") toggleLibraryViewMode();
  if (act === "shuffle-all") shuffleAllSongs();
  if (act === "patch-notes") openPatchNotes();
  if (act === "settings") switchTab("Settings");
});

function toggleLibraryViewMode() {
  state.settings.viewMode = (state.settings.viewMode || "grid") === "grid" ? "list" : "grid";
  triggerHaptic("light");
  saveSettings(true);
  renderLibrary();
}

