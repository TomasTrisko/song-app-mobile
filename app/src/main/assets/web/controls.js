function shuffleAllSongs() {
  state.playQueuePlaylistId = null;
  state.playQueueFilter = state.libraryMode || "all";
  state.shuffle = true;
  state.shufflePreview = [];
  triggerHaptic("medium");
  if (USE_NATIVE_AUDIO) {
    try {
      window.AndroidApp.nativeSetQueuePlaylist("");
      window.AndroidApp.nativeSetShuffle(true);
    } catch {}
  }
  if (state.settings.rememberPlaybackModes) { state.settings.lastShuffle = true; saveSettings(true); }
  const playable = getPlayableQueue();
  if (!playable.length) { showToast("V této kategorii není žádné audio.", true); return; }
  if (playable.length === 1) {
    togglePlaySong(playable[0].id, null, true, null, state.playQueueFilter);
    openNowPlaying("player");
    return;
  }
  playAdjacent(1);
  openNowPlaying("player");
}

on("viewToggleBtn", "click", toggleLibraryViewMode);
on("addSongBtn", "click", openAddModal);
on("shuffleAllBtn", "click", shuffleAllSongs);

on("libraryModeChips", "click", (e) => {
  const chip = e.target.closest("[data-lib-mode]");
  if (!chip) return;
  const mode = chip.dataset.libMode || "all";
  if (state.libraryMode === mode) return;
  state.libraryMode = mode;
  if (mode !== "artists") {
    state.playQueuePlaylistId = null;
    state.playQueueFilter = mode;
    state.shufflePreview = [];
  }
  $("libraryModeChips").querySelectorAll(".chip").forEach((c) => c.classList.toggle("active", c === chip));
  window.SlidingPill?.update($("libraryModeChips"));
  triggerHaptic("light");
  renderLibrary();
  renderPlayer();
  if (state.npOpen) renderNowPlayingHeaderAndActions();
  if ($("queueSheet")?.classList.contains("open")) renderQueueSheet();
});

// Advanced Library Filters Sheet
function syncAdvFilterUI() {
  const f = state.advFilters || {};
  const count = countActiveAdvFilters();
  const btn = $("advFiltersBtn"), badge = $("advFilterCount"), clr = $("advFiltersClearBtn");
  if (btn) btn.classList.toggle("active", count > 0);
  if (badge) { badge.style.display = count > 0 ? "inline-flex" : "none"; badge.textContent = String(count); }
  if (clr) clr.style.display = count > 0 ? "inline-flex" : "none";
  $("advFiltersSheet")?.querySelectorAll("[data-adv-filter]").forEach((ch) => {
    const active = Boolean(f[ch.dataset.advFilter]);
    ch.classList.toggle("active", active);
    ch.setAttribute("aria-pressed", String(active));
  });
  const minEl = $("filterBpmMin"), maxEl = $("filterBpmMax");
  if (minEl && document.activeElement !== minEl) minEl.value = f.bpmMin ? String(f.bpmMin) : "";
  if (maxEl && document.activeElement !== maxEl) maxEl.value = f.bpmMax ? String(f.bpmMax) : "";
}
function applyAdvFilterChange() {
  state.playQueuePlaylistId = null;
  state.playQueueFilter = state.libraryMode === "artists" ? "all" : (state.libraryMode || "all");
  state.shufflePreview = [];
  syncAdvFilterUI();
  renderLibrary();
  renderPlayer();
  if ($("queueSheet")?.classList.contains("open")) renderQueueSheet();
}
function resetAdvFilters() {
  state.advFilters = { hasLyrics: false, noLyrics: false, instrumental: false, customTranslation: false, noCover: false, bpmMin: null, bpmMax: null };
  applyAdvFilterChange();
}
on("advFiltersBtn", "click", () => { triggerHaptic("light"); syncAdvFilterUI(); $("advFiltersSheet")?.classList.add("open"); });
on("advFiltersClearBtn", "click", (e) => { e.stopPropagation(); triggerHaptic("light"); resetAdvFilters(); });
["closeAdvFiltersBtn", "advFiltersDoneBtn"].forEach((id) => on(id, "click", () => $("advFiltersSheet")?.classList.remove("open")));
on("advFiltersSheet", "click", (e) => {
  if (e.target === $("advFiltersSheet")) { $("advFiltersSheet").classList.remove("open"); return; }
  const ch = e.target.closest("[data-adv-filter]");
  if (!ch) return;
  triggerHaptic("light");
  const k = ch.dataset.advFilter;
  const next = !state.advFilters[k];
  state.advFilters[k] = next;
  if (next && k === "hasLyrics") state.advFilters.noLyrics = false;
  if (next && k === "noLyrics") state.advFilters.hasLyrics = false;
  applyAdvFilterChange();
});
on("advFiltersResetBtn", "click", () => { triggerHaptic("light"); resetAdvFilters(); });
let mobBpmFilterTimer = null;
["filterBpmMin", "filterBpmMax"].forEach((id) => on(id, "input", () => {
  clearTimeout(mobBpmFilterTimer);
  mobBpmFilterTimer = setTimeout(() => {
    const minV = Number($("filterBpmMin")?.value || 0);
    const maxV = Number($("filterBpmMax")?.value || 0);
    state.advFilters.bpmMin = Number.isFinite(minV) && minV > 0 ? Math.round(minV) : null;
    state.advFilters.bpmMax = Number.isFinite(maxV) && maxV > 0 ? Math.round(maxV) : null;
    applyAdvFilterChange();
  }, 160);
}));

// Lyrics More Actions Sheet
on("lyricsMoreBtn", "click", () => { triggerHaptic("light"); $("lyricsMoreSheet")?.classList.add("open"); });
on("closeLyricsMoreBtn", "click", () => $("lyricsMoreSheet")?.classList.remove("open"));
on("lyricsMoreSheet", "click", (e) => {
  if (e.target === $("lyricsMoreSheet")) { $("lyricsMoreSheet").classList.remove("open"); return; }
  if (e.target.closest("button.action-item")) setTimeout(() => $("lyricsMoreSheet")?.classList.remove("open"), 0);
});
on("lyricsBpmTesterBtn", "click", () => {
  const sid = state.playingId || state.selectedId;
  if (sid) window.pulseFun?.openBpmTester(sid);
  else showToast("Nejprve vyber skladbu.", true);
});

// Add Song Source Picker
on("addSourcePicker", "click", (e) => {
  const btn = e.target.closest("[data-add-source]");
  if (!btn) return;
  triggerHaptic("light");
  const src = btn.dataset.addSource;
  if (src === "playlist") {
    closeSongModal();
    openPlaylistImportSheet();
    return;
  }
  setAddModalStep(src);
});
on("addSourceBackBtn", "click", () => { triggerHaptic("light"); setAddModalStep("picker"); });
on("addSourceManualToggleBtn", "click", () => {
  const details = $("songDetailsFields");
  if (!details) return;
  const show = details.style.display === "none";
  details.style.display = show ? "flex" : "none";
  if ($("saveSongBtn")) $("saveSongBtn").style.display = show ? "inline-flex" : "none";
  $("addSourceManualToggleBtn").textContent = show ? "Skrýt pole" : "Zobrazit všechna pole";
});

// Unified Settings Extra Bindings
on("settingsOpenConnectBtn", "click", () => { if (typeof PulseConnect !== "undefined") PulseConnect.open(); });
on("settingsOpenMobileToolsBtn", "click", () => { if (typeof window.pulseOpenMobilePanel === "function") window.pulseOpenMobilePanel(); });
on("settingsOpenBtBtn", "click", () => { if (typeof window.pulseOpenMobilePanel === "function") window.pulseOpenMobilePanel(); });
on("settingsOpenMixBtn", "click", () => { if (typeof PulseMix !== "undefined") PulseMix.settings(); });
on("setPulseCardSize", "input", (e) => {
  if (typeof PulseHome === "undefined" || !PulseHome.config) return;
  const val = Math.max(110, Math.min(210, Number(e.target.value) || 145));
  PulseHome.config.size = val;
  PulseHome.config.customSize = true;
  if ($("setPulseCardSizeLabel")) $("setPulseCardSizeLabel").textContent = `${val} px`;
  PulseHome.apply();
});
on("setPulseCardSizeReset", "click", () => {
  if (typeof PulseHome === "undefined" || !PulseHome.config) return;
  PulseHome.config.size = 145;
  PulseHome.config.customSize = false;
  if ($("setPulseCardSize")) $("setPulseCardSize").value = "145";
  if ($("setPulseCardSizeLabel")) $("setPulseCardSizeLabel").textContent = "Výchozí";
  PulseHome.apply();
});
on("setPulseCompactCards", "change", (e) => {
  if (typeof PulseHome === "undefined" || !PulseHome.config) return;
  PulseHome.config.compact = Boolean(e.target.checked);
  PulseHome.apply();
});

