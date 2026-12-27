function openNowPlaying(tab = null) {
  if (!state.playingId && !state.selectedId) {
    showToast("Nejprve vyber písničku.", true);
    return;
  }
  if (!state.selectedId) state.selectedId = state.playingId;
  state.npOpen = true;
  if (tab) setNpTab(tab);
  const sheet = $("nowPlayingSheet");
  sheet.classList.remove("dragging");
  sheet.style.transform = "";
  sheet.style.opacity = "";
  sheet.style.borderRadius = "";
  sheet.classList.add("open");
  renderNowPlaying();
  lastSeekPctStr = "";
  lastSeekCurStr = "";
  lastSeekTotStr = "";
  updateSeekbarUI();
  if (!isAudioPaused()) startAnimationLoop();
}

function closeNowPlaying() {
  state.npOpen = false;
  const sheet = $("nowPlayingSheet");
  sheet.classList.remove("dragging");
  sheet.style.transform = "";
  sheet.style.opacity = "";
  sheet.style.borderRadius = "";
  sheet.classList.remove("open");
  releaseCanvas("npVisualizerCanvas");
  if (!isAudioPaused()) startAnimationLoop();
}

function setNpTab(tab) {
  const order = ["player", "lyrics", "fx"];
  const prevIdx = order.indexOf(state.npTab);
  const nextIdx = order.indexOf(tab);
  const dirClass = prevIdx >= 0 && nextIdx >= 0 && prevIdx !== nextIdx
    ? (nextIdx > prevIdx ? "swipe-in-right" : "swipe-in-left")
    : "";
  state.npTab = tab;
  saveUiSession();
  $("npTabs").querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.dataset.npTab === tab));
  [["player", "npTabPlayer"], ["lyrics", "npTabLyrics"], ["fx", "npTabFx"]].forEach(([k, id]) => {
    const el = $(id);
    if (!el) return;
    el.classList.remove("swipe-in-right", "swipe-in-left", "dragging");
    el.style.transform = "";
    el.style.opacity = "";
    const isAct = k === tab;
    el.classList.toggle("active", isAct);
    if (isAct && dirClass && !state.settings.lightweightMode) {
      void el.offsetWidth;
      el.classList.add(dirClass);
    }
  });
  if (tab === "lyrics") {
    const song = getSongById(state.playingId || state.selectedId);
    if (song) {
      renderLyricsView(song, false);
      scheduleAutoTranslate(song);
    }
    if (!isAudioPaused()) startAnimationLoop();
  }
  if (tab === "fx") renderUpNextList();
}

// ===================== WHOLE PLAYLIST DOWNLOADER + CORNER PROGRESS + PC SYNC =====================
let plImportPollTimer = null;
let plImportLastCount = -1;
let syncPollTimer = null;
let lastCornerKind = "playlist";
const BG_RING_CIRC = 97.4;

let bgCornerHideTimer = null;

