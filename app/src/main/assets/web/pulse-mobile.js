(() => {
  const {panel,node,button,dialog,bar}=PulseHome;
  const historyKey='pulse.sync.log';
  let history=[], lastAttempt=0, working=false;
  try { history=JSON.parse(localStorage.getItem(historyKey))||[]; } catch {}
  window.pulseLogSync=st=>{
    history.unshift(new Date().toLocaleString('cs')+' · '+(st.error||st.summary||st.state)+' · chyb '+(st.failed||0));
    history=history.slice(0,20);
    try { localStorage.setItem(historyKey,JSON.stringify(history)); } catch {}
  };
  window.pulseBluetooth=()=>{
    if(!audioEl.paused)return;
    const id=localStorage.getItem('pulse.bluetooth');
    const song=getPlaylistSongs(id).find(s=>s.audioFile);
    if(id&&song)togglePlaySong(song.id,id);
  };
  window.pulseCar=id=>{
    if(getSongById(id)?.audioFile&&(state.playingId!==id||audioEl.paused))togglePlaySong(id,null);
  };
  button(bar,'Mobil',async()=>{
    const root=panel('Pulse · Android');
    node(root,'h3','Playlist po připojení Bluetooth');
    const select=node(root,'select','');
    select.add(new Option('Vypnuto',''));
    for(const p of state.playlists)select.add(new Option(p.name,p.id));
    select.value=localStorage.getItem('pulse.bluetooth')||'';
    select.onchange=()=>localStorage.setItem('pulse.bluetooth',select.value);
    node(root,'p','Při otevřeném Pulse a pozastaveném přehrávání. Platí pro všechna připojení A2DP.');
    const pause=node(root,'label','Při odpojení sluchátek pozastavit ');
    const box=node(pause,'input','');box.type='checkbox';box.checked=state.settings.pauseOnDisconnect!==false;
    box.onchange=()=>{state.settings.pauseOnDisconnect=box.checked;saveSettings(true);window.AndroidApp?.setPauseOnDisconnect?.(box.checked);};
    node(root,'h3','Playlist offline');
    const link=node(root,'input','');link.type='url';link.placeholder='Odkaz na playlist';
    link.value=localStorage.getItem('pulse.playlist.url')||'';
    button(root,'Stáhnout playlist',()=>{
      if(!/^https:\/\//i.test(link.value))return showToast('Vlož HTTPS odkaz na playlist.',true);
      localStorage.setItem('pulse.playlist.url',link.value);
      dialog.close();openPlaylistImportSheet();
      $('plImportUrlInput').value=link.value;$('plImportNameInput').value='';
      $('playlistImportForm').requestSubmit();
    });
    node(root,'h3','Úložiště');
    const storage=node(root,'p','Načítám…');
    button(root,'Vyčistit nepoužívané soubory',async()=>{await runStorageCleanup();storage.textContent=$('storageDetailDesc').textContent;});
    node(root,'h3','Synchronizace');
    const label=node(root,'label','Sloučit při nabíjení na Wi-Fi s uloženým PC ');
    const check=node(label,'input','');check.type='checkbox';
    check.checked=!!state.settings.syncPcUrl&&localStorage.getItem('pulse.auto.host')===state.settings.syncPcUrl;
    check.onchange=()=>{
      if(check.checked&&(!state.settings.syncPcUrl||!state.settings.syncPin)){check.checked=false;showToast('Nejprve připoj PC pomocí PIN.',true);return;}
      localStorage.setItem('pulse.auto.host',check.checked?state.settings.syncPcUrl:'');
    };
    node(root,'p','Používej jen v důvěryhodné síti. Pulse musí běžet a PIN musí být platný. Kontrola každou minutu, sloučení nejvýše jednou za 6 hodin.');
    button(root,'Najít PC',()=>{dialog.close();openSyncSheet();discoverPcOnLan();});
    for(const line of history)node(root,'p',line);
    node(root,'h3','Zálohy před synchronizací');
    button(root,'Zobrazit zálohy',async e=>{
      e.currentTarget.disabled=true;
      try{
        const list=await (await fetch('/api/snapshots')).json();
        if(!list.length)node(root,'p','Zatím žádná záloha.');
        for(const id of list)button(root,new Date(+id).toLocaleString('cs'),()=>{
          const confirm=panel('Obnovit knihovnu?');
          node(confirm,'p','Nahradí seznam skladeb, playlisty a statistiky. Zvukové soubory se nezmění. Před obnovou vznikne další záloha.');
          button(confirm,'Potvrdit obnovu',async()=>{
            if(!audioEl.paused||localStorage.getItem('pulse.pending.stats.v2'))return node(confirm,'p','Nejprve pozastav přehrávání a počkej na uložení statistik.');
            try{
              const response=await fetch('/api/snapshots/'+id,{method:'POST',headers:{'X-Pulse-Recover':'metadata'}});
              if(!response.ok)throw Error();
              location.reload();
            }catch{node(confirm,'p','Obnova se nezdařila. Zkontroluj probíhající úlohy.');}
          });
        });
      }catch{node(root,'p','Seznam záloh není dostupný.');}
    });
    await refreshStorageInfo();
    storage.textContent=$('storageDetailDesc').textContent;
  });
  async function auto(){
    const {syncPcUrl:url,syncPin:pin}=state.settings;
    if(working||!url||!pin||syncPollTimer||document.hidden||!state.serverAvailable||
      localStorage.getItem('pulse.auto.host')!==url||!window.AndroidApp?.wifiCharging?.()||
      Date.now()-lastAttempt<300000||Date.now()-Number(localStorage.getItem('pulse.last.auto'))<21600000)return;
    working=true;lastAttempt=Date.now();
    try{
      const opt={method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url,pin,mode:'merge'})};
      const check=await fetch('/api/sync/preview',opt);
      if(!check.ok||!window.AndroidApp.wifiCharging()||localStorage.getItem('pulse.auto.host')!==url)return;
      const r=await fetch('/api/sync/start',opt);
      if(!r.ok)throw Error();
      localStorage.setItem('pulse.last.auto',Date.now());
      pollSyncStatus(false);
    }catch{showToast('Automatické sloučení není dostupné.',true);}
    finally{working=false;}
  }
  setInterval(auto,60000);
})();