// Stats Sheet
on("openStatsBtn", "click", openStatsSheet);
on("closeStatsBtn", "click", closeStatsSheet);
on("statsSheet", "click", (e) => { if (e.target === $("statsSheet")) closeStatsSheet(); });
on("shareWrappedBtn", "click", shareWrappedSummary);
on("statsTabs", "click", (e) => {
  const b = e.target.closest("[data-stats-tab]"); if (!b) return;
  state.statsActiveTab = b.dataset.statsTab; triggerHaptic("light"); renderStatsSheet(); saveUiSession();
});
on("statsChartRange", "click", (e) => {
  const b = e.target.closest("[data-range]"); if (!b) return;
  state.statsChartDays = Number(b.dataset.range) || 7; renderStatsSheet();
});
on("statsBody", "click", (e) => {
  const art = e.target.closest("[data-stats-artist]");
  if (art) { closeStatsSheet(); openSearchDrawer(); $("searchInput").value = art.dataset.statsArtist; state.search = art.dataset.statsArtist; renderSearch(); return; }
  const row = e.target.closest("[data-stats-play]");
  if (!row) return;
  const id = row.dataset.statsPlay;
  closeStatsSheet();
  togglePlaySong(id, null);
  openNowPlaying("player");
});

// Smart Playlists, YT Search, PC Sync & Corner Progress Badge
on("newSmartPlaylistBtn", "click", () => openSmartPlaylistSheet(null));
["closeSmartPlBtn", "cancelSmartPlBtn"].forEach((id) => on(id, "click", () => $("smartPlaylistSheet").classList.remove("open")));
on("smartPlaylistSheet", "click", (e) => { if (e.target === $("smartPlaylistSheet")) $("smartPlaylistSheet").classList.remove("open"); });
on("smartPlaylistForm", "submit", saveSmartPlaylist);
["smartPlArtistInput", "smartPlMinPlaysInput", "smartPlMinBpmInput", "smartPlMaxBpmInput", "smartPlLimitInput", "smartPlHasLyrics"].forEach((id) => {
  on(id, "input", updateSmartPlaylistPreview); on(id, "change", updateSmartPlaylistPreview);
});
on("smartPlNameInput", "input", () => { $("smartPlNameInput").dataset.autoFilled = ""; });
on("saveAsNormalPlBtn", "click", saveSmartAsNormalPlaylist);
on("smartPlBpmPresets", "click", (e) => {
  const b = e.target.closest("[data-bpm-preset]"); if (!b) return;
  const p = BPM_PLAYLIST_PRESETS[b.dataset.bpmPreset]; if (!p) return;
  $("smartPlMinBpmInput").value = String(p.minBpm);
  $("smartPlMaxBpmInput").value = String(p.maxBpm);
  if (p.sortBy) {
    state.smartModalSortBy = p.sortBy;
    $("smartPlSortLabel").textContent = optionLabel("smartSortBy", state.smartModalSortBy);
  }
  const nameInp = $("smartPlNameInput");
  if (p.name && (!nameInp.value.trim() || nameInp.dataset.autoFilled === "1")) {
    nameInp.value = p.name;
    nameInp.dataset.autoFilled = "1";
  }
  updateSmartPlaylistPreview();
});
on("smartPlSortTrigger", "click", () => {
  openCustomSelect("Řazení chytrého playlistu", SELECT_OPTIONS.smartSortBy, state.smartModalSortBy || "newest", (val) => {
    state.smartModalSortBy = val;
    $("smartPlSortLabel").textContent = optionLabel("smartSortBy", val);
    updateSmartPlaylistPreview();
  });
});
on("syncModeTrigger", "click", () => {
  openCustomSelect("Režim synchronizace", SELECT_OPTIONS.syncMode, state.pcSyncMode || "merge", (val) => {
    state.pcSyncMode = val;
    $("syncModeLabel").textContent = optionLabel("syncMode", val);
    if ($("syncStartBtn") && !$("syncStartBtn").disabled) $("syncStartBtn").textContent = syncActionBtnLabel(val);
  });
});

on("bpmDetectMissingBtn", "click", () => startBpmBatch("missing"));
on("bpmDetectAllBtn", "click", () => startBpmBatch("all"));
on("bpmBatchPauseBtn", "click", togglePauseBpmBatch);
on("cancelAutoTagAllBtn", "click", cancelBpmBatch);
on("bpmResetAllBtn", "click", resetAllBpmWithConfirm);
on("openBpmTesterSettingsBtn", "click", () => window.pulseFun?.openBpmTester());
on("modalBpmTesterBtn", "click", () => {
  const sid = state.editingId;
  if (!sid) { showToast("Nejprve skladbu ulož s audio souborem.", true); return; }
  window.pulseFun?.openBpmTester(sid);
});
on("modalAutoTagBtn", "click", () => runSingleAutoTag($("titleInput").value.trim(), $("artistInput").value.trim(), "bpmInput", "modalAutoTagBtn", state.editingId || ""));

on("importModeTabs", "click", (e) => { const b = e.target.closest("[data-import-tab]"); if (b) setImportTab(b.dataset.importTab); });
on("ytSearchBtn", "click", searchYoutubeTracks); onEnter("ytSearchInput", searchYoutubeTracks);
on("ytSearchResults", "click", (e) => {
  const p = e.target.closest("[data-yt-pick]");
  if (p) { importFromUrl(p.dataset.ytPick, false); return; }
  const q = e.target.closest("[data-yt-quick]");
  if (q) { importFromUrl(q.dataset.ytQuick, true); }
});

on("openSyncBtn", "click", openSyncSheet);
on("closeSyncBtn", "click", () => $("syncSheet").classList.remove("open"));
on("syncSheet", "click", (e) => { if (e.target === $("syncSheet")) $("syncSheet").classList.remove("open"); });
on("syncDiscoverBtn", "click", discoverPcOnLan);
on("syncPasteCodeBtn", "click", pasteSyncFromClipboard);
on("syncPreviewBtn", "click", previewPcSync);
on("syncStartBtn", "click", startPcSync);
on("syncCancelBtn", "click", async () => { try { await fetch("/api/sync/cancel", { method: "POST" }); showToast("Ruším synchronizaci..."); pollSyncStatus(false); } catch {} });

on("abortPlImportBtn", "click", cancelPlaylistDownload);
on("bgTaskCorner", "click", () => {
  const fab = $("bgTaskCorner");
  const isFinished = fab.classList.contains("done") || fab.classList.contains("error");
  if (lastCornerKind === "sync") {
    openSyncSheet();
    pollSyncStatus(false);
    if (isFinished) { fetch("/api/sync/dismiss", { method: "POST" }).catch(() => {}); fab.style.display = "none"; }
  } else if (lastCornerKind === "autotag") {
    switchTab("Settings");
    updateAutoTagCoverageBadge();
    pollAutoTagStatus(false);
    if (isFinished) { fetch("/api/bpm/batch/dismiss", { method: "POST" }).catch(() => {}); fab.style.display = "none"; }
  } else {
    openPlaylistImportSheet();
    pollPlaylistImportStatus(false);
    if (isFinished) { fetch("/api/playlist-import-dismiss", { method: "POST" }).catch(() => {}); fab.style.display = "none"; }
  }
});

// Custom In-App Select Triggers
on("sortTrigger", "click", () => {
  openCustomSelect("Řazení písniček", SELECT_OPTIONS.sortBy, state.settings.sortBy || "newest", (val) => {
    state.settings.sortBy = val;
    $("sortTriggerLabel").textContent = optionLabel("sortBy", val);
    if (USE_NATIVE_AUDIO) {
      try { window.AndroidApp.nativeSetSortBy(val); } catch {}
    }
    saveSettings(true);
    renderAllSongLists();
  });
});

on("translateLangTrigger", "click", () => {
  openCustomSelect("Jazyk překladu", SELECT_OPTIONS.translateLang, state.selectedTranslateLang || "cs", (val) => {
    state.selectedTranslateLang = val;
    $("translateLangLabel").textContent = optionLabel("translateLang", val);
    const isCustom = val === "custom";
    $("customLangInput").style.display = isCustom ? "inline-block" : "none";
    if (isCustom) $("customLangInput").focus();
    const song = getSongById(state.playingId || state.selectedId);
    if (!song) return;
    const lang = getSelectedTranslateLang();
    const ck = lang ? getTranslationCacheKey(song, lang) : "";
    state.activeTranslationLang = lang && state.translationCache[ck] ? lang : null;
    refreshTranslatedViews(song);
  });
});

on("setThemeModeTrigger", "click", () => {
  openCustomSelect("Barevný režim", SELECT_OPTIONS.themeMode, state.settings.themeMode || "color-dynamic-dark", (val) => {
    state.settings.themeMode = val;
    state.settings.dynamicColor = val === "color-dynamic-dark";
    $("setThemeModeLabel").textContent = optionLabel("themeMode", val);
    applyDynamicColor(getSongById(state.playingId || state.selectedId));
    saveSettings(true);
  });
});

on("setVisualizerModeTrigger", "click", () => {
  openCustomSelect("Audio vizualizér", SELECT_OPTIONS.visualizerMode, state.settings.visualizerMode || "background", (val) => {
    state.settings.visualizerMode = val;
    $("setVisualizerModeLabel").textContent = optionLabel("visualizerMode", val);
    clearVisualizers();
    if (!USE_NATIVE_AUDIO) {
      if (!audioEl.paused && val !== "off") ensureAudioGraph();
      else updateAudioGraphRouting();
    }
    if (!isAudioPaused()) startAnimationLoop();
    saveSettings(true);
  });
});

