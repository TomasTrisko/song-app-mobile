function parseLyrics(rawText) {
  const rawLines = String(rawText || "").replace(/\r\n/g, "\n").split("\n");
  const timeTagRe = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
  const metaTagRe = /^\[(ti|ar|al|by|length|re|ve):.*\]$/i;
  const offsetRe = /^\[offset:\s*([+-]?\d+)\s*\]$/i;

  let offsetSec = 0;
  let hasTimestamps = false;
  const passes = [[]];
  let lastLineFirstTime = -1;
  const plainLines = [];

  for (const raw of rawLines) {
    const trimmed = raw.trim();
    const offMatch = trimmed.match(offsetRe);
    if (offMatch) { offsetSec = Number(offMatch[1]) / 1000; continue; }
    if (metaTagRe.test(trimmed)) continue;

    const matches = [...raw.matchAll(timeTagRe)];
    if (matches.length > 0) {
      hasTimestamps = true;
      const cleanText = raw.replace(timeTagRe, "").trim();
      const times = matches.map((m) => {
        const min = parseInt(m[1], 10);
        const sec = parseInt(m[2], 10);
        const fracStr = m[3] || "0";
        const frac = parseInt(fracStr, 10) / Math.pow(10, fracStr.length);
        return Math.max(0, min * 60 + sec + frac + offsetSec);
      });
      if (lastLineFirstTime >= 0 && times[0] + 15 < lastLineFirstTime && passes[passes.length - 1].length >= 4) {
        passes.push([]);
      }
      lastLineFirstTime = times[0];
      for (const t of times) {
        if (cleanText !== "") passes[passes.length - 1].push({ text: cleanText, time: t, isEmpty: false });
      }
    } else {
      plainLines.push({ text: trimmed, time: null, isEmpty: trimmed === "" });
    }
  }

  if (hasTimestamps) {
    const primaryPass = passes[0];
    let combined = [...primaryPass];
    for (let p = 1; p < passes.length; p++) {
      const pass = passes[p];
      if (!pass.length) continue;
      if (pass.length >= 4 && primaryPass.length >= 4) {
        let overlap = 0;
        for (const item of pass) {
          if (primaryPass.some((b) => Math.abs(b.time - item.time) <= 1.5)) overlap++;
        }
        if (overlap / pass.length >= 0.45) continue;
      }
      combined = combined.concat(pass);
    }
    combined.sort((a, b) => a.time - b.time);
    const deduped = [];
    for (const item of combined) {
      const prev = deduped[deduped.length - 1];
      if (prev && Math.abs(prev.time - item.time) <= 0.5 && prev.text.toLowerCase() === item.text.toLowerCase()) continue;
      deduped.push(item);
    }
    return { mode: "lrc", lines: deduped };
  }

  const nonEmpty = plainLines.filter((l) => !l.isEmpty);
  if (nonEmpty.length >= 8 && nonEmpty.length % 2 === 0) {
    const half = nonEmpty.length / 2;
    let same = 0;
    for (let i = 0; i < half; i++) {
      if (nonEmpty[i].text.toLowerCase() === nonEmpty[i + half].text.toLowerCase()) same++;
    }
    if (same / half >= 0.8) {
      const trimmedPlain = [];
      let seen = 0;
      for (const l of plainLines) {
        trimmedPlain.push(l);
        if (!l.isEmpty && ++seen >= half) break;
      }
      return { mode: "plain", lines: trimmedPlain };
    }
  }
  return { mode: "plain", lines: plainLines };
}

function computeAutoTimes(lines, duration) {
  if (!isFinite(duration) || duration <= 0) return null;
  const startMargin = Math.min(8, duration * 0.04);
  const endMargin = Math.min(6, duration * 0.03);
  const usable = Math.max(1, duration - startMargin - endMargin);
  const weights = lines.map((l) => (l.isEmpty ? 10 : Math.max(14, l.text.length)));
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
  let acc = 0;
  return lines.map((l, i) => { const t = startMargin + (acc / totalWeight) * usable; acc += weights[i]; return t; });
}

