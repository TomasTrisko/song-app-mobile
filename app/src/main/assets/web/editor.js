function openSongActionSheet(songId, fromPlaylist = false) {
  const song = getSongById(songId);
  if (!song) return;
  triggerHaptic("light");
  const st = getSongStat(songId);
  const statLine = st.playCount > 0 || st.totalSeconds > 0
    ? `<div style="font-size:0.72rem;color:var(--accent2-text);margin-top:3px;">Poslechnuto: ${formatListenMinutes(st.totalSeconds)} • ${st.playCount}×</div>`
    : "";
  $("actionSheetHeader").innerHTML = `
    <div class="row-cover" style="width:44px;height:44px;">${renderCoverHtml(song, 20)}</div>
    <div style="min-width:0;flex:1;">
      <div class="card-title ellipsis">${escapeHtml(song.title || "Bez názvu")}</div>
      <div class="card-artist ellipsis">${escapeHtml(song.artist || "Neznámý interpret")}</div>
      ${statLine}
    </div>`;
  const activePl = fromPlaylist && state.activePlaylistId ? state.playlists.find((p) => p.id === state.activePlaylistId) : null;
  $("actionSheetList").innerHTML = `
    <button type="button" class="action-item" data-act="play">${ICONS.play(17)}<span>Přehrát</span></button>
    <button type="button" class="action-item" data-act="upnext">${ICONS.next(17)}<span>Přehrát jako další</span></button>
    ${song.audioFile ? `<button type="button" class="action-item" data-act="bpm-tester"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15 15"></polyline></svg><span>BPM Tester</span></button><button type="button" class="action-item" data-act="instrumental"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path><line x1="12" y1="19" x2="12" y2="23"></line></svg><span>${song.instrumentalFile ? "Instrumentál / Karaoke (nahradit)" : "Instrumentál / Karaoke"}</span></button><button type="button" class="action-item" data-act="download">${ICONS.download(17)}<span>Stáhnout soubor (s coverem a lyrics)</span></button>` : ""}
    <button type="button" class="action-item" data-act="add-to-pl">${ICONS.plus(18)}<span>Přidat do playlistu</span></button>
    ${activePl && !activePl.smart ? `<button type="button" class="action-item danger" data-act="remove-from-pl">${ICONS.close(17)}<span>Odebrat z playlistu</span></button>` : ""}
    <button type="button" class="action-item" data-act="find-lyrics">${ICONS.search(17)}<span>Najít lyrics</span></button>
    <button type="button" class="action-item" data-act="edit">${ICONS.edit(17)}<span>Upravit písničku</span></button>
    <button type="button" class="action-item danger" data-act="delete">${ICONS.trash(17)}<span>Smazat z databáze</span></button>
  `;
  $("actionSheet").dataset.songId = songId;
  $("actionSheet").classList.add("open");
}

async function downloadSongToDevice(songId) {
  const song = getSongById(songId);
  if (!song || !song.audioFile) { showToast("Skladba nemá audio soubor", true); return; }
  showToast(`Ukládám „${song.title}“ s coverem a lyrics...`);
  try {
    const res = await fetch(`/api/songs/${encodeURIComponent(songId)}/export-to-downloads`, { method: "POST" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Nepodařilo se uložit soubor");
    showToast(`Uloženo do ${data.folder || "Stažené/Pulse"}: ${data.fileName || ""}`);
  } catch (err) {
    showToast(err.message || "Stažení souboru selhalo", true);
  }
}

function closeActionSheet() {
  $("actionSheet").classList.remove("open");
}

// ===================== CRUD: SONGS, IMPORT, DUPLICATES, PLAYLISTS =====================
function normalizeDupText(str, stripNoise = false) {
  let s = String(str || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (stripNoise) {
    s = s
      .replace(/[\(\[][^\)\]]*(official|lyric|audio|video|hd|4k|visualizer|remaster|explicit|clean|feat\.?|ft\.?)[^\)\]]*[\)\]]/gi, " ")
      .replace(/\s+(feat\.?|ft\.?)\s+.*$/i, " ");
  }
  return s.replace(/[^a-z0-9]+/g, " ").trim();
}



function confirmDuplicateModal(matches) {
  return new Promise((resolve) => {
    const modal = $("duplicateModal");
    $("duplicateList").innerHTML = matches.map(({ song, reason }) => `
      <div class="duplicate-item">
        <div class="duplicate-cover">${renderCoverHtml(song, 18)}</div>
        <div style="flex:1;min-width:0;">
          <div class="card-title ellipsis">${escapeHtml(song.title)}</div>
          <div class="card-artist ellipsis">${escapeHtml(song.artist || "Neznámý interpret")}</div>
        </div>
        <span class="duplicate-badge">${escapeHtml(reason)}</span>
      </div>`).join("");
    const done = (ok) => {
      modal.classList.remove("open");
      $("confirmDuplicateBtn").onclick = null;
      $("cancelDuplicateBtn").onclick = null;
      $("closeDuplicateBtn").onclick = null;
      resolve(ok);
    };
    $("confirmDuplicateBtn").onclick = () => done(true);
    $("cancelDuplicateBtn").onclick = () => done(false);
    $("closeDuplicateBtn").onclick = () => done(false);
    modal.classList.add("open");
  });
}

function cleanupStaging() {
  if (state.stagingToken && state.serverAvailable) {
    fetch(`/api/staging/${state.stagingToken}`, { method: "DELETE" }).catch(() => {});
  }
  state.stagingToken = null;
}

function setImportTab(tab) {
  $("importModeTabs").querySelectorAll(".import-tab").forEach((b) => b.classList.toggle("active", b.dataset.importTab === tab));
  $("importPaneSearch").style.display = tab === "yt-search" ? "flex" : "none";
  $("importPaneUrl").style.display = tab === "url" ? "flex" : "none";
}

async function searchYoutubeTracks() {
  if (!state.serverAvailable) { showToast("Lokální server není dostupný.", true); return; }
  const q = $("ytSearchInput").value.trim();
  if (!q) { showToast("Zadej název skladby nebo interpreta.", true); return; }
  const btn = $("ytSearchBtn"), box = $("ytSearchResults"), st = $("importStatus");
  btn.disabled = true; btn.textContent = "Hledám...";
  box.style.display = "none";
  st.style.display = "block"; st.style.color = "var(--text-secondary)";
  st.textContent = `Vyhledávám „${q}“ na YouTube...`;
  try {
    const res = await fetch("/api/yt-search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: q, limit: 8 }) });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || "Vyhledávání selhalo");
    const list = Array.isArray(d.results) ? d.results : [];
    if (!list.length) { st.style.color = "#fde047"; st.textContent = "Žádné výsledky na YouTube."; return; }
    st.style.display = "none";
    box.style.display = "flex";
    box.innerHTML = list.map((it) => `
      <div class="yt-result-row">
        <img class="yt-result-thumb" src="${escapeHtml(it.thumbnail || "")}" alt="" loading="lazy" />
        <div class="yt-result-meta">
          <div class="yt-result-title">${escapeHtml(it.title)}</div>
          <div class="yt-result-sub">${escapeHtml(it.uploader || "YouTube")}${it.duration ? ` • ${formatTime(it.duration)}` : ""}</div>
        </div>
        <div class="yt-result-actions">
          <button type="button" class="btn btn-secondary btn-xs" data-yt-pick="${escapeHtml(it.url)}">Načíst</button>
          <button type="button" class="btn btn-primary btn-xs" data-yt-quick="${escapeHtml(it.url)}">+ Přidat</button>
        </div>
      </div>`).join("");
  } catch (err) {
    st.style.color = "#fca5a5"; st.textContent = `Chyba: ${err.message}`;
  } finally {
    btn.disabled = false; btn.textContent = "Hledat";
  }
}

function setAddModalStep(step) {
  const picker = $("addSourcePicker");
  const backBar = $("addSourceBackBar");
  const importBox = $("urlImportBox");
  const details = $("songDetailsFields");
  const saveBtn = $("saveSongBtn");
  const manualToggle = $("addSourceManualToggleBtn");
  if (step === "picker") {
    if (picker) picker.style.display = "flex";
    if (backBar) backBar.style.display = "none";
    if (importBox) importBox.style.display = "none";
    if (details) details.style.display = "none";
    if (saveBtn) saveBtn.style.display = "none";
  } else if (step === "yt-search" || step === "url") {
    if (picker) picker.style.display = "none";
    if (backBar) backBar.style.display = "flex";
    if (manualToggle) { manualToggle.style.display = "inline-flex"; manualToggle.textContent = "Zobrazit všechna pole"; }
    if (importBox) importBox.style.display = "flex";
    if (details) details.style.display = "none";
    if (saveBtn) saveBtn.style.display = "none";
    setImportTab(step);
    if (step === "url") refreshClipboardUrlPill("pasteClipboardSongBtn", "importUrlInput");
  } else if (step === "file" || step === "details") {
    if (picker) picker.style.display = "none";
    if (backBar) backBar.style.display = "flex";
    if (manualToggle) manualToggle.style.display = "none";
    if (importBox) importBox.style.display = "none";
    if (details) details.style.display = "flex";
    if (saveBtn) saveBtn.style.display = "inline-flex";
  } else {
    if (picker) picker.style.display = "none";
    if (backBar) backBar.style.display = "none";
    if (importBox) importBox.style.display = "none";
    if (details) details.style.display = "flex";
    if (saveBtn) saveBtn.style.display = "inline-flex";
  }
}

function openAddModal() {
  cleanupStaging();
  state.editingId = null;
  state.pendingAudioFile = null;
  state.pendingCoverFile = null;
  state.removeCoverFlag = false;
  state.pendingInstrumentalFile = null;
  state.removeInstrumentalFlag = false;
  $("modalTitle").textContent = "Přidat písničku";
  $("saveSongBtn").textContent = "Uložit písničku";
  $("songForm").reset();
  $("bpmInput").value = "";
  $("importStatus").style.display = "none";
  $("ytSearchResults").style.display = "none"; $("ytSearchResults").innerHTML = "";
  $("audioFileLabel").textContent = "Vybrat audio soubor";
  if ($("instrumentalFileLabel")) $("instrumentalFileLabel").textContent = "Importovat instrumentál (Karaoke)";
  if ($("clearInstrumentalBtn")) $("clearInstrumentalBtn").style.display = "none";
  $("instrumentalPickerRow")?.classList.remove("inst-highlight");
  $("coverFileLabel").textContent = "Vybrat cover obrázek";
  $("coverPreviewBox").innerHTML = ICONS.image(20);
  $("clearCoverBtn").style.display = "none";
  setAddModalStep("picker");
  $("songModal").classList.add("open");
}

function openEditModal(id, focusInstrumental = false) {
  cleanupStaging();
  const song = getSongById(id);
  if (!song) return;
  state.editingId = id;
  state.pendingAudioFile = null;
  state.pendingCoverFile = null;
  state.removeCoverFlag = false;
  state.pendingInstrumentalFile = null;
  state.removeInstrumentalFlag = false;
  $("modalTitle").textContent = "Upravit písničku";
  $("saveSongBtn").textContent = "Uložit změny";
  setAddModalStep("edit");
  $("titleInput").value = song.title || "";
  $("artistInput").value = song.artist || "";
  $("albumInput").value = song.album || "";
  $("lyricsInput").value = song.lyrics || "";
  $("bpmInput").value = Number(song.bpm || 0) > 0 ? String(Number(song.bpm)) : "";
  $("audioFileLabel").textContent = song.audioFile ? "Audio nahrané (klepni pro výměnu)" : "Vybrat audio soubor";
  if ($("instrumentalFileLabel")) $("instrumentalFileLabel").textContent = song.instrumentalFile ? "Instrumentál nahraný (klepni pro výměnu)" : "Importovat instrumentál (Karaoke)";
  if ($("clearInstrumentalBtn")) $("clearInstrumentalBtn").style.display = song.instrumentalFile ? "inline-flex" : "none";
  $("instrumentalPickerRow")?.classList.remove("inst-highlight");
  $("coverFileLabel").textContent = song.coverFile ? "Cover nahraný (klepni pro výměnu)" : "Vybrat cover obrázek";
  $("coverPreviewBox").innerHTML = song.coverFile
    ? `<img src="${escapeHtml(song.coverFile)}?v=${encodeURIComponent(getCoverVersion(song))}" alt="" />`
    : ICONS.image(20);
  $("clearCoverBtn").style.display = song.coverFile ? "inline-flex" : "none";
  $("songModal").classList.add("open");
  if (focusInstrumental) {
    setTimeout(() => {
      const row = $("instrumentalPickerRow");
      if (row) {
        row.scrollIntoView({ behavior: "smooth", block: "center" });
        row.classList.add("inst-highlight");
        setTimeout(() => row.classList.remove("inst-highlight"), 2000);
      }
    }, 80);
  }
}

function closeSongModal() {
  cleanupStaging();
  $("songModal").classList.remove("open");
}

async function importFromUrl(overrideUrl = null, autoSave = false) {
  if (!state.serverAvailable) { showToast("Lokální server není dostupný.", true); return; }
  const explicitUrl = typeof overrideUrl === "string" ? overrideUrl.trim() : "";
  const url = explicitUrl || $("importUrlInput").value.trim();
  if (!/^(https?:\/\/|spotify:|(?:www\.|app\.)?suno\.(?:com|ai)\/)/i.test(url)) { showToast("Zadej platný odkaz (YouTube, Spotify nebo Suno).", true); return; }
  if (explicitUrl) $("importUrlInput").value = url;

  cleanupStaging();
  const btn = $("importUrlBtn"), st = $("importStatus");
  btn.disabled = true; btn.textContent = "Načítám...";
  st.style.display = "block"; st.style.color = "var(--text-secondary)";
  st.textContent = /suno\.(?:com|ai)\//i.test(url) ? "Stahuji skladbu, cover, autora a lyrics ze Suno AI..." : "Stahuji MP3 audio, čtvercový cover, metadata a lyrics...";
  try {
    const res = await fetch("/api/import-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Import se nezdařil");
    state.stagingToken = data.token || null;
    if (data.hasAudio) $("audioFileLabel").textContent = `${data.audioName || "audio.mp3"} (z odkazu)`;
    if (data.hasCover && data.coverPreviewUrl) {
      $("coverPreviewBox").innerHTML = `<img src="${escapeHtml(data.coverPreviewUrl)}" alt="" />`;
      $("coverFileLabel").textContent = "Cover načten z odkazu";
      $("clearCoverBtn").style.display = "inline-flex";
    }
    if (data.title) $("titleInput").value = data.title;
    if (data.artist) $("artistInput").value = data.artist;
    if (data.album) $("albumInput").value = data.album;
    if (data.lyrics) $("lyricsInput").value = data.lyrics;
    if (autoSave && data.hasAudio) {
      await saveSong({ preventDefault() {} });
      return;
    }
    if (!state.editingId && $("songDetailsFields")) {
      $("songDetailsFields").style.display = "flex";
      if ($("saveSongBtn")) $("saveSongBtn").style.display = "inline-flex";
      if ($("addSourceManualToggleBtn")) $("addSourceManualToggleBtn").style.display = "none";
    }

    const dups = findDuplicateSongs(data.title || "", data.artist || "");
    if (data.warning) {
      st.style.color = "#fde047";
      st.textContent = data.warning;
      showToast("Cover, metadata a lyrics načteny — přilož audio soubor");
    } else if (!data.hasAudio) {
      st.style.color = "#fca5a5";
      st.textContent = "Pozor: Audio soubor se nepodařilo stáhnout. Zkus to znovu nebo vyber soubor z mobilu.";
    } else if (dups.length) {
      st.style.color = "#fde047";
      st.textContent = `Možný duplikát: „${dups[0].song.title}“ už v databázi je.`;
    } else {
      st.style.color = "#4ade80";
      st.textContent = "Audio, cover i metadata načteny. Klepni na Uložit písničku.";
    }
  } catch (err) {
    st.style.color = "#fca5a5";
    st.textContent = `Chyba: ${err.message || "Nepodařilo se načíst."}`;
  } finally {
    btn.disabled = false; btn.textContent = "Načíst";
  }
}

async function uploadBinary(url, file) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": file.type || "application/octet-stream", "X-Filename": encodeURIComponent(file.name) },
    body: file,
  });
  if (!res.ok) throw new Error("Chyba nahrávání souboru");
  return res.json();
}

async function saveSong(e) {
  e.preventDefault();
  if (!state.serverAvailable) { showToast("Lokální server není dostupný.", true); return; }
  const title = $("titleInput").value.trim();
  const artist = $("artistInput").value.trim();
  if (!title) { showToast("Zadej název písničky.", true); return; }

  if (!state.editingId && state.settings.checkDuplicates !== false) {
    const dups = findDuplicateSongs(title, artist);
    if (dups.length) {
      const ok = await confirmDuplicateModal(dups);
      if (!ok) return;
    }
  }

  const btn = $("saveSongBtn"), orig = btn.textContent;
  btn.disabled = true; btn.textContent = "Ukládám...";
  try {
    const rawBpm = Number($("bpmInput").value || 0);
    const bpmPayload = Number.isFinite(rawBpm) && rawBpm > 0 ? Math.max(40, Math.min(300, Math.round(rawBpm))) : null;
    const payload = {
      title, artist, album: $("albumInput").value.trim(), lyrics: $("lyricsInput").value,
      bpm: bpmPayload,
      bpmVerified: bpmPayload !== null,
      bpmSource: bpmPayload !== null ? "manual" : null,
      bpmUpdatedAt: Date.now(),
      stagingToken: !state.editingId ? state.stagingToken : null,
      useStagedAudio: !state.pendingAudioFile,
      useStagedCover: !state.pendingCoverFile && !state.removeCoverFlag,
    };
    const res = await fetch(state.editingId ? `/api/songs/${state.editingId}` : "/api/songs", {
      method: state.editingId ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error("Nepodařilo se uložit písničku");
    let saved = await res.json();

    const hadNewInst = Boolean(state.pendingInstrumentalFile);
    const removedInst = Boolean(state.removeInstrumentalFlag && state.editingId && !state.pendingInstrumentalFile);
    if (state.pendingAudioFile) saved = await uploadBinary(`/api/songs/${saved.id}/audio`, state.pendingAudioFile);
    if (state.pendingInstrumentalFile) saved = await uploadBinary(`/api/songs/${saved.id}/instrumental`, state.pendingInstrumentalFile);
    else if (removedInst) {
      const delI = await fetch(`/api/songs/${saved.id}/instrumental`, { method: "DELETE" });
      if (delI.ok) saved = await delI.json();
    }
    if (state.pendingCoverFile) saved = await uploadBinary(`/api/songs/${saved.id}/cover`, state.pendingCoverFile);
    else if (state.removeCoverFlag && state.editingId) {
      const delC = await fetch(`/api/songs/${saved.id}/cover`, { method: "DELETE" });
      if (delC.ok) saved = await delC.json();
    }

    saved._ts = Date.now();
    const idx = state.songs.findIndex((s) => s.id === saved.id);
    if (idx >= 0) state.songs[idx] = saved;
    else state.songs.unshift(saved);
    rebuildSongIndex();
    if (USE_NATIVE_AUDIO) { try { window.AndroidApp.nativeReloadLibrary(); } catch {} }
    if (state.playingId === saved.id && state.instrumentalMode) {
      if (removedInst || !saved.instrumentalFile) toggleInstrumentalMode(false);
      else if (hadNewInst) toggleInstrumentalMode(true);
    }

    state.stagingToken = null;
    closeSongModal();
    renderAllSongLists();
    renderPlayer();
    renderNowPlaying();
    showToast(state.editingId ? "Písnička aktualizována" : "Písnička uložena");
  } catch (err) {
    showToast(err.message || "Chyba při ukládání", true);
  } finally {
    btn.disabled = false; btn.textContent = orig;
  }
}

async function deleteSongById(id) {
  try {
    const res = await fetch(`/api/songs/${id}`, { method: "DELETE" });
    if (!res.ok) throw new Error();
    state.songs = state.songs.filter((s) => s.id !== id);
    rebuildSongIndex();
    state.playlists.forEach((p) => { if (Array.isArray(p.songIds)) p.songIds = p.songIds.filter((x) => x !== id); });
    if (state.shuffleHistory.length) {
      let removedBeforeOrAt = 0;
      state.shuffleHistory = state.shuffleHistory.filter((x, i) => {
        if (x === id) { if (i <= state.shuffleCursor) removedBeforeOrAt++; return false; }
        return true;
      });
      state.shuffleCursor = Math.min(state.shuffleHistory.length - 1, state.shuffleCursor - removedBeforeOrAt);
    }
    for (const k of Object.keys(state.shuffleBags)) {
      if (Array.isArray(state.shuffleBags[k])) state.shuffleBags[k] = state.shuffleBags[k].filter((x) => x !== id);
    }
    persistShuffleState(true);
    if (USE_NATIVE_AUDIO) {
      try { window.AndroidApp.nativeOnSongDeleted(id); } catch {}
      if (state.playingId === id) {
        state.playingId = null;
        closeNowPlaying();
      }
    } else if (state.playingId === id) {
      audioEl.pause();
      audioEl.removeAttribute("src");
      state.playingId = null;
      notifyAndroidPlayback(false);
      closeNowPlaying();
    }
    closeConfirmSheet();
    renderAllSongLists();
    renderPlayer();
    showToast("Písnička smazána");
  } catch {
    showToast("Smazání se nezdařilo.", true);
  }
}

function openDeleteModal(id) {
  const song = getSongById(id);
  if (!song) return;
  if (!state.settings.confirmDelete) { deleteSongById(id); return; }
  openConfirmSheet({
    title: "Smazat písničku?",
    descHtml: `Opravdu smazat <strong style="color:var(--text-primary);">${escapeHtml(song.title)}</strong> včetně audia a coveru z úložiště?`,
    confirmLabel: "Smazat",
    onConfirm: () => deleteSongById(id),
  });
}

async function findLyricsForSong(songId) {
  const song = getSongById(songId);
  if (!song) return;
  if (!state.serverAvailable) { showToast("Vyžaduje připojení k internetu.", true); return; }
  showToast("Hledám lyrics...");
  try {
    const res = await fetch("/api/find-lyrics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: song.title, artist: song.artist || "", album: song.album || "", duration: state.playingId === song.id && getAudioDuration() > 0 ? Math.round(getAudioDuration()) : 0 }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Lyrics nebyly nalezeny.");
    const saveRes = await fetch(`/api/songs/${song.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lyrics: data.lyrics }),
    });
    if (!saveRes.ok) throw new Error("Nepodařilo se uložit lyrics.");
    const updated = await saveRes.json();
    updated._ts = Date.now();
    const idx = state.songs.findIndex((s) => s.id === updated.id);
    if (idx >= 0) state.songs[idx] = updated;
    rebuildSongIndex();
    state.renderedLyricsKey = "";
    renderAllSongLists();
    renderLyricsView(updated, true);
    if (state.fsLyricsOpen) renderFsLyrics(true);
    showToast(data.synced ? `Nalezeny LRC lyrics (${data.source})` : `Nalezeny lyrics (${data.source})`);
  } catch (err) {
    showToast(err.message || "Lyrics nenalezeny", true);
  }
}

// Playlists CRUD