on("setVisualizerStyleTrigger", "click", () => {
  openCustomSelect("Styl animace pozadí", SELECT_OPTIONS.visualizerStyle, state.settings.visualizerStyle || "waves", (val) => {
    state.settings.visualizerStyle = val;
    $("setVisualizerStyleLabel").textContent = optionLabel("visualizerStyle", val);
    triggerHaptic("light");
    clearVisualizers();
    if (!isAudioPaused()) startAnimationLoop();
    saveSettings(true);
  });
});

on("setVisualizerFpsTrigger", "click", () => {
  openCustomSelect("Framerate animací / vln", SELECT_OPTIONS.visualizerFps, String(Number(state.settings.visualizerFps || 30)), (val) => {
    state.settings.visualizerFps = Number(val) || 30;
    $("setVisualizerFpsLabel").textContent = optionLabel("visualizerFps", String(state.settings.visualizerFps));
    triggerHaptic("light");
    saveSettings(true);
    showToast(`Framerate vln nastaven na ${state.settings.visualizerFps} FPS`);
  });
});

// Cover-Art Custom 2-Color Gradient Picker (Settings + Fullscreen Popover)
["gradSlot1", "gradSlot2", "fsGradSlot1", "fsGradSlot2"].forEach((id) => on(id, "click", (e) => {
  const btn = e.currentTarget;
  gradPickerActiveSlot = Number(btn.dataset.gradSlot) || 0;
  triggerHaptic("light");
  updateGradientPickerSlotsUI();
}));

function handleCoverPaletteClick(e) {
  if (!allowCoverColors()) { showToast("Zapni „Ponechat statické barvy“ nebo vypni Lightweight režim.", true); return; }
  const sw = e.target.closest("[data-swatch-idx]");
  if (!sw) return;
  const idx = Number(sw.dataset.swatchIdx);
  const rgb = gradPickerPalette[idx];
  if (!rgb) return;
  gradPickerDraft[gradPickerActiveSlot] = [...rgb];
  gradPickerActiveSlot = gradPickerActiveSlot === 0 ? 1 : 0;
  triggerHaptic("light");
  const pairCopy = [[...gradPickerDraft[0]], [...gradPickerDraft[1]]];
  colorApplySeq++;
  const song = getGradientPickerSong();
  state.settings.themeMode = "color-dynamic-dark";
  state.settings.dynamicColor = true;
  if (state.settings.customGradientMode === "global") {
    state.settings.customGradient = pairCopy;
    lastAppliedColorKey = `globalgrad:${pairCopy[0].join(",")}|${pairCopy[1].join(",")}`;
  } else if (song) {
    if (!state.settings.songGradients || typeof state.settings.songGradients !== "object") state.settings.songGradients = {};
    state.settings.songGradients[song.id] = pairCopy;
    lastAppliedColorKey = `songgrad:${song.id}:${pairCopy[0].join(",")}|${pairCopy[1].join(",")}`;
  } else {
    lastAppliedColorKey = `preview:${pairCopy[0].join(",")}|${pairCopy[1].join(",")}`;
  }
  setAccentColors(pairCopy[0], pairCopy[1]);
  saveSettings(true);
  updateGradientPickerSlotsUI();
}
["coverPaletteSwatches", "fsCoverPaletteSwatches"].forEach((id) => on(id, "click", handleCoverPaletteClick));

function handleGradSaveGlobal() {
  if (!allowCoverColors()) { showToast("Zapni „Ponechat statické barvy“ nebo vypni Lightweight režim.", true); return; }
  const song = getGradientPickerSong();
  state.settings.themeMode = "color-dynamic-dark";
  state.settings.dynamicColor = true;
  state.settings.customGradientMode = "global";
  state.settings.customGradient = [[...gradPickerDraft[0]], [...gradPickerDraft[1]]];
  if (song && state.settings.songGradients && state.settings.songGradients[song.id]) {
    delete state.settings.songGradients[song.id];
  }
  $("setThemeModeLabel").textContent = optionLabel("themeMode", "color-dynamic-dark");
  lastAppliedColorKey = "";
  applyDynamicColor(song);
  saveSettings(true);
  triggerHaptic("medium");
  updateGradientPickerSlotsUI();
  showToast("Vlastní gradient uložen pro celou aplikaci");
}

function handleGradSaveSong() {
  if (!allowCoverColors()) { showToast("Zapni „Ponechat statické barvy“ nebo vypni Lightweight režim.", true); return; }
  const song = getGradientPickerSong();
  if (!song) { showToast("Nejprve vyber písničku s obalem.", true); return; }
  state.settings.themeMode = "color-dynamic-dark";
  state.settings.dynamicColor = true;
  if (!state.settings.songGradients || typeof state.settings.songGradients !== "object") {
    state.settings.songGradients = {};
  }
  state.settings.songGradients[song.id] = [[...gradPickerDraft[0]], [...gradPickerDraft[1]]];
  $("setThemeModeLabel").textContent = optionLabel("themeMode", "color-dynamic-dark");
  lastAppliedColorKey = "";
  applyDynamicColor(song);
  saveSettings(true);
  triggerHaptic("medium");
  updateGradientPickerSlotsUI();
  showToast(`Gradient uložen pro „${song.title}“`);
}

function handleGradResetAuto() {
  const song = getGradientPickerSong();
  state.settings.customGradientMode = "auto";
  state.settings.customGradient = null;
  if (song && state.settings.songGradients && state.settings.songGradients[song.id]) {
    delete state.settings.songGradients[song.id];
  }
  lastAppliedColorKey = "";
  applyDynamicColor(song);
  saveSettings(true);
  triggerHaptic("light");
  renderCoverGradientPicker();
  showToast("Gradient vrácen na automatický podle cover artu");
}

["gradSaveGlobalBtn", "fsGradSaveGlobalBtn"].forEach((id) => on(id, "click", handleGradSaveGlobal));
["gradSaveSongBtn", "fsGradSaveSongBtn"].forEach((id) => on(id, "click", handleGradSaveSong));
["gradResetAutoBtn", "fsGradResetAutoBtn"].forEach((id) => on(id, "click", handleGradResetAuto));

on("fsColorsBtn", "click", (e) => {
  e.stopPropagation();
  if (!allowCoverColors()) { showToast("Dynamické barvy z coveru jsou v Lightweight režimu vypnuté."); return; }
  const pop = $("fsGradPopover");
  if (!pop) return;
  const openNext = !pop.classList.contains("open");
  pop.classList.toggle("open", openNext);
  $("fsColorsBtn")?.classList.toggle("active", openNext);
  triggerHaptic("light");
  if (openNext) renderCoverGradientPicker();
});
on("fsGradCloseBtn", "click", () => { triggerHaptic("light"); closeFsGradPopover(); });
document.addEventListener("click", (e) => {
  if ($("fsGradPopover")?.classList.contains("open") && !e.target.closest("#fsGradPopover") && !e.target.closest("#fsColorsBtn")) {
    closeFsGradPopover();
  }
});

on("setLyricsFontSizeTrigger", "click", () => {
  openCustomSelect("Velikost písma lyrics", SELECT_OPTIONS.lyricsFontSize, state.settings.lyricsFontSize || "md", (val) => {
    state.settings.lyricsFontSize = val;
    $("setLyricsFontSizeLabel").textContent = optionLabel("lyricsFontSize", val);
    applyLyricsFontSize();
    saveSettings(true);
  });
});

on("setSkipSecondsTrigger", "click", () => {
  openCustomSelect("Posun vpřed / vzad", SELECT_OPTIONS.skipSeconds, String(state.settings.skipSeconds || 5), (val) => {
    state.settings.skipSeconds = Number(val) || 5;
    $("setSkipSecondsLabel").textContent = optionLabel("skipSeconds", val);
    saveSettings(true);
  });
});

on("setDefaultTranslationModeTrigger", "click", () => {
  openCustomSelect("Zobrazení po překladu", SELECT_OPTIONS.defaultTranslationMode, state.settings.defaultTranslationMode || "both", (val) => {
    state.settings.defaultTranslationMode = val;
    $("setDefaultTranslationModeLabel").textContent = optionLabel("defaultTranslationMode", val);
    saveSettings(true);
  });
});

on("closeCustomSelectBtn", "click", closeCustomSelect);
on("customSelectSheet", "click", (e) => {
  if (e.target === $("customSelectSheet")) { closeCustomSelect(); return; }
  const btn = e.target.closest("[data-select-val]");
  if (!btn) return;
  const val = btn.dataset.selectVal;
  const cb = customSelectCallback;
  closeCustomSelect();
  if (cb) cb(val);
});