function updateBgTaskCorner(kind, st) {
  const fab = $("bgTaskCorner"); if (!fab) return;
  if (!st || st.state === "idle") {
    if (lastCornerKind === kind) { clearTimeout(bgCornerHideTimer); bgCornerHideTimer = null; fab.style.display = "none"; }
    return;
  }
  lastCornerKind = kind;
  fab.style.display = "flex";
  fab.classList.toggle("done", st.state === "done");
  fab.classList.toggle("error", st.state === "error" || st.state === "cancelled");
  const pct = st.state === "done" ? 100 : (st.total > 0 ? Math.min(99, Math.round((st.current / st.total) * 100)) : 12);
  const ring = $("bgDlRingFg");
  if (ring) ring.style.strokeDashoffset = String(BG_RING_CIRC * (1 - pct / 100));

  if (kind === "sync") {
    $("bgDlCornerTitle").textContent = st.state === "running" ? (st.phase || "Synchronizace PC...") : st.state === "done" ? "Sync dokončen" : "Sync přerušen";
    $("bgDlCornerSub").textContent = st.state === "running"
      ? `${st.current}/${st.total} (${pct}%) • ${st.currentItem || ""}`
      : (st.summary || st.error || "Klepni pro detail");
  } else if (kind === "autotag") {
    $("bgDlCornerTitle").textContent = st.state === "running" ? "BPM Detektor" : st.state === "paused" ? "BPM pozastaven" : st.state === "done" ? "BPM detekce hotova" : "BPM přerušeno";
    $("bgDlCornerSub").textContent = (st.state === "running" || st.state === "paused")
      ? `${st.current}/${st.total} (${pct}%) • ${st.currentTitle || ""}`
      : st.state === "done" ? `Naměřeno ${st.updated} skladeb` : (st.error || `Naměřeno ${st.updated}`);
  } else {
    $("bgDlCornerTitle").textContent = st.state === "running" ? (st.playlistName || "Stahuji playlist...") : st.state === "done" ? `Staženo: ${st.playlistName}` : st.state === "cancelled" ? "Stahování zrušeno" : "Chyba stahování";
    $("bgDlCornerSub").textContent = st.state === "running"
      ? (st.total > 0 ? `${st.current}/${st.total} (${pct}%) • ${st.currentTitle || ""}` : (st.currentTitle || "Načítám..."))
      : st.state === "done" ? `${st.downloaded} nových • klepni` : (st.error || `Staženo ${st.downloaded}`);
  }

  clearTimeout(bgCornerHideTimer);
  if (st.state === "done" || st.state === "error" || st.state === "cancelled") {
    const dismissUrl = kind === "sync" ? "/api/sync/dismiss" : kind === "autotag" ? "/api/bpm/batch/dismiss" : "/api/playlist-import-dismiss";
    bgCornerHideTimer = setTimeout(() => {
      if (lastCornerKind === kind) {
        fab.style.display = "none";
        fetch(dismissUrl, { method: "POST" }).catch(() => {});
      }
      bgCornerHideTimer = null;
    }, 5000);
  } else {
    bgCornerHideTimer = null;
  }
}

function openPlaylistImportSheet() {
  $("playlistImportSheet").classList.add("open");
  refreshClipboardUrlPill("pasteClipboardPlBtn", "plImportUrlInput");
  pollPlaylistImportStatus(true);
}

function closePlaylistImportSheet() {
  $("playlistImportSheet").classList.remove("open");
}

async function pollPlaylistImportStatus(onlyIfRunning = false) {
  try {
    const res = await fetch("/api/playlist-import-status");
    if (!res.ok) return;
    const st = await res.json();
    if (onlyIfRunning && st.state !== "running") {
      if (st.state === "done" || st.state === "error") updateBgTaskCorner("playlist", st);
      return;
    }
    updateBgTaskCorner("playlist", st);

    const box = $("plImportStatusBox");
    const txt = $("plImportStatusText");
    const fill = $("plImportProgressFill");
    const btn = $("startPlImportBtn");
    const abortBtn = $("abortPlImportBtn");

    if (st.state === "running") {
      box.style.display = "flex";
      const pct = st.total > 0 ? Math.min(99, Math.round((st.current / st.total) * 100)) : 8;
      fill.style.width = `${pct}%`;
      const doneCnt = (st.downloaded || 0) + (st.skipped || 0);
      txt.textContent = st.total > 0
        ? `${st.playlistName}: ${st.current}/${st.total} — ${st.currentTitle} (staženo: ${st.downloaded}, přeskočeno: ${st.skipped})`
        : `${st.currentTitle || "Načítám playlist..."}`;
      btn.disabled = true;
      btn.textContent = "Stahuji...";
      if (abortBtn) abortBtn.style.display = "inline-flex";

      if (doneCnt !== plImportLastCount && doneCnt > 0) {
        plImportLastCount = doneCnt;
        refreshSongsAndPlaylistsOnly();
      }
      if (!plImportPollTimer) {
        plImportPollTimer = setInterval(() => pollPlaylistImportStatus(false), 1100);
      }
    } else if (st.state === "done" || st.state === "error" || st.state === "cancelled") {
      clearInterval(plImportPollTimer);
      plImportPollTimer = null;
      if (abortBtn) abortBtn.style.display = "none";
      box.style.display = "flex";
      fill.style.width = st.state === "done" ? "100%" : "0%";
      txt.textContent = st.state === "done"
        ? `Hotovo: „${st.playlistName}“ — staženo ${st.downloaded}, přeskočeno ${st.skipped}${st.failed ? `, chyby: ${st.failed}` : ""}.`
        : st.state === "cancelled"
        ? `Zrušeno: staženo ${st.downloaded} skladeb.`
        : `Chyba: ${st.error || "Stahování playlistu selhalo."}`;
      btn.disabled = false;
      btn.textContent = "Stáhnout playlist";
      plImportLastCount = -1;
      if (st.state === "done" || st.state === "cancelled") {
        await refreshSongsAndPlaylistsOnly();
        if (st.state === "done") showToast(`Playlist „${st.playlistName}“ stažen (${st.downloaded} nových)`);
      }
    }
  } catch {}
}

