const OFFLINE_CACHE = "song-app-offline-v2";
if (typeof caches !== "undefined" && caches.delete) {
  caches.delete("song-app-offline-v1").catch(() => {});
}

function getValidBpm(song) {
  const raw = song?.bpm;
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Math.round(Number(raw));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function formatBpmText(song) {
  const b = getValidBpm(song);
  return b ? `${b} BPM` : "— BPM";
}
const DEFAULT_SETTINGS = {
  lightweightMode: false,
  autoBackgroundLw: true,
  lwKeepCovers: false,
  lwStaticColors: false,
  lwVisualizer: "off",
  lwTextOnlyFs: false,
  lwKeepAnimations: false,
  lwKeepFsBlur: false,
  lwCompactList: false,
  lwLyricInterval: 250,
  lwAutoOnLag: "throttle",
  amoledBlack: false,
  uiDensity: "comfortable",
  showPlayTimeBadges: true,
  showBpmBadges: false,
  themeMode: "color-dynamic-dark",
  dynamicColor: true,
  visualizerMode: "background",
  visualizerStyle: "waves",
  visualizerFps: 30,
  customGradientMode: "auto",
  customGradient: null,
  songGradients: {},
  autoScrollLyrics: true,
  showLyricTimestamps: true,
  keepScreenAwake: true,
  loudnessNormalize: false,
  eqPreset: "flat",
  smoothFadePause: false,
  autoPlayNext: true,
  mediaSession: true,
  pauseOnDisconnect: true,
  hapticFeedback: true,
  clipboardUrlPrompt: false,
  defaultVolume: 40,
  rememberVolume: false,
  rememberAudioFx: true,
  rememberPlaybackModes: true,
  defaultTranslationMode: "both",
  lastVolume: 40,
  lastPitch: 0,
  lastReverb: 0,
  playerStyle: "classic",
  fsStyle: "lyrics",
  fsDefaultStyle: "lyrics",
  fsUpNextEnabled: true,
  fsUpNextLeadSec: 18,
  lastShuffle: false,
  lastRepeat: "off",
  rememberPlaybackState: true,
  lyricsFontSize: "md",
  skipSeconds: 5,
  checkDuplicates: true,
  confirmDelete: true,
  sortBy: "newest",
  viewMode: "grid",
  lastSongId: null,
  lastSongTime: 0,
  githubRepo: "",
  githubToken: "",
  syncPcUrl: "",
  syncPin: "",
  lyricCardPrefs: {
    style: "dynamic",
    ratio: "square",
    layout: "classic",
    font: "sans",
    align: "left",
    fontScale: "auto",
    bgTone: "balanced",
    grain: false,
    showCover: true,
    coverShape: "rounded",
    showQuotes: false,
    showWatermark: true,
    watermarkText: "PULSE",
    showMeta: false,
    langMode: "auto",
    translateTitle: true,
    focusLineMode: false,
  },
};

const GRADIENTS = [
  "linear-gradient(135deg, #4c1d95, #1e1b4b)",
  "linear-gradient(135deg, #1e3a8a, #172554)",
  "linear-gradient(135deg, #701a75, #3b0764)",
  "linear-gradient(135deg, #0f766e, #134e4a)",
  "linear-gradient(135deg, #9f1239, #4c0519)",
  "linear-gradient(135deg, #3730a3, #0f172a)",
  "linear-gradient(135deg, #1d4ed8, #312e81)",
  "linear-gradient(135deg, #6d28d9, #0f172a)",
];

const SELECT_OPTIONS = {
  sortBy: [
    { value: "newest", label: "Nejnovější", sub: "Podle data přidání do knihovny" },
    { value: "bpm-asc", label: "BPM: nejpomalejší → nejrychlejší", sub: "Od nejméně BPM po nejvíce" },
    { value: "bpm-desc", label: "BPM: nejrychlejší → nejpomalejší", sub: "Od nejvíce BPM po nejméně" },
    { value: "title", label: "Název A–Z", sub: "Abecedně podle názvu skladby" },
    { value: "artist", label: "Interpret A–Z", sub: "Abecedně podle interpreta" },
    { value: "lyrics", label: "S lyrics první", sub: "Skladby s textem nahoře" },
  ],
  translateLang: [
    { value: "cs", label: "Čeština" },
    { value: "sk", label: "Slovenština" },
    { value: "en", label: "Angličtina" },
    { value: "de", label: "Němčina" },
    { value: "es", label: "Španělština" },
    { value: "fr", label: "Francouzština" },
    { value: "it", label: "Italština" },
    { value: "pl", label: "Polština" },
    { value: "ja", label: "Japonština" },
    { value: "ko", label: "Korejština" },
    { value: "custom", label: "Jiný jazyk", sub: "Zadej vlastní ISO kód (např. nl, pt, sv)" },
  ],
  themeMode: [
    { value: "color-dynamic-dark", label: "Color-Dynamic", sub: "Dynamické barvy a gradienty podle obalu alba" },
    { value: "dark", label: "Dark", sub: "Výchozí tmavý fialový vzhled" },
  ],
  visualizerMode: [
    { value: "off", label: "Vypnuto", sub: "Šetří baterii a GPU" },
    { value: "background", label: "Pozadí", sub: "Jemné vlny na pozadí knihovny i Fullscreen Lyrics" },
    { value: "player", label: "Přehrávač", sub: "Animace v obrazovce přehrávání a Fullscreen Lyrics" },
    { value: "both", label: "Obojí", sub: "Pozadí, přehrávač i Fullscreen Lyrics" },
  ],
  visualizerStyle: [
    { value: "horizon", label: "Rovné vlny (Horizont)", sub: "Čisté vodorovné symetrické vlny bez náklonu" },
    { value: "waves", label: "Plynulé vlny", sub: "Vícevrstvé plynulé vlny reagující na hudbu" },
    { value: "mirror", label: "Zrcadlový EQ", sub: "Symetrické zaoblené sloupce od rovné osy" },
    { value: "rings", label: "Pulzující kruhy", sub: "Soustředné světelné prstence šířící se ze středu" },
    { value: "particles", label: "Plovoucí částice", sub: "Jemné zářící bokeh body pulzující do rytmu" },
    { value: "bars", label: "Sloupce (EQ)", sub: "Klasický frekvenční ekvalizér" },
    { value: "both", label: "Vlny + Sloupce", sub: "Kombinace vln a EQ sloupců" },
    { value: "glow", label: "Jemná záře", sub: "Pulzující barevná aura na pozadí" },
  ],
  visualizerFps: [
    { value: "15", label: "15 FPS", sub: "Nejúspornější na baterii" },
    { value: "30", label: "30 FPS", sub: "Vyvážený poměr plynulosti a baterie" },
    { value: "60", label: "60 FPS", sub: "Velmi plynulé vlny" },
    { value: "120", label: "120 FPS", sub: "Nativní maximální obnovovací frekvence displeje" },
  ],
  lyricsFontSize: [
    { value: "sm", label: "Malé" },
    { value: "md", label: "Střední" },
    { value: "lg", label: "Velké" },
  ],
  skipSeconds: [
    { value: "5", label: "5 s" },
    { value: "10", label: "10 s" },
    { value: "15", label: "15 s" },
    { value: "30", label: "30 s" },
  ],
  fsDefaultStyle: [
    { value: "lyrics", label: "Lyrics", sub: "Klasický centrovaný text" },
    { value: "vinyl", label: "Vinyl", sub: "Točící se deska + klikatelné lyrics" },
    { value: "poster", label: "Plakát", sub: "Velký obal alba + klikatelné lyrics" },
    { value: "zen", label: "Zen", sub: "Minimalistický fokus na aktuální řádek" },
  ],
  fsUpNextLeadSec: [
    { value: "10", label: "10 s", sub: "Krátce před koncem" },
    { value: "18", label: "18 s", sub: "Vyvážený předstih (výchozí)" },
    { value: "30", label: "30 s", sub: "Delší předstih před koncem" },
  ],
  lwVisualizer: [
    { value: "off", label: "Úplně vypnout", sub: "Nulová GPU zátěž (výchozí)" },
    { value: "simple15", label: "Jednoduchý (15 FPS)", sub: "Úsporný plochý EQ bez efektů" },
  ],
  lwLyricInterval: [
    { value: "100", label: "Plynulá (100 ms)", sub: "Rychlejší zvýraznění řádků" },
    { value: "250", label: "Vyvážená (250 ms)", sub: "Ideální poměr plynulosti a baterie" },
    { value: "450", label: "Ultra úsporná (450 ms)", sub: "Minimum probuzení CPU" },
  ],
  lwAutoOnLag: [
    { value: "off", label: "Vypnuto", sub: "Nikdy automaticky neomezovat" },
    { value: "throttle", label: "Zpomalit vlny", sub: "Při poklesu FPS sníží frekvenci vln (výchozí)" },
    { value: "auto-lw", label: "Automaticky zapnout LW", sub: "Při trvalém sekání přepne do Lightweight" },
  ],
  uiDensity: [
    { value: "comfortable", label: "Komfortní", sub: "Vzdušný výchozí vzhled" },
    { value: "compact", label: "Kompaktní", sub: "Více skladeb na displeji najednou" },
  ],
  eqPreset: [
    { value: "flat", label: "Plochý", sub: "Originální zvuk bez úprav (0 % CPU)" },
    { value: "bass", label: "Bass Boost", sub: "Výraznější basy (+5,5 dB)" },
    { value: "club", label: "Hluboké basy", sub: "Silný sub-bass a čisté výšky" },
    { value: "vocal", label: "Vokály & Lyrics", sub: "Vytáhne hlas do popředí" },
    { value: "bright", label: "Čisté výšky", sub: "Větší detail ve výškách" },
    { value: "night", label: "Noční poslech", sub: "Měkký zvuk šetrný k uším v noci" },
  ],
  defaultTranslationMode: [
    { value: "both", label: "Obojí", sub: "Originální text i překlad pod sebou" },
    { value: "only", label: "Jen překlad", sub: "Zobrazí pouze přeložené řádky" },
    { value: "original", label: "Originál", sub: "Ponechá originál s rychlým přepnutím" },
  ],
  smartSortBy: [
    { value: "newest", label: "Nejnovější", sub: "Podle data přidání" },
    { value: "bpm-asc", label: "BPM: nejpomalejší → nejrychlejší", sub: "Od nejméně BPM po nejvíce" },
    { value: "bpm-desc", label: "BPM: nejrychlejší → nejpomalejší", sub: "Od nejvíce BPM po nejméně" },
    { value: "top", label: "Nejhranější první", sub: "Podle odposlouchaných minut" },
    { value: "recent", label: "Nedávno hrané", sub: "Naposledy přehrané nahoře" },
    { value: "title", label: "Název A–Z", sub: "Abecedně podle názvu" },
  ],
  syncMode: [
    { value: "merge", label: "Sloučit obousměrně", sub: "PC ↔ Mobil (stáhne i nahraje chybějící + sloučí BPM, playlisty a statistiky)" },
    { value: "pc_to_mobile", label: "Jen z PC → Mobil", sub: "Stáhne nové skladby z PC do mobilu (PC nemění)" },
    { value: "mobile_to_pc", label: "Jen z Mobilu → PC", sub: "Nahraje nové skladby z mobilu na PC (mobil nemění)" },
  ],
};

const PATCH_NOTES = [
  {
    version: "v3.0.0 – Pulse",
    date: "Aktuální verze",
    items: [
      "<strong>Vyhledávání na YouTube přímo v Pulse:</strong> V okně Přidat písničku najdeš skladbu podle názvu s náhledy a stáhneš ji na jedno klepnutí bez kopírování odkazů.",
      "<strong>BPM a chytré playlisty:</strong> Přidávej skladbám BPM (včetně hromadného Auto-tagu v Nastavení) a vytvářej chytré playlisty s automatickým filtrováním.",
      "<strong>Synchronizace PC ↔ Mobil (Wi-Fi i mobilní data):</strong> Obousměrné sloučení skladeb, playlistů a statistik přes lokální Wi-Fi nebo šifrovaný HTTPS tunel pro mobilní data.",
      "<strong>Rozšířené statistiky &amp; Pulse Wrapped:</strong> Graf denní a hodinové aktivity (7 / 30 dní), denní série (streak), Top interpreti a sdílitelná karta Pulse Wrapped.",
      "<strong>Stahování playlistů i při vypnuté obrazovce / sleep:</strong> Nativní Android Foreground Service s průběhem v notifikacích a plovoucím indikátorem v rohu aplikace — okno stahování můžeš kdykoliv zavřít a volně používat appku.",
    ],
  },
  {
    version: "v2.1.0 – Pulse",
    date: "Předchozí verze",
    items: [
      "<strong>Podpora stahování ze Spotify:</strong> Vlož odkaz na skladbu, celé album nebo veřejný playlist ze Spotify (`open.spotify.com` i `spotify.link`) — Pulse stáhne MP3 audio, oficiální čtvercový obal a synchronizované lyrics.",
      "<strong>Nastavitelné vlny a framerate (15–120 FPS):</strong> V Nastavení si můžeš vybrat styl animací na pozadí i ve Fullscreen Lyrics (Plynulé vlny, Sloupce, Vlny + Sloupce, Jemná záře) a vlastní framerate od úsporných 15 FPS až po nativních 120 FPS.",
      "<strong>Vlastní gradient ze 2 barev cover artu:</strong> V Nastavení ti aplikace vytáhne 8 barev přímo z obalu písničky — vybereš si libovolné 2 barvy pro gradient celé appky nebo jen pro konkrétní skladbu (trvale se uloží, kdykoliv lze změnit nebo vrátit na Automaticky).",
      "<strong>Oprava vypínání zvuku při zamčení s Bluetooth sluchátky:</strong> WebView při zamčení telefonu už nerozpojuje aktivní audio graf a okamžitě chrání Bluetooth přehrávání před nechtěnou pauzou.",
    ],
  },
  {
    version: "v2.0.0 – Pulse",
    date: "Předchozí verze",
    items: [
      "<strong>Nový název a identita Pulse:</strong> Nová pulzní ikona aplikace, notifikací i spouštěcí animace při 100% zachování všech tvých skladeb, playlistů a nastavení.",
      "<strong>Automatická pauza při odpojení sluchátek:</strong> Okamžitá pauza při odpojení Bluetooth nebo kabelových sluchátek (přepínatelné v Nastavení).",
      "<strong>Statistiky, Nejhranější a Nedávno hrané:</strong> Počítání reálně poslechnutých minut u každé skladby, rychlé filtry v knihovně a přehled statistik poslechu.",
      "<strong>Kopírování a sdílení řádku lyrics + vkládání URL ze schránky:</strong> Podržením libovolného řádku lyrics (nebo tlačítkem Sdílet) lze řádek zkopírovat nebo sdílet; v Nastavení lze volitelně povolit rychlé vkládání odkazů ze schránky.",
      "<strong>Haptická odezva, AMOLED Pure Black &amp; oprava překladu lyrics:</strong> Jemné vibrace při gestech a ovládání, čistě černý režim pro OLED displeje a oprava zobrazení přeloženého textu předešlé skladby.",
    ],
  },
  {
    version: "v1.2.1",
    date: "Předchozí verze",
    items: [
      "<strong>Hluboká optimalizace baterie na pozadí (Audio-Only režim):</strong> Při vypnuté obrazovce nebo na pozadí se skryje a uspí celé grafické UI/GPU (žádné blur vrstvy, žádné překreslování, žádné ukládání do disku každé 3 s ani Google Translate na pozadí). Web Audio běží v úsporném režimu <code>latencyHint: playback</code>, <code>ConvolverNode</code> se zapojuje jen při Reverbu &gt; 0 %, <code>AnalyserNode</code> se na pozadí odpojuje, při pauze se WebView i AudioContext úplně uspí a <code>yt-dlp</code> se načítá až při importu.",
      "<strong>Vylepšený Shuffle (80 % bez opakování + historie zpět/vpřed):</strong> V režimu Shuffle se nesmí opakovat posledních 80 % přehratelných skladeb v řadě (např. z 10 skladeb min. 8 různých za sebou). Tlačítko Zpět i Další si nyní pamatuje přesnou historii přehraných skladeb.",
      "<strong>Optimalizace výkonu a baterie:</strong> Okamžité přepínání skladeb bez přerenderování celého seznamu, O(1) vyhledávání skladeb, mezipaměť dynamických barev z obalů, omezení GPU překreslování vizualizéru (30 FPS) a zastavení animační smyčky když není potřeba.",
      "<strong>Rychlejší lokální server &amp; plynulý scroll:</strong> HTTP cache pro cover obrázky, <code>TCP_NODELAY</code> na lokálním serveru, odložená aktualizace yt-dlp po startu a CSS <code>content-visibility: auto</code> pro plynulé 120Hz scrollování.",
    ],
  },
  {
    version: "v1.2.0",
    date: "Předchozí verze",
    items: [
      "<strong>Výkon a baterie na pozadí:</strong> Vizuální efekty a vizualizér se automaticky pozastaví při přechodu na pozadí nebo zhasnutí obrazovky (automatický Lightweight režim).",
      "<strong>Reverb v Lightweight režimu:</strong> Zvukový efekt Reverb zůstává plně funkční i při zapnutém Lightweight režimu.",
      "<strong>Bez ztlumování při notifikacích:</strong> Přehrávač vypíná audio ducking, takže příchozí systémové notifikace už neztlumují hudbu.",
      "<strong>Keep Screen On u Lyrics:</strong> Při otevřeném fullscreen zobrazení textů zůstává displej aktivní a nezhasíná.",
      "<strong>Spolehlivé ukládání nastavení:</strong> Opraveno resetování nastavení po restartu aplikace; všechna nastavení se nyní zálohují i do nativních Android SharedPreferences a přežijí instalaci aktualizace.",
      "<strong>Gesta a plynulé přechody:</strong> V přehrávači lze potáhnutím dolů minimalizovat přehrávač a tažením zprava doleva přepnout na Lyrics (a dále na FX). Přidána spouštěcí animace a plynulé slide panely bez vyskakovacích dialogů.",
      "<strong>Rozložení pro POCO F9 Ultra a nový design:</strong> Opraveno přetékání prvků a ošetřeny systémové okraje (výřez displeje / gesta), výchozí zobrazení knihovny je nyní mřížka (kostky), vyhledávání přesunuto vpravo nahoru vedle ikony menu, posuvník skladby má plynulý gradient s tečkou a všechna emoji byla nahrazena čistými vektorovými ikonami.",
      "<strong>Vlastní in-app menu:</strong> Systémová Android rozbalovací menu nahrazena plynulými custom panely sladěnými s Dynamic Colors.",
      "<strong>Stahování celých playlistů:</strong> Možnost vložit odkaz na playlist z YouTube nebo YouTube Music a stáhnout všechny skladby jako MP3 se čtvercovým coverem a texty.",
      "<strong>Patch Notes:</strong> Přehled novinek a oprav přímo v sekci Nastavení.",
    ],
  },
  {
    version: "v1.1.0",
    date: "Předchozí verze",
    items: [
      "<strong>Color-Dynamic-Dark:</strong> Celé rozhraní se dynamicky zabarvuje podle dominantních barev obalu přehrávané skladby.",
      "<strong>HyperOS 3 Media karta:</strong> Podpora živého posuvníku času a obalu skladby v systémovém panelu i na zamykací obrazovce.",
      "<strong>Čtvercové covery a MP3:</strong> Automatický ořez stahovaných obalů do formátu 1:1 a konverze staženého audia do MP3.",
    ],
  },
];

const ICONS = {
  music: (sz = 24) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>`,
  play: (sz = 16) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"></polygon></svg>`,
  pause: (sz = 16) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg>`,
  more: (sz = 18) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2"></circle><circle cx="12" cy="12" r="2"></circle><circle cx="12" cy="19" r="2"></circle></svg>`,
  chevUp: (sz = 13) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"></polyline></svg>`,
  chevDown: (sz = 13) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>`,
  close: (sz = 14) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`,
  check: (sz = 16) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`,
  clock: (sz = 13) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>`,
  next: (sz = 18) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 4 15 12 5 20 5 4"></polygon><line x1="19" y1="5" x2="19" y2="19" stroke="currentColor" stroke-width="2.4"></line></svg>`,
  plus: (sz = 18) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>`,
  search: (sz = 18) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>`,
  edit: (sz = 18) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>`,
  trash: (sz = 18) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path></svg>`,
  refresh: (sz = 15) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>`,
  image: (sz = 20) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="3" width="18" height="18" rx="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>`,
  sparkle: (sz = 18) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>`,
  download: (sz = 17) => `<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>`,
};

function loadRawLocalSettings() {
  try {
    const raw = localStorage.getItem("songapp_mobile_settings");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") return parsed;
    }
  } catch {}
  return {};
}

const state = {
  songs: [],
  playlists: [],
  activeTab: "Library",
  activePlaylistId: null,
  playQueuePlaylistId: null,
  playQueueFilter: "all",
  editingPlaylistId: null,
  addToPlaylistSongId: null,
  search: "",
  searchFilter: "all",
  searchOpen: false,
  selectedId: null,
  playingId: null,
  editingId: null,
  pendingAudioFile: null,
  pendingCoverFile: null,
  removeCoverFlag: false,
  pendingInstrumentalFile: null,
  removeInstrumentalFlag: false,
  instrumentalMode: false,
  stagingToken: null,
  serverAvailable: false,
  parsedLyrics: null,
  renderedLyricsKey: "",
  activeLyricIdx: -1,
  syncMode: false,
  syncLines: [],
  syncCursor: -1,
  pitchSemitones: 0,
  reverbPercent: 0,
  shuffle: false,
  repeatMode: "off",
  loopA: null,
  loopB: null,
  settings: (() => {
    const raw = loadRawLocalSettings();
    const lc = raw.lyricCardPrefs && typeof raw.lyricCardPrefs === "object" ? raw.lyricCardPrefs : {};
    return { ...DEFAULT_SETTINGS, ...raw, lyricCardPrefs: { ...DEFAULT_SETTINGS.lyricCardPrefs, ...lc } };
  })(),
  selectedTranslateLang: "cs",
  translationCache: {},
  titleTranslationCache: {},
  activeTranslationLang: null,
  translationMode: "both",
  translating: false,
  npOpen: false,
  npTab: "player",
  fsLyricsOpen: false,
  isBackground: false,
  libraryMode: "all",
  advFilters: { hasLyrics: false, noLyrics: false, instrumental: false, customTranslation: false, noCover: false, bpmMin: null, bpmMax: null },
  stats: {},
  statsActiveTab: "overview",
  statsChartDays: 7,
  editingSmartPlaylistId: null,
  smartModalSortBy: "newest",
  pcSyncMode: "merge",
  upNextQueue: [],
  shuffleHistory: [],
  shuffleCursor: -1,
  shuffleBags: {},
  shufflePreview: [],
};

let songMap = new Map();
let songSearchMap = new Map();
function rebuildSongIndex() {
  songMap = new Map();
  songSearchMap = new Map();
  for (let i = 0; i < state.songs.length; i++) {
    const s = state.songs[i];
    songMap.set(s.id, s);
    songSearchMap.set(s.id, `${s.title || ""}\n${s.artist || ""}\n${s.album || ""}\n${s.lyrics || ""}`.toLowerCase());
  }
}

const $ = (id) => document.getElementById(id);
const on = (id, ev, fn) => {
  const el = $(id);
  if (el) el.addEventListener(ev, fn);
};
const onEnter = (id, fn) => on(id, "keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); fn(); } });
const audioEl = $("audioPlayer");

let toastTimer = null;
function showToast(msg, isError = false) {
  const t = $("toast");
  t.textContent = msg;
  t.className = "toast show" + (isError ? " error" : "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2700);
}

function escapeHtml(str) {
  return String(str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function gradientFor(id) {
  let h = 0;
  const s = String(id || "x");
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return GRADIENTS[Math.abs(h) % GRADIENTS.length];
}

function formatTime(sec) {
  if (!isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function formatLrcTime(sec) {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  const cs = Math.floor((s - Math.floor(s)) * 100);
  return `[${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}.${String(cs).padStart(2, "0")}]`;
}

const showCovers = () => !state.settings.lightweightMode || Boolean(state.settings.lwKeepCovers);

function getCoverVersion(song) {
  return String(song?._ts || song?.coverUpdatedAt || song?.metaUpdatedAt || song?.id || "");
}

function renderCoverHtml(song, iconSize = 26) {
  if (!showCovers()) return "";
  if (song && song.coverFile) {
    return `<img class="cover-img" src="${escapeHtml(song.coverFile)}?v=${encodeURIComponent(getCoverVersion(song))}" alt="" decoding="async" />`;
  }
  return `<div class="cover-placeholder" style="width:100%;height:100%;background:${gradientFor(song?.id)};display:flex;align-items:center;justify-content:center;color:rgba(255,255,255,0.78);">${ICONS.music(iconSize)}</div>`;
}

function getSongById(id) {
  return songMap.get(id) || state.songs.find((s) => s.id === id) || null;
}

function evaluateSmartRules(rules) {
  if (!rules || typeof rules !== "object") return [...state.songs];
  const artistQ = String(rules.artistQuery || "").trim().toLowerCase();
  const minPlays = Math.max(0, Number(rules.minPlays || 0));
  const minBpm = Math.max(0, Number(rules.minBpm || 0));
  const maxBpm = Math.max(0, Number(rules.maxBpm || 0));
  let list = state.songs.filter((s) => {
    if (rules.hasLyrics && !s.lyrics?.trim()) return false;
    if (artistQ && !String(s.artist || "").toLowerCase().includes(artistQ)) return false;
    if (minPlays > 0 && getSongStat(s.id).playCount < minPlays) return false;
    const sBpm = Number(s.bpm || 0);
    if (minBpm > 0 && sBpm < minBpm) return false;
    if (maxBpm > 0 && (sBpm <= 0 || sBpm > maxBpm)) return false;
    return true;
  });
  const sortBy = rules.sortBy || "newest";
  if (sortBy === "top") list.sort((a, b) => (getSongStat(b.id).totalSeconds - getSongStat(a.id).totalSeconds) || (getSongStat(b.id).playCount - getSongStat(a.id).playCount));
  else if (sortBy === "recent") list.sort((a, b) => getSongStat(b.id).lastPlayedAt - getSongStat(a.id).lastPlayedAt);
  else if (sortBy === "title") list.sort((a, b) => (a.title || "").localeCompare(b.title || "", "cs"));
  else if (sortBy === "bpm-asc") list.sort((a, b) => {
    const ba = Number(a.bpm || 0), bb = Number(b.bpm || 0);
    if (ba <= 0 && bb <= 0) return (a.title || "").localeCompare(b.title || "", "cs");
    if (ba <= 0) return 1;
    if (bb <= 0) return -1;
    return (ba - bb) || (a.title || "").localeCompare(b.title || "", "cs");
  });
  else if (sortBy === "bpm-desc") list.sort((a, b) => {
    const ba = Number(a.bpm || 0), bb = Number(b.bpm || 0);
    if (ba <= 0 && bb <= 0) return (a.title || "").localeCompare(b.title || "", "cs");
    if (ba <= 0) return 1;
    if (bb <= 0) return -1;
    return (bb - ba) || (a.title || "").localeCompare(b.title || "", "cs");
  });
  const lim = Math.max(0, Number(rules.limit || 0));
  if (lim > 0) list = list.slice(0, lim);
  return list;
}

function getPlaylistSongs(plId) {
  const pl = state.playlists.find((p) => p.id === plId);
  if (!pl) return [];
  if (pl.smart && pl.rules) return evaluateSmartRules(pl.rules);
  if (!Array.isArray(pl.songIds)) return [];
  return pl.songIds.map((id) => songMap.get(id)).filter(Boolean);
}

function sortSongsList(list) {
  const sortBy = state.settings.sortBy || "newest";
  const copy = [...list];
  if (sortBy === "title") copy.sort((a, b) => (a.title || "").localeCompare(b.title || "", "cs"));
  else if (sortBy === "artist") copy.sort((a, b) => (a.artist || "").localeCompare(b.artist || "", "cs"));
  else if (sortBy === "lyrics") copy.sort((a, b) => (b.lyrics?.trim() ? 1 : 0) - (a.lyrics?.trim() ? 1 : 0));
  else if (sortBy === "bpm-asc") copy.sort((a, b) => {
    const ba = Number(a.bpm || 0), bb = Number(b.bpm || 0);
    if (ba <= 0 && bb <= 0) return (a.title || "").localeCompare(b.title || "", "cs");
    if (ba <= 0) return 1;
    if (bb <= 0) return -1;
    return (ba - bb) || (a.title || "").localeCompare(b.title || "", "cs");
  });
  else if (sortBy === "bpm-desc") copy.sort((a, b) => {
    const ba = Number(a.bpm || 0), bb = Number(b.bpm || 0);
    if (ba <= 0 && bb <= 0) return (a.title || "").localeCompare(b.title || "", "cs");
    if (ba <= 0) return 1;
    if (bb <= 0) return -1;
    return (bb - ba) || (a.title || "").localeCompare(b.title || "", "cs");
  });
  return copy;
}

function optionLabel(group, val) {
  const list = SELECT_OPTIONS[group] || [];
  const found = list.find((o) => String(o.value) === String(val));
  return found ? found.label : String(val);
}

// ===================== LAUNCH SPLASH ANIMATION =====================
let splashDismissed = false;
function dismissLaunchSplash() {
  if (splashDismissed) return;
  splashDismissed = true;
  const el = $("launchSplash");
  if (!el) return;
  if (state.settings.lightweightMode) {
    el.style.display = "none";
    return;
  }
  el.classList.add("hide");
  setTimeout(() => { el.style.display = "none"; }, 480);
}
setTimeout(dismissLaunchSplash, 1100);

// ===================== NATIVE ANDROID BRIDGE, EXOPLAYER SYNC & HAPTICS =====================
const IS_NATIVE_ANDROID = Boolean(window.AndroidApp && typeof window.AndroidApp.isNative === "function" && window.AndroidApp.isNative());