// Song containers
function handleSongContainerClick(e, fromPlaylist = false) {
  const artistTile = e.target.closest("[data-artist-song]");
  if (artistTile) {
    const s = getSongById(artistTile.dataset.artistSong);
    if (s && typeof Discovery !== "undefined") Discovery.artist(s);
    return;
  }
  const moveBtn = e.target.closest("[data-move]");
  if (moveBtn && state.activePlaylistId) {
    e.stopPropagation();
    moveSongInPlaylist(state.activePlaylistId, moveBtn.dataset.id, moveBtn.dataset.move);
    return;
  }
  const moreBtn = e.target.closest("[data-more-id]");
  if (moreBtn) { e.stopPropagation(); openSongActionSheet(moreBtn.dataset.moreId, fromPlaylist); return; }
  const qFilter = fromPlaylist ? "all" : (state.searchOpen ? (state.searchFilter || "all") : (state.libraryMode || "all"));
  const playBtn = e.target.closest("[data-play-id]");
  if (playBtn) { e.stopPropagation(); togglePlaySong(playBtn.dataset.playId, fromPlaylist ? state.activePlaylistId : null, true, null, qFilter); return; }
  const row = e.target.closest("[data-song-id]");
  if (row) {
    togglePlaySong(row.dataset.songId, fromPlaylist ? state.activePlaylistId : null, true, null, qFilter);
    if (state.searchOpen) closeSearchDrawer();
    openNowPlaying("player");
  }
}

on("librarySongs", "click", (e) => handleSongContainerClick(e, false));
on("playlistSongsList", "click", (e) => handleSongContainerClick(e, true));
on("searchResults", "click", (e) => handleSongContainerClick(e, false));

// Playlists view & Playlist Import
on("newPlaylistBtn", "click", () => openPlaylistModal(null));
on("openPlaylistImportBtn", "click", openPlaylistImportSheet);
["closePlImportBtn", "cancelPlImportBtn"].forEach((id) => on(id, "click", closePlaylistImportSheet));
on("playlistImportSheet", "click", (e) => { if (e.target === $("playlistImportSheet")) closePlaylistImportSheet(); });
on("playlistImportForm", "submit", startPlaylistDownload);

on("backToPlaylistsBtn", "click", closePlaylistDetail);
on("plRenameBtn", "click", () => {
  const pl = state.playlists.find((p) => p.id === state.activePlaylistId);
  if (pl && pl.smart) openSmartPlaylistSheet(pl.id);
  else openPlaylistModal(state.activePlaylistId);
});
on("plDeleteBtn", "click", deleteActivePlaylist);
on("playPlaylistBtn", "click", () => {
  const songs = getPlaylistSongs(state.activePlaylistId).filter((s) => s.audioFile);
  if (!songs.length) { showToast("Playlist nemá žádné audio.", true); return; }
  state.playingId = null;
  state.playQueueFilter = "all";
  state.shufflePreview = [];
  togglePlaySong(songs[0].id, state.activePlaylistId, true, null, "all");
  openNowPlaying("player");
});
on("shufflePlaylistBtn", "click", () => {
  state.playQueuePlaylistId = state.activePlaylistId;
  state.playQueueFilter = "all";
  state.shufflePreview = [];
  state.shuffle = true;
  triggerHaptic("medium");
  if (USE_NATIVE_AUDIO) {
    try {
      window.AndroidApp.nativeSetQueuePlaylist(state.activePlaylistId || "");
      window.AndroidApp.nativeSetShuffle(true);
    } catch {}
  }
  playAdjacent(1);
  openNowPlaying("player");
});
on("playlistsList", "click", (e) => {
  const playPl = e.target.closest("[data-play-pl]");
  if (playPl) {
    e.stopPropagation();
    const songs = getPlaylistSongs(playPl.dataset.playPl).filter((s) => s.audioFile);
    if (!songs.length) { showToast("Playlist je prázdný.", true); return; }
    state.playingId = null;
    state.playQueueFilter = "all";
    state.shufflePreview = [];
    togglePlaySong(songs[0].id, playPl.dataset.playPl, true, null, "all");
    return;
  }
  const card = e.target.closest("[data-open-pl]");
  if (card) openPlaylistDetail(card.dataset.openPl);
});

// Search drawer (debounced for smooth typing on large libraries)
let searchDebounceTimer = null;
on("searchInput", "input", (e) => {
  state.search = e.target.value;
  $("clearSearchBtn").style.display = state.search.trim() ? "inline-flex" : "none";
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(renderSearch, 100);
});
on("clearSearchBtn", "click", () => { state.search = ""; $("searchInput").value = ""; renderSearch(); $("searchInput").focus(); });
on("searchFilterChips", "click", (e) => {
  const chip = e.target.closest("[data-filter]");
  if (!chip) return;
  state.searchFilter = chip.dataset.filter;
  $("searchFilterChips").querySelectorAll(".chip").forEach((c) => c.classList.toggle("active", c === chip));
  renderSearch();
});

// Patch Notes
on("openPatchNotesBtn", "click", openPatchNotes);
on("closePatchNotesBtn", "click", () => $("patchNotesSheet").classList.remove("open"));
on("patchNotesSheet", "click", (e) => { if (e.target === $("patchNotesSheet")) $("patchNotesSheet").classList.remove("open"); });

// Mini-player & Now Playing Sheet
on("miniPlayerTap", "click", (e) => { if (!e.target.closest(".mini-controls")) openNowPlaying(); });
on("miniPlayBtn", "click", () => {
  if (!state.playingId) return;
  triggerHaptic("medium");
  if (USE_NATIVE_AUDIO) {
    try { window.AndroidApp.nativeTogglePlayPause(); } catch {}
    return;
  }
  ensureAudioGraph();
  if (audioEl.paused) { userPauseUntilTs = 0; audioEl.play().catch(() => {}); }
  else { markIntentionalPause(); audioEl.pause(); }
});
on("miniNextBtn", "click", () => { triggerHaptic("light"); playAdjacent(1); });
["closeNpBtn", "npGrabHandle"].forEach((id) => on(id, "click", closeNowPlaying));
on("npMoreBtn", "click", () => { const id = state.playingId || state.selectedId; if (id) openSongActionSheet(id, false); });
on("npAddPlBtn", "click", () => { const id = state.playingId || state.selectedId; if (id) openAddToPlaylistModal(id); });
on("npTabs", "click", (e) => { const b = e.target.closest("[data-np-tab]"); if (b) { triggerHaptic("light"); setNpTab(b.dataset.npTab); } });
on("npQuickFxBtn", "click", () => setNpTab("fx"));
on("queuePill", "click", openQueueSheet);
on("openFullQueueBtn", "click", openQueueSheet);
on("closeQueueSheetBtn", "click", closeQueueSheet);
on("queueSheet", "click", (e) => { if (e.target === $("queueSheet")) closeQueueSheet(); });
on("queueSheetClearBtn", "click", () => {
  state.upNextQueue = [];
  triggerHaptic("light");
  renderQueuePill();
  renderUpNextList();
  showToast("Fronta vyčištěna");
});
on("queueSheetReshuffleBtn", "click", () => {
  state.shufflePreview = [];
  triggerHaptic("light");
  renderQueueSheet();
  showToast("Nadcházející pořadí přemícháno");
});
on("queueSheetBody", "click", (e) => {
  const mv = e.target.closest("[data-qs-move]");
  if (mv) {
    e.stopPropagation();
    const idx = Number(mv.dataset.qsIdx), to = idx + Number(mv.dataset.qsMove);
    if (to >= 0 && to < state.upNextQueue.length) {
      const [it] = state.upNextQueue.splice(idx, 1);
      state.upNextQueue.splice(to, 0, it);
      triggerHaptic("light");
      renderQueuePill();
      renderUpNextList();
    }
    return;
  }
  const rm = e.target.closest("[data-qs-remove]");
  if (rm) {
    e.stopPropagation();
    state.upNextQueue.splice(Number(rm.dataset.qsRemove), 1);
    triggerHaptic("light");
    renderQueuePill();
    renderUpNextList();
    return;
  }
  const enq = e.target.closest("[data-qs-enqueue]");
  if (enq) { e.stopPropagation(); enqueueUpNext(enq.dataset.qsEnqueue); return; }
  const upEl = e.target.closest("[data-qs-up-idx]");
  if (upEl) {
    const idx = Number(upEl.dataset.qsUpIdx);
    const id = state.upNextQueue[idx];
    if (id) {
      state.upNextQueue.splice(0, idx + 1);
      renderQueuePill();
      renderUpNextList();
      togglePlaySong(id);
    }
    return;
  }
  const upc = e.target.closest("[data-qs-upcoming-id]");
  if (upc) {
    const id = upc.dataset.qsUpcomingId;
    if (state.shuffle) state.shufflePreview = state.shufflePreview.filter((x) => x !== id);
    togglePlaySong(id);
  }
});
["openFsLyricsBtn", "npFsLyricsBtn2"].forEach((id) => on(id, "click", () => openFsLyrics()));
["exitFsLyricsBtn", "fsTextOnlyExitBtn"].forEach((id) => on(id, "click", closeFsLyrics));

