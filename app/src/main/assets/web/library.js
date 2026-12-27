function renderLibrary() {
  let list = sortSongsList(state.songs);
  if (state.libraryMode === "top") {
    list = [...state.songs]
      .filter((s) => { const st = getSongStat(s.id); return st.totalSeconds > 0 || st.playCount > 0; })
      .sort((a, b) => {
        const sa = getSongStat(a.id), sb = getSongStat(b.id);
        return (sb.totalSeconds - sa.totalSeconds) || (sb.playCount - sa.playCount);
      });
  } else if (state.libraryMode === "recent") {
    list = [...state.songs]
      .filter((s) => getSongStat(s.id).lastPlayedAt > 0)
      .sort((a, b) => getSongStat(b.id).lastPlayedAt - getSongStat(a.id).lastPlayedAt);
  } else if (state.libraryMode === "instrumental") {
    list = list.filter((s) => Boolean(s.instrumentalFile));
  }
  $("libraryCountLabel").textContent = `${state.songs.length} písniček`;
  $("offlineCountLabel").textContent = String(state.songs.length);
  const container = $("librarySongs");
  if (state.songs.length === 0) {
    container.className = "";
    container.innerHTML = `<div class="empty-state">Zatím tu nejsou žádné písničky.<br/>Klepni nahoře na <strong>Přidat</strong>.</div>`;
    return;
  }
  if (list.length === 0) {
    container.className = "";
    container.innerHTML = state.libraryMode === "instrumental"
      ? `<div class="empty-state">Zatím nemáš žádnou skladbu s nahraným instrumentálem.</div>`
      : `<div class="empty-state">Zatím nemáš žádné přehrání pro tento filtr.<br/>Pusť si pár skladeb a objeví se zde!</div>`;
    return;
  }
  if(state.libraryMode==="all")list=Discovery.order(list);
  const viewMode = state.settings.viewMode || "grid";
  const useList = !showCovers() || viewMode === "list" || state.libraryMode !== "all";
  container.className = useList ? "songs-list" : "songs-grid";
  container.innerHTML = useList ? list.map((s) => songRowHtml(s)).join("") : list.map(songCardHtml).join("");
  $("viewToggleIcon").innerHTML = useList
    ? `<rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect>`
    : `<line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line>`;
}

function renderPlaylists() {
  $("playlistsCountLabel").textContent = `${state.playlists.length} playlistů`;
  const listEl = $("playlistsList");
  if (state.playlists.length === 0) {
    listEl.innerHTML = `<div class="empty-state">Zatím nemáš žádný playlist.<br/>Vytvoř nový nebo stáhni celý playlist z YouTube Music.</div>`;
  } else {
    listEl.innerHTML = Discovery.order(state.playlists,true).map((pl) => {
      const songs = getPlaylistSongs(pl.id);
      const firstCover = songs.find((s) => s.coverFile);
      const isSmart = Boolean(pl.smart && pl.rules);
      return `
        <div class="playlist-card" data-open-pl="${escapeHtml(pl.id)}">
          <div class="playlist-thumb" style="background:${gradientFor(pl.id)};color:rgba(255,255,255,0.85);">
            ${firstCover && showCovers() ? `<img class="cover-img" src="${escapeHtml(firstCover.coverFile)}?v=${encodeURIComponent(getCoverVersion(firstCover))}" alt="" decoding="async" />` : (isSmart ? ICONS.sparkle(22) : ICONS.music(22))}
          </div>
          <div class="playlist-meta">
            <div class="playlist-name ellipsis">${Discovery.icon(pl.id,true)}${escapeHtml(pl.name)}${isSmart ? `<span class="smart-pl-badge">SMART</span>` : ""}</div>
            <div class="playlist-count">${songs.length} písniček</div>
          </div>
          <button type="button" class="icon-pill icon-pill-sm" data-play-pl="${escapeHtml(pl.id)}" title="Přehrát">${ICONS.play(15)}</button>
        </div>`;
    }).join("");
  }

  if (state.activePlaylistId) {
    const pl = state.playlists.find((p) => p.id === state.activePlaylistId);
    if (!pl) { closePlaylistDetail(); return; }
    const isSmart = Boolean(pl.smart && pl.rules);
    const songs = getPlaylistSongs(pl.id);
    $("plDetailName").textContent = pl.name;
    $("plDetailCount").textContent = isSmart ? `${songs.length} písniček • Chytrý playlist` : `${songs.length} písniček`;
    $("playlistSongsList").className = "songs-list";
    $("playlistSongsList").innerHTML = songs.length
      ? songs.map((s) => songRowHtml(s, { reorder: !isSmart })).join("")
      : `<div class="empty-state">${isSmart ? "Pravidlům chytrého playlistu zatím neodpovídá žádná skladba." : "Tento playlist je zatím prázdný.<br/>Přidej písničky přes tlačítko možností v knihovně."}</div>`;
  }
}

function openPlaylistDetail(plId) {
  state.activePlaylistId = plId;
  $("playlistsHome").style.display = "none";
  $("playlistDetail").style.display = "flex";
  renderPlaylists();
  saveUiSession();
}

function closePlaylistDetail() {
  state.activePlaylistId = null;
  $("playlistDetail").style.display = "none";
  $("playlistsHome").style.display = "flex";
  saveUiSession();
}

function renderSearch() {
  const q = state.search.trim().toLowerCase();
  const f = state.searchFilter;
  $("clearSearchBtn").style.display = q ? "inline-flex" : "none";
  let list = state.songs.filter((s) => {
    if (f === "lyrics" && !(s.lyrics && s.lyrics.trim())) return false;
    if (f === "instrumental" && !s.instrumentalFile) return false;
    if (!q) return true;
    return (songSearchMap.get(s.id) || "").includes(q);
  });
  list = sortSongsList(list);
  const el = $("searchResults");
  el.className = "songs-list";
  el.innerHTML = list.length
    ? list.map((s) => songRowHtml(s)).join("")
    : `<div class="empty-state">Nic neodpovídá hledání.</div>`;
}

function renderAllSongLists() {
  renderLibrary();
  renderPlaylists();
  if (state.searchOpen) renderSearch();
}

// Fast O(visible) in-place update on play/pause/skip without destroying DOM or reloading cover images
function syncSongListPlayingStates() {
  const curId = state.playingId;
  const isPlaying = Boolean(curId && !isAudioPaused());
  ["librarySongs", "playlistSongsList", "searchResults"].forEach((cid) => {
    const box = $(cid);
    if (!box) return;
    box.querySelectorAll(".song-card.playing, .song-row.playing").forEach((el) => {
      if (el.dataset.songId !== curId) {
        el.classList.remove("playing");
        const fab = el.querySelector(".card-play-fab");
        if (fab) fab.innerHTML = ICONS.play(16);
        const dot = el.querySelector(".row-playing-dot");
        if (dot) dot.style.display = "none";
      }
    });
    if (!curId) return;
    const activeEl = box.querySelector(`[data-song-id="${CSS.escape(curId)}"]`);
    if (activeEl) {
      activeEl.classList.add("playing");
      const fab = activeEl.querySelector(".card-play-fab");
      if (fab) fab.innerHTML = isPlaying ? ICONS.pause(16) : ICONS.play(16);
      const dot = activeEl.querySelector(".row-playing-dot");
      if (dot) dot.style.display = isPlaying ? "inline-flex" : "none";
    }
  });
}

// ===================== LYRICS PARSING =====================