function findNextNonEmptyIndex(lines, fromIdx) {
  for (let i = fromIdx; i < lines.length; i++) if (!lines[i].isEmpty) return i;
  return -1;
}

// ===================== TRANSLATION (MEMORY ONLY, NO DISK CACHE) =====================
function getSelectedTranslateLang() {
  const v = state.selectedTranslateLang || "cs";
  if (v === "custom") {
    const raw = ($("customLangInput").value || "").trim().toLowerCase();
    return /^[a-z]{2,5}(-[a-z]{2,4})?$/.test(raw) ? raw : "";
  }
  return v;
}

function getTranslationCacheKey(song, lang) {
  return `${song.id}::${lang}::${song.lyrics || ""}`;
}

function getDisplaySongTitle(song) {
  if (!song) return "Bez názvu";
  const lang = state.activeTranslationLang || getSelectedTranslateLang();
  const ck = lang ? getTranslationCacheKey(song, lang) : "";
  const showTr = Boolean(ck && state.translationCache[ck] && state.activeTranslationLang === lang && state.translationMode !== "original");
  if (showTr && state.titleTranslationCache[ck]) return state.titleTranslationCache[ck];
  return song.title || "Bez názvu";
}

function refreshTranslatedViews(song) {
  if (!song) return;
  renderPlayer();
  renderNowPlaying();
  renderLyricsView(song, true);
  if (state.fsLyricsOpen) renderFsLyrics(true);
}

async function fetchLyricsTranslation(song, targetLang) {
  // Always parse this exact song's lyrics (never reuse stale state.parsedLyrics from a previous song!)
  const parsed = parseLyrics(song.lyrics);
  const nonEmptyIndices = [];
  const textsToSend = [];
  const rawTitle = (song.title || "").trim();
  const hasTitle = Boolean(rawTitle);
  if (hasTitle) textsToSend.push(rawTitle);
  parsed.lines.forEach((l, idx) => {
    if (!l.isEmpty) { nonEmptyIndices.push(idx); textsToSend.push(l.text); }
  });
  if (!textsToSend.length) return null;

  const res = await fetch("/api/translate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ songId: song.id, source: "auto", target: targetLang, lines: textsToSend }),
  });
  if (!res.ok) throw new Error("Překlad se nezdařil");
  const data = await res.json();
  const trLines = Array.isArray(data.lines) ? data.lines : [];
  const offset = hasTitle ? 1 : 0;
  if (hasTitle && trLines[0]) {
    state.titleTranslationCache[getTranslationCacheKey(song, targetLang)] = String(trLines[0]).trim();
  }
  const full = new Array(parsed.lines.length).fill("");
  nonEmptyIndices.forEach((lineIdx, k) => {
    full[lineIdx] = trLines[k + offset] !== undefined ? trLines[k + offset] : parsed.lines[lineIdx].text;
  });
  return full;
}

async function translateCurrentLyrics() {
  const song = getSongById(state.playingId || state.selectedId);
  if (!song || !song.lyrics || !song.lyrics.trim()) return;
  if (!state.serverAvailable) { showToast("Překlad vyžaduje připojení k internetu.", true); return; }

  const targetLang = getSelectedTranslateLang();
  if (!targetLang) { showToast("Zadej platný kód jazyka (např. de, es, pl, ja).", true); $("customLangInput").focus(); return; }

  const cacheKey = getTranslationCacheKey(song, targetLang);
  if (state.translationCache[cacheKey]) {
    state.activeTranslationLang = targetLang;
    state.translationMode = state.settings.defaultTranslationMode || "both";
    refreshTranslatedViews(song);
    return;
  }

  const songId = song.id;
  const btn = $("translateBtn");
  state.translating = true;
  btn.disabled = true;
  btn.textContent = "Překládám...";
  try {
    const full = await fetchLyricsTranslation(song, targetLang);
    if (!full) return;
    state.translationCache[cacheKey] = full;
    state.activeTranslationLang = targetLang;
    state.translationMode = state.settings.defaultTranslationMode || "both";
    if ((state.playingId || state.selectedId) === songId) {
      refreshTranslatedViews(song);
    }
    showToast("Lyrics i název přeloženy");
  } catch (err) {
    showToast(err.message || "Chyba při překladu", true);
  } finally {
    state.translating = false;
    btn.disabled = false;
    btn.textContent = "Přeložit";
  }
}