// Transport, FX, Seek, Volume
["playPauseBtn", "fsPlayPauseBtn"].forEach((id) => on(id, "click", () => {
  if (!state.playingId) return;
  triggerHaptic("medium");
  if (USE_NATIVE_AUDIO) {
    try { window.AndroidApp.nativeTogglePlayPause(); } catch {}
    return;
  }
  ensureAudioGraph();
  if (audioEl.paused) { userPauseUntilTs = 0; audioEl.play().catch(() => {}); }
  else { markIntentionalPause(); audioEl.pause(); }
}));
["prevBtn", "fsPrevBtn"].forEach((id) => on(id, "click", () => { triggerHaptic("light"); playAdjacent(-1); }));
["nextBtn", "fsNextBtn"].forEach((id) => on(id, "click", () => { triggerHaptic("light"); playAdjacent(1); }));
on("fsUpNextDismissBtn", "click", (e) => {
  e.stopPropagation();
  triggerHaptic("light");
  fsUpNextDismissedSongId = state.playingId;
  $("fsUpNextCard")?.classList.remove("visible");
});
on("fsUpNextCard", "click", (e) => {
  if (e.target.closest("#fsUpNextDismissBtn")) return;
  triggerHaptic("light");
  $("fsUpNextCard")?.classList.remove("visible");
  if ($("fsUpNextCard")?.dataset.repeatOne === "1") {
    if (USE_NATIVE_AUDIO) {
      nativeAudio.currentTime = 0;
      try { window.AndroidApp.nativeSeekTo(0); if (isAudioPaused()) window.AndroidApp.nativePlay(); } catch {}
    } else {
      audioEl.currentTime = 0;
      audioEl.play().catch(() => {});
    }
  } else {
    playAdjacent(1);
  }
});
on("shuffleBtn", "click", () => {
  state.shuffle = !state.shuffle;
  state.shufflePreview = [];
  triggerHaptic("light");
  if (USE_NATIVE_AUDIO) {
    try { window.AndroidApp.nativeSetShuffle(state.shuffle); } catch {}
  } else if (state.shuffle) {
    ensureCurrentInShuffleHistory();
  }
  if (state.settings.rememberPlaybackModes) { state.settings.lastShuffle = state.shuffle; saveSettings(true); }
  renderPlayer();
  if ($("queueSheet")?.classList.contains("open")) renderQueueSheet();
  showToast(state.shuffle ? "Shuffle zapnut (100 % cyklus bez opakování)" : "Shuffle vypnut");
});
on("repeatBtn", "click", () => {
  const order = ["off", "all", "one"];
  state.repeatMode = order[(order.indexOf(state.repeatMode) + 1) % 3];
  triggerHaptic("light");
  if (USE_NATIVE_AUDIO) {
    try { window.AndroidApp.nativeSetRepeat(state.repeatMode); } catch {}
  }
  if (state.settings.rememberPlaybackModes) { state.settings.lastRepeat = state.repeatMode; saveSettings(true); }
  renderPlayer();
  if ($("queueSheet")?.classList.contains("open")) renderQueueSheet();
  showToast({ off: "Opakování vypnuto", all: "Opakování seznamu", one: "Opakování 1 písničky" }[state.repeatMode]);
});
["abLoopBtn", "abLoopBtnFx"].forEach((id) => on(id, "click", handleAbLoopClick));
["seekBar", "fsSeekBar"].forEach((id) => on(id, "input", (e) => {
  const pct = Number(e.target.value);
  setSeekProgress(pct);
  const dur = getAudioDuration();
  if (dur > 0) {
    const targetSec = (pct / 100) * dur;
    if (USE_NATIVE_AUDIO) {
      nativeAudio.currentTime = targetSec;
      try { window.AndroidApp.nativeSeekTo(Math.round(targetSec * 1000)); } catch {}
    } else {
      audioEl.currentTime = targetSec;
    }
    $("currentTime").textContent = formatTime(targetSec);
    if (state.fsLyricsOpen) $("fsCurTime").textContent = formatTime(targetSec);
    updateActiveLyric(true);
  }
}));
["pitchBar", "fsPitchBar"].forEach((id) => on(id, "input", (e) => setPitch(e.target.value)));
["pitchResetBtn", "fsPitchResetBtn"].forEach((id) => on(id, "click", () => { triggerHaptic("light"); setPitch(0); }));
["reverbBar", "fsReverbBar"].forEach((id) => on(id, "input", (e) => setReverb(e.target.value)));
["reverbResetBtn", "fsReverbResetBtn"].forEach((id) => on(id, "click", () => { triggerHaptic("light"); setReverb(0); }));
on("npStyleToggleBtn", "click", () => {
  triggerHaptic("light");
  state.settings.playerStyle = state.settings.playerStyle === "vinyl" ? "classic" : "vinyl";
  applyPlayerStyle();
  saveSettings(true);
  showToast(state.settings.playerStyle === "vinyl" ? "Vinyl režim zapnut" : "Klasický přehrávač");
});
on("fsStyleTabs", "click", (e) => {
  const btn = e.target.closest("[data-fs-style]");
  if (!btn) return;
  triggerHaptic("light");
  applyFsStyle(btn.dataset.fsStyle);
  saveSettings(true);
});
(function initFsDockMobile() {
  const dock = $("fsSideDock");
  if (!dock) return;
  const saved = localStorage.getItem("pulse_fs_dock_collapsed");
  dock.classList.toggle("collapsed", saved === null ? true : saved === "1");
})();
function syncFsVizLabel() {
  const lbl = $("fsVizStyleLabel");
  if (!lbl) return;
  if (state.settings.lightweightMode) {
    lbl.textContent = isLwSimpleVizActive() ? "LW: 15 FPS" : "Pozadí: LW";
    return;
  }
  if ((state.settings.visualizerMode || "background") === "off") {
    lbl.textContent = "Pozadí: Vyp.";
    return;
  }
  const full = optionLabel("visualizerStyle", state.settings.visualizerStyle || "waves");
  lbl.textContent = full.replace(/\s*\([^)]*\)/g, "");
}

on("fsVizStyleBtn", "click", () => {
  triggerHaptic("light");
  if (state.settings.lightweightMode) { showToast("Animace pozadí jsou v Lightweight režimu vypnuté."); return; }
  const isOff = (state.settings.visualizerMode || "background") === "off";
  const curVal = isOff ? "__off__" : (state.settings.visualizerStyle || "waves");
  const opts = [
    { value: "__off__", label: "Vypnuto", sub: "Bez animace na pozadí" },
    ...SELECT_OPTIONS.visualizerStyle,
  ];
  openCustomSelect("Styl animace pozadí", opts, curVal, (val) => {
    if (val === "__off__") {
      state.settings.visualizerMode = "off";
      $("setVisualizerModeLabel").textContent = optionLabel("visualizerMode", "off");
      clearVisualizers();
    } else {
      if ((state.settings.visualizerMode || "background") === "off") {
        state.settings.visualizerMode = "background";
        $("setVisualizerModeLabel").textContent = optionLabel("visualizerMode", "background");
      }
      state.settings.visualizerStyle = val;
      $("setVisualizerStyleLabel").textContent = optionLabel("visualizerStyle", val);
      clearVisualizers();
      if (!isAudioPaused()) { if (!USE_NATIVE_AUDIO) ensureAudioGraph(); startAnimationLoop(); }
    }
    syncFsVizLabel();
    saveSettings(true);
  });
});

on("fsDockToggleBtn", "click", () => {
  const dock = $("fsSideDock");
  if (!dock) return;
  triggerHaptic("light");
  const next = !dock.classList.contains("collapsed");
  dock.classList.toggle("collapsed", next);
  try { localStorage.setItem("pulse_fs_dock_collapsed", next ? "1" : "0"); } catch {}
});
on("fsFxToggleBtn", "click", () => {
  triggerHaptic("light");
  const open = $("fsFxTray")?.classList.toggle("open");
  $("fsFxToggleBtn")?.classList.toggle("active", Boolean(open));
});
on("fsTranslateBtn", "click", async () => {
  const song = getSongById(state.playingId || state.selectedId);
  if (!song?.lyrics?.trim()) { showToast("Tato písnička nemá lyrics k překladu.", true); return; }
  const lang = state.activeTranslationLang || getSelectedTranslateLang() || "cs";
  const ck = getTranslationCacheKey(song, lang);
  const showingNow = Boolean(state.translationCache[ck] && state.activeTranslationLang === lang && state.translationMode !== "original");
  if (showingNow) {
    state.translationMode = "original";
    refreshTranslatedViews(song);
    return;
  }
  if (state.translationCache[ck]) {
    state.activeTranslationLang = lang;
    state.translationMode = state.settings.defaultTranslationMode === "original" ? "both" : (state.settings.defaultTranslationMode || "both");
    refreshTranslatedViews(song);
    return;
  }
  const btn = $("fsTranslateBtn"), lbl = $("fsTranslateLabel");
  if (btn) { btn.disabled = true; btn.dataset.loading = "1"; }
  if (lbl) lbl.textContent = "Překládám...";
  try {
    const full = await fetchLyricsTranslation(song, lang);
    if (full) {
      state.translationCache[ck] = full;
      state.activeTranslationLang = lang;
      state.translationMode = state.settings.defaultTranslationMode === "original" ? "both" : (state.settings.defaultTranslationMode || "both");
      refreshTranslatedViews(song);
      showToast("Lyrics i název přeloženy");
    }
  } catch (err) {
    showToast(err.message || "Chyba při překladu", true);
  } finally {
    if (btn) { btn.disabled = false; delete btn.dataset.loading; }
    renderFsLyrics(false);
  }
});
["volumeBar", "fsVolumeBar"].forEach((id) => on(id, "input", (e) => {
  const v = Math.max(0, Math.min(1, Number(e.target.value)));
  if (USE_NATIVE_AUDIO) {
    nativeAudio.volume = v;
    nativeAudio.muted = v === 0;
    try { window.AndroidApp.nativeSetVolume(v); } catch {}
  } else {
    audioEl.volume = v;
    audioEl.muted = v === 0;
  }
  syncVolumeUI(v);
  if (state.settings.rememberVolume) { state.settings.lastVolume = Math.round(v * 100); saveSettings(); }
}));
["muteBtn", "fsMuteBtn"].forEach((id) => on(id, "click", () => {
  triggerHaptic("light");
  if (USE_NATIVE_AUDIO) {
    nativeAudio.muted = !nativeAudio.muted;
    try { window.AndroidApp.nativeSetMuted(nativeAudio.muted); } catch {}
    syncVolumeUI(nativeAudio.muted ? 0 : nativeAudio.volume);
  } else {
    audioEl.muted = !audioEl.muted;
    syncVolumeUI(audioEl.muted ? 0 : audioEl.volume);
  }
}));
on("clearQueueBtn", "click", () => {
  state.upNextQueue = [];
  triggerHaptic("light");
  if (USE_NATIVE_AUDIO) {
    try { window.AndroidApp.nativeClearUpNext(); } catch {}
  }
  renderQueuePill();
  renderUpNextList();
  showToast("Fronta vyčištěna");
});
on("upNextList", "click", (e) => {
  const rm = e.target.closest("[data-remove-q]");
  if (!rm) return;
  const idx = Number(rm.dataset.removeQ);
  state.upNextQueue.splice(idx, 1);
  if (USE_NATIVE_AUDIO) {
    try { window.AndroidApp.nativeRemoveUpNextAt(idx); } catch {}
  }
  renderQueuePill();
  renderUpNextList();
});

