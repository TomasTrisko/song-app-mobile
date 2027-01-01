(() => {
  const { panel, node, button, dialog, bar } = PulseHome;
  const historyKey = 'pulse.sync.log';
  let history = [], lastAttempt = 0, working = false;
  try { history = JSON.parse(localStorage.getItem(historyKey)) || []; } catch {}

  window.pulseLogSync = (st) => {
    history.unshift(new Date().toLocaleString('cs') + ' · ' + (st.error || st.summary || st.state) + ' · chyb ' + (st.failed || 0));
    history = history.slice(0, 20);
    try { localStorage.setItem(historyKey, JSON.stringify(history)); } catch {}
  };
  window.pulseBluetooth = () => {
    if (!audioEl.paused) return;
    const id = localStorage.getItem('pulse.bluetooth');
    const song = getPlaylistSongs(id).find((s) => s.audioFile);
    if (id && song) togglePlaySong(song.id, id);
  };
  window.pulseCar = (id) => {
    if (getSongById(id)?.audioFile && (state.playingId !== id || audioEl.paused)) togglePlaySong(id, null);
  };

  function makeSwitchRow(parent, title, desc, checked, onChange) {
    const row = node(parent, 'div', '', 'pulse-switch-row');
    const text = node(row, 'div', '', 'pulse-switch-row-text');
    node(text, 'strong', title);
    if (desc) node(text, 'small', desc, 'pulse-muted-note');
    const sw = node(row, 'label', '', 'pulse-switch');
    const inp = node(sw, 'input', '');
    inp.type = 'checkbox';
    inp.checked = Boolean(checked);
    inp.onchange = () => onChange(inp.checked, inp);
    node(sw, 'span', '');
    return inp;
  }

  async function openMobilePanel() {
    const root = panel('Pulse · Android');

    // Bluetooth
    const btCard = node(root, 'div', '', 'pulse-card');
    node(btCard, 'h3', 'Playlist po připojení Bluetooth');
    const select = node(btCard, 'select', '', 'pulse-select');
    select.add(new Option('Vypnuto', ''));
    for (const p of state.playlists) select.add(new Option(p.name, p.id));
    select.value = localStorage.getItem('pulse.bluetooth') || '';
    select.onchange = () => localStorage.setItem('pulse.bluetooth', select.value);
    node(btCard, 'p', 'Při otevřeném Pulse a pozastaveném přehrávání. Platí pro všechna připojení A2DP.', 'pulse-muted-note');
    makeSwitchRow(
      btCard,
      'Při odpojení sluchátek pozastavit',
      '',
      state.settings.pauseOnDisconnect !== false,
      (val) => {
        state.settings.pauseOnDisconnect = val;
        saveSettings(true);
        window.AndroidApp?.setPauseOnDisconnect?.(val);
      }
    );

    // Offline playlist
    const plCard = node(root, 'div', '', 'pulse-card');
    node(plCard, 'h3', 'Playlist offline');
    const link = node(plCard, 'input', '', 'pulse-input');
    link.type = 'url';
    link.placeholder = 'HTTPS odkaz na playlist';
    link.value = localStorage.getItem('pulse.playlist.url') || '';
    const plActs = node(plCard, 'div', '', 'pulse-actions-bar');
    const dlBtn = button(plActs, 'Stáhnout playlist', () => {
      if (!/^https:\/\//i.test(link.value)) return showToast('Vlož HTTPS odkaz na playlist.', true);
      localStorage.setItem('pulse.playlist.url', link.value);
      dialog.close();
      openPlaylistImportSheet();
      $('plImportUrlInput').value = link.value;
      $('plImportNameInput').value = '';
      $('playlistImportForm').requestSubmit();
    }, 'download');
    dlBtn.className = 'btn btn-primary btn-sm';

    // Storage
    const stCard = node(root, 'div', '', 'pulse-card');
    node(stCard, 'h3', 'Úložiště');
    const storage = node(stCard, 'p', 'Načítám…', 'pulse-muted-note');
    const stActs = node(stCard, 'div', '', 'pulse-actions-bar');
    button(stActs, 'Vyčistit nepoužívané soubory', async () => {
      await runStorageCleanup();
      storage.textContent = $('storageDetailDesc').textContent;
    }, 'trash');

    // Sync
    const syncCard = node(root, 'div', '', 'pulse-card');
    node(syncCard, 'h3', 'Synchronizace');
    makeSwitchRow(
      syncCard,
      'Sloučit při nabíjení na Wi-Fi s uloženým PC',
      'Používej jen v důvěryhodné síti. Pulse musí běžet a PIN musí být platný (max. jednou za 6 h).',
      !!state.settings.syncPcUrl && localStorage.getItem('pulse.auto.host') === state.settings.syncPcUrl,
      (val, inp) => {
        if (val && (!state.settings.syncPcUrl || !state.settings.syncPin)) {
          inp.checked = false;
          showToast('Nejprve připoj PC pomocí PIN.', true);
          return;
        }
        localStorage.setItem('pulse.auto.host', val ? state.settings.syncPcUrl : '');
      }
    );
    const syncActs = node(syncCard, 'div', '', 'pulse-actions-bar');
    button(syncActs, 'Najít PC', () => { dialog.close(); openSyncSheet(); discoverPcOnLan(); }, 'pc');

    if (history.length) {
      const logBox = node(syncCard, 'div', '', 'pulse-log-list');
      for (const line of history) node(logBox, 'div', line, 'pulse-log-item');
    }

    // Snapshots / Backups
    const bakCard = node(root, 'div', '', 'pulse-card');
    node(bakCard, 'h3', 'Zálohy před synchronizací');
    const bakActs = node(bakCard, 'div', '', 'pulse-actions-bar');
    const bakList = node(bakCard, 'div', '', 'pulse-actions-bar');
    button(bakActs, 'Zobrazit zálohy', async (e) => {
      e.currentTarget.disabled = true;
      try {
        const list = await (await fetch('/api/snapshots')).json();
        if (!list.length) {
          node(bakList, 'div', 'Zatím žádná záloha.', 'pulse-empty-note');
          return;
        }
        for (const id of list) {
          button(bakList, new Date(+id).toLocaleString('cs'), () => {
            const confirmBox = panel('Obnovit knihovnu?');
            node(confirmBox, 'p', 'Nahradí seznam skladeb, playlisty a statistiky. Zvukové soubory se nezmění. Před obnovou vznikne další záloha.', 'pulse-muted-note');
            const cActs = node(confirmBox, 'div', '', 'pulse-actions-bar');
            const ok = button(cActs, 'Potvrdit obnovu', async () => {
              if (!audioEl.paused || localStorage.getItem('pulse.pending.stats.v2')) {
                return node(confirmBox, 'p', 'Nejprve pozastav přehrávání a počkej na uložení statistik.');
              }
              try {
                const response = await fetch('/api/snapshots/' + id, { method: 'POST', headers: { 'X-Pulse-Recover': 'metadata' } });
                if (!response.ok) throw Error();
                location.reload();
              } catch {
                node(confirmBox, 'p', 'Obnova se nezdařila. Zkontroluj probíhající úlohy.');
              }
            });
            ok.className = 'btn btn-primary btn-sm';
          });
        }
      } catch {
        node(bakList, 'div', 'Seznam záloh není dostupný.', 'pulse-empty-note');
      }
    });

    await refreshStorageInfo();
    storage.textContent = $('storageDetailDesc').textContent;
  }
  window.pulseOpenMobilePanel = openMobilePanel;
  button(bar, 'Mobil', openMobilePanel, 'phone');

  async function auto() {
    const { syncPcUrl: url, syncPin: pin } = state.settings;
    if (
      working || !url || !pin || syncPollTimer || document.hidden || !state.serverAvailable ||
      localStorage.getItem('pulse.auto.host') !== url || !window.AndroidApp?.wifiCharging?.() ||
      Date.now() - lastAttempt < 300000 || Date.now() - Number(localStorage.getItem('pulse.last.auto')) < 21600000
    ) return;
    working = true;
    lastAttempt = Date.now();
    try {
      const opt = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url, pin, mode: 'merge' }) };
      const check = await fetch('/api/sync/preview', opt);
      if (!check.ok || !window.AndroidApp.wifiCharging() || localStorage.getItem('pulse.auto.host') !== url) return;
      const r = await fetch('/api/sync/start', opt);
      if (!r.ok) throw Error();
      localStorage.setItem('pulse.last.auto', Date.now());
      pollSyncStatus(false);
    } catch {
      showToast('Automatické sloučení není dostupné.', true);
    } finally {
      working = false;
    }
  }
  setInterval(auto, 60000);
})();