let autoTranslatingKey = "";
let autoTranslateTimer = null;
function scheduleAutoTranslate(song) {
  if (LyricVersions.active(song)) return;
  if (!song || !song.lyrics || !song.lyrics.trim()) return;
  if (!state.serverAvailable || !state.activeTranslationLang || state.translationMode === "original") return;
  const cacheKey = getTranslationCacheKey(song, state.activeTranslationLang);
  if (state.translationCache[cacheKey] || autoTranslatingKey === cacheKey) return;

  clearTimeout(autoTranslateTimer);
  const start = () => {
    autoTranslateTimer = setTimeout(async () => {
      if ((state.playingId || state.selectedId) !== song.id) return;
      const targetLang = state.activeTranslationLang;
      if (!targetLang || state.translationCache[cacheKey] || autoTranslatingKey === cacheKey) return;
      autoTranslatingKey = cacheKey;
      try {
        const full = await fetchLyricsTranslation(song, targetLang);
        if (full) {
          state.translationCache[cacheKey] = full;
          if ((state.playingId || state.selectedId) === song.id) {
            refreshTranslatedViews(song);
          }
        }
      } catch {}
      finally { if (autoTranslatingKey === cacheKey) autoTranslatingKey = ""; }
    }, 450);
  };

  if (!USE_NATIVE_AUDIO && state.playingId === song.id && audioEl.readyState < 3 && !audioEl.paused) {
    audioEl.addEventListener("canplay", start, { once: true });
  } else if (!USE_NATIVE_AUDIO && state.playingId === song.id && audioEl.readyState < 3) {
    audioEl.addEventListener("playing", start, { once: true });
  } else {
    start();
  }
}