// Lyrics & Translate & Sync & Share/Copy
on("npFindLyricsBtn", "click", () => { const id = state.playingId || state.selectedId; if (id) findLyricsForSong(id); });
["shareLyricsBtn", "fsShareLyricsBtn"].forEach((id) => on(id, "click", () => openLyricActionSheet(null)));
on("closeLyricActionBtn", "click", closeLyricActionSheet);
on("lyricActionSheet", "click", (e) => { if (e.target === $("lyricActionSheet")) closeLyricActionSheet(); });
on("lyricActionList", "click", async (e) => {
  const btn = e.target.closest("[data-lact]");
  if (!btn || !activeLyricSheetCtx) return;
  const act = btn.dataset.lact;
  const ctx = activeLyricSheetCtx;
  closeLyricActionSheet();

  if (act === "share-line") {
    const shareBody = `„${ctx.displayLine}“${ctx.subLine ? `\n${ctx.subLine}` : ""}\n— ${ctx.songLabel}`;
    await shareTextSmart(shareBody, ctx.songLabel);
  } else if (act === "copy-line") {
    const text = ctx.subLine ? `${ctx.displayLine}\n${ctx.subLine}` : ctx.displayLine;
    const ok = await copyTextSmart(text);
    showToast(ok ? "Řádek zkopírován do schránky" : "Nepodařilo se zkopírovat", !ok);
  } else if (act === "copy-all") {
    const fullText = (ctx.parsed?.lines || []).map((l) => l.text).join("\n").trim();
    const ok = await copyTextSmart(`${ctx.songLabel}\n\n${fullText}`);
    showToast(ok ? "Celý text zkopírován do schránky" : "Nepodařilo se zkopírovat", !ok);
  } else if (act === "seek-line" && ctx.idx >= 0) {
    seekToLyricIndex(ctx.idx);
  }
});

[["syncLyricsBtn", startSyncMode], ["syncStampBtn", stampNextSyncLine], ["syncUndoBtn", undoSyncLine], ["syncSaveBtn", saveSyncMode], ["syncCancelBtn", cancelSyncMode], ["translateBtn", translateCurrentLyrics]].forEach(([id, fn]) => on(id, "click", fn));
onEnter("customLangInput", translateCurrentLyrics);
on("translateModes", "click", (e) => {
  const b = e.target.closest("[data-tr-mode]");
  if (!b) return;
  state.translationMode = b.dataset.trMode;
  const song = getSongById(state.playingId || state.selectedId);
  if (song) refreshTranslatedViews(song);
});

function seekToLyricIndex(idx) {
  const song = getSongById(state.playingId || state.selectedId);
  if (!song?.audioFile) return;
  const version = LyricVersions.active(song);
  if (!version && !song.lyrics?.trim()) return;
  const parsed = version ? LyricVersions.align(song.lyrics, version.text) : parseLyrics(song.lyrics);
  const line = parsed?.lines?.[idx];
  let targetTime = null;
  const dur = getAudioDuration();
  if (parsed.mode === "lrc" && line && line.time !== null && line.time !== undefined) targetTime = line.time;
  else if (dur > 0) {
    const auto = computeAutoTimes(parsed.lines, dur);
    if (auto && auto[idx] !== undefined) targetTime = auto[idx];
  }
  if (targetTime !== null) {
    triggerHaptic("light");
    if (USE_NATIVE_AUDIO) {
      nativeAudio.currentTime = targetTime;
      try {
        window.AndroidApp.nativeSeekTo(Math.round(targetTime * 1000));
        if (isAudioPaused()) window.AndroidApp.nativePlay();
      } catch {}
    } else {
      audioEl.currentTime = targetTime;
      if (audioEl.paused) audioEl.play().catch(() => {});
    }
    updateSeekbarUI();
    updateActiveLyric(true);
  }
}

function attachLyricLongPress(containerId, selector, idxAttr) {
  const container = $(containerId);
  if (!container) return;
  let timer = null;
  let startX = 0;
  let startY = 0;
  let firedAt = 0;

  container.addEventListener("touchstart", (e) => {
    if (state.syncMode || e.touches.length !== 1) return;
    const target = e.target.closest(selector);
    if (!target) return;
    const idx = Number(target.dataset[idxAttr]);
    if (!Number.isFinite(idx)) return;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    clearTimeout(timer);
    timer = setTimeout(() => {
      firedAt = Date.now();
      openLyricActionSheet(idx);
    }, 420);
  }, { passive: true });

  container.addEventListener("touchmove", (e) => {
    if (!timer || !e.touches.length) return;
    if (Math.hypot(e.touches[0].clientX - startX, e.touches[0].clientY - startY) > 10) {
      clearTimeout(timer);
      timer = null;
    }
  }, { passive: true });

  const cancel = () => { clearTimeout(timer); timer = null; };
  container.addEventListener("touchend", cancel, { passive: true });
  container.addEventListener("touchcancel", cancel, { passive: true });
  container.addEventListener("contextmenu", (e) => {
    const target = e.target.closest(selector);
    if (!target || state.syncMode) return;
    e.preventDefault();
    const idx = Number(target.dataset[idxAttr]);
    if (Number.isFinite(idx)) openLyricActionSheet(idx);
  });

  container._wasLongPress = () => Date.now() - firedAt < 450;
}

attachLyricLongPress("detailLyrics", ".lyric-line", "lyricIdx");
attachLyricLongPress("fsLyricsContent", ".fs-lyric-line[data-fs-idx]", "fsIdx");

on("detailLyrics", "click", (e) => {
  if ($("detailLyrics")._wasLongPress?.()) return;
  const el = e.target.closest(".lyric-line");
  if (!el) return;
  const idx = Number(el.dataset.lyricIdx);
  if (state.syncMode) { state.syncCursor = idx; stampNextSyncLine(); return; }
  seekToLyricIndex(idx);
});
on("fsLyricsContent", "click", (e) => {
  if ($("fsLyricsContent")._wasLongPress?.()) return;
  const el = e.target.closest(".fs-lyric-line[data-fs-idx]");
  if (el) seekToLyricIndex(Number(el.dataset.fsIdx));
});
on("fsLiveLyricBox", "click", (e) => {
  const el = e.target.closest("[data-fs-idx]");
  if (el) seekToLyricIndex(Number(el.dataset.fsIdx));
});

// Opt-in Clipboard URL Paste Pills
on("pasteClipboardSongBtn", "click", () => {
  const btn = $("pasteClipboardSongBtn");
  const url = btn?.dataset?.clipUrl || "";
  if (!url) return;
  $("importUrlInput").value = url;
  btn.style.display = "none";
  triggerHaptic("light");
  $("importUrlInput").focus();
});
on("pasteClipboardPlBtn", "click", () => {
  const btn = $("pasteClipboardPlBtn");
  const url = btn?.dataset?.clipUrl || "";
  if (!url) return;
  $("plImportUrlInput").value = url;
  btn.style.display = "none";
  triggerHaptic("light");
  $("plImportUrlInput").focus();
});