async function cancelPlaylistDownload() {
  try {
    await fetch("/api/playlist-import-cancel", { method: "POST" });
    showToast("Ruším stahování...");
    pollPlaylistImportStatus(false);
  } catch {}
}

async function startPlaylistDownload(e) {
  e.preventDefault();
  const url = $("plImportUrlInput").value.trim();
  const playlistName = $("plImportNameInput").value.trim();
  if (!/^(https?:\/\/|spotify:)/i.test(url)) {
    showToast("Zadej platný odkaz na playlist (YouTube nebo Spotify).", true);
    return;
  }
  const btn = $("startPlImportBtn");
  btn.disabled = true;
  btn.textContent = "Spouštím...";
  $("plImportStatusBox").style.display = "flex";
  $("plImportProgressFill").style.width = "6%";
  $("plImportStatusText").textContent = "Načítám seznam skladeb z playlistu...";
  plImportLastCount = 0;

  try {
    const res = await fetch("/api/import-playlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, playlistName }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Nepodařilo se spustit stahování playlistu.");
    clearInterval(plImportPollTimer);
    plImportPollTimer = setInterval(() => pollPlaylistImportStatus(false), 1100);
    pollPlaylistImportStatus(false);
    showToast("Stahování běží na pozadí i při zamčeném mobilu");
  } catch (err) {
    $("plImportStatusText").textContent = `Chyba: ${err.message || "Nepodařilo se spustit stahování."}`;
    btn.disabled = false;
    btn.textContent = "Stáhnout playlist";
  }
}

// PC <-> Mobile Sync Client (talks to LocalAppServer.kt native sync engine)
function parseSyncConnectString(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;
  if (s.toLowerCase().startsWith("pulse-sync://")) {
    try {
      const rest = s.slice("pulse-sync://".length);
      const qIdx = rest.indexOf("?");
      const host = (qIdx >= 0 ? rest.slice(0, qIdx) : rest).replace(/\/+$/, "");
      const params = new URLSearchParams(qIdx >= 0 ? rest.slice(qIdx + 1) : "");
      const proto = params.get("proto") === "https" ? "https" : "http";
      const pin = params.get("pin") || "";
      return { url: `${proto}://${host}`, pin };
    } catch {}
  }
  const m = s.match(/https?:\/\/[^\s"'<>]+/i);
  if (m) return { url: m[0].replace(/\/+$/, ""), pin: "" };
  return null;
}

function syncActionBtnLabel(mode) {
  if (mode === "pc_to_mobile") return "Stáhnout z PC";
  if (mode === "mobile_to_pc") return "Nahrát na PC";
  return "Sloučit knihovny";
}