// ===================== RENDER LYRICS & SYNC MODE =====================
function renderLyricsView(song, forceRebuild = false) {
  const version = song && LyricVersions.render(song);
  const lyricsEl = $("detailLyrics");
  const badgeEl = $("syncBadge");
  const syncBtn = $("syncLyricsBtn");
  const toolbar = $("syncToolbar");
  const trBar = $("translateBar");
  const trModes = $("translateModes");

  if (!version && !song?.lyrics?.trim()) {
    badgeEl.style.display = "none";
    syncBtn.style.display = "none";
    toolbar.classList.remove("active");
    trBar.classList.remove("visible");
    state.parsedLyrics = null;
    state.renderedLyricsKey = "";
    lyricsEl.innerHTML = `<div class="empty-state">Tato písnička zatím nemá lyrics.<br/>Klepni nahoře na <strong>Najít lyrics</strong>.</div>`;
    return;
  }

  if (state.syncMode) {
    toolbar.classList.add("active");
    trBar.classList.remove("visible");
    badgeEl.style.display = "none";
    syncBtn.style.display = "none";
    lyricsEl.innerHTML = state.syncLines.map((l, i) => {
      if (!l.text) return `<div class="lyric-gap"></div>`;
      const cls = i === state.syncCursor ? "sync-current" : l.time !== null ? "sync-done" : "";
      const tag = l.time !== null ? `<span class="lyric-time">${formatTime(l.time)}</span>` : "";
      return `<div class="lyric-line ${cls}" data-lyric-idx="${i}"><span>${escapeHtml(l.text)}</span>${tag}</div>`;
    }).join("");
    const curEl = lyricsEl.querySelector(`[data-lyric-idx="${state.syncCursor}"]`);
    if (curEl) curEl.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }

  toolbar.classList.remove("active");
  trBar.classList.toggle("visible", !version);

  const selectedLang = getSelectedTranslateLang();
  const cacheKey = selectedLang ? getTranslationCacheKey(song, selectedLang) : "";
  const cachedLines = !version && cacheKey ? state.translationCache[cacheKey] : null;
  const showTr = Boolean(cachedLines && state.activeTranslationLang === selectedLang && state.translationMode !== "original");

  trModes.classList.toggle("visible", Boolean(cachedLines && state.activeTranslationLang === selectedLang));
  trModes.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.dataset.trMode === state.translationMode));

  const key = `${song.id}::${song.lyrics}::${version ? version.id + ":" + version.text : showTr ? `${selectedLang}:${state.translationMode}` : "orig"}`;
  if (forceRebuild || state.renderedLyricsKey !== key) {
    state.parsedLyrics = version ? LyricVersions.align(song.lyrics, version.text) : parseLyrics(song.lyrics);
    state.renderedLyricsKey = key;
    state.activeLyricIdx = -1;

    const isLrc = state.parsedLyrics.mode === "lrc";
    badgeEl.style.display = "inline-flex";
    badgeEl.className = "sync-badge " + (isLrc ? "synced" : "auto");
    badgeEl.innerHTML = isLrc ? ICONS.check(13) : ICONS.clock(13);
    badgeEl.title = isLrc ? "Synchronizované LRC lyrics" : "Automatický odhad času";
    syncBtn.style.display = !version && song.audioFile ? "flex" : "none";
    const syncText = $("syncLyricsBtnText");
    if (syncText) syncText.textContent = isLrc ? "Přesync lyrics" : "Synchronizovat lyrics";

    lyricsEl.innerHTML = state.parsedLyrics.lines.map((line, i) => {
      if (line.isEmpty) return `<div class="lyric-gap"></div>`;
      const timeTag = line.time !== null ? `<span class="lyric-time">${formatTime(line.time)}</span>` : "";
      if (showTr && cachedLines[i]) {
        if (state.translationMode === "only") {
          return `<div class="lyric-line" data-lyric-idx="${i}"><span>${escapeHtml(cachedLines[i])}</span>${timeTag}</div>`;
        }
        return `<div class="lyric-line" data-lyric-idx="${i}"><div class="lyric-text-wrap"><span>${escapeHtml(line.text)}</span><span class="lyric-sub">${escapeHtml(cachedLines[i])}</span></div>${timeTag}</div>`;
      }
      return `<div class="lyric-line" data-lyric-idx="${i}"><span>${escapeHtml(line.text)}</span>${timeTag}</div>`;
    }).join("");
    cachedDetailLyricNodes = Array.from(lyricsEl.querySelectorAll(".lyric-line"));
  }
  updateActiveLyric(false);
}

let cachedAutoTimesKey = "";
let cachedAutoTimes = null;
let cachedDetailLyricNodes = [];
let cachedFsLyricNodes = [];

function getCachedAutoTimes(lines, duration) {
  if (!isFinite(duration) || duration <= 0) return null;
  const key = `${state.renderedLyricsKey}::${Math.round(duration)}`;
  if (key !== cachedAutoTimesKey) {
    cachedAutoTimesKey = key;
    cachedAutoTimes = computeAutoTimes(lines, duration);
  }
  return cachedAutoTimes;
}

function scrollChildIntoCenter(box, el, smooth) {
  if (!box || !el) return;
  const br = box.getBoundingClientRect();
  const er = el.getBoundingClientRect();
  const top = Math.max(0, box.scrollTop + (er.top - br.top) - (box.clientHeight - er.height) / 2);
  box.scrollTo({ top, behavior: smooth ? "smooth" : "auto" });
}