// Action Sheet & Modals
on("actionSheet", "click", (e) => {
  if (e.target === $("actionSheet")) { closeActionSheet(); return; }
  const btn = e.target.closest("[data-act]");
  if (!btn) return;
  const id = $("actionSheet").dataset.songId;
  const act = btn.dataset.act;
  closeActionSheet();
  if (act === "play") { togglePlaySong(id); openNowPlaying("player"); }
  if (act === "upnext") enqueueUpNext(id);
  if (act === "bpm-tester") window.pulseFun?.openBpmTester(id);
  if (act === "instrumental") openEditModal(id, true);
  if (act === "download") downloadSongToDevice(id);
  if (act === "add-to-pl") openAddToPlaylistModal(id);
  if (act === "remove-from-pl" && state.activePlaylistId) { toggleSongInPlaylist(state.activePlaylistId, id, false); showToast("Odebráno z playlistu"); }
  if (act === "find-lyrics") findLyricsForSong(id);
  if (act === "edit") openEditModal(id);
  if (act === "delete") openDeleteModal(id);
});

["closeModalBtn", "cancelModalBtn"].forEach((id) => on(id, "click", closeSongModal));
on("songModal", "click", (e) => { if (e.target === $("songModal")) closeSongModal(); });
on("songForm", "submit", saveSong);
on("importUrlBtn", "click", importFromUrl);
onEnter("importUrlInput", importFromUrl);
on("audioInput", "change", (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  state.pendingAudioFile = f;
  $("audioFileLabel").textContent = f.name;
  if (!$("titleInput").value.trim()) $("titleInput").value = f.name.replace(/\.[^/.]+$/, "");
});
on("coverInput", "change", (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  state.pendingCoverFile = f;
  state.removeCoverFlag = false;
  $("coverFileLabel").textContent = f.name;
  $("coverPreviewBox").innerHTML = `<img src="${URL.createObjectURL(f)}" alt="" />`;
  $("clearCoverBtn").style.display = "inline-flex";
});
on("clearCoverBtn", "click", () => {
  state.pendingCoverFile = null;
  state.removeCoverFlag = true;
  $("coverInput").value = "";
  $("coverFileLabel").textContent = "Cover bude odebrán";
  $("coverPreviewBox").innerHTML = ICONS.image(20);
  $("clearCoverBtn").style.display = "none";
});
on("instrumentalInput", "change", (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  state.pendingInstrumentalFile = f;
  state.removeInstrumentalFlag = false;
  $("instrumentalFileLabel").textContent = f.name;
  $("clearInstrumentalBtn").style.display = "inline-flex";
});
on("clearInstrumentalBtn", "click", () => {
  state.pendingInstrumentalFile = null;
  state.removeInstrumentalFlag = true;
  $("instrumentalInput").value = "";
  $("instrumentalFileLabel").textContent = "Instrumentál bude odebrán";
  $("clearInstrumentalBtn").style.display = "none";
});
["npInstrumentalBtn", "lyricsInstrumentalBtn", "fsInstrumentalBtn"].forEach((id) => on(id, "click", () => toggleInstrumentalMode()));
on("lrcFileInput", "change", async (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  $("lyricsInput").value = await f.text();
  showToast(`Načteno: ${f.name}`);
  e.target.value = "";
});
on("modalFindLyricsBtn", "click", async () => {
  const title = $("titleInput").value.trim();
  if (!title) { showToast("Nejprve zadej název písničky.", true); return; }
  const btn = $("modalFindLyricsBtn");
  btn.disabled = true; btn.textContent = "Hledám...";
  try {
    const res = await fetch("/api/find-lyrics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, artist: $("artistInput").value.trim(), album: $("albumInput").value.trim() }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Nenalezeno");
    $("lyricsInput").value = data.lyrics;
    showToast(`Načteny lyrics (${data.source})`);
  } catch (err) { showToast(err.message || "Nenalezeno", true); }
  finally { btn.disabled = false; btn.textContent = "Najít"; }
});

["closeAddToPlBtn", "doneAddToPlBtn"].forEach((id) => on(id, "click", () => $("addToPlaylistModal").classList.remove("open")));
on("playlistCheckList", "change", (e) => {
  const cb = e.target.closest("[data-pl-toggle]");
  if (cb && state.addToPlaylistSongId) toggleSongInPlaylist(cb.dataset.plToggle, state.addToPlaylistSongId, cb.checked);
});
on("quickNewPlaylistBtn", "click", createQuickPlaylist);
onEnter("quickNewPlaylistInput", createQuickPlaylist);

["closePlaylistModalBtn", "cancelPlaylistModalBtn"].forEach((id) => on(id, "click", () => $("playlistModal").classList.remove("open")));
on("playlistForm", "submit", savePlaylist);

["closeDeleteBtn", "cancelDeleteBtn"].forEach((id) => on(id, "click", closeConfirmSheet));
on("confirmDeleteBtn", "click", () => { if (pendingConfirmAction) pendingConfirmAction(); });

["addToPlaylistModal", "playlistModal", "deleteModal"].forEach((id) => {
  on(id, "click", (e) => {
    if (e.target === $(id)) {
      if (id === "deleteModal") closeConfirmSheet();
      else $(id).classList.remove("open");
    }
  });
});

// Settings Tab Listeners (immediate persist so settings survive restarts & updates)
function bindSetting(id, key, { event = "change", parse = (el) => (el.type === "checkbox" ? el.checked : el.value), onUpdate, immediate = true } = {}) {
  on(id, event, (e) => {
    const val = parse(e.target);
    state.settings[key] = val;
    if (onUpdate) onUpdate(val);
    saveSettings(immediate);
  });
}

on("settingsCatTabs", "click", (e) => {
  const b = e.target.closest("[data-settings-tab]");
  if (!b) return;
  triggerHaptic("light");
  if ($("settingsSearchInput")?.value) { $("settingsSearchInput").value = ""; filterSettingsSearch(""); }
  setSettingsTab(b.dataset.settingsTab);
});
on("settingsSearchInput", "input", (e) => filterSettingsSearch(e.target.value));
on("settingsSearchClearBtn", "click", () => { $("settingsSearchInput").value = ""; filterSettingsSearch(""); $("settingsSearchInput").focus(); });
on("lwPresetChips", "click", (e) => { const b = e.target.closest("[data-lw-preset]"); if (b) applyLwPreset(b.dataset.lwPreset); });
on("sleepTimerChips", "click", (e) => { const b = e.target.closest("[data-sleep-min]"); if (b) setSleepTimer(b.dataset.sleepMin); });
on("exportSettingsBtn", "click", exportSettingsJson);
on("importSettingsBtn", "click", () => $("importSettingsInput")?.click());
on("importSettingsInput", "change", (e) => { const f = e.target.files?.[0]; if (f) importSettingsJson(f); e.target.value = ""; });
on("resetSettingsBtn", "click", () => {
  triggerHaptic("medium");
  openConfirmSheet({
    title: "Obnovit výchozí nastavení?",
    descHtml: "Všechna nastavení vzhledu, výkonu a přehrávání se vrátí na výchozí hodnoty. Skladby a playlisty zůstanou nedotčené.",
    confirmLabel: "Obnovit",
    onConfirm: () => {
      const keepRepo = state.settings.githubRepo || "", keepTok = state.settings.githubToken || "";
      state.settings = { ...DEFAULT_SETTINGS, songGradients: {}, lyricCardPrefs: { ...DEFAULT_SETTINGS.lyricCardPrefs }, githubRepo: keepRepo, githubToken: keepTok };
      applyInitialSettings();
      saveSettings(true);
      closeConfirmSheet();
      showToast("Nastavení obnoveno na výchozí");
    },
  });
});

