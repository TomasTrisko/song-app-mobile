function hasActiveAdvFilters() {
  const f = state.advFilters;
  if (!f) return false;
  return Boolean(f.hasLyrics || f.noLyrics || f.instrumental || f.customTranslation || f.noCover || (f.bpmMin && f.bpmMin > 0) || (f.bpmMax && f.bpmMax > 0));
}

function countActiveAdvFilters() {
  const f = state.advFilters;
  if (!f) return 0;
  let n = 0;
  if (f.hasLyrics) n++;
  if (f.noLyrics) n++;
  if (f.instrumental) n++;
  if (f.customTranslation) n++;
  if (f.noCover) n++;
  if ((f.bpmMin && f.bpmMin > 0) || (f.bpmMax && f.bpmMax > 0)) n++;
  return n;
}

function getAdvFilterSignature() {
  const f = state.advFilters;
  if (!f || !hasActiveAdvFilters()) return "";
  return [
    f.hasLyrics ? "L" : "",
    f.noLyrics ? "NL" : "",
    f.instrumental ? "I" : "",
    f.customTranslation ? "CT" : "",
    f.noCover ? "NC" : "",
    f.bpmMin ? `>=${f.bpmMin}` : "",
    f.bpmMax ? `<=${f.bpmMax}` : "",
  ].filter(Boolean).join(",");
}

function getAdvFilterLabel() {
  const f = state.advFilters;
  if (!f || !hasActiveAdvFilters()) return "";
  const parts = [];
  if (f.hasLyrics) parts.push("S lyrics");
  if (f.noLyrics) parts.push("Bez lyrics");
  if (f.instrumental) parts.push("S instrumentálem");
  if (f.customTranslation) parts.push("S vlastním překladem");
  if (f.noCover) parts.push("Bez obalu");
  if (f.bpmMin && f.bpmMax) parts.push(`${f.bpmMin}–${f.bpmMax} BPM`);
  else if (f.bpmMin) parts.push(`≥${f.bpmMin} BPM`);
  else if (f.bpmMax) parts.push(`≤${f.bpmMax} BPM`);
  return parts.join(", ");
}

function matchesAdvFilters(s) {
  const f = state.advFilters;
  if (!f || !hasActiveAdvFilters()) return true;
  if (f.hasLyrics && !s.lyrics?.trim()) return false;
  if (f.noLyrics && s.lyrics?.trim()) return false;
  if (f.instrumental && !s.instrumentalFile) return false;
  if (f.customTranslation) {
    const hasCustom = Array.isArray(s.lyricVersions) && s.lyricVersions.some((v) => v && !v.deleted);
    if (!hasCustom) return false;
  }
  if (f.noCover && s.coverFile) return false;
  const minB = Number(f.bpmMin || 0);
  const maxB = Number(f.bpmMax || 0);
  if (minB > 0 || maxB > 0) {
    const b = getValidBpm(s);
    if (!b) return false;
    if (minB > 0 && b < minB) return false;
    if (maxB > 0 && b > maxB) return false;
  }
  return true;
}

function renderMobileArtistDirectory(container) {
  const normA = (v) => String(v || "").trim().normalize("NFC").toLowerCase();
  const groups = new Map();
  for (const s of state.songs) {
    const name = String(s.artist || "").trim().normalize("NFC");
    const key = normA(name);
    if (!groups.has(key)) groups.set(key, { name, songs: [], plays: 0 });
    const g = groups.get(key);
    g.songs.push(s);
    g.plays += getSongStat(s.id).playCount;
  }
  const artists = [...groups.values()]
    .map((g) => {
      const song = typeof PulseHome !== "undefined" ? (PulseHome.bestArtistSong(g.songs) || g.songs[0]) : g.songs[0];
      return { name: g.name, songs: g.songs, song, count: g.songs.length, plays: g.plays };
    })
    .sort((a, b) => {
      if (!a.name || !b.name) return Number(!a.name) - Number(!b.name);
      return a.name.localeCompare(b.name, "cs", { numeric: true, sensitivity: "base" });
    });
  container.className = "songs-grid artist-directory";
  container.innerHTML = artists.length
    ? artists.map((a) => {
        const label = a.name || "Neznámý interpret";
        const cntText = a.count + (a.count === 1 ? " skladba" : a.count < 5 ? " skladby" : " skladeb");
        const avatar = typeof PulseHome !== "undefined" ? PulseHome.artistAvatarHtml(label, a.songs, 28) : renderCoverHtml(a.song, 28);
        return `<button type="button" class="artist-tile" data-artist-song="${escapeHtml(a.song.id)}">
          <div class="artist-portrait-wrap"><span class="artist-portrait">${avatar}</span></div>
          <span class="card-title ellipsis">${escapeHtml(label)}</span>
          <span class="card-artist ellipsis">${cntText} · ${a.plays}×</span>
        </button>`;
      }).join("")
    : `<div class="empty-state">Zatím tu nejsou žádní interpreti.</div>`;
}

function renderLibrary() {
  $("libraryCountLabel").textContent = `${state.songs.length} písniček`;
  $("offlineCountLabel").textContent = String(state.songs.length);
  const container = $("librarySongs");
  if (state.songs.length === 0) {
    container.className = "";
    container.innerHTML = `<div class="empty-state">Zatím tu nejsou žádné písničky.<br/>Klepni nahoře na <strong>Přidat</strong>.</div>`;
    return;
  }
  if (state.libraryMode === "artists") {
    renderMobileArtistDirectory(container);
    return;
  }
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
  if (hasActiveAdvFilters()) list = list.filter(matchesAdvFilters);
  if (list.length === 0) {
    container.className = "";
    container.innerHTML = hasActiveAdvFilters()
      ? `<div class="empty-state">Zadaným filtrům neodpovídá žádná skladba.</div>`
      : state.libraryMode === "instrumental"
        ? `<div class="empty-state">Zatím nemáš žádnou skladbu s nahraným instrumentálem.</div>`
        : `<div class="empty-state">Zatím nemáš žádné přehrání pro tento filtr.<br/>Pusť si pár skladeb a objeví se zde!</div>`;
    return;
  }
  if (state.libraryMode === "all") list = Discovery.order(list);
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