function updateActiveLyric(shouldScroll = true) {
  if (state.syncMode || !state.parsedLyrics) return;
  const song = getSongById(state.playingId || state.selectedId);
  if (!song || state.playingId !== song.id) return;

  const lines = state.parsedLyrics.lines;
  const t = getAudioTime();
  let activeIdx = -1;
  if (state.parsedLyrics.mode === "lrc") {
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].isEmpty && lines[i].time !== null && lines[i].time <= t + 0.08) activeIdx = i;
    }
  } else {
    const autoTimes = getCachedAutoTimes(lines, getAudioDuration());
    if (autoTimes) {
      for (let i = 0; i < lines.length; i++) {
        if (!lines[i].isEmpty && autoTimes[i] <= t) activeIdx = i;
      }
    }
  }

  if (activeIdx === state.activeLyricIdx) return;
  state.activeLyricIdx = activeIdx;

  const lyricsEl = $("detailLyrics");
  const nodes = cachedDetailLyricNodes.length ? cachedDetailLyricNodes : lyricsEl.querySelectorAll(".lyric-line");
  let activeNode = null;
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const idx = Number(node.dataset.lyricIdx);
    const isAct = idx === activeIdx;
    node.classList.toggle("active", isAct);
    node.classList.toggle("past", activeIdx >= 0 && idx < activeIdx);
    if (isAct) activeNode = node;
  }

  if (shouldScroll && activeNode && state.settings.autoScrollLyrics && activeIdx >= 0 && state.npOpen && state.npTab === "lyrics") {
    scrollChildIntoCenter(lyricsEl, activeNode, !state.settings.lightweightMode);
  }
  if (state.fsLyricsOpen) syncFsActiveLyric(activeIdx, shouldScroll);
}

function startSyncMode() {
  const song = getSongById(state.playingId || state.selectedId);
  if (!song || !song.audioFile || !song.lyrics?.trim()) return;
  const parsed = parseLyrics(song.lyrics);
  state.syncLines = parsed.lines.map((l) => ({ text: l.text, time: null, isEmpty: l.isEmpty }));
  state.syncCursor = findNextNonEmptyIndex(state.syncLines, 0);
  state.syncMode = true;
  if (USE_NATIVE_AUDIO) {
    try {
      if (state.playingId === song.id) {
        window.AndroidApp.nativeSeekTo(0);
        window.AndroidApp.nativePlay();
      } else {
        state.playingId = song.id;
        window.AndroidApp.nativePlaySong(song.id, state.playQueuePlaylistId || "", true);
      }
    } catch {}
  } else {
    if (state.playingId !== song.id) {
      state.playingId = song.id;
      audioEl.src = song.audioFile;
      audioEl.currentTime = 0;
    } else {
      audioEl.currentTime = 0;
    }
    audioEl.play().catch(() => {});
  }
  renderLyricsView(song, true);
}

function stampNextSyncLine() {
  if (!state.syncMode || state.syncCursor < 0) return;
  state.syncLines[state.syncCursor].time = getAudioTime();
  state.syncCursor = findNextNonEmptyIndex(state.syncLines, state.syncCursor + 1);
  triggerHaptic("light");
  const song = getSongById(state.playingId || state.selectedId);
  renderLyricsView(song, true);
  if (state.syncCursor < 0) showToast("Všechny řádky označeny. Klepni na Uložit.");
}

function undoSyncLine() {
  if (!state.syncMode) return;
  const start = state.syncCursor < 0 ? state.syncLines.length - 1 : state.syncCursor - 1;
  for (let i = start; i >= 0; i--) {
    if (!state.syncLines[i].isEmpty && state.syncLines[i].time !== null) {
      state.syncLines[i].time = null;
      state.syncCursor = i;
      const backSec = Math.max(0, getAudioTime() - 2);
      if (USE_NATIVE_AUDIO) {
        nativeAudio.currentTime = backSec;
        try { window.AndroidApp.nativeSeekTo(Math.round(backSec * 1000)); } catch {}
      } else {
        audioEl.currentTime = backSec;
      }
      renderLyricsView(getSongById(state.playingId || state.selectedId), true);
      return;
    }
  }
}