bindSetting("setLightweightMode", "lightweightMode", {
  onUpdate: (v) => {
    applyLightweightMode();
    triggerHaptic("light");
    showToast(v ? "Lightweight režim zapnut" : "Lightweight režim vypnut");
  },
});
bindSetting("setAutoBackgroundLw", "autoBackgroundLw");
bindSetting("setLwKeepCovers", "lwKeepCovers", { onUpdate: () => { applyLightweightMode(); triggerHaptic("light"); } });
bindSetting("setLwStaticColors", "lwStaticColors", { onUpdate: () => { applyLightweightMode(); triggerHaptic("light"); } });
bindSetting("setLwTextOnlyFs", "lwTextOnlyFs", { onUpdate: () => { applyLightweightMode(); triggerHaptic("light"); } });
bindSetting("setLwKeepAnimations", "lwKeepAnimations", { onUpdate: () => { applyLightweightMode(); triggerHaptic("light"); } });
bindSetting("setLwKeepFsBlur", "lwKeepFsBlur", { onUpdate: () => { applyLightweightMode(); triggerHaptic("light"); } });
bindSetting("setLwCompactList", "lwCompactList", { onUpdate: () => { applyLightweightMode(); triggerHaptic("light"); } });
bindSetting("setSmoothFadePause", "smoothFadePause", { onUpdate: () => triggerHaptic("light") });
bindSetting("setAutoPlayNext", "autoPlayNext", { onUpdate: () => triggerHaptic("light") });
bindSetting("setKeepScreenAwake", "keepScreenAwake", { onUpdate: () => { applyAppearanceSettings(); triggerHaptic("light"); } });
bindSetting("setShowLyricTimestamps", "showLyricTimestamps", { onUpdate: () => { applyAppearanceSettings(); triggerHaptic("light"); } });
bindSetting("setShowPlayTimeBadges", "showPlayTimeBadges", { onUpdate: () => { applyAppearanceSettings(); triggerHaptic("light"); } });
bindSetting("setShowBpmBadges", "showBpmBadges", { onUpdate: () => { renderAllSongLists(); triggerHaptic("light"); } });
bindSetting("setLoudnessNormalize", "loudnessNormalize", {
  onUpdate: (v) => {
    triggerHaptic("light");
    if (!USE_NATIVE_AUDIO) {
      if (v) ensureAudioGraph();
      else updateAudioGraphRouting();
      applyLoudnessNormalization();
    }
    showToast(v ? "Normalizace hlasitosti zapnuta" : "Normalizace hlasitosti vypnuta");
  },
});
bindSetting("setFsUpNextEnabled", "fsUpNextEnabled", {
  onUpdate: (v) => {
    triggerHaptic("light");
    if ($("rowFsUpNextLead")) $("rowFsUpNextLead").style.opacity = v ? "" : "0.48";
    if (!v) $("fsUpNextCard")?.classList.remove("visible");
  },
});
on("setLwVisualizerTrigger", "click", () => {
  openCustomSelect("Vizualizér v Lightweight režimu", SELECT_OPTIONS.lwVisualizer, state.settings.lwVisualizer || "off", (val) => {
    state.settings.lwVisualizer = val;
    $("setLwVisualizerLabel").textContent = optionLabel("lwVisualizer", val);
    applyLightweightMode();
    saveSettings(true);
  });
});
on("setLwLyricIntervalTrigger", "click", () => {
  openCustomSelect("Frekvence kontroly lyrics v LW", SELECT_OPTIONS.lwLyricInterval, String(Number(state.settings.lwLyricInterval || 250)), (val) => {
    state.settings.lwLyricInterval = Number(val) || 250;
    $("setLwLyricIntervalLabel").textContent = optionLabel("lwLyricInterval", String(state.settings.lwLyricInterval));
    renderLwStatusStrip();
    if (USE_NATIVE_AUDIO && state.settings.lightweightMode && nativeAudio.playing) { stopNativePoll(); startNativePoll(); }
    saveSettings(true);
  });
});
on("setLwAutoOnLagTrigger", "click", () => {
  openCustomSelect("Ochrana při sekání / poklesu FPS", SELECT_OPTIONS.lwAutoOnLag, state.settings.lwAutoOnLag || "throttle", (val) => {
    state.settings.lwAutoOnLag = val;
    $("setLwAutoOnLagLabel").textContent = optionLabel("lwAutoOnLag", val);
    if (val === "off") mobPerfThrottle = false;
    saveSettings(true);
  });
});
on("setUiDensityTrigger", "click", () => {
  openCustomSelect("Hustota rozhraní", SELECT_OPTIONS.uiDensity, state.settings.uiDensity || "comfortable", (val) => {
    state.settings.uiDensity = val;
    $("setUiDensityLabel").textContent = optionLabel("uiDensity", val);
    applyAppearanceSettings();
    saveSettings(true);
  });
});
on("setEqPresetTrigger", "click", () => {
  openCustomSelect("Zvukový profil (Ekvalizér)", SELECT_OPTIONS.eqPreset, state.settings.eqPreset || "flat", (val) => {
    state.settings.eqPreset = val;
    $("setEqPresetLabel").textContent = optionLabel("eqPreset", val);
    if (!USE_NATIVE_AUDIO) {
      if (val !== "flat") ensureAudioGraph(true);
      else updateAudioGraphRouting();
      applyEqPreset();
    }
    triggerHaptic("light");
    saveSettings(true);
    showToast(`Ekvalizér: ${optionLabel("eqPreset", val)}`);
  });
});
on("setFsDefaultStyleTrigger", "click", () => {
  openCustomSelect("Výchozí styl Fullscreenu", SELECT_OPTIONS.fsDefaultStyle, state.settings.fsDefaultStyle || "lyrics", (val) => {
    state.settings.fsDefaultStyle = val;
    state.settings.fsStyle = val;
    applyFsStyle(val);
    $("setFsDefaultStyleLabel").textContent = optionLabel("fsDefaultStyle", val);
    saveSettings(true);
    showToast(`Výchozí styl Fullscreenu: ${optionLabel("fsDefaultStyle", val)}`);
  });
});
on("setFsUpNextLeadTrigger", "click", () => {
  openCustomSelect("Zobrazit „Další ve frontě“ před koncem", SELECT_OPTIONS.fsUpNextLeadSec, String(Number(state.settings.fsUpNextLeadSec || 18)), (val) => {
    state.settings.fsUpNextLeadSec = Number(val) || 18;
    $("setFsUpNextLeadLabel").textContent = optionLabel("fsUpNextLeadSec", val);
    saveSettings(true);
  });
});
on("cleanupStorageBtn", "click", runStorageCleanup);
on("refreshStorageBtn", "click", () => { triggerHaptic("light"); refreshStorageInfo(); });
bindSetting("setAmoledBlack", "amoledBlack", {
  onUpdate: (v) => {
    applyAmoledBlack();
    triggerHaptic("light");
    showToast(v ? "AMOLED Pure Black zapnut" : "AMOLED Pure Black vypnut");
  },
});
bindSetting("setPauseOnDisconnect", "pauseOnDisconnect", {
  onUpdate: (v) => {
    if (USE_NATIVE_AUDIO) {
      try { window.AndroidApp.nativeSetPauseOnDisconnect(Boolean(v)); } catch {}
    } else if (IS_NATIVE_ANDROID && typeof window.AndroidApp.setPauseOnDisconnect === "function") {
      try { window.AndroidApp.setPauseOnDisconnect(Boolean(v)); } catch {}
    }
    triggerHaptic("light");
  },
});
bindSetting("setHapticFeedback", "hapticFeedback", {
  onUpdate: (v) => {
    if (v) triggerHaptic("medium");
  },
});
bindSetting("setClipboardUrlPrompt", "clipboardUrlPrompt", {
  onUpdate: (v) => {
    triggerHaptic("light");
    showToast(v ? "Nabídka vložení ze schránky zapnuta" : "Nabídka vložení ze schránky vypnuta");
  },
});
bindSetting("setDefaultVolume", "defaultVolume", {
  event: "input",
  immediate: false,
  parse: (el) => Number(el.value),
  onUpdate: (v) => { $("setDefaultVolLabel").textContent = `${v}%`; },
});
bindSetting("setMediaSession", "mediaSession", { onUpdate: () => updateMediaSession() });
bindSetting("setRememberVolume", "rememberVolume", {
  onUpdate: () => {
    const v = USE_NATIVE_AUDIO ? nativeAudio.volume : audioEl.volume;
    state.settings.lastVolume = Math.round(v * 100);
  },
});
bindSetting("setRememberAudioFx", "rememberAudioFx", { onUpdate: () => { state.settings.lastPitch = state.pitchSemitones; state.settings.lastReverb = state.reverbPercent; } });
bindSetting("setRememberPlaybackModes", "rememberPlaybackModes", { onUpdate: () => { state.settings.lastShuffle = state.shuffle; state.settings.lastRepeat = state.repeatMode; } });
bindSetting("setRememberPlaybackState", "rememberPlaybackState");
bindSetting("setAutoScrollLyrics", "autoScrollLyrics");
bindSetting("setCheckDuplicates", "checkDuplicates");
bindSetting("setConfirmDelete", "confirmDelete");
bindSetting("setGithubRepo", "githubRepo", { event: "input", immediate: false, parse: (el) => el.value.trim() });
bindSetting("setGithubToken", "githubToken", { event: "input", immediate: false, parse: (el) => el.value.trim() });
on("checkUpdateBtn", "click", checkForUpdates);
on("installUpdateBtn", "click", triggerApkInstall);

// Audio Element Events
audioEl.addEventListener("play", () => {
  ensureAudioGraph();
  applyPitchRate();
  if (pendingInstrumentalSwitch) { startAnimationLoop(); return; }
  startJsListeningClock();
  notifyAndroidPlayback(true);
  if (state.isBackground) {
    uiDirtyFromBackground = true;
    return;
  }
  syncSongListPlayingStates();
  renderPlayer();
  updateMediaSession();
  startAnimationLoop();
});
audioEl.addEventListener("pause", () => {
  if (pendingInstrumentalSwitch) return;
  // Ignore transient pause fired right before 'ended' so Android never sleeps WebView or drops WakeLock mid-track transition
  if (audioEl.ended) return;
  // Recover from spurious Android WebView/Bluetooth pause right after locking the phone
  if (!USE_NATIVE_AUDIO && !audioEl.ended && state.playingId && Date.now() < screenOffProtectUntilTs && Date.now() > userPauseUntilTs && screenOffRecoverTries < 3) {
    screenOffRecoverTries++;
    setTimeout(() => {
      if (Date.now() > userPauseUntilTs && state.playingId && audioEl.paused && !audioEl.ended) {
        if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
        audioEl.play().catch(() => {});
      }
    }, 120);
    return;
  }
  flushJsListeningTime(true);
  persistPlaybackPosition(true);
  persistShuffleState(true);
  notifyAndroidPlayback(false);
  suspendAudioGraphSoon(state.isBackground);
  if (state.isBackground) {
    uiDirtyFromBackground = true;
    return;
  }
  syncSongListPlayingStates();
  renderPlayer();
  updateMediaSession();
});