async function saveSyncMode() {
  const song = getSongById(state.playingId || state.selectedId);
  if (!song) return;
  const lrcText = state.syncLines.map((l) => (l.isEmpty ? "" : (l.time !== null ? `${formatLrcTime(l.time)} ${l.text}` : l.text))).join("\n");
  try {
    const res = await fetch(`/api/songs/${song.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lyrics: lrcText }),
    });
    if (!res.ok) throw new Error();
    const updated = await res.json();
    updated._ts = Date.now();
    const idx = state.songs.findIndex((s) => s.id === updated.id);
    if (idx >= 0) state.songs[idx] = updated;
    rebuildSongIndex();
    state.syncMode = false;
    state.renderedLyricsKey = "";
    renderAllSongLists();
    renderLyricsView(updated, true);
    showToast("Synchronizované lyrics uloženy");
  } catch {
    showToast("Nepodařilo se uložit synchronizaci.", true);
  }
}

function cancelSyncMode() {
  state.syncMode = false;
  state.renderedLyricsKey = "";
  const song = getSongById(state.playingId || state.selectedId);
  if (song) renderLyricsView(song, true);
}

// ===================== FULLSCREEN LYRICS (KEEP SCREEN ON) =====================
let fsRenderedKey = "";
let fsLastSongId = null;

function renderFsLyrics(force = false) {
  const song = getSongById(state.playingId || state.selectedId);
  if (!song) return;
  const version = LyricVersions.active(song);
  const songChanged = fsLastSongId !== song.id;
  fsLastSongId = song.id;
  const displayTitle = getDisplaySongTitle(song);
  $("fsTitle").textContent = displayTitle;
  $("fsArtist").textContent = song.artist || "";
  const allowFsBg = !state.settings.lightweightMode || Boolean(state.settings.lwKeepFsBlur && !state.settings.lwTextOnlyFs);
  $("fsBgCover").style.backgroundImage = song.coverFile && allowFsBg ? `url("${song.coverFile}?v=${encodeURIComponent(getCoverVersion(song))}")` : "none";
  $("fsCoverMini").innerHTML = renderCoverHtml(song, 18);
  const fvc = $("fsVinylCover"), fpc = $("fsPosterCover");
  const lwPlaceholder = (sz) => `<div class="cover-placeholder fs-lw-placeholder">${ICONS.music(sz)}</div>`;
  if (fvc) fvc.innerHTML = showCovers() ? renderCoverHtml(song, 36) : lwPlaceholder(36);
  if (fpc) fpc.innerHTML = showCovers() ? renderCoverHtml(song, 54) : lwPlaceholder(56);
  if ($("fsPosterTitle")) $("fsPosterTitle").textContent = displayTitle;
  if ($("fsPosterArtist")) $("fsPosterArtist").textContent = song.artist || "";
  if ($("fsPosterMeta")) {
    const bits = [];
    if (song.album) bits.push(`<span class="fs-stage-pill">${escapeHtml(song.album)}</span>`);
    const bpmNum = getValidBpm(song);
    if (bpmNum) bits.push(`<span class="fs-stage-pill">${bpmNum} BPM</span>`);
    $("fsPosterMeta").innerHTML = bits.join("");
  }

  const selectedLang = state.activeTranslationLang || getSelectedTranslateLang();
  const cacheKey = selectedLang ? getTranslationCacheKey(song, selectedLang) : "";
  const cachedLines = !version && cacheKey ? state.translationCache[cacheKey] : null;
  const showTr = Boolean(cachedLines && state.activeTranslationLang === selectedLang && state.translationMode !== "original");
  const fsTrBtn = $("fsTranslateBtn"), fsTrLbl = $("fsTranslateLabel");
  if (fsTrBtn) {
    fsTrBtn.classList.toggle("active", showTr);
    fsTrBtn.disabled = !!version || !song.lyrics?.trim();
  }
  if (fsTrLbl && !fsTrBtn?.dataset.loading) fsTrLbl.textContent = showTr ? "Originál" : "Přeložit";
  syncInstrumentalButtons();

  const key = `${song.id}::${song.lyrics || ""}::${version ? version.id + ":" + version.text : showTr ? `${selectedLang}:${state.translationMode}` : "orig"}`;
  if (force || fsRenderedKey !== key) {
    fsRenderedKey = key;
    if (!version && !song.lyrics?.trim()) {
      $("fsLyricsContent").innerHTML = `<div class="fs-lyric-line" style="cursor:default;">Tato písnička nemá zadané lyrics.</div>`;
    } else {
      const parsed = version ? LyricVersions.align(song.lyrics, version.text) : parseLyrics(song.lyrics);
      if (version || !state.parsedLyrics) state.parsedLyrics = parsed;
      $("fsLyricsContent").innerHTML = parsed.lines.map((line, i) => {
        if (line.isEmpty) return `<div class="fs-lyric-gap"></div>`;
        if (showTr && cachedLines[i]) {
          if (state.translationMode === "only") return `<div class="fs-lyric-line" data-fs-idx="${i}">${escapeHtml(cachedLines[i])}</div>`;
          return `<div class="fs-lyric-line" data-fs-idx="${i}">${escapeHtml(line.text)}<span class="fs-lyric-sub">${escapeHtml(cachedLines[i])}</span></div>`;
        }
        return `<div class="fs-lyric-line" data-fs-idx="${i}">${escapeHtml(line.text)}</div>`;
      }).join("");
    }
    if (songChanged) $("fsLyricsScroll").scrollTop = 0;
    cachedFsLyricNodes = Array.from($("fsLyricsContent").querySelectorAll(".fs-lyric-line[data-fs-idx]"));
  }
  syncFsActiveLyric(state.activeLyricIdx, false);
  const playing = !isAudioPaused();
  $("fsPlayIcon").style.display = playing ? "none" : "block";
  $("fsPauseIcon").style.display = playing ? "block" : "none";
  syncVolumeUI(USE_NATIVE_AUDIO ? (nativeAudio.muted ? 0 : nativeAudio.volume) : (audioEl.muted ? 0 : audioEl.volume));
  updateSeekbarUI();
}

function syncFsActiveLyric(activeIdx, shouldScroll = true) {
  if (!state.fsLyricsOpen) return;
  const nodes = cachedFsLyricNodes.length ? cachedFsLyricNodes : $("fsLyricsContent").querySelectorAll(".fs-lyric-line[data-fs-idx]");
  let activeNode = null, activePos = -1;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const li = Number(n.dataset.fsIdx);
    const isAct = li === activeIdx;
    n.classList.toggle("active", isAct);
    n.classList.toggle("past", activeIdx >= 0 && li < activeIdx);
    if (isAct) { activeNode = n; activePos = i; }
  }
  if (shouldScroll && activeNode && state.settings.autoScrollLyrics) {
    const fsBox = $("fsLyricsScroll");
    if (fsBox && fsBox.clientHeight > 0) scrollChildIntoCenter(fsBox, activeNode, !state.settings.lightweightMode);
  }
  const liveEl = $("fsLiveLyricLine"), next1El = $("fsLiveLyricNext1"), next2El = $("fsLiveLyricNext2");
  if (liveEl) {
    const n1 = activePos >= 0 ? nodes[activePos + 1] : nodes[0];
    const n2 = activePos >= 0 ? nodes[activePos + 2] : nodes[1];
    liveEl.innerHTML = activeNode ? activeNode.innerHTML : "";
    if (activeNode) liveEl.dataset.fsIdx = activeNode.dataset.fsIdx; else delete liveEl.dataset.fsIdx;
    if (next1El) {
      next1El.innerHTML = n1 ? n1.innerHTML : "";
      if (n1) next1El.dataset.fsIdx = n1.dataset.fsIdx; else delete next1El.dataset.fsIdx;
    }
    if (next2El) {
      next2El.innerHTML = n2 ? n2.innerHTML : "";
      if (n2) next2El.dataset.fsIdx = n2.dataset.fsIdx; else delete next2El.dataset.fsIdx;
    }
    $("fsLiveLyricBox")?.classList.toggle("has-text", Boolean((activeNode && activeNode.textContent.trim()) || (n1 && n1.textContent.trim())));
  }
}

