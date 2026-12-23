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
      "<strong>Nálady, BPM &amp; Chytré playlisty:</strong> Přidávej skladbám nálady/tagy a BPM (včetně hromadného Auto-tagu v Nastavení) a vytvářej chytré playlisty s automatickým filtrováním.",
      "<strong>Synchronizace PC ↔ Mobil (Wi-Fi i mobilní data):</strong> Obousměrné sloučení skladeb, playlistů, nálad i statistik přes lokální Wi-Fi nebo šifrovaný HTTPS tunel pro mobilní data.",
      "<strong>Rozšířené statistiky &amp; Pulse Wrapped:</strong> Graf denní a hodinové aktivity (7 / 30 dní), denní série (streak), Top interpreti, poslech podle nálad a sdílitelná karta Pulse Wrapped.",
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
const USE_NATIVE_AUDIO = Boolean(IS_NATIVE_ANDROID && typeof window.AndroidApp.hasNativeAudio === "function" && window.AndroidApp.hasNativeAudio());

const nativeAudio = {
  playing: false,
  currentTime: 0,
  duration: 0,
  volume: 0.4,
  muted: false,
};

const isAudioPaused = () => (USE_NATIVE_AUDIO ? !nativeAudio.playing : audioEl.paused);
const getAudioTime = () => (USE_NATIVE_AUDIO ? nativeAudio.currentTime : (isFinite(audioEl.currentTime) ? audioEl.currentTime : 0));
const getAudioDuration = () => (USE_NATIVE_AUDIO ? nativeAudio.duration : (isFinite(audioEl.duration) ? audioEl.duration : 0));

function triggerHaptic(style = "light") {
  if (state.settings.hapticFeedback === false) return;
  if (IS_NATIVE_ANDROID && typeof window.AndroidApp.haptic === "function") {
    try { window.AndroidApp.haptic(style); return; } catch {}
  }
  try { if (navigator.vibrate) navigator.vibrate(style === "heavy" ? 18 : style === "medium" ? 12 : 7); } catch {}
}

function copyTextSmart(text) {
  if (IS_NATIVE_ANDROID && typeof window.AndroidApp.copyToClipboard === "function") {
    try { return Boolean(window.AndroidApp.copyToClipboard(text)); } catch {}
  }
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).catch(() => {});
    return true;
  }
  return false;
}

function shareTextSmart(text, title = "Pulse") {
  if (IS_NATIVE_ANDROID && typeof window.AndroidApp.shareText === "function") {
    try { window.AndroidApp.shareText(text, title); return; } catch {}
  }
  if (navigator.share) {
    navigator.share({ title, text }).catch(() => {});
    return;
  }
  copyTextSmart(text);
  showToast("Zkopírováno do schránky");
}

function formatListenMinutes(totalSeconds) {
  const sec = Math.max(0, Number(totalSeconds) || 0);
  if (sec < 60) return sec > 0 ? "< 1 min" : "0 min";
  const mins = Math.floor(sec / 60);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h} h ${m} min` : `${h} h`;
}

function formatRelativeTime(ts) {
  const diff = Math.max(0, Date.now() - (Number(ts) || 0));
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "právě teď";
  if (mins < 60) return `před ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `před ${hrs} h`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return "včera";
  if (days < 7) return `před ${days} dny`;
  return new Date(ts).toLocaleDateString("cs-CZ");
}

function setAndroidKeepScreenOn(keepOn) {
  if (IS_NATIVE_ANDROID && typeof window.AndroidApp.setKeepScreenOn === "function") {
    try { window.AndroidApp.setKeepScreenOn(Boolean(keepOn)); } catch {}
  }
}

function notifyAndroidPlayback(playing) {
  // When USE_NATIVE_AUDIO is active, MusicForegroundService updates MediaSession & Notification directly!
  if (!IS_NATIVE_ANDROID || USE_NATIVE_AUDIO) return;
  const song = getSongById(state.playingId);
  if (!song) {
    try { window.AndroidApp.stopPlaybackNotification(); } catch {}
    return;
  }
  const posMs = isFinite(audioEl.currentTime) ? Math.max(0, Math.floor(audioEl.currentTime * 1000)) : 0;
  const durMs = isFinite(audioEl.duration) && audioEl.duration > 0 ? Math.floor(audioEl.duration * 1000) : 0;
  const speed = isFinite(audioEl.playbackRate) && audioEl.playbackRate > 0 ? audioEl.playbackRate : 1.0;
  const cover = (showCovers() && song.coverFile) ? song.coverFile : "";
  try {
    if (typeof window.AndroidApp.updatePlaybackMedia === "function") {
      window.AndroidApp.updatePlaybackMedia(
        song.title || "Pulse",
        song.artist || "Neznámý interpret",
        song.album || "Pulse",
        cover,
        Boolean(playing),
        posMs,
        durMs,
        speed
      );
    }
  } catch {}
}

let nativePollTimer = null;
function stopNativePoll() {
  if (nativePollTimer) { clearInterval(nativePollTimer); nativePollTimer = null; }
}
function startNativePoll() {
  if (!USE_NATIVE_AUDIO || state.isBackground || document.hidden || !nativeAudio.playing || nativePollTimer) return;
  const lyricsActive = state.fsLyricsOpen || (state.npOpen && state.npTab === "lyrics");
  const lwStep = Number(state.settings.lwLyricInterval || 250);
  const stepMs = state.settings.lightweightMode ? (lyricsActive ? lwStep : Math.max(lwStep, 550)) : 250;
  nativePollTimer = setInterval(() => {
    if (state.isBackground || document.hidden || !nativeAudio.playing) { stopNativePoll(); return; }
    try {
      const raw = window.AndroidApp.nativeGetStateJson();
      if (raw && raw.startsWith("{")) {
        const st = JSON.parse(raw);
        if (typeof st.positionMs === "number") nativeAudio.currentTime = st.positionMs / 1000;
        if (typeof st.durationMs === "number" && st.durationMs > 0) nativeAudio.duration = st.durationMs / 1000;
        if (typeof st.playing === "boolean" && st.playing !== nativeAudio.playing) {
          window.onNativePlayerState(st);
          return;
        }
        updateSeekbarUI();
        updateActiveLyric(true);
      }
    } catch {}
  }, stepMs);
}

window.onNativePlayerState = function (st) {
  if (!st || typeof st !== "object") return;
  const prevSongId = state.playingId;
  const newSongId = st.playingId || null;
  const songChanged = prevSongId !== newSongId;

  nativeAudio.playing = Boolean(st.playing);
  if (typeof st.positionMs === "number") nativeAudio.currentTime = Math.max(0, st.positionMs / 1000);
  if (typeof st.durationMs === "number" && st.durationMs >= 0) nativeAudio.duration = st.durationMs / 1000;
  if (typeof st.volume === "number") nativeAudio.volume = st.volume;
  if (typeof st.muted === "boolean") nativeAudio.muted = st.muted;

  state.playingId = newSongId;
  if (songChanged && prevSongId && newSongId && sleepTimerTrackOnly) {
    sleepTimerTrackOnly = false;
    renderSleepTimerUI();
    pausePlaybackForTimer();
    showToast("Časovač vypnutí: přehrávání zastaveno");
  }
  if (songChanged && newSongId) {
    state.selectedId = newSongId;
    state.parsedLyrics = null;
    state.renderedLyricsKey = "";
    state.activeLyricIdx = -1;
    cachedDetailLyricNodes = [];
  }
  if (typeof st.shuffle === "boolean") state.shuffle = st.shuffle;
  if (typeof st.repeatMode === "string") state.repeatMode = st.repeatMode;
  if (typeof st.pitch === "number") state.pitchSemitones = st.pitch;
  if (typeof st.reverb === "number") state.reverbPercent = st.reverb;
  if (typeof st.loopAMs === "number") state.loopA = st.loopAMs >= 0 ? st.loopAMs / 1000 : null;
  if (typeof st.loopBMs === "number") state.loopB = st.loopBMs >= 0 ? st.loopBMs / 1000 : null;
  if (st.queuePlaylistId !== undefined) state.playQueuePlaylistId = st.queuePlaylistId || null;
  if (Array.isArray(st.upNextQueue)) state.upNextQueue = st.upNextQueue;

  if (state.isBackground) {
    uiDirtyFromBackground = true;
    stopNativePoll();
    return;
  }

  const song = getSongById(state.playingId || state.selectedId);
  if (songChanged && song) {
    applyDynamicColor(song);
    if (state.npOpen && state.npTab === "lyrics") scheduleAutoTranslate(song);
    if (state.fsLyricsOpen) scheduleAutoTranslate(song);
  }
  syncSongListPlayingStates();
  renderPlayer();
  if (state.npOpen || songChanged) renderNowPlaying();
  if (state.fsLyricsOpen) renderFsLyrics(songChanged);
  syncFxControlsOnly();
  syncVolumeUI(nativeAudio.muted ? 0 : nativeAudio.volume);
  updateSeekbarUI();
  updateActiveLyric(false);

  if (nativeAudio.playing) {
    startNativePoll();
    startAnimationLoop();
  } else {
    stopNativePoll();
  }
};

window.onNativeStats = function (obj) {
  if (!obj || typeof obj !== "object") return;
  state.stats = obj;
  updateSettingsStatsPreview();
  if (state.libraryMode === "top" || state.libraryMode === "recent") renderLibrary();
  if ($("statsSheet")?.classList.contains("open")) renderStatsSheet();
};

let uiDirtyFromBackground = false;
let userPauseUntilTs = 0;
let screenOffProtectUntilTs = 0;
let screenOffRecoverTries = 0;

function markIntentionalPause() {
  userPauseUntilTs = Date.now() + 2500;
  screenOffProtectUntilTs = 0;
}

window.handleAndroidScreenOff = function () {
  if (USE_NATIVE_AUDIO) return;
  if (state.playingId && !audioEl.paused && Date.now() > userPauseUntilTs) {
    screenOffProtectUntilTs = Date.now() + 2500;
    screenOffRecoverTries = 0;
    // Proactively keep Web Audio & Bluetooth stream alive across screen lock
    setTimeout(() => {
      if (Date.now() < screenOffProtectUntilTs && Date.now() > userPauseUntilTs) {
        if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
        if (audioEl.paused && !audioEl.ended && state.playingId) audioEl.play().catch(() => {});
      }
    }, 180);
    setTimeout(() => {
      if (Date.now() < screenOffProtectUntilTs && Date.now() > userPauseUntilTs) {
        if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
        if (audioEl.paused && !audioEl.ended && state.playingId) audioEl.play().catch(() => {});
      }
    }, 520);
  }
};

window.handleAndroidBackgroundState = function (isBg) {
  const bg = Boolean(isBg);
  if (state.isBackground === bg) return;
  state.isBackground = bg;
  const autoLw = state.settings.autoBackgroundLw !== false;
  document.body.classList.toggle("auto-lightweight", bg && autoLw);
  document.body.classList.toggle("app-background", bg);
  if (bg) {
    saveUiSession();
    stopNativePoll();
    if (!USE_NATIVE_AUDIO) {
      if (state.playingId && !audioEl.paused && Date.now() > userPauseUntilTs) {
        screenOffProtectUntilTs = Math.max(screenOffProtectUntilTs, Date.now() + 2200);
        screenOffRecoverTries = 0;
      }
      persistPlaybackPosition(true);
      persistShuffleState(true);
      // Do NOT disconnect/reconnect active Web Audio graph on background/screen-off while playing
      // (causes Bluetooth A2DP dropouts on Android WebView). Stopping rAF already eliminates FFT cost.
      if (audioEl.paused) {
        updateAudioGraphRouting();
        suspendAudioGraphSoon(true);
      }
    }
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    clearVisualizers();
    ["bgVisualizerCanvas", "npVisualizerCanvas", "fsVisualizerCanvas"].forEach(releaseCanvas);
  } else {
    if (USE_NATIVE_AUDIO) {
      try {
        const s = JSON.parse(window.AndroidApp.nativeGetStateJson());
        if (s) window.onNativePlayerState(s);
      } catch {}
      try {
        const st = JSON.parse(window.AndroidApp.nativeGetStatsJson());
        if (st) window.onNativeStats(st);
      } catch {}
    } else {
      persistShuffleState(true);
      if (audioEl.paused) updateAudioGraphRouting();
      else if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    }
    if (uiDirtyFromBackground) {
      uiDirtyFromBackground = false;
      const curSong = getSongById(state.playingId || state.selectedId);
      if (curSong) applyDynamicColor(curSong);
      syncSongListPlayingStates();
      renderPlayer();
      if (state.npOpen) renderNowPlaying();
      if (state.fsLyricsOpen) renderFsLyrics(true);
      syncFxControlsOnly();
    }
    updateSeekbarUI();
    updateActiveLyric(false);
    if (!isAudioPaused() && !state.settings.lightweightMode) {
      if (!USE_NATIVE_AUDIO && needsAudioGraphNow()) ensureAudioGraph();
      if (USE_NATIVE_AUDIO) startNativePoll();
      startAnimationLoop();
    } else if (!isAudioPaused() && USE_NATIVE_AUDIO) {
      startNativePoll();
    }
  }
};

window.handleAndroidMediaAction = function (act) {
  if (USE_NATIVE_AUDIO) return; // Handled directly by MusicForegroundService
  if (act === "play") {
    if (!state.playingId) return;
    userPauseUntilTs = 0;
    ensureAudioGraph();
    audioEl.play().catch(() => {});
  } else if (act === "pause" || act === "noisy_pause") {
    markIntentionalPause();
    audioEl.pause();
  } else if (act === "toggle") {
    if (!state.playingId) return;
    ensureAudioGraph();
    if (audioEl.paused) {
      userPauseUntilTs = 0;
      audioEl.play().catch(() => {});
    } else {
      markIntentionalPause();
      audioEl.pause();
    }
  } else if (act === "next") {
    playAdjacent(1);
  } else if (act === "prev") {
    playAdjacent(-1);
  }
};

window.handleAndroidMediaSeek = function (posMs) {
  if (USE_NATIVE_AUDIO) return;
  if (!state.playingId || !isFinite(audioEl.duration) || audioEl.duration <= 0) return;
  const sec = Math.max(0, Math.min(audioEl.duration, Number(posMs) / 1000));
  audioEl.currentTime = sec;
  notifyAndroidPlayback(!audioEl.paused);
  if (state.isBackground) return;
  updateSeekbarUI();
  updateActiveLyric(true);
};
window.handleAndroidSeekTo = window.handleAndroidMediaSeek;

function scrollFocusedInputAboveKeyboard() {
  const el = document.activeElement;
  if (!el || !el.matches || !el.matches("input, textarea, select")) return;
  try {
    el.scrollIntoView({ behavior: "smooth", block: "center" });
  } catch {
    try { el.scrollIntoView(false); } catch {}
  }
}

window.handleAndroidKeyboardHeight = function (imeDp) {
  if (Number(imeDp) > 0) {
    setTimeout(scrollFocusedInputAboveKeyboard, 60);
    setTimeout(scrollFocusedInputAboveKeyboard, 220);
  }
};

document.addEventListener("focusin", (e) => {
  const t = e.target;
  if (t && t.matches && t.matches("input, textarea")) {
    setTimeout(scrollFocusedInputAboveKeyboard, 140);
    setTimeout(scrollFocusedInputAboveKeyboard, 340);
  }
});

window.handleAndroidResume = function () {
  if (state.serverAvailable) {
    pollPlaylistImportStatus(true);
    pollSyncStatus(true);
    pollAutoTagStatus(true);
  }
};

window.handleAndroidBack = function () {
  const sheets = [
    "bpmTesterSheet",
    "lyricCardSheet",
    "quizSheet",
    "tournamentSheet",
    "lyricActionSheet",
    "queueSheet",
    "customSelectSheet",
    "duplicateModal",
    "deleteModal",
    "syncSheet",
    "statsSheet",
    "smartPlaylistSheet",
    "patchNotesSheet",
    "playlistImportSheet",
    "addToPlaylistModal",
    "playlistModal",
    "songModal",
    "actionSheet",
    "mainMenuSheet",
  ];
  for (const id of sheets) {
    const el = $(id);
    if (el && el.classList.contains("open")) {
      if (id === "songModal") closeSongModal();
      else if (id === "tournamentSheet" && window.pulseFun) window.pulseFun.closeTournament();
      else if (id === "quizSheet" && window.pulseFun) window.pulseFun.closeQuiz();
      else if (id === "lyricCardSheet" && window.pulseFun) window.pulseFun.closeLyricCard();
      else if (id === "bpmTesterSheet" && window.pulseFun) window.pulseFun.closeBpmTester();
      else el.classList.remove("open");
      return true;
    }
  }
  if (state.fsLyricsOpen) { closeFsLyrics(); return true; }
  if (state.npOpen) { closeNowPlaying(); return true; }
  if (state.searchOpen) { closeSearchDrawer(); return true; }
  if (state.activeTab === "Playlists" && state.activePlaylistId) { closePlaylistDetail(); return true; }
  if (state.activeTab !== "Library") { switchTab("Library"); return true; }
  return false;
};

// ===================== APP INFO, UPDATER & PATCH NOTES =====================
async function loadNetworkInfo() {
  try {
    const res = await fetch("/api/app-info");
    if (!res.ok) return;
    const info = await res.json();
    if (info.versionName) $("appVersionBadge").textContent = `v${info.versionName}`;
    if (info.githubRepo && !state.settings.githubRepo) {
      state.settings.githubRepo = info.githubRepo;
      $("setGithubRepo").value = info.githubRepo;
    }
  } catch {}
}

function setCheckUpdateBtnState(loading) {
  const btn = $("checkUpdateBtn");
  btn.disabled = loading;
  btn.innerHTML = loading
    ? `<span>Kontroluji...</span>`
    : `${ICONS.refresh(15)}<span>Zkontrolovat aktualizace</span>`;
}

let updatePollTimer = null;
function setUpdateUi(text, progress = null, showInstall = false) {
  $("updateStatusBox").style.display = "flex";
  $("updateStatusText").textContent = text;
  $("updateProgressTrack").style.display = progress !== null ? "block" : "none";
  if (progress !== null) $("updateProgressFill").style.width = `${progress}%`;
  $("installUpdateBtn").style.display = showInstall ? "inline-flex" : "none";
}

function triggerApkInstall() {
  if (IS_NATIVE_ANDROID && typeof window.AndroidApp.installDownloadedUpdate === "function") {
    window.AndroidApp.installDownloadedUpdate();
  } else {
    showToast("Instalace APK funguje přímo na Android mobilu.", true);
  }
}

function startUpdatePolling(latestVersion) {
  clearInterval(updatePollTimer);
  updatePollTimer = setInterval(async () => {
    try {
      const r = await fetch("/api/update-status");
      if (!r.ok) return;
      const st = await r.json();
      if (st.state === "downloading") {
        const mbTxt = st.totalMb > 0 ? ` (${st.downloadedMb} / ${st.totalMb} MB)` : st.downloadedMb > 0 ? ` (${st.downloadedMb} MB)` : "";
        setUpdateUi(`Stahuji aktualizaci v${latestVersion}... ${st.progress}%${mbTxt}`, st.progress, false);
      } else if (st.state === "ready") {
        clearInterval(updatePollTimer);
        setUpdateUi(`Aktualizace v${latestVersion} stažena. Spouštím instalaci...`, 100, true);
        setCheckUpdateBtnState(false);
        triggerApkInstall();
      } else if (st.state === "error") {
        clearInterval(updatePollTimer);
        setUpdateUi(`Chyba stahování: ${st.error || "neznámá chyba"}`, null, false);
        setCheckUpdateBtnState(false);
      }
    } catch {}
  }, 500);
}

async function checkForUpdates() {
  const repo = ($("setGithubRepo").value || state.settings.githubRepo || "").trim();
  const token = ($("setGithubToken").value || state.settings.githubToken || "").trim();
  if (!repo) {
    setUpdateUi("Nejprve vyplň GitHub repozitář (uzivatel/nazev) níže v Nastavení GitHub zdroje.", null, false);
    document.querySelector(".update-config-details")?.setAttribute("open", "open");
    return;
  }
  setCheckUpdateBtnState(true);
  setUpdateUi("Kontroluji novou verzi na GitHubu...", null, false);
  try {
    const res = await fetch("/api/check-update", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ repo, token }),
    });
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error || "Kontrola aktualizací se nezdařila.");

    if (!data.hasUpdate) {
      setUpdateUi(`Máš nejnovější verzi (v${data.currentVersion}).`, null, false);
      setCheckUpdateBtnState(false);
      showToast("Aplikace je aktuální");
      return;
    }

    const sizeTxt = data.apkSizeMb > 0 ? ` (${data.apkSizeMb} MB)` : "";
    setUpdateUi(`Nalezena nová verze v${data.latestVersion}${sizeTxt}. Zahajuji stahování...`, 0, false);
    showToast(`Stahuji aktualizaci v${data.latestVersion}...`);

    const dlRes = await fetch("/api/download-update", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apkUrl: data.apkUrl, token, useApiAsset: Boolean(data.useApiAsset) }),
    });
    if (!dlRes.ok) throw new Error("Nepodařilo se spustit stahování aktualizace.");
    startUpdatePolling(data.latestVersion);
  } catch (err) {
    setUpdateUi(`Chyba: ${err.message || "Nepodařilo se zkontrolovat aktualizace."}`, null, false);
    setCheckUpdateBtnState(false);
  }
}

function openPatchNotes() {
  $("patchNotesBody").innerHTML = PATCH_NOTES.map((entry) => `
    <div class="patch-card">
      <div class="patch-head">
        <span class="patch-ver">${escapeHtml(entry.version)}</span>
        <span class="patch-date">${escapeHtml(entry.date)}</span>
      </div>
      <ul class="patch-list">
        ${entry.items.map((item) => `<li>${item}</li>`).join("")}
      </ul>
    </div>
  `).join("");
  $("patchNotesSheet").classList.add("open");
}

// ===================== LISTENING STATS, LYRIC SHARE SHEET & OPT-IN CLIPBOARD =====================
let jsListenStartMs = 0;
let jsListenSongId = null;
let jsPlayCountedId = null;
let statsSaveTimer = null;

function persistStatsToServer(immediate = false) {
  if (USE_NATIVE_AUDIO || !state.serverAvailable) return;
  const doSave = () => {
    fetch("/api/stats", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(state.stats || {}),
    }).catch(() => {});
  };
  clearTimeout(statsSaveTimer);
  if (immediate) doSave();
  else statsSaveTimer = setTimeout(doSave, 1200);
}

function getTodayDateKey(d = new Date()) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, "0"), day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function ensureStatsMeta() {
  if (!state.stats || typeof state.stats !== "object") state.stats = {};
  if (!state.stats._meta || typeof state.stats._meta !== "object") state.stats._meta = {};
  if (!state.stats._meta.daily || typeof state.stats._meta.daily !== "object") state.stats._meta.daily = {};
  if (!Array.isArray(state.stats._meta.hourly) || state.stats._meta.hourly.length !== 24) {
    state.stats._meta.hourly = new Array(24).fill(0);
  }
  return state.stats._meta;
}

function startJsListeningClock() {
  if (USE_NATIVE_AUDIO || !state.playingId) return;
  const sid = state.playingId;
  if (jsListenSongId && jsListenSongId !== sid) flushJsListeningTime(false);
  jsListenSongId = sid;
  jsListenStartMs = Date.now();
  if (jsPlayCountedId !== sid) {
    jsPlayCountedId = sid;
    const meta = ensureStatsMeta();
    const cur = state.stats[sid] || { playCount: 0, totalSeconds: 0, lastPlayedAt: 0 };
    cur.playCount = Number(cur.playCount || 0) + 1;
    cur.lastPlayedAt = Date.now();
    if (!cur.byDevice || typeof cur.byDevice !== "object") cur.byDevice = {};
    if (!cur.byDevice.mobile) cur.byDevice.mobile = { playCount: 0, totalSeconds: 0 };
    cur.byDevice.mobile.playCount = Number(cur.byDevice.mobile.playCount || 0) + 1;
    state.stats[sid] = cur;
    const dk = getTodayDateKey();
    const dayObj = meta.daily[dk] || { seconds: 0, plays: 0 };
    dayObj.plays = Number(dayObj.plays || 0) + 1;
    meta.daily[dk] = dayObj;
    persistStatsToServer(false);
    if (!state.isBackground) updateSettingsStatsPreview();
  }
}

function flushJsListeningTime(saveNow = true) {
  if (USE_NATIVE_AUDIO) return;
  const sid = jsListenSongId;
  const start = jsListenStartMs;
  jsListenStartMs = 0;
  if (!sid || !start) return;
  const sec = Math.max(0, Math.min(7200, Math.floor((Date.now() - start) / 1000)));
  if (sec > 0) {
    const meta = ensureStatsMeta();
    const cur = state.stats[sid] || { playCount: 0, totalSeconds: 0, lastPlayedAt: 0 };
    cur.totalSeconds = Number(cur.totalSeconds || 0) + sec;
    cur.lastPlayedAt = Date.now();
    if (!cur.byDevice || typeof cur.byDevice !== "object") cur.byDevice = {};
    if (!cur.byDevice.mobile) cur.byDevice.mobile = { playCount: 0, totalSeconds: 0 };
    cur.byDevice.mobile.totalSeconds = Number(cur.byDevice.mobile.totalSeconds || 0) + sec;
    state.stats[sid] = cur;
    const now = new Date();
    const dk = getTodayDateKey(now);
    const dayObj = meta.daily[dk] || { seconds: 0, plays: 0 };
    dayObj.seconds = Number(dayObj.seconds || 0) + sec;
    meta.daily[dk] = dayObj;
    const hr = now.getHours();
    meta.hourly[hr] = Number(meta.hourly[hr] || 0) + sec;
    if (saveNow) persistStatsToServer(true);
    if (!state.isBackground) updateSettingsStatsPreview();
  }
}

function getSongStat(id) {
  const st = state.stats && state.stats[id];
  const liveExtra = (!USE_NATIVE_AUDIO && jsListenStartMs > 0 && jsListenSongId === id)
    ? Math.max(0, Math.min(7200, Math.floor((Date.now() - jsListenStartMs) / 1000)))
    : 0;
  return st
    ? { playCount: Number(st.playCount || 0), totalSeconds: Number(st.totalSeconds || 0) + liveExtra, lastPlayedAt: Number(st.lastPlayedAt || 0) }
    : { playCount: 0, totalSeconds: liveExtra, lastPlayedAt: 0 };
}

function updateSettingsStatsPreview() {
  const el = $("settingsStatsPreview");
  if (!el) return;
  let totSec = 0, totPlays = 0;
  for (const s of state.songs) {
    const st = getSongStat(s.id);
    totSec += st.totalSeconds;
    totPlays += st.playCount;
  }
  el.textContent = totPlays > 0
    ? `Celkem ${formatListenMinutes(totSec)} poslechu • ${totPlays} přehrání`
    : "Nejhranější skladby, grafy, Top interpreti a Pulse Wrapped.";
}

function computeStatsInsights() {
  let totSec = 0, totPlays = 0, listenedCount = 0;
  const artistMap = new Map();
  const enriched = state.songs.map((s) => {
    const st = getSongStat(s.id);
    totSec += st.totalSeconds; totPlays += st.playCount;
    if (st.playCount > 0 || st.totalSeconds > 0) listenedCount++;
    if (st.totalSeconds > 0 || st.playCount > 0) {
      const aName = (s.artist || "").trim() || "Neznámý interpret";
      const ca = artistMap.get(aName) || { name: aName, seconds: 0, plays: 0, songCount: 0 };
      ca.seconds += st.totalSeconds; ca.plays += st.playCount; ca.songCount++;
      artistMap.set(aName, ca);
    }
    return { song: s, ...st };
  });

  const meta = state.stats?._meta || {};
  const daily = meta.daily && typeof meta.daily === "object" ? meta.daily : {};
  const hourly = Array.isArray(meta.hourly) && meta.hourly.length === 24 ? meta.hourly.map((x) => Number(x || 0)) : new Array(24).fill(0);
  const activeDays = Object.entries(daily).filter(([, v]) => Number(v?.seconds || 0) > 0 || Number(v?.plays || 0) > 0);
  const dailyTotalSec = activeDays.reduce((acc, [, v]) => acc + Number(v?.seconds || 0), 0);
  const avgSecPerDay = activeDays.length ? Math.round(dailyTotalSec / activeDays.length) : 0;

  let streak = 0;
  const cursor = new Date();
  for (let i = 0; i < 365; i++) {
    const k = getTodayDateKey(cursor);
    const v = daily[k];
    if (v && (Number(v.seconds || 0) > 0 || Number(v.plays || 0) > 0)) { streak++; cursor.setDate(cursor.getDate() - 1); }
    else if (i === 0) cursor.setDate(cursor.getDate() - 1);
    else break;
  }

  let peakHour = -1, peakHourSec = 0;
  hourly.forEach((sec, h) => { if (sec > peakHourSec) { peakHourSec = sec; peakHour = h; } });

  const topSongs = enriched.filter((x) => x.totalSeconds > 0 || x.playCount > 0).sort((a, b) => (b.totalSeconds - a.totalSeconds) || (b.playCount - a.playCount));
  const recentSongs = enriched.filter((x) => x.lastPlayedAt > 0).sort((a, b) => b.lastPlayedAt - a.lastPlayedAt);
  const topArtists = [...artistMap.values()].sort((a, b) => (b.seconds - a.seconds) || (b.plays - a.plays));

  return { totSec, totPlays, listenedCount, streak, avgSecPerDay, peakHour, daily, hourly, topSongs, recentSongs, topArtists };
}

function renderStatsSheet() {
  const ins = computeStatsInsights();
  const peakLabel = ins.peakHour >= 0 ? `${String(ins.peakHour).padStart(2, "0")}:00` : "–";

  $("statsSummaryGrid").innerHTML = `
    <div class="stats-tile"><span class="stats-val">${formatListenMinutes(ins.totSec)}</span><span class="stats-lbl">Celkem</span></div>
    <div class="stats-tile"><span class="stats-val">${ins.totPlays}</span><span class="stats-lbl">Přehrání</span></div>
    <div class="stats-tile"><span class="stats-val">${ins.streak} d</span><span class="stats-lbl">Série dní</span></div>
    <div class="stats-tile"><span class="stats-val">${ins.avgSecPerDay ? formatListenMinutes(ins.avgSecPerDay) : "0m"}</span><span class="stats-lbl">Průměr/den</span></div>
    <div class="stats-tile"><span class="stats-val">${peakLabel}</span><span class="stats-lbl">Špička dne</span></div>
    <div class="stats-tile"><span class="stats-val">${ins.listenedCount}</span><span class="stats-lbl">Skladeb</span></div>
  `;

  const top = ins.topSongs.slice(0, 10);
  $("statsTopList").innerHTML = top.length
    ? top.map((x, i) => `
      <div class="stats-song-row" data-stats-play="${escapeHtml(x.song.id)}">
        <span class="stats-rank">#${i + 1}</span>
        <div class="row-cover" style="width:42px;height:42px;">${renderCoverHtml(x.song, 18)}</div>
        <div class="row-info">
          <div class="card-title ellipsis">${escapeHtml(x.song.title)}</div>
          <div class="card-artist ellipsis">${escapeHtml(x.song.artist || "Neznámý interpret")}</div>
        </div>
        <div style="text-align:right;flex-shrink:0;">
          <div class="tiny-badge time-stat">${formatListenMinutes(x.totalSeconds)}</div>
          <div style="font-size:0.68rem;color:var(--text-muted);margin-top:3px;">${x.playCount}×</div>
        </div>
      </div>`).join("")
    : `<div class="setting-desc">Zatím tu nejsou žádná data. Pusť si pár skladeb a statistiky se začnou počítat!</div>`;

  const recent = ins.recentSongs.slice(0, 10);
  $("statsRecentList").innerHTML = recent.length
    ? recent.map((x) => `
      <div class="stats-song-row" data-stats-play="${escapeHtml(x.song.id)}">
        <div class="row-cover" style="width:40px;height:40px;">${renderCoverHtml(x.song, 17)}</div>
        <div class="row-info">
          <div class="card-title ellipsis">${escapeHtml(x.song.title)}</div>
          <div class="card-artist ellipsis">${escapeHtml(x.song.artist || "Neznámý interpret")} • ${formatRelativeTime(x.lastPlayedAt)}</div>
        </div>
        <span class="tiny-badge time-stat">${formatListenMinutes(x.totalSeconds)}</span>
      </div>`).join("")
    : `<div class="setting-desc">Zatím jsi nepřehrál žádnou skladbu.</div>`;

  const maxArtistSec = Math.max(1, ins.topArtists[0]?.seconds || 1);
  $("statsTopArtistsList").innerHTML = ins.topArtists.length ? ins.topArtists.slice(0, 10).map((a, i) => {
    const pct = Math.max(5, Math.round((a.seconds / maxArtistSec) * 100));
    return `<div class="stats-bar-row" data-stats-artist="${escapeHtml(a.name)}">
      <div class="stats-bar-head">
        <span class="ellipsis" style="font-size:0.84rem;font-weight:600;"><span class="stats-rank" style="margin-right:6px;">#${i + 1}</span>${escapeHtml(a.name)}</span>
        <span class="tiny-badge time-stat">${formatListenMinutes(a.seconds)} • ${a.plays}×</span>
      </div>
      <div class="stats-bar-track"><div class="stats-bar-inner" style="width:${pct}%;"></div></div>
    </div>`;
  }).join("") : `<div class="setting-desc">Zatím žádní poslouchaní interpreti.</div>`;

  const daysCount = state.statsChartDays || 7;
  const daysArr = [];
  for (let i = daysCount - 1; i >= 0; i--) {
    const dt = new Date(); dt.setDate(dt.getDate() - i);
    const k = getTodayDateKey(dt);
    const v = ins.daily[k] || { seconds: 0, plays: 0 };
    const lbl = daysCount <= 7 ? dt.toLocaleDateString("cs-CZ", { weekday: "short" }) : `${dt.getDate()}.${dt.getMonth() + 1}.`;
    daysArr.push({ key: k, lbl, seconds: Number(v.seconds || 0), plays: Number(v.plays || 0) });
  }
  const maxDaySec = Math.max(60, ...daysArr.map((d) => d.seconds));
  $("statsDailyChart").innerHTML = `<div class="bar-chart">${daysArr.map((d, idx) => {
    const hPct = d.seconds > 0 ? Math.max(6, Math.round((d.seconds / maxDaySec) * 100)) : 2;
    const showLbl = daysCount <= 7 || idx % 6 === 0 || idx === daysArr.length - 1;
    return `<div class="bar-col" title="${d.key}: ${formatListenMinutes(d.seconds)}"><div class="bar-fill" style="height:${hPct}%;opacity:${d.seconds > 0 ? 1 : 0.22};"></div><span class="bar-lbl">${showLbl ? escapeHtml(d.lbl) : ""}</span></div>`;
  }).join("")}</div>`;

  const maxHrSec = Math.max(60, ...ins.hourly);
  $("statsHourlyChart").innerHTML = `<div class="bar-chart" style="height:88px;">${ins.hourly.map((sec, h) => {
    const hPct = sec > 0 ? Math.max(6, Math.round((sec / maxHrSec) * 100)) : 2;
    return `<div class="bar-col"><div class="bar-fill" style="height:${hPct}%;opacity:${sec > 0 ? 1 : 0.2};"></div><span class="bar-lbl">${h % 4 === 0 ? h : ""}</span></div>`;
  }).join("")}</div>`;

  const topSong = ins.topSongs[0], topArtist = ins.topArtists[0];
  const bpmsAll = state.songs.map((s) => Number(s.bpm || 0)).filter((v) => v > 0);
  const avgBpm = bpmsAll.length ? Math.round(bpmsAll.reduce((a, b) => a + b, 0) / bpmsAll.length) : 0;
  const vibeDesc = ins.peakHour >= 22 || (ins.peakHour >= 0 && ins.peakHour < 5) ? "Noční sova" : ins.peakHour >= 5 && ins.peakHour < 11 ? "Ranní ptáče" : ins.peakHour >= 11 && ins.peakHour < 17 ? "Denní posluchač" : ins.peakHour >= 17 ? "Večerní pohoda" : "Začínající posluchač";
  $("statsWrappedCard").innerHTML = `
    <div class="wrapped-card">
      <div class="wrapped-kicker">PULSE WRAPPED • TVŮJ PŘEHLED</div>
      <div class="wrapped-headline">${formatListenMinutes(ins.totSec)} &amp; ${ins.totPlays} přehrání</div>
      <div class="wrapped-grid">
        <div class="wrapped-box">
          <div class="wrapped-box-lbl">Top skladba</div>
          <div class="wrapped-box-val ellipsis">${topSong ? escapeHtml(topSong.song.title) : "Zatím žádná"}</div>
          <div class="wrapped-box-sub ellipsis">${topSong ? `${escapeHtml(topSong.song.artist || "Neznámý")} • ${formatListenMinutes(topSong.totalSeconds)}` : "–"}</div>
        </div>
        <div class="wrapped-box">
          <div class="wrapped-box-lbl">Top interpret</div>
          <div class="wrapped-box-val ellipsis">${topArtist ? escapeHtml(topArtist.name) : "Zatím žádný"}</div>
          <div class="wrapped-box-sub">${topArtist ? `${formatListenMinutes(topArtist.seconds)} • ${topArtist.plays}×` : "–"}</div>
        </div>
        <div class="wrapped-box">
          <div class="wrapped-box-lbl">Průměrné tempo</div>
          <div class="wrapped-box-val ellipsis">${avgBpm ? `${avgBpm} BPM` : "Nezjištěno"}</div>
          <div class="wrapped-box-sub">${bpmsAll.length ? `${bpmsAll.length} z ${state.songs.length} skladeb` : "Zjisti BPM v Nastavení"}</div>
        </div>
        <div class="wrapped-box">
          <div class="wrapped-box-lbl">Styl &amp; série</div>
          <div class="wrapped-box-val">${vibeDesc}</div>
          <div class="wrapped-box-sub">Špička ${peakLabel} • ${ins.streak} d</div>
        </div>
      </div>
    </div>`;

  $("statsTabs").querySelectorAll(".chip").forEach((b) => b.classList.toggle("active", b.dataset.statsTab === state.statsActiveTab));
  const pMap = { overview: "statsPanelOverview", artists: "statsPanelArtists", activity: "statsPanelActivity", wrapped: "statsPanelWrapped" };
  Object.entries(pMap).forEach(([k, id]) => $(id)?.classList.toggle("active", state.statsActiveTab === k));
  $("statsChartRange").querySelectorAll(".chip").forEach((b) => b.classList.toggle("active", Number(b.dataset.range) === state.statsChartDays));
}

async function shareWrappedSummary() {
  const ins = computeStatsInsights();
  const topSong = ins.topSongs[0], topArtist = ins.topArtists[0];
  const bpmsAll = state.songs.map((s) => Number(s.bpm || 0)).filter((v) => v > 0);
  const avgBpm = bpmsAll.length ? Math.round(bpmsAll.reduce((a, b) => a + b, 0) / bpmsAll.length) : 0;
  const txt = [
    "Pulse Wrapped",
    `Celkem: ${formatListenMinutes(ins.totSec)} (${ins.totPlays} přehrání, série ${ins.streak} dní)`,
    topSong ? `Top skladba: ${topSong.song.artist ? `${topSong.song.artist} – ` : ""}${topSong.song.title} (${formatListenMinutes(topSong.totalSeconds)})` : "",
    topArtist ? `Top interpret: ${topArtist.name} (${formatListenMinutes(topArtist.seconds)})` : "",
    avgBpm ? `Průměrné tempo: ${avgBpm} BPM` : "",
  ].filter(Boolean).join("\n");
  await shareTextSmart(txt, "Pulse Wrapped");
}

function openStatsSheet() {
  if (USE_NATIVE_AUDIO && typeof window.AndroidApp.nativeGetStatsJson === "function") {
    try {
      const raw = window.AndroidApp.nativeGetStatsJson();
      if (raw && raw.startsWith("{")) state.stats = JSON.parse(raw);
    } catch {}
  }
  renderStatsSheet();
  triggerHaptic("light");
  $("statsSheet").classList.add("open");
}

function closeStatsSheet() {
  $("statsSheet").classList.remove("open");
}

let activeLyricSheetCtx = null;
function openLyricActionSheet(lineIdx = null) {
  const song = getSongById(state.playingId || state.selectedId);
  if (!song || !song.lyrics?.trim()) { showToast("Skladba nemá žádné lyrics.", true); return; }
  const parsed = parseLyrics(song.lyrics);
  const selectedLang = getSelectedTranslateLang();
  const ck = selectedLang ? getTranslationCacheKey(song, selectedLang) : "";
  const cachedTr = ck ? state.translationCache[ck] : null;
  const showTr = Boolean(cachedTr && state.activeTranslationLang === selectedLang && state.translationMode !== "original");

  let idx = lineIdx;
  if (idx === null || idx < 0 || !parsed.lines[idx] || parsed.lines[idx].isEmpty) {
    idx = state.activeLyricIdx >= 0 && parsed.lines[state.activeLyricIdx] && !parsed.lines[state.activeLyricIdx].isEmpty
      ? state.activeLyricIdx
      : parsed.lines.findIndex((l) => !l.isEmpty);
  }
  const lineObj = idx >= 0 ? parsed.lines[idx] : null;
  const origText = lineObj ? lineObj.text : "";
  const trText = showTr && idx >= 0 && cachedTr[idx] ? cachedTr[idx] : "";
  const displayLine = state.translationMode === "only" && trText ? trText : origText;
  const subLine = state.translationMode === "both" && trText && trText !== origText ? trText : "";
  const songLabel = `${song.artist ? `${song.artist} – ` : ""}${song.title || "Bez názvu"}`;

  activeLyricSheetCtx = { song, idx, displayLine, subLine, songLabel, parsed };
  $("lyricActionQuote").innerHTML = `
    <div>„${escapeHtml(displayLine || song.title)}“</div>
    ${subLine ? `<div class="lyric-quote-sub">${escapeHtml(subLine)}</div>` : ""}
    <div class="lyric-quote-meta">${escapeHtml(songLabel)}</div>
  `;
  $("lyricActionSeekBtn").style.display = idx >= 0 && song.audioFile ? "flex" : "none";
  triggerHaptic("medium");
  $("lyricActionSheet").classList.add("open");
}

function closeLyricActionSheet() {
  $("lyricActionSheet").classList.remove("open");
  activeLyricSheetCtx = null;
}

function refreshClipboardUrlPill(btnId, inputId) {
  const btn = $(btnId);
  if (!btn) return;
  btn.style.display = "none";
  btn.dataset.clipUrl = "";
  if (!state.settings.clipboardUrlPrompt) return;

  const showIfUrl = (raw) => {
    const text = String(raw || "").trim();
    const match = text.match(/https?:\/\/[^\s"'<>]+/i);
    if (!match) return;
    const url = match[0];
    if ($(inputId)?.value?.trim() === url) return;
    btn.dataset.clipUrl = url;
    const shortUrl = url.length > 46 ? url.slice(0, 46) + "..." : url;
    btn.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path><rect x="8" y="2" width="8" height="4" rx="1"></rect></svg><span class="ellipsis">Vložit ze schránky: ${escapeHtml(shortUrl)}</span>`;
    btn.style.display = "flex";
  };

  if (IS_NATIVE_ANDROID && typeof window.AndroidApp.getClipboardText === "function") {
    try { showIfUrl(window.AndroidApp.getClipboardText()); } catch {}
  } else if (navigator.clipboard?.readText) {
    navigator.clipboard.readText().then(showIfUrl).catch(() => {});
  }
}

// ===================== CUSTOM IN-APP SELECT & CONFIRM SHEETS =====================
let customSelectCallback = null;
function openCustomSelect(title, options, currentVal, onSelect) {
  $("customSelectTitle").textContent = title;
  customSelectCallback = onSelect;
  $("customSelectList").innerHTML = options.map((opt) => {
    const selected = String(opt.value) === String(currentVal);
    return `
      <button type="button" class="action-item${selected ? " selected" : ""}" data-select-val="${escapeHtml(opt.value)}">
        <div style="min-width:0;flex:1;">
          <div>${escapeHtml(opt.label)}</div>
          ${opt.sub ? `<div class="action-item-sub">${escapeHtml(opt.sub)}</div>` : ""}
        </div>
        ${selected ? `<span class="action-check">${ICONS.check(17)}</span>` : ""}
      </button>`;
  }).join("");
  $("customSelectSheet").classList.add("open");
}

function closeCustomSelect() {
  $("customSelectSheet").classList.remove("open");
  customSelectCallback = null;
}

let pendingConfirmAction = null;
function openConfirmSheet({ title, descHtml, confirmLabel = "Smazat", onConfirm }) {
  $("deleteModalTitle").textContent = title;
  $("deleteModalDesc").innerHTML = descHtml;
  $("confirmDeleteBtn").textContent = confirmLabel;
  pendingConfirmAction = onConfirm;
  $("deleteModal").classList.add("open");
}

function closeConfirmSheet() {
  $("deleteModal").classList.remove("open");
  pendingConfirmAction = null;
}

// ===================== NAVIGATION, SEARCH DRAWER & MENU =====================
function switchTab(tabName) {
  if (tabName === "Library" && state.activeTab === "Library") {
    const lv = $("viewLibrary");
    if (lv && lv.scrollTop > 40) {
      lv.scrollTo({ top: 0, behavior: state.settings.lightweightMode ? "auto" : "smooth" });
      return;
    }
  }
  const order = ["Library", "Playlists", "Settings"];
  const prevIdx = order.indexOf(state.activeTab);
  const nextIdx = order.indexOf(tabName);
  const dirClass = prevIdx >= 0 && nextIdx >= 0 && prevIdx !== nextIdx
    ? (nextIdx > prevIdx ? "swipe-in-right" : "swipe-in-left")
    : "";
  state.activeTab = tabName;
  order.forEach((t) => {
    const el = $(`view${t}`);
    if (!el) return;
    el.classList.remove("swipe-in-right", "swipe-in-left");
    const isAct = t === tabName;
    el.classList.toggle("active", isAct);
    if (isAct && dirClass && !state.settings.lightweightMode) {
      void el.offsetWidth;
      el.classList.add(dirClass);
    }
  });
  $("bottomNav").querySelectorAll(".nav-tab").forEach((b) => {
    b.classList.toggle("active", b.dataset.tab === tabName);
  });
  if (tabName === "Settings") {
    loadNetworkInfo();
    $("offlineCountLabel").textContent = String(state.songs.length);
    renderCoverGradientPicker();
    refreshStorageInfo();
  }
  $("scrollTopBtn")?.classList.toggle("visible", tabName === "Library" && ($("viewLibrary")?.scrollTop || 0) > 420);
  saveUiSession();
}

function openSearchDrawer() {
  state.searchOpen = true;
  $("searchDrawer").classList.add("open");
  renderSearch();
  setTimeout(() => $("searchInput").focus(), 140);
}

function closeSearchDrawer() {
  state.searchOpen = false;
  $("searchInput").blur();
  $("searchDrawer").classList.remove("open");
}

function openMainMenu() {
  $("mainMenuSheet").classList.add("open");
}

function closeMainMenu() {
  $("mainMenuSheet").classList.remove("open");
}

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

function openSyncSheet() {
  $("syncPcUrlInput").value = state.settings.syncPcUrl || "";
  $("syncPinInput").value = state.settings.syncPin || "";
  const m = state.pcSyncMode || "merge";
  if ($("syncModeLabel")) $("syncModeLabel").textContent = optionLabel("syncMode", m);
  if ($("syncStartBtn") && !$("syncStartBtn").disabled) $("syncStartBtn").textContent = syncActionBtnLabel(m);
  $("syncPreviewBox").style.display = "none";
  $("syncSheet").classList.add("open");
  pollSyncStatus(true);
}

async function pasteSyncFromClipboard() {
  let raw = "";
  if (IS_NATIVE_ANDROID && typeof window.AndroidApp.getClipboardText === "function") {
    try { raw = window.AndroidApp.getClipboardText() || ""; } catch {}
  } else if (navigator.clipboard?.readText) {
    try { raw = await navigator.clipboard.readText(); } catch {}
  }
  const parsed = parseSyncConnectString(raw);
  if (parsed) {
    $("syncPcUrlInput").value = parsed.url;
    if (parsed.pin) $("syncPinInput").value = parsed.pin;
    showToast(parsed.pin ? "Adresa i PIN vloženy" : "Adresa PC vložena");
  } else if (/^\d{6}$/.test(raw.trim())) {
    $("syncPinInput").value = raw.trim();
    showToast("PIN vložen");
  } else {
    showToast("Ve schránce nebyl nalezen kód synchronizace.", true);
  }
}

function getSyncUrlAndPin() {
  let rawUrl = $("syncPcUrlInput").value.trim();
  let pin = $("syncPinInput").value.trim();
  const parsed = parseSyncConnectString(rawUrl);
  if (parsed && rawUrl.toLowerCase().startsWith("pulse-sync://")) {
    rawUrl = parsed.url;
    if (!pin && parsed.pin) { pin = parsed.pin; $("syncPinInput").value = pin; }
  } else if (rawUrl && !/^https?:\/\//i.test(rawUrl)) {
    const isLocalIp = /^(?:\d{1,3}\.){3}\d{1,3}(?:[:.\s\d]+)?(?:\/.*)?$/.test(rawUrl) || /^localhost(?:[:.\s\d]+)?/i.test(rawUrl);
    rawUrl = `${isLocalIp ? "http" : "https"}://${rawUrl}`;
  }
  rawUrl = rawUrl
    .replace(/:(\d{2})[:.\s](\d{2})(?=\/|$)/, ":$1$2")
    .replace(/^(http:\/\/(?:\d{1,3}\.){3}\d{1,3})\/?$/i, "$1:8080")
    .replace(/\/+$/, "");
  if (rawUrl) $("syncPcUrlInput").value = rawUrl;
  return { url: rawUrl, pin };
}

async function discoverPcOnLan() {
  const btn = $("syncDiscoverBtn"), box = $("syncPreviewBox");
  btn.disabled = true; btn.textContent = "Hledám PC...";
  box.style.display = "block"; box.textContent = "Prohledávám Wi-Fi síť (port 8080)...";
  try {
    const r = await fetch("/api/sync/discover", { method: "POST" });
    const d = await r.json();
    const list = Array.isArray(d.found) ? d.found : [];
    if (list.length > 0) {
      $("syncPcUrlInput").value = list[0].url;
      state.settings.syncPcUrl = list[0].url; saveSettings(true);
      box.innerHTML = `Nalezeno <strong>${escapeHtml(list[0].app || "Pulse Desktop")}</strong> na <code>${escapeHtml(list[0].url)}</code> (${list[0].songCount} skladeb). Zadej PIN z PC a klepni na Sloučit.`;
      triggerHaptic("light");
      showToast(`PC nalezeno: ${list[0].url}`);
    } else {
      box.textContent = d.error || "Žádné PC s Pulse na této Wi-Fi nenalezeno. Zapni Sync na PC a klikni tam na „Povolit ve Windows Firewallu“.";
    }
  } catch (err) {
    box.textContent = `Chyba hledání: ${err.message}`;
  } finally {
    btn.disabled = false; btn.textContent = "Najít PC na Wi-Fi";
  }
}

async function previewPcSync() {
  const { url, pin } = getSyncUrlAndPin();
  if (!url || !pin) { showToast("Zadej adresu PC i 6místný PIN.", true); return; }
  state.settings.syncPcUrl = url; state.settings.syncPin = pin; saveSettings(true);
  const btn = $("syncPreviewBtn"), box = $("syncPreviewBox");
  btn.disabled = true; btn.textContent = "Kontroluji...";
  box.style.display = "block"; box.textContent = "Připojuji se k PC a porovnávám knihovny...";
  try {
    const r = await fetch("/api/sync/preview", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, pin }) });
    const d = await r.json();
    if (!r.ok || d.error) throw new Error(d.error || "Nelze se připojit k PC.");
    const parts = [
      `↓ Nové z PC: <strong>${d.toDownload ?? 0}</strong>`,
      `↑ Nové z mobilu: <strong>${d.toUpload ?? 0}</strong>`,
      `⇄ BPM/metadata: <strong>${d.metaChanges ?? 0}</strong>`,
      `🔧 Soubory k opravě: <strong>${d.fileRepairs ?? 0}</strong>`,
    ];
    box.innerHTML = `Připojeno k <strong>${escapeHtml(d.pcApp || "PC")}</strong> (Sync v${d.protocol || 2} · ${d.pcSongCount} na PC / ${d.mobileSongCount} v mobilu)<br/>${parts.join(" • ")}`;
    triggerHaptic("light");
  } catch (err) {
    box.textContent = `Chyba: ${err.message}`;
  } finally {
    btn.disabled = false; btn.textContent = "Zkontrolovat";
  }
}

async function startPcSync() {
  const { url, pin } = getSyncUrlAndPin();
  const mode = state.pcSyncMode || "merge";
  if (!url || !pin) { showToast("Zadej adresu PC i 6místný PIN.", true); return; }
  state.settings.syncPcUrl = url; state.settings.syncPin = pin; saveSettings(true);
  $("syncStartBtn").disabled = true; $("syncStartBtn").textContent = "Spouštím...";
  $("syncStatusBox").style.display = "flex"; $("syncProgressFill").style.width = "8%";
  $("syncStatusText").textContent = "Spouštím Sync v2 s PC...";
  if ($("syncErrorsBox")) { $("syncErrorsBox").style.display = "none"; $("syncErrorsBox").innerHTML = ""; }
  try {
    const r = await fetch("/api/sync/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, pin, mode }) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "Nepodařilo se spustit sync");
    clearInterval(syncPollTimer);
    syncPollTimer = setInterval(() => pollSyncStatus(false), 1000);
    pollSyncStatus(false);
    showToast("Synchronizace běží na pozadí");
  } catch (err) {
    $("syncStatusText").textContent = `Chyba: ${err.message}`;
    $("syncStartBtn").disabled = false; $("syncStartBtn").textContent = syncActionBtnLabel(state.pcSyncMode || "merge");
  }
}

async function pollSyncStatus(onlyRunning = false) {
  try {
    const r = await fetch("/api/sync/status"); if (!r.ok) return;
    const st = await r.json();
    if (onlyRunning && st.state !== "running") {
      if (st.state === "done" || st.state === "error") updateBgTaskCorner("sync", st);
      return;
    }
    updateBgTaskCorner("sync", st);
    const box = $("syncStatusBox"), txt = $("syncStatusText"), fill = $("syncProgressFill"), btn = $("syncStartBtn"), cancelBtn = $("syncCancelBtn"), errBox = $("syncErrorsBox");
    const renderSyncErrors = (list) => {
      if (!errBox) return;
      if (Array.isArray(list) && list.length > 0) {
        errBox.style.display = "block";
        errBox.innerHTML = `<strong>Chyby (${list.length}):</strong><br/>` + list.map((e) => `• ${escapeHtml(e)}`).join("<br/>");
      } else {
        errBox.style.display = "none";
        errBox.innerHTML = "";
      }
    };
    const countsLine = `↓ ${st.downloaded || 0} • ↑ ${st.uploaded || 0} • ⇄ ${st.metaUpdated || 0} • opraveno: ${st.repaired || 0} • chyby: ${st.failed || 0}`;
    if (st.state === "running") {
      box.style.display = "flex";
      const pct = st.total > 0 ? Math.min(99, Math.round((st.current / st.total) * 100)) : 10;
      fill.style.width = `${pct}%`;
      txt.innerHTML = `${escapeHtml(st.phase || "Synchronizuji")}: ${st.current}/${st.total} (${pct}%) — ${escapeHtml(st.currentItem || "")}<br/><span style="color:var(--text-secondary);font-size:0.73rem;">${countsLine}</span>`;
      btn.disabled = true; btn.textContent = "Synchronizuji...";
      if (cancelBtn) cancelBtn.style.display = "inline-flex";
      renderSyncErrors(st.errors);
      if (!syncPollTimer) syncPollTimer = setInterval(() => pollSyncStatus(false), 1000);
    } else if (st.state === "done" || st.state === "error" || st.state === "cancelled") {
      clearInterval(syncPollTimer); syncPollTimer = null;
      if (cancelBtn) cancelBtn.style.display = "none";
      box.style.display = "flex";
      fill.style.width = st.state === "done" ? "100%" : "0%";
      txt.innerHTML = st.state === "done"
        ? `Hotovo! ${escapeHtml(st.summary || "")}<br/><span style="color:var(--text-secondary);font-size:0.73rem;">${countsLine}</span>`
        : st.state === "cancelled"
          ? `Synchronizace zrušena (${countsLine}).`
          : `Chyba: ${escapeHtml(st.error || "neznámá chyba")}`;
      btn.disabled = false; btn.textContent = syncActionBtnLabel(state.pcSyncMode || "merge");
      renderSyncErrors(st.errors);
      if (st.state === "done" || (st.state === "cancelled" && ((st.downloaded || 0) > 0 || (st.repaired || 0) > 0))) {
        coverPaletteCache.clear();
        dynamicColorCache.clear();
        lastAppliedColorKey = "";
        await refreshSongsAndPlaylistsOnly();
        try { const sr = await fetch("/api/stats"); if (sr.ok) state.stats = await sr.json(); } catch {}
        if (typeof updateAutoTagCoverageBadge === "function") updateAutoTagCoverageBadge();
        updateSettingsStatsPreview();
        renderNowPlaying();
        applyDynamicColor(getSongById(state.playingId || state.selectedId));
        if (st.state === "done") {
          const failTxt = st.failed > 0 ? `, chyby: ${st.failed}` : "";
          showToast(`Sync v2 hotov (${st.downloaded || 0}↓ / ${st.uploaded || 0}↑ / ${st.metaUpdated || 0}⇄${failTxt})`, (st.failed || 0) > 0);
        }
      }
    }
  } catch {}
}

async function refreshSongsAndPlaylistsOnly() {
  try {
    const [songsRes, plRes] = await Promise.all([
      fetch("/api/songs"),
      fetch("/api/playlists").catch(() => null),
    ]);
    if (songsRes.ok) { state.songs = await songsRes.json(); rebuildSongIndex(); }
    if (plRes && plRes.ok) state.playlists = await plRes.json();
    if (USE_NATIVE_AUDIO) { try { window.AndroidApp.nativeReloadLibrary(); } catch {} }
    $("offlineCountLabel").textContent = String(state.songs.length);
    renderAllSongLists();
  } catch {}
}

// ===================== RENDER SONG LISTS & PLAYLISTS =====================
function songRowHtml(song, opts = {}) {
  const isPlaying = state.playingId === song.id && !isAudioPaused();
  const isCurrent = state.playingId === song.id;
  const hasLrc = /\[\d{1,2}:\d{2}/.test(song.lyrics || "");
  const hasLyrics = Boolean(song.lyrics && song.lyrics.trim());
  const st = getSongStat(song.id);
  const timeBadge = st.totalSeconds >= 60 || st.playCount > 0
    ? `<span class="tiny-badge time-stat">${formatListenMinutes(st.totalSeconds)}</span>`
    : "";

  const reorderHtml = opts.reorder ? `
    <div class="reorder-btns">
      <button type="button" class="reorder-btn" data-move="up" data-id="${escapeHtml(song.id)}" title="Posunout nahoru">${ICONS.chevUp(13)}</button>
      <button type="button" class="reorder-btn" data-move="down" data-id="${escapeHtml(song.id)}" title="Posunout dolů">${ICONS.chevDown(13)}</button>
    </div>` : "";

  return `
    <div class="song-row${isCurrent ? " playing" : ""}" data-song-id="${escapeHtml(song.id)}">
      <div class="row-cover">${renderCoverHtml(song, 22)}</div>
      <div class="row-info">
        <div class="row-title">
          <span class="row-playing-dot" style="color:var(--accent);display:${isPlaying ? "inline-flex" : "none"};flex-shrink:0;">${ICONS.play(12)}</span>
          <span class="ellipsis">${escapeHtml(song.title || "Bez názvu")}</span>
        </div>
        <div class="row-artist ellipsis">${escapeHtml(song.artist || "Neznámý interpret")}${song.album ? ` • ${escapeHtml(song.album)}` : ""}</div>
        <div class="row-badges">
          ${state.settings.showBpmBadges ? `<span class="tiny-badge bpm-badge${getValidBpm(song) ? "" : " bpm-empty"}">${escapeHtml(formatBpmText(song))}</span>` : ""}
          ${hasLrc ? `<span class="tiny-badge synced">LRC</span>` : hasLyrics ? `<span class="tiny-badge">Lyrics</span>` : ""}
          ${timeBadge}
        </div>
      </div>
      ${reorderHtml}
      <button type="button" class="more-btn" data-more-id="${escapeHtml(song.id)}" title="Možnosti">${ICONS.more(18)}</button>
    </div>`;
}

function songCardHtml(song) {
  const isPlaying = state.playingId === song.id && !isAudioPaused();
  const isCurrent = state.playingId === song.id;
  const st = getSongStat(song.id);
  const timePill = st.totalSeconds >= 60 ? `<span class="card-time-pill">${formatListenMinutes(st.totalSeconds)}</span>` : "";
  return `
    <div class="song-card${isCurrent ? " playing" : ""}" data-song-id="${escapeHtml(song.id)}">
      <div class="card-cover">
        ${renderCoverHtml(song, 34)}
        ${timePill}
        <button type="button" class="card-play-fab" data-play-id="${escapeHtml(song.id)}" title="Přehrát">
          ${isPlaying ? ICONS.pause(16) : ICONS.play(16)}
        </button>
      </div>
      <div class="card-meta-row">
        <div class="card-meta">
          <div class="card-title ellipsis">${escapeHtml(song.title || "Bez názvu")}</div>
          <div class="card-artist ellipsis">${escapeHtml(song.artist || "Neznámý interpret")}</div>
        </div>
        <button type="button" class="more-btn" data-more-id="${escapeHtml(song.id)}" title="Možnosti">${ICONS.more(17)}</button>
      </div>
    </div>`;
}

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
    container.innerHTML = `<div class="empty-state">Zatím nemáš žádné přehrání pro tento filtr.<br/>Pusť si pár skladeb a objeví se zde!</div>`;
    return;
  }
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
    listEl.innerHTML = state.playlists.map((pl) => {
      const songs = getPlaylistSongs(pl.id);
      const firstCover = songs.find((s) => s.coverFile);
      const isSmart = Boolean(pl.smart && pl.rules);
      return `
        <div class="playlist-card" data-open-pl="${escapeHtml(pl.id)}">
          <div class="playlist-thumb" style="background:${gradientFor(pl.id)};color:rgba(255,255,255,0.85);">
            ${firstCover && showCovers() ? `<img class="cover-img" src="${escapeHtml(firstCover.coverFile)}?v=${encodeURIComponent(getCoverVersion(firstCover))}" alt="" decoding="async" />` : (isSmart ? ICONS.sparkle(22) : ICONS.music(22))}
          </div>
          <div class="playlist-meta">
            <div class="playlist-name ellipsis">${escapeHtml(pl.name)}${isSmart ? `<span class="smart-pl-badge">SMART</span>` : ""}</div>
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
    if (f === "audio" && !s.audioFile) return false;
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
  const lyricsEl = $("detailLyrics");
  const badgeEl = $("syncBadge");
  const syncBtn = $("syncLyricsBtn");
  const toolbar = $("syncToolbar");
  const trBar = $("translateBar");
  const trModes = $("translateModes");

  if (!song || !song.lyrics || !song.lyrics.trim()) {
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
  trBar.classList.add("visible");

  const selectedLang = getSelectedTranslateLang();
  const cacheKey = selectedLang ? getTranslationCacheKey(song, selectedLang) : "";
  const cachedLines = cacheKey ? state.translationCache[cacheKey] : null;
  const showTr = Boolean(cachedLines && state.activeTranslationLang === selectedLang && state.translationMode !== "original");

  trModes.classList.toggle("visible", Boolean(cachedLines && state.activeTranslationLang === selectedLang));
  trModes.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.dataset.trMode === state.translationMode));

  const key = `${song.id}::${song.lyrics}::${showTr ? `${selectedLang}:${state.translationMode}` : "orig"}`;
  if (forceRebuild || state.renderedLyricsKey !== key) {
    state.parsedLyrics = parseLyrics(song.lyrics);
    state.renderedLyricsKey = key;
    state.activeLyricIdx = -1;

    const isLrc = state.parsedLyrics.mode === "lrc";
    badgeEl.style.display = "inline-flex";
    badgeEl.className = "sync-badge " + (isLrc ? "synced" : "auto");
    badgeEl.innerHTML = isLrc ? ICONS.check(13) : ICONS.clock(13);
    badgeEl.title = isLrc ? "Synchronizované LRC lyrics" : "Automatický odhad času";
    syncBtn.style.display = song.audioFile ? "inline-flex" : "none";
    $("syncLyricsBtnText").textContent = isLrc ? "Přesync" : "Sync";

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
  const cachedLines = cacheKey ? state.translationCache[cacheKey] : null;
  const showTr = Boolean(cachedLines && state.activeTranslationLang === selectedLang && state.translationMode !== "original");
  const fsTrBtn = $("fsTranslateBtn"), fsTrLbl = $("fsTranslateLabel");
  if (fsTrBtn) {
    fsTrBtn.classList.toggle("active", showTr);
    fsTrBtn.disabled = !song.lyrics?.trim();
  }
  if (fsTrLbl && !fsTrBtn?.dataset.loading) fsTrLbl.textContent = showTr ? "Originál" : "Přeložit";

  const key = `${song.id}::${song.lyrics || ""}::${showTr ? `${selectedLang}:${state.translationMode}` : "orig"}`;
  if (force || fsRenderedKey !== key) {
    fsRenderedKey = key;
    if (!song.lyrics?.trim()) {
      $("fsLyricsContent").innerHTML = `<div class="fs-lyric-line" style="cursor:default;">Tato písnička nemá zadané lyrics.</div>`;
    } else {
      const parsed = parseLyrics(song.lyrics);
      if (!state.parsedLyrics) state.parsedLyrics = parsed;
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

function applyPlayerStyle() {
  const isVinyl = (state.settings.playerStyle || "classic") === "vinyl";
  document.body.classList.toggle("player-vinyl", isVinyl);
  const btn = $("npStyleToggleBtn");
  const lbl = $("npStyleToggleLabel");
  if (btn) btn.classList.toggle("active", isVinyl);
  if (lbl) lbl.textContent = isVinyl ? "Klasický" : "Vinyl";
  syncVinylSpinSpeed();
}

function syncVinylSpinSpeed() {
  const rate = Math.max(0.45, Math.min(2.2, Number(audioEl.playbackRate) || 1));
  document.documentElement.style.setProperty("--vinyl-spin-dur", `${(8 / rate).toFixed(2)}s`);
  document.body.classList.toggle("is-playing", Boolean(state.playingId && !isAudioPaused()));
}

let fsStyleAnimTimer = null;
function applyFsStyle(styleVal = null) {
  const allowed = ["lyrics", "vinyl", "poster", "zen"];
  const ov = $("fsLyricsOverlay");
  const prev = ov?.dataset.fsStyle || state.settings.fsStyle || "lyrics";
  const next = allowed.includes(styleVal) ? styleVal : (allowed.includes(state.settings.fsStyle) ? state.settings.fsStyle : "lyrics");
  state.settings.fsStyle = next;
  if (ov) {
    ov.dataset.fsStyle = next;
    if (state.fsLyricsOpen && prev !== next && !state.settings.lightweightMode) {
      ov.classList.remove("fs-style-anim");
      void ov.offsetWidth;
      ov.classList.add("fs-style-anim");
      clearTimeout(fsStyleAnimTimer);
      fsStyleAnimTimer = setTimeout(() => ov.classList.remove("fs-style-anim"), 460);
    }
  }
  $("fsStyleTabs")?.querySelectorAll("[data-fs-style]").forEach((b) => b.classList.toggle("active", b.dataset.fsStyle === next));
  if (state.fsLyricsOpen && next !== "zen") {
    requestAnimationFrame(() => syncFsActiveLyric(state.activeLyricIdx, true));
  }
}

function openFsLyrics(styleOverride = null) {
  const song = getSongById(state.playingId || state.selectedId);
  if (!song) { showToast("Nejprve vyber písničku.", true); return; }
  state.fsLyricsOpen = true;
  $("fsLyricsOverlay").classList.add("open");
  setAndroidKeepScreenOn(state.settings.keepScreenAwake !== false);
  vizSizeCache.delete("fsVisualizerCanvas");
  applyFsStyle(styleOverride || state.settings.fsStyle || state.settings.fsDefaultStyle || "lyrics");
  syncFsVizLabel();
  lastSeekPctStr = "";
  lastSeekCurStr = "";
  lastSeekTotStr = "";
  updateSeekbarUI();
  renderFsLyrics(true);
  requestAnimationFrame(() => syncFsActiveLyric(state.activeLyricIdx, true));
  scheduleAutoTranslate(song);
  if (USE_NATIVE_AUDIO && state.settings.lightweightMode && nativeAudio.playing) { stopNativePoll(); startNativePoll(); }
  if (!isAudioPaused()) startAnimationLoop();
}

function closeFsGradPopover() {
  $("fsGradPopover")?.classList.remove("open");
  $("fsColorsBtn")?.classList.remove("active");
}

function closeFsLyrics() {
  closeFsGradPopover();
  $("fsUpNextCard")?.classList.remove("visible");
  state.fsLyricsOpen = false;
  $("fsLyricsOverlay").classList.remove("open");
  setAndroidKeepScreenOn(false);
  releaseCanvas("fsVisualizerCanvas");
  if (USE_NATIVE_AUDIO && state.settings.lightweightMode && nativeAudio.playing) { stopNativePoll(); startNativePoll(); }
}

// ===================== PLAYBACK, SHUFFLE (100% FULL CYCLE + 80% CROSS-CYCLE COOLDOWN + PERSISTENT HISTORY), QUEUE, A-B LOOP =====================
function getPlayableQueue() {
  const base = state.playQueuePlaylistId ? getPlaylistSongs(state.playQueuePlaylistId) : sortSongsList(state.songs);
  return base.filter((s) => s.audioFile);
}

function randInt(max) {
  if (max <= 1) return 0;
  if (window.crypto?.getRandomValues) {
    const buf = new Uint32Array(1);
    const lim = Math.floor(0x100000000 / max) * max;
    let r = 0;
    do { window.crypto.getRandomValues(buf); r = buf[0]; } while (r >= lim);
    return r % max;
  }
  return Math.floor(Math.random() * max);
}

const getShuffleQueueKey = () => state.playQueuePlaylistId || "__all__";
let shuffleStateDirty = false;

function persistShuffleState(force = false) {
  if (!force && state.isBackground) {
    shuffleStateDirty = true;
    return;
  }
  if (force && !shuffleStateDirty && !state.shuffleHistory.length) return;
  shuffleStateDirty = false;
  try {
    const maxH = Math.max(500, state.songs.length * 2);
    const hist = state.shuffleHistory.slice(-maxH);
    const shift = state.shuffleHistory.length - hist.length;
    const cur = Math.max(-1, Math.min(hist.length - 1, state.shuffleCursor - shift));
    localStorage.setItem("songapp_mobile_shuffle_state", JSON.stringify({ history: hist, cursor: cur, bags: state.shuffleBags }));
  } catch {}
}

function restoreShuffleState() {
  try {
    const raw = JSON.parse(localStorage.getItem("songapp_mobile_shuffle_state") || "null");
    if (!raw || typeof raw !== "object") return;
    if (Array.isArray(raw.history)) {
      const valid = raw.history.filter((id) => songMap.has(id));
      state.shuffleHistory = valid;
      const c = Number(raw.cursor);
      state.shuffleCursor = valid.length ? (isFinite(c) && c >= 0 ? Math.min(valid.length - 1, c) : valid.length - 1) : -1;
    }
    if (raw.bags && typeof raw.bags === "object") {
      const cleaned = {};
      for (const [k, arr] of Object.entries(raw.bags)) {
        if (Array.isArray(arr)) cleaned[k] = arr.filter((id) => songMap.has(id));
      }
      state.shuffleBags = cleaned;
    }
  } catch {}
}

function markPlayedInShuffleBag(id, qKey = getShuffleQueueKey()) {
  if (!id) return;
  const cur = Array.isArray(state.shuffleBags[qKey]) ? state.shuffleBags[qKey] : [];
  if (!cur.includes(id)) {
    cur.push(id);
    state.shuffleBags[qKey] = cur;
  }
}

function recordShuffleHistory(id) {
  if (!id) return;
  markPlayedInShuffleBag(id);
  if (state.shuffleCursor >= 0 && state.shuffleHistory[state.shuffleCursor] === id) { persistShuffleState(); return; }
  if (state.shuffleCursor >= 0 && state.shuffleCursor < state.shuffleHistory.length - 1) {
    state.shuffleHistory = state.shuffleHistory.slice(0, state.shuffleCursor + 1);
  }
  state.shuffleHistory.push(id);
  const maxHist = Math.max(500, state.songs.length * 2);
  if (state.shuffleHistory.length > maxHist) {
    state.shuffleHistory.splice(0, state.shuffleHistory.length - maxHist);
  }
  state.shuffleCursor = state.shuffleHistory.length - 1;
  persistShuffleState();
}

function ensureCurrentInShuffleHistory() {
  if (state.playingId && (state.shuffleCursor < 0 || state.shuffleHistory[state.shuffleCursor] !== state.playingId)) {
    recordShuffleHistory(state.playingId);
  }
}

function ensureShufflePreview(playable, count = 20) {
  const n = playable.length;
  if (n <= 1) { state.shufflePreview = []; return []; }
  const qKey = getShuffleQueueKey();
  const playableIds = new Set(playable.map((s) => s.id));
  state.shufflePreview = (state.shufflePreview || []).filter((id) => playableIds.has(id) && id !== state.playingId);
  const want = Math.min(count, n - 1);
  if (state.shufflePreview.length >= want) return state.shufflePreview;

  const bagPlayed = new Set((Array.isArray(state.shuffleBags[qKey]) ? state.shuffleBags[qKey] : []).filter((id) => playableIds.has(id)));
  if (state.playingId && playableIds.has(state.playingId)) bagPlayed.add(state.playingId);
  state.shufflePreview.forEach((id) => bagPlayed.add(id));

  const noRepeatWindow = Math.min(n - 1, Math.max(1, Math.floor(n * 0.8)));
  const recentOrder = [];
  const startIdx = state.shuffleCursor >= 0 ? Math.min(state.shuffleCursor, state.shuffleHistory.length - 1) : state.shuffleHistory.length - 1;
  for (let i = Math.max(0, startIdx - noRepeatWindow); i <= startIdx; i++) {
    const sid = state.shuffleHistory[i];
    if (sid && playableIds.has(sid)) recentOrder.push(sid);
  }
  if (state.playingId && playableIds.has(state.playingId) && recentOrder[recentOrder.length - 1] !== state.playingId) recentOrder.push(state.playingId);
  state.shufflePreview.forEach((id) => recentOrder.push(id));

  let safety = 0;
  while (state.shufflePreview.length < want && safety++ < want * 4) {
    let unplayed = playable.filter((s) => !bagPlayed.has(s.id));
    if (!unplayed.length) {
      bagPlayed.clear();
      if (state.playingId) bagPlayed.add(state.playingId);
      state.shufflePreview.forEach((id) => bagPlayed.add(id));
      unplayed = playable.filter((s) => !bagPlayed.has(s.id));
      if (!unplayed.length) break;
    }
    const recentSet = new Set(recentOrder.slice(-noRepeatWindow));
    const prevSet = new Set(state.shufflePreview);
    let cands = unplayed.filter((s) => !recentSet.has(s.id) && !prevSet.has(s.id));
    if (!cands.length) cands = unplayed.filter((s) => !prevSet.has(s.id) && s.id !== state.playingId);
    if (!cands.length) cands = playable.filter((s) => !prevSet.has(s.id) && s.id !== state.playingId);
    if (!cands.length) break;
    const pick = cands[randInt(cands.length)];
    state.shufflePreview.push(pick.id);
    bagPlayed.add(pick.id);
    recentOrder.push(pick.id);
  }
  return state.shufflePreview;
}

function pickNextShuffleSong(playable) {
  const n = playable.length;
  if (n <= 1) return playable[0] || null;
  const qKey = getShuffleQueueKey();
  const playableIds = new Set(playable.map((s) => s.id));
  ensureShufflePreview(playable, 20);
  let pickId = null;
  while (state.shufflePreview.length) {
    const cand = state.shufflePreview.shift();
    if (cand && cand !== state.playingId && playableIds.has(cand)) { pickId = cand; break; }
  }
  const pick = (pickId && getSongById(pickId)) || playable[randInt(n)];
  if (pick) {
    const bag = new Set((Array.isArray(state.shuffleBags[qKey]) ? state.shuffleBags[qKey] : []).filter((id) => playableIds.has(id)));
    if (state.playingId && playableIds.has(state.playingId)) bag.add(state.playingId);
    bag.add(pick.id);
    if (bag.size >= n) state.shuffleBags[qKey] = [pick.id];
    else state.shuffleBags[qKey] = [...bag];
    persistShuffleState();
    ensureShufflePreview(playable, 20);
  }
  return pick;
}

function togglePlaySong(id, queuePlaylistId = undefined, recordHistory = true) {
  const song = getSongById(id);
  if (!song || !song.audioFile) { showToast("Tato písnička nemá audio soubor.", true); return; }

  const prevPl = state.playQueuePlaylistId;
  if (queuePlaylistId !== undefined) state.playQueuePlaylistId = queuePlaylistId;
  if (prevPl !== state.playQueuePlaylistId) state.shufflePreview = [];
  state.selectedId = id;
  triggerHaptic("light");

  if (USE_NATIVE_AUDIO) {
    applyDynamicColor(song);
    const qArg = queuePlaylistId === undefined ? "__KEEP__" : (queuePlaylistId || "");
    try { window.AndroidApp.nativePlaySong(id, qArg, Boolean(recordHistory)); } catch {}
    return;
  }

  if (state.playingId === id) {
    ensureAudioGraph();
    if (audioEl.paused) { userPauseUntilTs = 0; audioEl.play().catch(() => {}); }
    else { markIntentionalPause(); audioEl.pause(); }
    return;
  }

  flushJsListeningTime(true);
  jsPlayCountedId = null;
  state.playingId = id;
  state.loopA = null;
  state.loopB = null;
  state.parsedLyrics = null;
  state.renderedLyricsKey = "";
  state.activeLyricIdx = -1;
  cachedDetailLyricNodes = [];
  if (recordHistory) recordShuffleHistory(id);

  ensureAudioGraph();
  audioEl.src = song.audioFile;
  applyPitchRate();
  audioEl.play().catch(() => {});
  if (state.isBackground) {
    uiDirtyFromBackground = true;
    if (state.settings.rememberPlaybackState) {
      state.settings.lastSongId = id;
      state.settings.lastSongTime = 0;
    }
  } else {
    setSeekProgress(0);
    applyDynamicColor(song);
    syncSongListPlayingStates();
    renderPlayer();
    renderNowPlaying();
    if ($("queueSheet")?.classList.contains("open")) renderQueueSheet();
    if (state.fsLyricsOpen) renderFsLyrics(true);
    scheduleAutoTranslate(song);
  }
  updateMediaSession(song);
}

function playAdjacent(step, isAutoEnd = false) {
  if (USE_NATIVE_AUDIO) {
    triggerHaptic("light");
    try {
      if (step >= 0) window.AndroidApp.nativeNext();
      else window.AndroidApp.nativePrev();
    } catch {}
    return;
  }
  if (isAutoEnd && state.repeatMode === "one" && state.playingId) {
    audioEl.currentTime = 0;
    audioEl.play().catch(() => {});
    return;
  }
  if (step > 0 && state.upNextQueue.length > 0) {
    const nextId = state.upNextQueue.shift();
    renderQueuePill();
    if (state.npTab === "fx") renderUpNextList();
    if (getSongById(nextId)?.audioFile) { togglePlaySong(nextId); return; }
  }

  const playable = getPlayableQueue();
  if (!playable.length) return;

  if (state.shuffle) {
    ensureCurrentInShuffleHistory();
    if (step < 0) {
      // Navigate backward through remembered shuffle history
      for (let i = state.shuffleCursor - 1; i >= 0; i--) {
        const prevId = state.shuffleHistory[i];
        if (prevId && prevId !== state.playingId && getSongById(prevId)?.audioFile) {
          state.shuffleCursor = i;
          persistShuffleState();
          togglePlaySong(prevId, undefined, false);
          return;
        }
      }
      // At very start of history: restart current song if past 2s, else pick another and prepend so Next returns here
      if (state.playingId && isFinite(audioEl.currentTime) && audioEl.currentTime > 2) {
        audioEl.currentTime = 0;
        updateSeekbarUI();
        return;
      }
      const pick = pickNextShuffleSong(playable);
      if (pick) {
        state.shuffleHistory.unshift(pick.id);
        state.shuffleCursor = 0;
        persistShuffleState();
        togglePlaySong(pick.id, undefined, false);
      }
      return;
    }

    if (step > 0) {
      // If user previously stepped back in shuffle history, step forward to the exact remembered song first
      for (let i = state.shuffleCursor + 1; i < state.shuffleHistory.length; i++) {
        const nextId = state.shuffleHistory[i];
        if (nextId && nextId !== state.playingId && getSongById(nextId)?.audioFile) {
          state.shuffleCursor = i;
          persistShuffleState();
          togglePlaySong(nextId, undefined, false);
          return;
        }
      }
      const pick = pickNextShuffleSong(playable);
      if (pick) togglePlaySong(pick.id, undefined, true);
      return;
    }
  }

  const curIdx = playable.findIndex((s) => s.id === state.playingId);
  let nextIdx = curIdx < 0 ? 0 : curIdx + step;
  if (nextIdx >= playable.length) {
    if (state.repeatMode === "all" || !isAutoEnd) nextIdx = 0;
    else return;
  }
  if (nextIdx < 0) nextIdx = playable.length - 1;
  togglePlaySong(playable[nextIdx].id);
}

function enqueueUpNext(songId) {
  const song = getSongById(songId);
  if (!song || !song.audioFile) { showToast("Písnička nemá audio.", true); return; }
  if (USE_NATIVE_AUDIO) {
    try { window.AndroidApp.nativeEnqueueUpNext(songId); } catch {}
  } else {
    state.upNextQueue.push(songId);
    renderQueuePill();
    renderUpNextList();
  }
  triggerHaptic("light");
  showToast(`Zařazeno jako další: ${song.title}`);
}

function renderQueuePill() {
  const n = state.upNextQueue.length;
  const badge = $("queuePillCount");
  if (badge) {
    badge.style.display = n > 0 ? "inline-flex" : "none";
    badge.textContent = String(n);
  }
  if ($("queueSheet")?.classList.contains("open")) renderQueueSheet();
}

function getUpcomingQueueSongs(limit = 20) {
  const playable = getPlayableQueue();
  if (!playable.length) return [];
  if (state.shuffle && playable.length > 1) {
    const out = [], seen = new Set();
    if (state.playingId) seen.add(state.playingId);
    if (state.shuffleCursor >= 0 && state.shuffleCursor < state.shuffleHistory.length - 1) {
      for (let i = state.shuffleCursor + 1; i < state.shuffleHistory.length && out.length < limit; i++) {
        const s = getSongById(state.shuffleHistory[i]);
        if (s?.audioFile && !seen.has(s.id)) { seen.add(s.id); out.push(s); }
      }
    }
    const previewIds = ensureShufflePreview(playable, limit);
    for (const id of previewIds) {
      if (out.length >= limit) break;
      const s = getSongById(id);
      if (s?.audioFile && !seen.has(s.id)) { seen.add(s.id); out.push(s); }
    }
    return out;
  }
  const idx = playable.findIndex((s) => s.id === state.playingId);
  const start = idx >= 0 ? idx + 1 : 0;
  const out = [];
  for (let i = start; i < playable.length && out.length < limit; i++) out.push(playable[i]);
  if (state.repeatMode === "all" && idx > 0) {
    for (let i = 0; i < idx && out.length < limit; i++) out.push(playable[i]);
  }
  return out;
}

function renderQueueSheet() {
  const pl = state.playQueuePlaylistId ? state.playlists.find((p) => p.id === state.playQueuePlaylistId) : null;
  const srcName = pl ? pl.name : "Všechny písničky";
  const bits = [srcName, state.shuffle ? "Shuffle" : null, state.repeatMode === "one" ? "Opakovat 1" : state.repeatMode === "all" ? "Opakovat vše" : null].filter(Boolean);
  $("queueSheetSource").textContent = bits.join(" • ");

  const cur = getSongById(state.playingId);
  const isPlaying = Boolean(cur && !isAudioPaused());
  $("queueSheetNow").innerHTML = cur ? `
    <div class="queue-now-card">
      <div class="queue-now-cover">${renderCoverHtml(cur, 18)}</div>
      <div class="queue-meta">
        <div class="queue-title ellipsis">${escapeHtml(cur.title)}</div>
        <div class="queue-artist ellipsis">${escapeHtml(cur.artist || "Neznámý interpret")}</div>
      </div>
      <div class="queue-eq-bars ${isPlaying ? "active" : ""}"><span></span><span></span><span></span></div>
    </div>` : `<div class="queue-empty-hint">Momentálně nic nehraje.</div>`;

  state.upNextQueue = state.upNextQueue.filter((id) => Boolean(getSongById(id)?.audioFile));
  const upN = state.upNextQueue.length;
  $("queueSheetUpNextCount").textContent = String(upN);
  $("queueSheetClearBtn").style.display = upN > 0 ? "inline-flex" : "none";
  $("queueSheetUpNextList").innerHTML = upN ? state.upNextQueue.map((id, idx) => {
    const s = getSongById(id);
    return `<div class="queue-item" data-qs-up-idx="${idx}">
      <div class="queue-cover">${renderCoverHtml(s, 16)}</div>
      <div class="queue-meta"><div class="queue-title ellipsis">${escapeHtml(s.title)}</div><div class="queue-artist ellipsis">${escapeHtml(s.artist || "Neznámý interpret")}</div></div>
      <div class="queue-item-actions">
        ${idx > 0 ? `<button type="button" class="queue-mini-btn" data-qs-move="-1" data-qs-idx="${idx}" title="Nahoru">${ICONS.chevUp(14)}</button>` : ""}
        ${idx < upN - 1 ? `<button type="button" class="queue-mini-btn" data-qs-move="1" data-qs-idx="${idx}" title="Dolů">${ICONS.chevDown(14)}</button>` : ""}
        <button type="button" class="queue-mini-btn danger" data-qs-remove="${idx}" title="Odebrat">${ICONS.close(14)}</button>
      </div>
    </div>`;
  }).join("") : `<div class="queue-empty-hint">Zatím nic nepřidáno. Přes menu <strong>⋮</strong> u skladby zvol <strong>Přehrát jako další</strong>.</div>`;

  $("queueSheetUpcomingTitle").textContent = state.shuffle ? `Náhodně dál (${srcName})` : `Následuje z: ${srcName}`;
  $("queueSheetReshuffleBtn").style.display = state.shuffle ? "inline-flex" : "none";
  const upcoming = getUpcomingQueueSongs(20);
  $("queueSheetUpcomingList").innerHTML = upcoming.length ? upcoming.map((s, idx) => `
    <div class="queue-item" data-qs-upcoming-id="${s.id}">
      <span class="queue-idx">${idx + 1}</span>
      <div class="queue-cover">${renderCoverHtml(s, 16)}</div>
      <div class="queue-meta"><div class="queue-title ellipsis">${escapeHtml(s.title)}</div><div class="queue-artist ellipsis">${escapeHtml(s.artist || "Neznámý interpret")}</div></div>
      <div class="queue-item-actions">
        <button type="button" class="queue-mini-btn" data-qs-enqueue="${s.id}" title="Přehrát jako další">${ICONS.plus(15)}</button>
      </div>
    </div>`).join("") : `<div class="queue-empty-hint">Konec seznamu. Zapni <strong>Opakování</strong> nebo <strong>Shuffle</strong>.</div>`;
}

function openQueueSheet() {
  renderQueueSheet();
  triggerHaptic("light");
  $("queueSheet").classList.add("open");
}
function closeQueueSheet() {
  $("queueSheet").classList.remove("open");
}

function renderUpNextList() {
  const el = $("upNextList");
  if (!state.upNextQueue.length) {
    el.innerHTML = `<div class="fx-sub">Fronta je prázdná. Přidej skladbu přes menu možností u písničky.</div>`;
    return;
  }
  el.innerHTML = state.upNextQueue.map((id, idx) => {
    const s = getSongById(id);
    if (!s) return "";
    return `<div class="upnext-item"><span class="ellipsis">${idx + 1}. ${escapeHtml(s.title)}</span><button type="button" class="btn btn-secondary btn-xs" data-remove-q="${idx}" title="Odebrat">${ICONS.close(13)}</button></div>`;
  }).join("");
}

function renderAbLoop() {
  const dur = getAudioDuration();
  const hasA = state.loopA !== null;
  const hasB = state.loopB !== null;
  $("abLoopBtn").classList.toggle("active", hasA);
  $("abLoopBtnText").textContent = !hasA ? "A–B" : !hasB ? `A: ${formatTime(state.loopA)}` : `${formatTime(state.loopA)}–${formatTime(state.loopB)}`;
  $("abLoopBtnFx").textContent = !hasA ? "Nastavit A" : !hasB ? "Nastavit B" : "Zrušit A–B";
  $("abLoopStatus").textContent = !hasA
    ? "Vypnuto – nastav bod A a B pro opakování části skladby."
    : !hasB
      ? `Bod A nastaven na ${formatTime(state.loopA)}. Klepni pro nastavení bodu B.`
      : `Aktivní smyčka: ${formatTime(state.loopA)} až ${formatTime(state.loopB)}`;
  $("abLoopBadge").style.display = hasA ? "inline" : "none";
  $("abLoopBadge").textContent = hasB ? `A–B ${formatTime(state.loopA)}–${formatTime(state.loopB)}` : hasA ? `A: ${formatTime(state.loopA)}` : "";
  $("abMarkerA").style.display = hasA && isFinite(dur) && dur > 0 ? "block" : "none";
  $("abMarkerB").style.display = hasB && isFinite(dur) && dur > 0 ? "block" : "none";
  if (hasA && dur > 0) $("abMarkerA").style.left = `${(state.loopA / dur) * 100}%`;
  if (hasB && dur > 0) $("abMarkerB").style.left = `${(state.loopB / dur) * 100}%`;
}

function handleAbLoopClick() {
  const dur = getAudioDuration();
  if (!state.playingId || !isFinite(dur) || dur <= 0) { showToast("Nejprve spusť písničku.", true); return; }
  triggerHaptic("light");
  if (state.loopA === null) {
    state.loopA = getAudioTime();
    state.loopB = null;
    if (USE_NATIVE_AUDIO) { try { window.AndroidApp.nativeSetAbLoop(Math.round(state.loopA * 1000), -1); } catch {} }
    showToast(`Bod A nastaven (${formatTime(state.loopA)})`);
  } else if (state.loopB === null) {
    const t = getAudioTime();
    if (t <= state.loopA + 0.4) { showToast("Bod B musí být až za bodem A.", true); return; }
    state.loopB = t;
    if (USE_NATIVE_AUDIO) {
      try {
        window.AndroidApp.nativeSetAbLoop(Math.round(state.loopA * 1000), Math.round(state.loopB * 1000));
        window.AndroidApp.nativeSeekTo(Math.round(state.loopA * 1000));
      } catch {}
    } else {
      audioEl.currentTime = state.loopA;
      startAnimationLoop();
    }
    showToast("Smyčka A–B aktivní");
  } else {
    state.loopA = null;
    state.loopB = null;
    if (USE_NATIVE_AUDIO) { try { window.AndroidApp.nativeSetAbLoop(-1, -1); } catch {} }
    showToast("Smyčka A–B zrušena");
  }
  renderAbLoop();
}

function enforceAbLoop() {
  if (USE_NATIVE_AUDIO) return;
  if (state.loopA !== null && state.loopB !== null && audioEl.currentTime >= state.loopB) {
    audioEl.currentTime = state.loopA;
  }
}

// ===================== PROGRESS BAR & SCRUBBER =====================
let lastSeekPctStr = "";
let lastSeekCurStr = "";
let lastSeekTotStr = "";
function setSeekProgress(pct) {
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  const pStr = `${clamped.toFixed(1)}%`;
  if (pStr === lastSeekPctStr) return;
  lastSeekPctStr = pStr;
  if (state.npOpen) {
    const sb = $("seekBar");
    if (sb) {
      sb.value = clamped;
      sb.style.setProperty("--seek-pct", pStr);
    }
  }
  if (state.fsLyricsOpen) {
    const fs = $("fsSeekBar");
    if (fs) {
      fs.value = clamped;
      fs.style.setProperty("--seek-pct", pStr);
    }
  }
  const mf = $("miniProgressFill");
  if (mf) mf.style.width = pStr;
}

let fsUpNextDismissedSongId = null, lastFsUpNextKey = "", lastFsUpNextSec = -1;

function getNextUpTrack() {
  if (!state.playingId) return null;
  if (state.repeatMode === "one") {
    const cur = getSongById(state.playingId);
    return cur ? { song: cur, isRepeatOne: true, baseLabel: "Opakuje se" } : null;
  }
  if (state.upNextQueue.length) {
    for (const id of state.upNextQueue) {
      const s = getSongById(id);
      if (s?.audioFile) return { song: s, isRepeatOne: false, baseLabel: "Další ve frontě" };
    }
  }
  const upcoming = getUpcomingQueueSongs(1);
  if (upcoming.length) {
    return { song: upcoming[0], isRepeatOne: false, baseLabel: state.shuffle ? "Další · Shuffle" : "Další ve frontě" };
  }
  return null;
}

function updateFsUpNextCard(curSec, durSec) {
  const card = $("fsUpNextCard");
  if (!card) return;
  if (state.settings.fsUpNextEnabled === false || !state.fsLyricsOpen || !state.playingId || !isFinite(durSec) || durSec <= 2) {
    card.classList.remove("visible");
    return;
  }
  if (fsUpNextDismissedSongId && fsUpNextDismissedSongId !== state.playingId) fsUpNextDismissedSongId = null;
  if (fsUpNextDismissedSongId === state.playingId) {
    card.classList.remove("visible");
    return;
  }
  const cfgLead = Math.max(5, Math.min(60, Number(state.settings.fsUpNextLeadSec || 18)));
  const leadWindow = durSec < cfgLead + 8 ? Math.max(4, durSec * 0.38) : cfgLead;
  const rem = durSec - curSec;
  if (rem <= 0.25 || rem > leadWindow) {
    card.classList.remove("visible");
    return;
  }
  const info = getNextUpTrack();
  if (!info?.song) {
    card.classList.remove("visible");
    return;
  }
  const song = info.song;
  const key = `${song.id}::${song.coverFile || ""}::${getCoverVersion(song)}::${showCovers() ? 1 : 0}::${info.baseLabel}`;
  if (lastFsUpNextKey !== key) {
    lastFsUpNextKey = key;
    $("fsUpNextTitle").textContent = song.title || "Bez názvu";
    $("fsUpNextArtist").textContent = song.artist || "Neznámý interpret";
    const cov = $("fsUpNextCover");
    if (cov) cov.innerHTML = showCovers() ? renderCoverHtml(song, 16) : "";
    card.dataset.repeatOne = info.isRepeatOne ? "1" : "0";
  }
  const secLeft = Math.max(1, Math.ceil(rem));
  if (secLeft !== lastFsUpNextSec || !card.classList.contains("visible")) {
    lastFsUpNextSec = secLeft;
    $("fsUpNextLabel").textContent = `${info.baseLabel} · ${secLeft} s`;
  }
  const fill = $("fsUpNextBarFill");
  if (fill) fill.style.width = `${Math.max(0, Math.min(100, (rem / leadWindow) * 100)).toFixed(1)}%`;
  card.classList.add("visible");
}

function updateSeekbarUI() {
  const dur = getAudioDuration();
  const curSec = getAudioTime();
  if (!isFinite(dur) || dur <= 0) {
    setSeekProgress(0);
    return;
  }
  const pct = (curSec / dur) * 100;
  const cur = formatTime(curSec);
  const tot = formatTime(dur);
  setSeekProgress(pct);
  if (state.npOpen) {
    if (cur !== lastSeekCurStr) {
      $("currentTime").textContent = cur;
    }
    if (tot !== lastSeekTotStr) {
      $("totalTime").textContent = tot;
    }
  }
  if (state.fsLyricsOpen) {
    if (cur !== lastSeekCurStr) {
      $("fsCurTime").textContent = cur;
    }
    if (tot !== lastSeekTotStr) {
      $("fsTotalTime").textContent = tot;
    }
    updateFsUpNextCard(curSec, dur);
  }
  lastSeekCurStr = cur;
  lastSeekTotStr = tot;
}

// ===================== RENDER PLAYER & NOW PLAYING =====================
function renderPlayer() {
  const song = getSongById(state.playingId);
  const playing = Boolean(song && !isAudioPaused());
  document.body.classList.toggle("is-playing", playing);

  $("miniPlayer").style.display = song ? "block" : "none";
  if (song) {
    $("miniTitle").textContent = getDisplaySongTitle(song);
    $("miniArtist").textContent = song.artist || "Neznámý interpret";
    const coverKey = `${song.id}::${song.coverFile || ""}::${getCoverVersion(song)}::${showCovers() ? 1 : 0}`;
    if ($("miniCover").dataset.coverKey !== coverKey) {
      $("miniCover").dataset.coverKey = coverKey;
      $("miniCover").innerHTML = renderCoverHtml(song, 20);
    }
  }
  $("miniPlayIcon").style.display = playing ? "none" : "block";
  $("miniPauseIcon").style.display = playing ? "block" : "none";
  $("playIcon").style.display = playing ? "none" : "block";
  $("pauseIcon").style.display = playing ? "block" : "none";
  $("fsPlayIcon").style.display = playing ? "none" : "block";
  $("fsPauseIcon").style.display = playing ? "block" : "none";

  $("shuffleBtn").classList.toggle("active", state.shuffle);
  $("repeatBtn").classList.toggle("active", state.repeatMode !== "off");
  $("repeatOneDot").style.display = state.repeatMode === "one" ? "block" : "none";
  renderAbLoop();
  renderQueuePill();
}

function renderNowPlayingHeaderAndActions() {
  const pl = state.playQueuePlaylistId ? state.playlists.find((p) => p.id === state.playQueuePlaylistId) : null;
  $("npQueueLabel").textContent = pl ? pl.name : "Všechny písničky";
}

function renderNowPlaying() {
  const song = getSongById(state.playingId || state.selectedId);
  renderNowPlayingHeaderAndActions();
  if (!song) return;

  const st = getSongStat(song.id);
  const bpmNum = getValidBpm(song);
  const bpmSuffix = bpmNum ? `${song.bpmVerified ? "✓ " : ""}${bpmNum} BPM` : "— BPM";
  const statSuffix = st.totalSeconds >= 60 ? formatListenMinutes(st.totalSeconds) : "";
  $("npTitle").textContent = getDisplaySongTitle(song);
  $("npArtist").textContent = [song.artist || "Neznámý interpret", song.album, statSuffix, bpmSuffix].filter(Boolean).join(" • ");
  $("npBgBlur").style.backgroundImage = song.coverFile && !state.settings.lightweightMode ? `url("${song.coverFile}?v=${encodeURIComponent(getCoverVersion(song))}")` : "none";

  const coverKey = `${song.id}::${song.coverFile || ""}::${getCoverVersion(song)}::${showCovers() ? 1 : 0}`;
  const covBox = $("npCoverBox");
  if (covBox.dataset.coverKey !== coverKey) {
    covBox.dataset.coverKey = coverKey;
    covBox.innerHTML = renderCoverHtml(song, 54);
    if (!state.settings.lightweightMode) {
      covBox.classList.remove("cover-pop");
      requestAnimationFrame(() => covBox.classList.add("cover-pop"));
    }
  }
  if (state.npOpen && state.npTab === "lyrics") renderLyricsView(song, false);
  if (state.npOpen && state.npTab === "fx") renderUpNextList();
}

// ===================== WEB AUDIO: POWER-EFFICIENT LAZY GRAPH (REVERB, LOUDNESS NORMALIZATION, ZERO BG FFT) =====================
let audioCtx = null, sourceNode = null, dryGain = null, wetGain = null, convolverNode = null, compressorNode = null, normMakeupGain = null, analyserNode = null, freqData = null;
let graphHasConvolver = false, graphHasAnalyser = false, graphHasCompressor = false, suspendCtxTimer = null;

function buildReverbImpulse(ctx, seconds = 2.0, decay = 2.5) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return impulse;
}

function isLwSimpleVizActive() {
  return Boolean(state.settings.lightweightMode && state.settings.lwVisualizer === "simple15");
}

function applyLoudnessNormalization() {
  if (!compressorNode || !normMakeupGain || !audioCtx) return;
  const onFlag = Boolean(state.settings.loudnessNormalize);
  const t = audioCtx.currentTime;
  if (onFlag) {
    compressorNode.threshold.setTargetAtTime(-20, t, 0.02);
    compressorNode.knee.setTargetAtTime(18, t, 0.02);
    compressorNode.ratio.setTargetAtTime(4, t, 0.02);
    compressorNode.attack.setTargetAtTime(0.008, t, 0.02);
    compressorNode.release.setTargetAtTime(0.22, t, 0.02);
    normMakeupGain.gain.setTargetAtTime(1.26, t, 0.03);
  } else {
    compressorNode.threshold.setTargetAtTime(0, t, 0.02);
    compressorNode.knee.setTargetAtTime(0, t, 0.02);
    compressorNode.ratio.setTargetAtTime(1, t, 0.02);
    normMakeupGain.gain.setTargetAtTime(1, t, 0.03);
  }
}

const EQ_PRESET_GAINS = {
  flat: [0, 0, 0],
  bass: [5.5, 0, 1],
  club: [8, -1.5, 2],
  vocal: [-2, 4, 2],
  bright: [1, 0.5, 4.5],
  night: [2, -1, -3.5],
};
let eqLowNode = null, eqMidNode = null, eqHighNode = null, graphHasEq = false;

function applyEqPreset() {
  if (!eqLowNode || !eqMidNode || !eqHighNode || !audioCtx) return;
  const [lo, mid, hi] = EQ_PRESET_GAINS[state.settings.eqPreset || "flat"] || EQ_PRESET_GAINS.flat;
  const t = audioCtx.currentTime;
  eqLowNode.gain.setTargetAtTime(lo, t, 0.03);
  eqMidNode.gain.setTargetAtTime(mid, t, 0.03);
  eqHighNode.gain.setTargetAtTime(hi, t, 0.03);
}

function needsAudioGraphNow() {
  if (Number(state.reverbPercent) > 0 || Boolean(state.settings.loudnessNormalize) || (state.settings.eqPreset && state.settings.eqPreset !== "flat")) return true;
  if (state.isBackground || document.hidden) return false;
  if (state.settings.lightweightMode) return isLwSimpleVizActive();
  return (state.settings.visualizerMode || "background") !== "off";
}

function updateAudioGraphRouting() {
  if (!audioCtx || !sourceNode) return;
  const wantReverb = Number(state.reverbPercent) > 0;
  const wantComp = Boolean(state.settings.loudnessNormalize);
  const wantEq = Boolean(state.settings.eqPreset && state.settings.eqPreset !== "flat");
  const wantAnalyser = !state.isBackground && !document.hidden && (
    state.settings.lightweightMode ? isLwSimpleVizActive() : (state.settings.visualizerMode || "background") !== "off"
  );

  if (wantReverb && !convolverNode) {
    convolverNode = audioCtx.createConvolver();
    convolverNode.buffer = buildReverbImpulse(audioCtx, 2.0, 2.5);
  }
  if (wantEq && !eqLowNode) {
    eqLowNode = audioCtx.createBiquadFilter(); eqLowNode.type = "lowshelf"; eqLowNode.frequency.value = 85;
    eqMidNode = audioCtx.createBiquadFilter(); eqMidNode.type = "peaking"; eqMidNode.frequency.value = 1100; eqMidNode.Q.value = 1.0;
    eqHighNode = audioCtx.createBiquadFilter(); eqHighNode.type = "highshelf"; eqHighNode.frequency.value = 8000;
  }
  if (wantComp && !compressorNode) {
    compressorNode = audioCtx.createDynamicsCompressor();
    normMakeupGain = audioCtx.createGain();
  }
  if (wantAnalyser && !analyserNode) {
    analyserNode = audioCtx.createAnalyser();
    analyserNode.fftSize = 128;
    analyserNode.smoothingTimeConstant = 0.8;
    freqData = new Uint8Array(analyserNode.frequencyBinCount);
  }

  if (wantReverb === graphHasConvolver && wantAnalyser === graphHasAnalyser && wantComp === graphHasCompressor && wantEq === graphHasEq) {
    if (wantComp) applyLoudnessNormalization();
    if (wantEq) applyEqPreset();
    return;
  }
  try { sourceNode.disconnect(); } catch {}
  try { dryGain.disconnect(); } catch {}
  try { wetGain.disconnect(); } catch {}
  if (convolverNode) { try { convolverNode.disconnect(); } catch {} }
  if (eqLowNode) { try { eqLowNode.disconnect(); eqMidNode.disconnect(); eqHighNode.disconnect(); } catch {} }
  if (compressorNode) { try { compressorNode.disconnect(); } catch {} }
  if (normMakeupGain) { try { normMakeupGain.disconnect(); } catch {} }
  if (analyserNode) { try { analyserNode.disconnect(); } catch {} }

  let tailNode = audioCtx.destination;
  if (wantAnalyser) {
    analyserNode.connect(tailNode);
    tailNode = analyserNode;
  }
  if (wantComp) {
    compressorNode.connect(normMakeupGain);
    normMakeupGain.connect(tailNode);
    tailNode = compressorNode;
  }
  if (wantEq) {
    eqLowNode.connect(eqMidNode);
    eqMidNode.connect(eqHighNode);
    eqHighNode.connect(tailNode);
    tailNode = eqLowNode;
  }

  if (wantReverb) {
    sourceNode.connect(dryGain);
    dryGain.connect(tailNode);
    sourceNode.connect(convolverNode);
    convolverNode.connect(wetGain);
    wetGain.connect(tailNode);
  } else {
    sourceNode.connect(tailNode);
  }
  graphHasConvolver = wantReverb;
  graphHasAnalyser = wantAnalyser;
  graphHasCompressor = wantComp;
  graphHasEq = wantEq;
  if (wantEq) applyEqPreset();
  if (wantComp) applyLoudnessNormalization();
}

function ensureAudioGraph(forceCreate = false) {
  clearTimeout(suspendCtxTimer);
  // Keep native low-power Android <audio> pipeline if Reverb == 0% and Visualizer is not active
  if (!audioCtx && !forceCreate && !needsAudioGraphNow()) return;

  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { audioCtx = new AC({ latencyHint: "playback" }); } catch { audioCtx = new AC(); }
    sourceNode = audioCtx.createMediaElementSource(audioEl);
    dryGain = audioCtx.createGain();
    wetGain = audioCtx.createGain();
    graphHasConvolver = false;
    graphHasAnalyser = false;
    updateAudioGraphRouting();
    applyReverb();
  } else {
    updateAudioGraphRouting();
  }
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
}

function suspendAudioGraphSoon(immediate = false) {
  if (!audioCtx || audioCtx.state !== "running") return;
  clearTimeout(suspendCtxTimer);
  const run = () => {
    if (audioCtx && audioCtx.state === "running" && audioEl.paused) {
      audioCtx.suspend().catch(() => {});
    }
  };
  if (immediate && Number(state.reverbPercent) === 0) run();
  else suspendCtxTimer = setTimeout(run, Number(state.reverbPercent) > 0 ? 3200 : 1500);
}

function syncFxControlsOnly() {
  if (state.isBackground) return;
  const st = Math.round(Number(state.pitchSemitones) || 0);
  const label = `${st >= 0 ? "+" : ""}${st} st`;
  $("pitchBar").value = st;
  $("pitchValue").textContent = label;
  $("fsPitchBar").value = st;
  $("fsPitchVal").textContent = label;
  const pct = Math.max(0, Math.min(100, Number(state.reverbPercent) || 0));
  $("reverbBar").value = pct;
  $("reverbValue").textContent = `${pct}%`;
  $("fsReverbBar").value = pct;
  $("fsReverbVal").textContent = `${pct}%`;
  updateQuickFxBadge();
}

function applyPitchRate() {
  const st = Math.round(Number(state.pitchSemitones) || 0);
  state.pitchSemitones = st;
  if (USE_NATIVE_AUDIO) {
    try { window.AndroidApp.nativeSetPitch(st); } catch {}
    syncFxControlsOnly();
    return;
  }
  audioEl.preservesPitch = false;
  audioEl.mozPreservesPitch = false;
  audioEl.webkitPreservesPitch = false;
  audioEl.playbackRate = Math.pow(2, st / 12);
  syncFxControlsOnly();
  if (typeof syncVinylSpinSpeed === "function") syncVinylSpinSpeed();
}

function applyReverb() {
  const pct = Math.max(0, Math.min(100, Number(state.reverbPercent) || 0));
  state.reverbPercent = pct;
  if (USE_NATIVE_AUDIO) {
    try { window.AndroidApp.nativeSetReverb(pct); } catch {}
    syncFxControlsOnly();
    return;
  }
  syncFxControlsOnly();
  updateAudioGraphRouting();
  if (dryGain && wetGain && audioCtx && pct > 0) {
    const wet = (pct / 100) * 0.85;
    dryGain.gain.setTargetAtTime(Math.max(0.25, 1 - wet * 0.55), audioCtx.currentTime, 0.02);
    wetGain.gain.setTargetAtTime(wet, audioCtx.currentTime, 0.02);
  }
}

function updateQuickFxBadge() {
  const parts = [];
  if (state.pitchSemitones !== 0) parts.push(`${state.pitchSemitones > 0 ? "+" : ""}${state.pitchSemitones}st`);
  if (state.reverbPercent > 0) parts.push(`Rev ${state.reverbPercent}%`);
  $("npQuickFxLabel").textContent = parts.length ? parts.join(" • ") : "FX";
  $("npQuickFxBtn").classList.toggle("active", parts.length > 0);
}

function setPitch(val) {
  const next = Number(val) || 0;
  if (next === 0 && state.pitchSemitones !== 0) triggerHaptic("medium");
  state.pitchSemitones = next;
  applyPitchRate();
  if (state.playingId) notifyAndroidPlayback(!isAudioPaused());
  if (state.settings.rememberAudioFx) { state.settings.lastPitch = state.pitchSemitones; saveSettings(); }
}

function setReverb(val) {
  const next = Number(val) || 0;
  if (next === 0 && state.reverbPercent !== 0) triggerHaptic("medium");
  state.reverbPercent = next;
  if (!USE_NATIVE_AUDIO && state.reverbPercent > 0) ensureAudioGraph(true);
  applyReverb();
  if (state.settings.rememberAudioFx) { state.settings.lastReverb = state.reverbPercent; saveSettings(); }
}

function syncVolumeUI(shownVol) {
  const pct = Math.round(shownVol * 100);
  const muted = (USE_NATIVE_AUDIO ? nativeAudio.muted : audioEl.muted) || pct === 0;
  $("volumeBar").value = shownVol;
  $("volumeLabel").textContent = `${pct}%`;
  $("fsVolumeBar").value = shownVol;
  $("fsVolumeVal").textContent = `${pct}%`;
  $("muteBtn").textContent = muted ? "Zapnout zvuk" : "Ztlumit";
  $("fsVolIconOn").style.display = muted ? "none" : "block";
  $("fsVolIconOff").style.display = muted ? "block" : "none";
}

// Visualizer & animation loop (stops automatically in background, Lightweight mode, or when no viz/lyrics visible)
let rafId = null;
let lastVizDrawTs = 0;
let cachedAccentRgb1 = "139, 92, 246";
let cachedAccentRgb2 = "6, 182, 212";
const vizGradCache = new Map();
const vizWaveGradCache = new Map();
const vizCtxCache = new Map();
const vizSizeCache = new Map();
window.addEventListener("resize", () => { vizSizeCache.clear(); }, { passive: true });

function releaseCanvas(id) {
  const c = $(id);
  if (c) { c.width = 0; c.height = 0; }
  vizGradCache.delete(id);
  vizWaveGradCache.delete(id);
  vizSizeCache.delete(id);
}

let vizFadeAlpha = 0, vizFadeLastTs = 0, vizFadeCssVal = -1;
const VIZ_FADE_IN_MS = 550, VIZ_FADE_OUT_MS = 900;
function setVizFadeCss(a) {
  const clamped = Math.max(0, Math.min(1, a));
  const eased = Math.round((clamped * clamped * (3 - 2 * clamped)) * 1000) / 1000;
  if (eased === vizFadeCssVal) return;
  vizFadeCssVal = eased;
  document.documentElement.style.setProperty("--viz-fade", String(eased));
}
function resetVizFadeImmediate() {
  vizFadeAlpha = 0;
  vizFadeLastTs = 0;
  setVizFadeCss(0);
}

function clearVisualizers() {
  ["bgVisualizerCanvas", "npVisualizerCanvas", "fsVisualizerCanvas"].forEach((id) => {
    const c = $(id);
    if (c && c.width > 0) (vizCtxCache.get(id) || c.getContext("2d")).clearRect(0, 0, c.width, c.height);
  });
  resetVizFadeImmediate();
}

function getAudioEnergyLevel() {
  if (isAudioPaused()) return Math.max(0.03, vizSmoothEnergy * 0.92);
  if (!freqData || USE_NATIVE_AUDIO) return 0.42;
  let sum = 0;
  const count = Math.min(24, freqData.length);
  for (let i = 0; i < count; i++) sum += freqData[i];
  return Math.max(0.08, Math.min(1, sum / (count * 255) * 1.45));
}

function drawWavesLayer(id, ctx, w, h, rgb1, rgb2, alpha, nowTs) {
  const t = (nowTs || performance.now()) * 0.0016;
  const energy = getAudioEnergyLevel();
  const layers = [
    { amp: h * (0.045 + energy * 0.075), freq: 1.7, speed: 1.0, baseY: h * 0.74, color: rgb1, a: alpha * 0.95 },
    { amp: h * (0.038 + energy * 0.065), freq: 2.3, speed: -1.35, baseY: h * 0.80, color: rgb2, a: alpha * 0.85 },
    { amp: h * (0.028 + energy * 0.055), freq: 3.1, speed: 1.75, baseY: h * 0.87, color: rgb1, a: alpha * 0.7 },
  ];
  const wgKey = `${h}|${rgb1}|${rgb2}|${alpha.toFixed(2)}`;
  let wGrads = vizWaveGradCache.get(id);
  if (!wGrads || wGrads.key !== wgKey) {
    wGrads = {
      key: wgKey,
      list: layers.map((ly) => {
        const g = ctx.createLinearGradient(0, ly.baseY - h * 0.12, 0, h);
        g.addColorStop(0, `rgba(${ly.color}, ${ly.a})`);
        g.addColorStop(1, `rgba(${ly.color}, 0.02)`);
        return g;
      }),
    };
    vizWaveGradCache.set(id, wGrads);
  }
  const steps = 28;
  for (let li = 0; li < layers.length; li++) {
    const ly = layers[li];
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let s = 0; s <= steps; s++) {
      const nx = s / steps;
      const x = nx * w;
      let binBoost = 0;
      if (freqData && !USE_NATIVE_AUDIO) {
        const bi = Math.min(freqData.length - 1, Math.floor(nx * freqData.length * 0.65));
        binBoost = (freqData[bi] / 255) * ly.amp * 0.85;
      }
      const waveY = ly.baseY
        + Math.sin(nx * Math.PI * ly.freq + t * ly.speed) * ly.amp
        + Math.cos(nx * Math.PI * (ly.freq * 0.6) - t * ly.speed * 0.7) * (ly.amp * 0.45)
        - binBoost;
      ctx.lineTo(x, waveY);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = wGrads.list[li];
    ctx.fill();
  }
}

function drawGlowLayer(ctx, w, h, rgb1, rgb2, alpha, nowTs) {
  const t = (nowTs || performance.now()) * 0.0012;
  const energy = getAudioEnergyLevel();
  const r1 = Math.max(w, h) * (0.42 + energy * 0.16);
  const cx1 = w * (0.28 + 0.14 * Math.sin(t));
  const cy1 = h * (0.34 + 0.10 * Math.cos(t * 0.8));
  const g1 = ctx.createRadialGradient(cx1, cy1, 0, cx1, cy1, r1);
  g1.addColorStop(0, `rgba(${rgb1}, ${Math.min(0.65, alpha * 1.45)})`);
  g1.addColorStop(1, `rgba(${rgb1}, 0)`);
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, w, h);

  const r2 = Math.max(w, h) * (0.38 + energy * 0.14);
  const cx2 = w * (0.72 + 0.14 * Math.cos(t * 0.9));
  const cy2 = h * (0.72 + 0.10 * Math.sin(t * 1.1));
  const g2 = ctx.createRadialGradient(cx2, cy2, 0, cx2, cy2, r2);
  g2.addColorStop(0, `rgba(${rgb2}, ${Math.min(0.6, alpha * 1.3)})`);
  g2.addColorStop(1, `rgba(${rgb2}, 0)`);
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, w, h);
}

let vizSmoothEnergy = 0.22;
const vizSmoothBins = new Float32Array(64);

function updateSmoothedAudioMobile(nowTs) {
  if (isAudioPaused()) {
    vizSmoothEnergy *= 0.92;
    for (let i = 0; i < vizSmoothBins.length; i++) vizSmoothBins[i] *= 0.90;
    return;
  }
  const rawE = getAudioEnergyLevel();
  vizSmoothEnergy = vizSmoothEnergy * 0.82 + rawE * 0.18;
  const t = (nowTs || performance.now()) * 0.0024;
  if (freqData && !USE_NATIVE_AUDIO) {
    const n = Math.min(vizSmoothBins.length, freqData.length);
    for (let i = 0; i < n; i++) {
      vizSmoothBins[i] = vizSmoothBins[i] * 0.76 + (freqData[i] / 255) * 0.24;
    }
  } else {
    for (let i = 0; i < 40; i++) {
      const target = Math.max(0.08, 0.38 + 0.3 * Math.sin(t * 1.8 - i * 0.35) + 0.16 * Math.cos(t * 2.9 + i * 0.2));
      vizSmoothBins[i] = vizSmoothBins[i] * 0.78 + target * 0.22;
    }
  }
}

const HORIZON_STEPS_M = 30;
const HORIZON_X_M = new Float32Array(HORIZON_STEPS_M + 1);
const HORIZON_Y_M = new Float32Array(HORIZON_STEPS_M + 1);
const vizLayerGradCacheM = new Map();
const PARTICLE_ORBS_M = Array.from({ length: 6 }, (_, i) => ({
  s1: ((Math.sin((i + 1) * 19.19) * 43758.5) % 1 + 1) % 1,
  s2: ((Math.cos((i + 1) * 37.73) * 24634.6) % 1 + 1) % 1,
  spd: 0.22 + (i % 4) * 0.1,
  radK: 0.11 + (i % 4) * 0.045,
}));
const PARTICLE_MOTES_M = Array.from({ length: 18 }, (_, i) => ({
  s1: ((Math.sin((i + 11) * 12.9898) * 43758.5453) % 1 + 1) % 1,
  s2: ((Math.cos((i + 11) * 78.233) * 24634.6345) % 1 + 1) % 1,
  spd: 0.45 + (i % 5) * 0.18,
  rBase: 1.4 + (i % 3) * 0.85,
}));
let lastLyricCheckTsM = 0;

function drawHorizonLayer(id, ctx, w, h, rgb1, rgb2, alpha, nowTs, isFs) {
  updateSmoothedAudioMobile(nowTs);
  const t = (nowTs || performance.now()) * 0.0018;
  const e = vizSmoothEnergy;
  const baseYs = isFs ? [0.68, 0.76, 0.84] : [0.72, 0.80, 0.87];
  const cyclesArr = [3, 5, 7];
  const speedsArr = [1.0, -1.25, 1.55];
  const ampK = [0.024 + e * 0.05, 0.02 + e * 0.044, 0.016 + e * 0.034];
  const cols = [rgb1, rgb2, rgb1];
  const strokeA = [Math.min(0.85, alpha * 2.1), Math.min(0.75, alpha * 1.85), Math.min(0.65, alpha * 1.55)];
  const lws = [1.6, 1.3, 1.0];

  const gKey = `hm|${id}|${h}|${rgb1}|${rgb2}|${alpha.toFixed(2)}|${isFs ? 1 : 0}`;
  let grads = vizLayerGradCacheM.get(gKey);
  if (!grads) {
    const fillA = [Math.min(0.42, alpha * 1.2), Math.min(0.36, alpha * 1.0), Math.min(0.32, alpha * 0.85)];
    grads = baseYs.map((by, idx) => {
      const g = ctx.createLinearGradient(0, h * (by - 0.12), 0, h);
      g.addColorStop(0, `rgba(${cols[idx]}, ${fillA[idx].toFixed(3)})`);
      g.addColorStop(1, `rgba(${cols[idx]}, 0.01)`);
      return g;
    });
    if (vizLayerGradCacheM.size > 20) vizLayerGradCacheM.clear();
    vizLayerGradCacheM.set(gKey, grads);
  }

  for (let li = 0; li < 3; li++) {
    const baseY = h * baseYs[li], amp = h * ampK[li], cyc = cyclesArr[li], spd = speedsArr[li];
    for (let s = 0; s <= HORIZON_STEPS_M; s++) {
      const nx = s / HORIZON_STEPS_M;
      HORIZON_X_M[s] = nx * w;
      const bi = Math.min(31, Math.floor(Math.abs(nx - 0.5) * 52));
      const spec = vizSmoothBins[bi] || 0;
      const wave = Math.sin(nx * Math.PI * 2 * cyc + t * spd) * 0.62
        + Math.sin(nx * Math.PI * cyc - t * spd * 0.75) * 0.38;
      HORIZON_Y_M[s] = baseY + wave * amp * (0.55 + spec * 0.95) - spec * amp * 0.45;
    }

    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(HORIZON_X_M[0], HORIZON_Y_M[0]);
    for (let i = 0; i < HORIZON_STEPS_M; i++) {
      ctx.quadraticCurveTo(HORIZON_X_M[i], HORIZON_Y_M[i], (HORIZON_X_M[i] + HORIZON_X_M[i + 1]) * 0.5, (HORIZON_Y_M[i] + HORIZON_Y_M[i + 1]) * 0.5);
    }
    ctx.lineTo(w, HORIZON_Y_M[HORIZON_STEPS_M]);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = grads[li];
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(HORIZON_X_M[0], HORIZON_Y_M[0]);
    for (let i = 0; i < HORIZON_STEPS_M; i++) {
      ctx.quadraticCurveTo(HORIZON_X_M[i], HORIZON_Y_M[i], (HORIZON_X_M[i] + HORIZON_X_M[i + 1]) * 0.5, (HORIZON_Y_M[i] + HORIZON_Y_M[i + 1]) * 0.5);
    }
    ctx.lineTo(HORIZON_X_M[HORIZON_STEPS_M], HORIZON_Y_M[HORIZON_STEPS_M]);
    ctx.strokeStyle = `rgba(${cols[li]}, ${strokeA[li].toFixed(3)})`;
    ctx.lineWidth = lws[li];
    ctx.stroke();
  }
}

function drawMirrorEqLayer(id, ctx, w, h, rgb1, rgb2, alpha, nowTs, isFs) {
  updateSmoothedAudioMobile(nowTs);
  const halfBars = 18;
  const midX = w * 0.5;
  const midY = h * (isFs ? 0.74 : 0.78);
  const halfSpan = w * 0.48;
  const step = halfSpan / halfBars;
  const barW = Math.max(2.5, step * 0.54);
  const maxHalfH = h * (isFs ? 0.19 : 0.15);

  const gKey = `mm|${id}|${w}|${h}|${rgb1}|${rgb2}|${alpha.toFixed(2)}|${isFs ? 1 : 0}`;
  let cached = vizLayerGradCacheM.get(gKey);
  if (!cached) {
    const glow = ctx.createRadialGradient(midX, midY, 6, midX, midY, w * 0.48);
    glow.addColorStop(0, `rgba(${rgb1}, ${(alpha * 0.58).toFixed(3)})`);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    const grad = ctx.createLinearGradient(0, midY - maxHalfH, 0, midY + maxHalfH);
    grad.addColorStop(0, `rgba(${rgb2}, ${Math.min(0.88, alpha * 2.0).toFixed(3)})`);
    grad.addColorStop(0.5, `rgba(${rgb1}, ${Math.min(0.95, alpha * 2.3).toFixed(3)})`);
    grad.addColorStop(1, `rgba(${rgb2}, ${Math.min(0.75, alpha * 1.6).toFixed(3)})`);
    cached = { glow, grad };
    if (vizLayerGradCacheM.size > 20) vizLayerGradCacheM.clear();
    vizLayerGradCacheM.set(gKey, cached);
  }

  ctx.globalAlpha = 0.65 + vizSmoothEnergy * 0.55;
  ctx.fillStyle = cached.glow;
  ctx.fillRect(0, midY - maxHalfH * 1.4, w, maxHalfH * 2.8);
  ctx.globalAlpha = 1;

  ctx.fillStyle = `rgba(${rgb2}, ${(alpha * 0.55).toFixed(3)})`;
  ctx.fillRect(w * 0.02, midY - 0.75, w * 0.96, 1.5);

  ctx.fillStyle = cached.grad;
  ctx.beginPath();
  for (let i = 0; i < halfBars; i++) {
    const bi = Math.min(36, Math.floor((i / halfBars) * 32));
    const v = vizSmoothBins[bi] || 0;
    const bh = Math.max(2.5, Math.pow(v, 1.08) * maxHalfH);
    const dx = i * step + (step - barW) * 0.5;
    const r = Math.min(barW * 0.5, bh);
    if (ctx.roundRect) {
      ctx.roundRect(midX + dx, midY - bh, barW, bh * 2, r);
      ctx.roundRect(midX - dx - barW, midY - bh, barW, bh * 2, r);
    } else {
      ctx.rect(midX + dx, midY - bh, barW, bh * 2);
      ctx.rect(midX - dx - barW, midY - bh, barW, bh * 2);
    }
  }
  ctx.fill();
}

function drawRingsLayer(ctx, w, h, rgb1, rgb2, alpha, nowTs) {
  updateSmoothedAudioMobile(nowTs);
  const t = (nowTs || performance.now()) * 0.00028;
  const e = vizSmoothEnergy;
  const cx = w * 0.5, cy = h * 0.5;
  const maxR = Math.hypot(w, h) * 0.62;

  const coreR = Math.min(w, h) * (0.3 + e * 0.18);
  const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreR);
  core.addColorStop(0, `rgba(${rgb1}, ${(Math.min(0.42, alpha * (0.65 + e * 0.9))).toFixed(3)})`);
  core.addColorStop(1, `rgba(${rgb1}, 0)`);
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, w, h);

  const count = 4;
  for (let i = 0; i < count; i++) {
    const phase = (t + i / count) % 1;
    const r = Math.max(10, (0.06 + phase * 0.94) * maxR);
    const bandW = Math.max(16, maxR * 0.085);
    const fade = Math.sin(phase * Math.PI);
    const rgb = i % 2 === 0 ? rgb1 : rgb2;
    const ringAlpha = fade * Math.min(0.5, alpha * (0.75 + e * 1.1));

    const rg = ctx.createRadialGradient(cx, cy, Math.max(0, r - bandW), cx, cy, r + bandW);
    rg.addColorStop(0, `rgba(${rgb}, 0)`);
    rg.addColorStop(0.5, `rgba(${rgb}, ${ringAlpha.toFixed(3)})`);
    rg.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(cx, cy, r + bandW, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawParticlesLayer(ctx, w, h, rgb1, rgb2, alpha, nowTs) {
  updateSmoothedAudioMobile(nowTs);
  const t = (nowTs || performance.now()) * 0.00022;
  const e = vizSmoothEnergy;
  const minDim = Math.min(w, h);
  const oa = Math.min(0.42, alpha * (0.55 + e * 0.8));

  for (let i = 0; i < PARTICLE_ORBS_M.length; i++) {
    const o = PARTICLE_ORBS_M[i];
    const py = ((o.s2 - t * o.spd) % 1.2 + 1.2) % 1.2 - 0.1;
    const px = o.s1 + Math.sin(t * 2.0 + i * 1.4) * 0.06;
    const rad = minDim * o.radK * (0.88 + e * 0.35);
    const rgb = i % 2 === 0 ? rgb1 : rgb2;
    const cx = px * w, cy = py * h;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
    g.addColorStop(0, `rgba(${rgb}, ${oa.toFixed(3)})`);
    g.addColorStop(0.55, `rgba(${rgb}, ${(oa * 0.35).toFixed(3)})`);
    g.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  const ma = Math.min(0.75, alpha * (0.8 + e * 1.1)).toFixed(3);
  const moteColors = [`rgba(255, 255, 255, ${ma})`, `rgba(${rgb2}, ${ma})`, `rgba(${rgb1}, ${ma})`];
  for (let cIdx = 0; cIdx < 3; cIdx++) {
    ctx.fillStyle = moteColors[cIdx];
    ctx.beginPath();
    for (let i = cIdx; i < PARTICLE_MOTES_M.length; i += 3) {
      const m = PARTICLE_MOTES_M[i];
      const py = ((m.s2 - t * m.spd) % 1.06 + 1.06) % 1.06 - 0.03;
      const px = m.s1 + Math.sin(t * 3.1 + i) * 0.025;
      const r = m.rBase * (0.85 + e * 0.45);
      const mx = px * w, my = py * h;
      ctx.moveTo(mx + r, my);
      ctx.arc(mx, my, r, 0, Math.PI * 2);
    }
    ctx.fill();
  }
}

function drawBarsToCanvas(id, rgb1, rgb2, alpha = 0.25, nowTs = 0) {
  const c = $(id);
  if (!c) return;
  let cssW, cssH;
  if (id === "fsVisualizerCanvas") {
    cssW = Math.max(1, window.innerWidth);
    cssH = Math.max(1, window.innerHeight);
  } else {
    let sz = vizSizeCache.get(id);
    if (!sz || sz.w <= 0 || sz.h <= 0) {
      sz = { w: c.clientWidth, h: c.clientHeight };
      if (sz.w > 0 && sz.h > 0) vizSizeCache.set(id, sz);
    }
    cssW = sz.w; cssH = sz.h;
  }
  if (!cssW || !cssH) return;
  // Render at 0.55x internal resolution (max 540x720) — huge battery & GPU win on Android WebView
  const scale = Math.min(0.55, 540 / Math.max(1, cssW), 720 / Math.max(1, cssH));
  const w = Math.max(120, Math.round(cssW * scale));
  const h = Math.max(120, Math.round(cssH * scale));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; vizGradCache.delete(id); vizWaveGradCache.delete(id); vizLayerGradCacheM.clear(); }
  let ctx = vizCtxCache.get(id);
  if (!ctx) { ctx = c.getContext("2d", { alpha: true }); vizCtxCache.set(id, ctx); }
  ctx.clearRect(0, 0, w, h);

  const style = state.settings.visualizerStyle || "waves";
  const isFs = id === "fsVisualizerCanvas";
  if (style === "horizon") { drawHorizonLayer(id, ctx, w, h, rgb1, rgb2, alpha, nowTs, isFs); return; }
  if (style === "mirror") { drawMirrorEqLayer(id, ctx, w, h, rgb1, rgb2, alpha, nowTs, isFs); return; }
  if (style === "rings") { drawRingsLayer(ctx, w, h, rgb1, rgb2, alpha, nowTs); return; }
  if (style === "particles") { drawParticlesLayer(ctx, w, h, rgb1, rgb2, alpha, nowTs); return; }
  if (style === "glow") {
    drawGlowLayer(ctx, w, h, rgb1, rgb2, alpha, nowTs);
    return;
  }
  if (style === "waves" || style === "both") {
    drawWavesLayer(id, ctx, w, h, rgb1, rgb2, style === "both" ? alpha * 0.72 : alpha, nowTs);
    if (style === "waves") return;
  }

  const gKey = `${h}|${rgb1}|${rgb2}|${alpha}`;
  let gEntry = vizGradCache.get(id);
  if (!gEntry || gEntry.key !== gKey) {
    const grad = ctx.createLinearGradient(0, h, 0, h * 0.45);
    grad.addColorStop(0, `rgba(${rgb1}, ${alpha})`);
    grad.addColorStop(1, `rgba(${rgb2}, ${alpha * 0.2})`);
    gEntry = { key: gKey, grad };
    vizGradCache.set(id, gEntry);
  }
  ctx.fillStyle = gEntry.grad;
  const bars = 28;
  const bw = w / bars;
  const barW = Math.max(2, bw - 4);
  if (freqData && !USE_NATIVE_AUDIO) {
    const maxBin = freqData.length * 0.72;
    for (let i = 0; i < bars; i++) {
      const val = freqData[Math.min(freqData.length - 1, Math.floor((i / bars) * maxBin))] / 255;
      const bh = Math.max(2, val * h * 0.42);
      ctx.fillRect(i * bw + 2, h - bh, barW, bh);
    }
  } else {
    const t = (nowTs || performance.now()) * 0.0028;
    const beat = (0.58 + 0.42 * Math.sin(t * 2.1)) * (0.2 + 0.8 * vizFadeAlpha);
    for (let i = 0; i < bars; i++) {
      const nx = i / (bars - 1);
      const env = Math.sin(nx * Math.PI);
      const wave = 0.5 + 0.3 * Math.sin(t * 1.9 + i * 0.55) + 0.2 * Math.cos(t * 3.1 - i * 0.38);
      const val = Math.max(0.06, Math.min(1, env * wave * beat));
      const bh = Math.max(3, val * h * 0.36);
      ctx.fillRect(i * bw + 2, h - bh, barW, bh);
    }
  }
}

function drawSimpleLwBars(id, rgb1, alpha, nowTs) {
  const c = $(id);
  if (!c) return;
  const isFs = id === "fsVisualizerCanvas";
  const cw = isFs ? window.innerWidth : (c.clientWidth || 0);
  const ch = isFs ? window.innerHeight : (c.clientHeight || 0);
  if (cw < 8 || ch < 8) return;
  const w = Math.min(360, Math.max(100, Math.round(cw * 0.4)));
  const h = Math.min(280, Math.max(80, Math.round(ch * 0.4)));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const ctx = vizCtxCache.get(id) || c.getContext("2d", { alpha: true });
  vizCtxCache.set(id, ctx);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = `rgba(${rgb1}, ${alpha})`;
  const bars = 18, bw = w / bars, barW = Math.max(3, bw - 5);
  if (freqData && !USE_NATIVE_AUDIO) {
    const maxBin = freqData.length * 0.72;
    for (let i = 0; i < bars; i++) {
      const val = freqData[Math.min(freqData.length - 1, Math.floor((i / bars) * maxBin))] / 255;
      const bh = Math.max(2, val * h * 0.28);
      ctx.fillRect(i * bw + 2, h - bh, barW, bh);
    }
  } else {
    const t = (nowTs || performance.now()) * 0.0024;
    const beat = (0.56 + 0.44 * Math.sin(t * 2.0)) * (0.2 + 0.8 * vizFadeAlpha);
    for (let i = 0; i < bars; i++) {
      const env = Math.sin((i / (bars - 1)) * Math.PI);
      const val = Math.max(0.06, Math.min(1, env * (0.5 + 0.35 * Math.sin(t * 1.8 + i * 0.6)) * beat));
      const bh = Math.max(3, val * h * 0.24);
      ctx.fillRect(i * bw + 2, h - bh, barW, bh);
    }
  }
}

function getVisualizerFrameIntervalMs() {
  if (state.settings.lightweightMode) return 66;
  const fps = Number(state.settings.visualizerFps || 30);
  if (fps >= 120) return 0; // Native display refresh rate (e.g. 120Hz)
  if (fps >= 60) return 15;
  if (fps <= 15) return 66;
  return 32;
}

function isVizEnabledMobile() {
  if (state.settings.lightweightMode) {
    return isLwSimpleVizActive() && !(state.fsLyricsOpen && state.settings.lwTextOnlyFs);
  }
  const mode = state.settings.visualizerMode || "background";
  if (mode === "off") return false;
  if (state.fsLyricsOpen) return true;
  if (state.npOpen && (mode === "player" || mode === "both")) return true;
  if (!state.npOpen && (mode === "background" || mode === "both")) return true;
  return false;
}

function isVizTargetActiveMobile() {
  return !isAudioPaused() && isVizEnabledMobile();
}

function needsAnimationLoop() {
  if (state.isBackground || document.hidden) return false;
  if (vizFadeAlpha > 0.001 && isVizEnabledMobile()) return true;
  if (isAudioPaused()) return false;
  if (state.settings.lightweightMode) {
    if (isLwSimpleVizActive() && !(state.fsLyricsOpen && state.settings.lwTextOnlyFs)) return true;
    return false;
  }
  const mode = state.settings.visualizerMode || "background";
  const lyricsVisible = state.fsLyricsOpen || (state.npOpen && state.npTab === "lyrics");
  const hasAb = !USE_NATIVE_AUDIO && state.loopA !== null && state.loopB !== null;
  if ((!USE_NATIVE_AUDIO && lyricsVisible) || hasAb) return true;
  if (mode === "off") return false;
  if (state.fsLyricsOpen) return true;
  if (state.npOpen && (mode === "player" || mode === "both")) return true;
  if (!state.npOpen && (mode === "background" || mode === "both")) return true;
  return false;
}

let mobPerfAvgMs = 16, mobPerfSlow = 0, mobPerfThrottle = false, mobLastRafTs = 0;

function startAnimationLoop() {
  if (rafId || !needsAnimationLoop()) return;
  mobLastRafTs = 0;
  vizFadeLastTs = 0;
  const tick = (now) => {
    const fadeDt = vizFadeLastTs > 0 ? Math.min(80, Math.max(0, now - vizFadeLastTs)) : 16;
    vizFadeLastTs = now;
    if (isVizTargetActiveMobile()) {
      vizFadeAlpha = Math.min(1, vizFadeAlpha + fadeDt / VIZ_FADE_IN_MS);
    } else if (vizFadeAlpha > 0) {
      vizFadeAlpha = Math.max(0, vizFadeAlpha - fadeDt / VIZ_FADE_OUT_MS);
    }
    setVizFadeCss(vizFadeAlpha);
    if (!needsAnimationLoop()) {
      rafId = null;
      mobLastRafTs = 0;
      clearVisualizers();
      return;
    }
    if (mobLastRafTs > 0) {
      const dt = Math.min(200, now - mobLastRafTs);
      const lagMode = state.settings.lwAutoOnLag || "throttle";
      mobPerfAvgMs = mobPerfAvgMs * 0.9 + dt * 0.1;
      if (lagMode !== "off" && mobPerfAvgMs > 46) {
        mobPerfSlow++;
        if (mobPerfSlow > 24) mobPerfThrottle = true;
        if (lagMode === "auto-lw" && mobPerfSlow > 65 && !state.settings.lightweightMode) {
          mobPerfSlow = 0;
          state.settings.lightweightMode = true;
          applyLightweightMode();
          saveSettings(true);
          showToast("Detekováno sekání — automaticky zapnut Lightweight režim");
          rafId = null; mobLastRafTs = 0; return;
        }
      } else if (mobPerfAvgMs < 26 || lagMode === "off") {
        mobPerfSlow = 0;
        mobPerfThrottle = false;
      }
    }
    mobLastRafTs = now;
    if (!isAudioPaused()) {
      enforceAbLoop();
      if (!USE_NATIVE_AUDIO && (state.fsLyricsOpen || (state.npOpen && state.npTab === "lyrics")) && now - lastLyricCheckTsM >= 55) {
        lastLyricCheckTsM = now;
        updateActiveLyric(true);
      }
    }
    const lw = Boolean(state.settings.lightweightMode);
    const mode = state.settings.visualizerMode || "background";
    const interval = mobPerfThrottle ? Math.max(getVisualizerFrameIntervalMs(), 55) : getVisualizerFrameIntervalMs();
    if ((lw ? isLwSimpleVizActive() : mode !== "off") && vizFadeAlpha > 0.001 && (interval === 0 || now - lastVizDrawTs >= interval)) {
      lastVizDrawTs = now;
      if (!USE_NATIVE_AUDIO && analyserNode && freqData) analyserNode.getByteFrequencyData(freqData);
      if (lw) {
        if (state.fsLyricsOpen) {
          if (state.settings.lwTextOnlyFs) releaseCanvas("fsVisualizerCanvas");
          else drawSimpleLwBars("fsVisualizerCanvas", cachedAccentRgb1, 0.25, now);
        } else if (state.npOpen && (mode === "player" || mode === "both")) {
          drawSimpleLwBars("npVisualizerCanvas", cachedAccentRgb1, 0.22, now);
        } else if (!state.npOpen && (mode === "background" || mode === "both")) {
          drawSimpleLwBars("bgVisualizerCanvas", cachedAccentRgb1, 0.18, now);
        }
      } else if (state.fsLyricsOpen) {
        drawBarsToCanvas("fsVisualizerCanvas", cachedAccentRgb1, cachedAccentRgb2, 0.36, now);
      } else if (state.npOpen && (mode === "player" || mode === "both")) {
        drawBarsToCanvas("npVisualizerCanvas", cachedAccentRgb1, cachedAccentRgb2, 0.3, now);
      } else if (!state.npOpen && (mode === "background" || mode === "both")) {
        drawBarsToCanvas("bgVisualizerCanvas", cachedAccentRgb1, cachedAccentRgb2, 0.26, now);
      }
    }
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);
}

// ===================== DYNAMIC COVER-ART THEME (COLOR-DYNAMIC-DARK) =====================
function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return [h, s, l];
}

function hslToRgb(h, s, l) {
  let r, g, b;
  if (s === 0) {
    r = g = b = l;
  } else {
    const hue2rgb = (p, q, t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

function hueDistance(h1, h2) {
  const d = Math.abs(h1 - h2);
  return Math.min(d, 1 - d);
}

function syncSystemBarColor(r, g, b) {
  const hex = `#${[r, g, b].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0")).join("")}`;
  const meta = $("themeColorMeta");
  if (meta) meta.setAttribute("content", hex);
  if (IS_NATIVE_ANDROID && typeof window.AndroidApp.setSystemBarColor === "function") {
    try { window.AndroidApp.setSystemBarColor(r, g, b); } catch {}
  }
}

function setAccentColors(c1, c2) {
  const [h1, s1, l1] = rgbToHsl(c1[0], c1[1], c1[2]);
  const cs1 = s1 < 0.12 ? s1 : Math.max(0.45, Math.min(0.88, s1));
  const cl1 = Math.max(0.50, Math.min(0.66, l1));
  const [ar, ag, ab] = hslToRgb(h1, cs1, cl1);
  const [hr, hg, hb] = hslToRgb(h1, cs1, Math.min(0.76, cl1 + 0.1));
  const [tr, tg, tb] = hslToRgb(h1, Math.min(0.9, cs1 + 0.05), 0.78);
  const [lr, lg, lb] = hslToRgb(h1, Math.min(0.9, cs1 + 0.05), 0.87);

  const second = c2 || c1;
  const [h2, s2, l2] = rgbToHsl(second[0], second[1], second[2]);
  const cs2 = s2 < 0.12 ? s2 : Math.max(0.45, Math.min(0.88, s2));
  const cl2 = Math.max(0.50, Math.min(0.66, l2));
  const [a2r, a2g, a2b] = hslToRgb(h2, cs2, cl2);
  const [t2r, t2g, t2b] = hslToRgb(h2, Math.min(0.9, cs2 + 0.05), 0.78);

  const root = document.documentElement.style;
  root.setProperty("--accent", `rgb(${ar}, ${ag}, ${ab})`);
  root.setProperty("--accent-hover", `rgb(${hr}, ${hg}, ${hb})`);
  root.setProperty("--accent-soft", `rgba(${ar}, ${ag}, ${ab}, 0.17)`);
  root.setProperty("--accent-glow", `rgba(${hr}, ${hg}, ${hb}, 0.85)`);
  root.setProperty("--accent-text", `rgb(${tr}, ${tg}, ${tb})`);
  root.setProperty("--accent-text-light", `rgb(${lr}, ${lg}, ${lb})`);
  root.setProperty("--accent-rgb", `${ar}, ${ag}, ${ab}`);
  cachedAccentRgb1 = `${ar}, ${ag}, ${ab}`;

  root.setProperty("--accent-2", `rgb(${a2r}, ${a2g}, ${a2b})`);
  root.setProperty("--accent2", `rgb(${a2r}, ${a2g}, ${a2b})`);
  root.setProperty("--accent2-soft", `rgba(${a2r}, ${a2g}, ${a2b}, 0.17)`);
  root.setProperty("--accent2-text", `rgb(${t2r}, ${t2g}, ${t2b})`);
  root.setProperty("--accent2-rgb", `${a2r}, ${a2g}, ${a2b}`);
  cachedAccentRgb2 = `${a2r}, ${a2g}, ${a2b}`;
  vizGradCache.clear(); vizWaveGradCache.clear(); vizLayerGradCacheM.clear();

  const bgSat = s1 < 0.12 ? 0.06 : Math.min(0.32, Math.max(0.20, s1 * 0.42));
  const [b0r, b0g, b0b] = hslToRgb(h1, bgSat, 0.055);
  const [b1r, b1g, b1b] = hslToRgb(h1, bgSat * 0.92, 0.085);
  const [b2r, b2g, b2b] = hslToRgb(h1, bgSat * 0.85, 0.12);
  const [b3r, b3g, b3b] = hslToRgb(h1, bgSat * 0.82, 0.16);
  const [bir, big, bib] = hslToRgb(h1, bgSat, 0.065);
  const [pbr, pbg, pbb] = hslToRgb(h1, bgSat, 0.068);

  root.setProperty("--bg-base", `rgb(${b0r}, ${b0g}, ${b0b})`);
  root.setProperty("--bg-surface", `rgb(${b1r}, ${b1g}, ${b1b})`);
  root.setProperty("--bg-elevated", `rgb(${b2r}, ${b2g}, ${b2b})`);
  root.setProperty("--bg-hover", `rgb(${b3r}, ${b3g}, ${b3b})`);
  root.setProperty("--bg-input", `rgb(${bir}, ${big}, ${bib})`);
  root.setProperty("--surface-translucent", `rgba(${b1r}, ${b1g}, ${b1b}, 0.86)`);
  root.setProperty("--player-bg", `rgb(${pbr}, ${pbg}, ${pbb})`);
  syncSystemBarColor(b0r, b0g, b0b);
}

function applyThemeVars(vars, barRgb) {
  const root = document.documentElement.style;
  Object.entries(vars).forEach(([k, v]) => root.setProperty(k, v));
  if (barRgb) syncSystemBarColor(barRgb[0], barRgb[1], barRgb[2]);
}

function resetDefaultAccent() {
  colorApplySeq++;
  cachedAccentRgb1 = "139, 92, 246";
  cachedAccentRgb2 = "6, 182, 212";
  lastAppliedColorKey = "default";
  vizGradCache.clear(); vizWaveGradCache.clear(); vizLayerGradCacheM.clear();
  applyThemeVars({
    "--bg-base": "#0b0d12", "--bg-surface": "#12151e", "--bg-elevated": "#181c28", "--bg-hover": "#202536",
    "--bg-input": "#0e1118", "--surface-translucent": "rgba(18, 21, 30, 0.86)", "--player-bg": "#0e1017",
    "--accent": "#8b5cf6", "--accent-hover": "#9f75ff", "--accent-soft": "rgba(139, 92, 246, 0.16)", "--accent-glow": "rgba(167, 139, 250, 0.85)",
    "--accent-text": "#c4b5fd", "--accent-text-light": "#ddd6fe", "--accent-rgb": cachedAccentRgb1,
    "--accent-2": "#06b6d4", "--accent2": "#06b6d4", "--accent2-soft": "rgba(6, 182, 212, 0.16)", "--accent2-text": "#67e8f9", "--accent2-rgb": cachedAccentRgb2,
  }, [11, 13, 18]);
}

const dynamicColorCache = new Map();
const coverPaletteCache = new Map();
let lastAppliedColorKey = "";
let colorApplySeq = 0;
let gradPickerSeq = 0;
let gradPickerActiveSlot = 0;
let gradPickerDraft = [[139, 92, 246], [6, 182, 212]];
let gradPickerPalette = [];

function rgbStr(rgb) {
  return `rgb(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])})`;
}

function rgbEqual(a, b) {
  if (!a || !b) return false;
  return Math.abs(a[0] - b[0]) < 4 && Math.abs(a[1] - b[1]) < 4 && Math.abs(a[2] - b[2]) < 4;
}

function cacheDynamicColor(key, c1, c2) {
  if (dynamicColorCache.size > 160) {
    const firstKey = dynamicColorCache.keys().next().value;
    if (firstKey !== undefined) dynamicColorCache.delete(firstKey);
  }
  dynamicColorCache.set(key, [c1, c2]);
}

function extractCoverPalette(song, onDone) {
  if (!song || !song.coverFile) { onDone([]); return; }
  const srcKey = `${song.coverFile}?v=${encodeURIComponent(getCoverVersion(song))}`;
  if (coverPaletteCache.has(srcKey)) { onDone(coverPaletteCache.get(srcKey)); return; }
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    requestAnimationFrame(() => {
    try {
      const c = document.createElement("canvas");
      c.width = 40; c.height = 40;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, 40, 40);
      const data = ctx.getImageData(0, 0, 40, 40).data;

      // Collect 24 hue buckets + 3 luminance neutral buckets for rich distinct swatch selection
      const buckets = Array.from({ length: 24 }, () => ({ weight: 0, count: 0, r: 0, g: 0, b: 0 }));
      const tones = [
        { count: 0, r: 0, g: 0, b: 0 }, // dark
        { count: 0, r: 0, g: 0, b: 0 }, // mid
        { count: 0, r: 0, g: 0, b: 0 }, // bright
      ];

      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
        if (a < 180) continue;
        const [h, s, l] = rgbToHsl(r, g, b);
        if (l < 0.06 || l > 0.96) continue;
        if (s < 0.14) {
          const ti = l < 0.35 ? 0 : (l < 0.7 ? 1 : 2);
          tones[ti].count++; tones[ti].r += r; tones[ti].g += g; tones[ti].b += b;
          continue;
        }
        const bi = Math.floor(h * 24) % 24;
        const w = (0.35 + s) * (1 - Math.abs(l - 0.5) * 0.85);
        buckets[bi].weight += w; buckets[bi].count++;
        buckets[bi].r += r * w; buckets[bi].g += g * w; buckets[bi].b += b * w;
      }

      const ranked = buckets
        .filter((bk) => bk.count >= 2 && bk.weight > 0.04)
        .map((bk) => ({ weight: bk.weight, rgb: [Math.round(bk.r / bk.weight), Math.round(bk.g / bk.weight), Math.round(bk.b / bk.weight)] }))
        .sort((a, b) => b.weight - a.weight);

      const chosen = [];
      const isDistinct = (rgb, minDist) => {
        const [h1, s1, l1] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
        for (const ex of chosen) {
          const [h2, s2, l2] = rgbToHsl(ex[0], ex[1], ex[2]);
          const hd = hueDistance(h1, h2);
          const colorDist = Math.hypot((rgb[0] - ex[0]) / 255, (rgb[1] - ex[1]) / 255, (rgb[2] - ex[2]) / 255);
          if (hd < minDist && Math.abs(l1 - l2) < 0.18 && colorDist < 0.24) return false;
        }
        return true;
      };

      for (const minDist of [0.09, 0.045, 0.015]) {
        for (const item of ranked) {
          if (chosen.length >= 8) break;
          if (isDistinct(item.rgb, minDist)) chosen.push(item.rgb);
        }
      }
      // Add subtle lighter/deeper variants or neutral tones from cover to always give up to 8 choices
      for (const t of tones) {
        if (chosen.length >= 8) break;
        if (t.count >= 5) {
          const avg = [Math.round(t.r / t.count), Math.round(t.g / t.count), Math.round(t.b / t.count)];
          if (isDistinct(avg, 0.03)) chosen.push(avg);
        }
      }
      if (chosen.length > 0 && chosen.length < 8) {
        const base = chosen[0];
        const [bh, bs, bl] = rgbToHsl(base[0], base[1], base[2]);
        const extras = [
          hslToRgb((bh + 0.08) % 1, Math.min(0.92, bs + 0.12), Math.min(0.72, Math.max(0.45, bl + 0.12))),
          hslToRgb((bh + 0.92) % 1, Math.min(0.92, bs + 0.12), Math.max(0.32, bl - 0.12)),
          hslToRgb((bh + 0.5) % 1, Math.max(0.45, bs), 0.56),
          hslToRgb((bh + 0.33) % 1, Math.max(0.45, bs), 0.54),
          hslToRgb((bh + 0.67) % 1, Math.max(0.45, bs), 0.54),
        ];
        for (const ex of extras) {
          if (chosen.length >= 8) break;
          if (isDistinct(ex, 0.04)) chosen.push(ex);
        }
      }

      if (coverPaletteCache.size > 80) {
        const fk = coverPaletteCache.keys().next().value;
        if (fk !== undefined) coverPaletteCache.delete(fk);
      }
      coverPaletteCache.set(srcKey, chosen);
      onDone(chosen);
    } catch { onDone([]); }
    });
  };
  img.onerror = () => onDone([]);
  img.src = srcKey;
}

function getGradientPickerSong() {
  const cur = getSongById(state.playingId || state.selectedId);
  if (cur && cur.coverFile) return cur;
  return state.songs.find((s) => s.coverFile) || cur || null;
}

function isGradPickerVisible() {
  return state.activeTab === "Settings" || Boolean($("fsGradPopover")?.classList.contains("open"));
}

function updateGradientPickerSlotsUI() {
  const c1 = gradPickerDraft[0] || [139, 92, 246];
  const c2 = gradPickerDraft[1] || [6, 182, 212];
  const gradBg = `linear-gradient(90deg, ${rgbStr(c1)}, ${rgbStr(c2)})`;
  const song = getGradientPickerSong();
  const hasSongCustom = Boolean(song && state.settings.songGradients && state.settings.songGradients[song.id]);
  const isGlobal = state.settings.customGradientMode === "global" && Array.isArray(state.settings.customGradient);
  const badgeText = hasSongCustom ? "Vlastní (skladba)" : (isGlobal ? "Vlastní (appka)" : "Automaticky");

  [
    ["gradSlot1Dot", "gradSlot2Dot", "gradPreviewBar", "gradSlot1", "gradSlot2", "coverPaletteSwatches", "coverGradModeBadge"],
    ["fsGradSlot1Dot", "fsGradSlot2Dot", "fsGradPreviewBar", "fsGradSlot1", "fsGradSlot2", "fsCoverPaletteSwatches", "fsCoverGradModeBadge"],
  ].forEach(([d1Id, d2Id, barId, s1Id, s2Id, swId, badgeId]) => {
    const d1 = $(d1Id), d2 = $(d2Id), bar = $(barId);
    if (d1) d1.style.background = rgbStr(c1);
    if (d2) d2.style.background = rgbStr(c2);
    if (bar) bar.style.background = gradBg;
    $(s1Id)?.classList.toggle("active", gradPickerActiveSlot === 0);
    $(s2Id)?.classList.toggle("active", gradPickerActiveSlot === 1);

    const sw = $(swId);
    if (sw) {
      sw.querySelectorAll(".palette-swatch").forEach((el, idx) => {
        const col = gradPickerPalette[idx];
        const is1 = col && rgbEqual(col, c1);
        const is2 = col && rgbEqual(col, c2);
        el.classList.toggle("selected-1", Boolean(is1));
        el.classList.toggle("selected-2", Boolean(is2));
        const numEl = el.querySelector(".palette-swatch-num");
        if (numEl) numEl.textContent = is1 && is2 ? "1·2" : (is1 ? "1" : (is2 ? "2" : ""));
      });
    }
    if ($(badgeId)) $(badgeId).textContent = badgeText;
  });
}

function renderCoverGradientPicker() {
  if (!$("coverGradientCard") && !$("fsGradPopover")) return;
  const song = getGradientPickerSong();
  const thumb = $("coverGradThumb");
  const titleEl = $("coverGradSongTitle");
  const subEl = $("coverGradSongSub");
  const swGrid = $("coverPaletteSwatches");
  const fsSwGrid = $("fsCoverPaletteSwatches");

  if (!song || !song.coverFile) {
    if (thumb) thumb.innerHTML = ICONS.music(18);
    if (titleEl) titleEl.textContent = "Žádná skladba s obalem";
    if (subEl) subEl.textContent = "Pusť písničku s coverem pro výběr barev";
    if (swGrid) swGrid.innerHTML = "";
    if (fsSwGrid) fsSwGrid.innerHTML = "";
    if ($("fsGradEmptyMsg")) $("fsGradEmptyMsg").style.display = "block";
    gradPickerPalette = [];
    updateGradientPickerSlotsUI();
    return;
  }

  if ($("fsGradEmptyMsg")) $("fsGradEmptyMsg").style.display = "none";
  if (thumb) thumb.innerHTML = renderCoverHtml(song, 16);
  if (titleEl) titleEl.textContent = song.title || "Bez názvu";
  if (subEl) subEl.textContent = song.artist || "Vyber 2 barvy z obalu níže";

  const savedSong = state.settings.songGradients && state.settings.songGradients[song.id];
  const savedGlobal = state.settings.customGradientMode === "global" && Array.isArray(state.settings.customGradient)
    ? state.settings.customGradient
    : null;

  const reqSeq = ++gradPickerSeq;
  extractCoverPalette(song, (palette) => {
    if (reqSeq !== gradPickerSeq) return;
    gradPickerPalette = palette;
    const freshSong = state.settings.songGradients && state.settings.songGradients[song.id];
    const freshGlobal = state.settings.customGradientMode === "global" && Array.isArray(state.settings.customGradient) ? state.settings.customGradient : null;
    if (Array.isArray(freshSong) && freshSong.length === 2 && Array.isArray(freshSong[0]) && Array.isArray(freshSong[1])) {
      gradPickerDraft = [[...freshSong[0]], [...freshSong[1]]];
    } else if (Array.isArray(freshGlobal) && freshGlobal.length === 2 && Array.isArray(freshGlobal[0]) && Array.isArray(freshGlobal[1])) {
      gradPickerDraft = [[...freshGlobal[0]], [...freshGlobal[1]]];
    } else {
      const autoPair = pickAccentPairFromPalette(palette);
      if (autoPair) gradPickerDraft = [[...autoPair[0]], [...autoPair[1]]];
    }
    const swHtml = palette.map((rgb, idx) => `
      <button type="button" class="palette-swatch" data-swatch-idx="${idx}" style="background:${rgbStr(rgb)};" title="Barva ${idx + 1}">
        <span class="palette-swatch-num"></span>
      </button>
    `).join("");
    if (swGrid) swGrid.innerHTML = swHtml;
    if (fsSwGrid) fsSwGrid.innerHTML = swHtml;
    updateGradientPickerSlotsUI();
  });
}

function pickAccentPairFromPalette(palette) {
  if (!palette || !palette.length) return null;
  const p1 = palette[0];
  if (palette.length === 1) return [p1, p1];
  const [h1] = rgbToHsl(p1[0], p1[1], p1[2]);
  const topLim = Math.min(palette.length, 5);
  for (let i = 1; i < topLim; i++) {
    const [hc, sc, lc] = rgbToHsl(palette[i][0], palette[i][1], palette[i][2]);
    if (hueDistance(h1, hc) >= 30 / 360 && sc >= 0.2 && lc >= 0.22 && lc <= 0.86) return [p1, palette[i]];
  }
  for (let i = 1; i < palette.length; i++) {
    const [hc, sc, lc] = rgbToHsl(palette[i][0], palette[i][1], palette[i][2]);
    if (hueDistance(h1, hc) >= 22 / 360 && sc >= 0.15 && lc >= 0.18 && lc <= 0.88) return [p1, palette[i]];
  }
  for (let i = 1; i < palette.length; i++) {
    const [hc] = rgbToHsl(palette[i][0], palette[i][1], palette[i][2]);
    if (hueDistance(h1, hc) >= 14 / 360) return [p1, palette[i]];
  }
  return [p1, palette[1]];
}

function allowCoverColors() {
  return !state.settings.lightweightMode || Boolean(state.settings.lwStaticColors);
}

function applyDynamicColor(song) {
  const reqSeq = ++colorApplySeq;
  const mode = state.settings.themeMode || (state.settings.dynamicColor === false ? "dark" : "color-dynamic-dark");
  if (!allowCoverColors() || mode !== "color-dynamic-dark") {
    if (lastAppliedColorKey !== "default") resetDefaultAccent();
    return;
  }
  const songGrad = song && state.settings.songGradients && state.settings.songGradients[song.id];
  if (Array.isArray(songGrad) && songGrad.length === 2 && Array.isArray(songGrad[0]) && Array.isArray(songGrad[1])) {
    const key = `songgrad:${song.id}:${songGrad[0].join(",")}|${songGrad[1].join(",")}`;
    if (lastAppliedColorKey !== key) { lastAppliedColorKey = key; setAccentColors(songGrad[0], songGrad[1]); }
    if (isGradPickerVisible()) renderCoverGradientPicker();
    return;
  }
  if (state.settings.customGradientMode === "global" && Array.isArray(state.settings.customGradient) && state.settings.customGradient.length === 2 && Array.isArray(state.settings.customGradient[0]) && Array.isArray(state.settings.customGradient[1])) {
    const cg = state.settings.customGradient;
    const key = `globalgrad:${cg[0].join(",")}|${cg[1].join(",")}`;
    if (lastAppliedColorKey !== key) { lastAppliedColorKey = key; setAccentColors(cg[0], cg[1]); }
    if (isGradPickerVisible()) renderCoverGradientPicker();
    return;
  }
  if (!song || !song.coverFile) {
    if (lastAppliedColorKey !== "default") resetDefaultAccent();
    return;
  }
  const srcKey = `${song.coverFile}?v=${encodeURIComponent(getCoverVersion(song))}`;
  if (lastAppliedColorKey === srcKey) return;
  const cached = dynamicColorCache.get(srcKey);
  if (cached) {
    lastAppliedColorKey = srcKey;
    setAccentColors(cached[0], cached[1]);
    if (isGradPickerVisible()) renderCoverGradientPicker();
    return;
  }
  extractCoverPalette(song, (palette) => {
    if (reqSeq !== colorApplySeq) return;
    const pair = pickAccentPairFromPalette(palette);
    if (!pair) { resetDefaultAccent(); return; }
    cacheDynamicColor(srcKey, pair[0], pair[1]);
    lastAppliedColorKey = srcKey;
    setAccentColors(pair[0], pair[1]);
    if (isGradPickerVisible()) renderCoverGradientPicker();
  });
}

// ===================== WEB MEDIA SESSION (BROWSER FALLBACK) =====================
function updateMediaSession(songOverride = null) {
  if (IS_NATIVE_ANDROID) return;
  if (!("mediaSession" in navigator)) return;
  if (!state.settings.mediaSession) { navigator.mediaSession.metadata = null; return; }
  const song = songOverride || getSongById(state.playingId);
  if (!song) return;
  const artwork = song.coverFile && showCovers()
    ? [{ src: new URL(song.coverFile, location.origin).href, sizes: "512x512", type: "image/jpeg" }]
    : [];
  navigator.mediaSession.metadata = new MediaMetadata({
    title: song.title || "Bez názvu",
    artist: song.artist || "Neznámý interpret",
    album: song.album || "Pulse",
    artwork,
  });
  navigator.mediaSession.playbackState = audioEl.paused ? "paused" : "playing";
  navigator.mediaSession.setActionHandler("play", () => audioEl.play().catch(() => {}));
  navigator.mediaSession.setActionHandler("pause", () => audioEl.pause());
  navigator.mediaSession.setActionHandler("previoustrack", () => playAdjacent(-1));
  navigator.mediaSession.setActionHandler("nexttrack", () => playAdjacent(1));
  navigator.mediaSession.setActionHandler("seekbackward", () => { audioEl.currentTime = Math.max(0, audioEl.currentTime - (Number(state.settings.skipSeconds) || 5)); });
  navigator.mediaSession.setActionHandler("seekforward", () => { if (isFinite(audioEl.duration)) audioEl.currentTime = Math.min(audioEl.duration, audioEl.currentTime + (Number(state.settings.skipSeconds) || 5)); });
}

// ===================== ACTION SHEET (CUSTOM CONTEXT MENU, ZERO EMOJIS) =====================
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
    ${song.audioFile ? `<button type="button" class="action-item" data-act="bpm-tester"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15 15"></polyline></svg><span>BPM Tester</span></button><button type="button" class="action-item" data-act="download">${ICONS.download(17)}<span>Stáhnout soubor (s coverem a lyrics)</span></button>` : ""}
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

function findDuplicateSongs(title, artist) {
  const nt = normalizeDupText(title, true);
  const na = normalizeDupText(artist, false);
  if (!nt) return [];
  const matches = [];
  for (const s of state.songs) {
    const st = normalizeDupText(s.title, true);
    const sa = normalizeDupText(s.artist, false);
    if (!st) continue;
    const exactT = nt === st;
    const simT = !exactT && nt.length >= 4 && st.length >= 4 && (nt.includes(st) || st.includes(nt));
    const matchA = na && sa && (na === sa || na.includes(sa) || sa.includes(na));
    if (exactT && matchA) matches.push({ song: s, reason: "Stejný název i interpret", score: 3 });
    else if (exactT) matches.push({ song: s, reason: "Stejný název", score: 2 });
    else if (simT && (matchA || (!na && !sa))) matches.push({ song: s, reason: "Podobný název", score: 1 });
  }
  return matches.sort((a, b) => b.score - a.score).slice(0, 6);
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

function openAddModal() {
  cleanupStaging();
  state.editingId = null;
  state.pendingAudioFile = null;
  state.pendingCoverFile = null;
  state.removeCoverFlag = false;
  $("modalTitle").textContent = "Přidat písničku";
  $("saveSongBtn").textContent = "Uložit písničku";
  $("songForm").reset();
  $("bpmInput").value = "";
  $("urlImportBox").style.display = "flex";
  $("importStatus").style.display = "none";
  $("ytSearchResults").style.display = "none"; $("ytSearchResults").innerHTML = "";
  setImportTab("yt-search");
  $("audioFileLabel").textContent = "Vybrat audio soubor";
  $("coverFileLabel").textContent = "Vybrat cover obrázek";
  $("coverPreviewBox").innerHTML = ICONS.image(20);
  $("clearCoverBtn").style.display = "none";
  $("songModal").classList.add("open");
  refreshClipboardUrlPill("pasteClipboardSongBtn", "importUrlInput");
}

function openEditModal(id) {
  cleanupStaging();
  const song = getSongById(id);
  if (!song) return;
  state.editingId = id;
  state.pendingAudioFile = null;
  state.pendingCoverFile = null;
  state.removeCoverFlag = false;
  $("modalTitle").textContent = "Upravit písničku";
  $("saveSongBtn").textContent = "Uložit změny";
  $("urlImportBox").style.display = "none";
  $("titleInput").value = song.title || "";
  $("artistInput").value = song.artist || "";
  $("albumInput").value = song.album || "";
  $("lyricsInput").value = song.lyrics || "";
  $("bpmInput").value = Number(song.bpm || 0) > 0 ? String(Number(song.bpm)) : "";
  $("audioFileLabel").textContent = song.audioFile ? "Audio nahrané (klepni pro výměnu)" : "Vybrat audio soubor";
  $("coverFileLabel").textContent = song.coverFile ? "Cover nahraný (klepni pro výměnu)" : "Vybrat cover obrázek";
  $("coverPreviewBox").innerHTML = song.coverFile
    ? `<img src="${escapeHtml(song.coverFile)}?v=${encodeURIComponent(getCoverVersion(song))}" alt="" />`
    : ICONS.image(20);
  $("clearCoverBtn").style.display = song.coverFile ? "inline-flex" : "none";
  $("songModal").classList.add("open");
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

    if (state.pendingAudioFile) saved = await uploadBinary(`/api/songs/${saved.id}/audio`, state.pendingAudioFile);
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
function openPlaylistModal(plId = null) {
  state.editingPlaylistId = plId;
  const pl = plId ? state.playlists.find((p) => p.id === plId) : null;
  $("playlistModalTitle").textContent = pl ? "Přejmenovat playlist" : "Nový playlist";
  $("playlistNameInput").value = pl ? pl.name : "";
  $("playlistModal").classList.add("open");
  setTimeout(() => $("playlistNameInput").focus(), 120);
}

async function savePlaylist(e) {
  e.preventDefault();
  const name = $("playlistNameInput").value.trim();
  if (!name) return;
  try {
    const res = await fetch(state.editingPlaylistId ? `/api/playlists/${state.editingPlaylistId}` : "/api/playlists", {
      method: state.editingPlaylistId ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) throw new Error();
    const saved = await res.json();
    const idx = state.playlists.findIndex((p) => p.id === saved.id);
    if (idx >= 0) state.playlists[idx] = saved;
    else state.playlists.unshift(saved);
    $("playlistModal").classList.remove("open");
    if (USE_NATIVE_AUDIO) { try { window.AndroidApp.nativeReloadLibrary(); } catch {} }
    renderPlaylists();
    showToast(state.editingPlaylistId ? "Playlist přejmenován" : "Playlist vytvořen");
  } catch { showToast("Nepodařilo se uložit playlist.", true); }
}

function deleteActivePlaylist() {
  const pl = state.playlists.find((p) => p.id === state.activePlaylistId);
  if (!pl) return;
  openConfirmSheet({
    title: "Smazat playlist?",
    descHtml: `Opravdu smazat playlist <strong style="color:var(--text-primary);">${escapeHtml(pl.name)}</strong>? Písničky zůstanou uložené v knihovně.`,
    confirmLabel: "Smazat",
    onConfirm: async () => {
      try {
        const res = await fetch(`/api/playlists/${pl.id}`, { method: "DELETE" });
        if (!res.ok) throw new Error();
        state.playlists = state.playlists.filter((p) => p.id !== pl.id);
        closeConfirmSheet();
        closePlaylistDetail();
        renderPlaylists();
        showToast("Playlist smazán");
      } catch {
        showToast("Nepodařilo se smazat playlist.", true);
      }
    },
  });
}

async function toggleSongInPlaylist(plId, songId, include) {
  const pl = state.playlists.find((p) => p.id === plId);
  if (!pl) return;
  const set = new Set(pl.songIds || []);
  if (include) set.add(songId); else set.delete(songId);
  try {
    const res = await fetch(`/api/playlists/${plId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ songIds: [...set] }),
    });
    if (!res.ok) throw new Error();
    const updated = await res.json();
    const idx = state.playlists.findIndex((p) => p.id === updated.id);
    if (idx >= 0) state.playlists[idx] = updated;
    if (USE_NATIVE_AUDIO) { try { window.AndroidApp.nativeReloadLibrary(); } catch {} }
    renderPlaylists();
    renderAddToPlaylistChecklist();
  } catch { showToast("Nepodařilo se upravit playlist.", true); }
}

async function moveSongInPlaylist(plId, songId, dir) {
  const pl = state.playlists.find((p) => p.id === plId);
  if (!pl || !Array.isArray(pl.songIds)) return;
  const idx = pl.songIds.indexOf(songId);
  const next = idx + (dir === "up" ? -1 : 1);
  if (idx < 0 || next < 0 || next >= pl.songIds.length) return;
  const ids = [...pl.songIds];
  [ids[idx], ids[next]] = [ids[next], ids[idx]];
  try {
    const res = await fetch(`/api/playlists/${plId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ songIds: ids }),
    });
    if (res.ok) {
      const updated = await res.json();
      const pi = state.playlists.findIndex((p) => p.id === updated.id);
      if (pi >= 0) state.playlists[pi] = updated;
      if (USE_NATIVE_AUDIO) { try { window.AndroidApp.nativeReloadLibrary(); } catch {} }
      renderPlaylists();
    }
  } catch {}
}

function openAddToPlaylistModal(songId) {
  const song = getSongById(songId);
  if (!song) return;
  state.addToPlaylistSongId = songId;
  $("addToPlSongName").textContent = song.title;
  $("quickNewPlaylistInput").value = "";
  renderAddToPlaylistChecklist();
  $("addToPlaylistModal").classList.add("open");
}

function renderAddToPlaylistChecklist() {
  const sid = state.addToPlaylistSongId;
  const el = $("playlistCheckList");
  const manualPls = state.playlists.filter((p) => !p.smart);
  if (!manualPls.length) {
    el.innerHTML = `<div class="setting-desc">Zatím nemáš žádný běžný playlist. Vytvoř první níže.</div>`;
    return;
  }
  el.innerHTML = manualPls.map((pl) => {
    const has = Array.isArray(pl.songIds) && pl.songIds.includes(sid);
    return `<label class="pl-check-item"><input type="checkbox" data-pl-toggle="${escapeHtml(pl.id)}" ${has ? "checked" : ""} /><span style="flex:1;font-weight:600;">${escapeHtml(pl.name)}</span><span class="setting-desc">${(pl.songIds || []).length}</span></label>`;
  }).join("");
}

// ===================== ONLINE AUTO-BPM (SINGLE + ALL SONGS IN SETTINGS) =====================
let autoTagPollTimer = null, autoTagLastUpdated = -1, autoTagLastState = "idle";

function updateAutoTagCoverageBadge() {
  const b = $("autoTagCoverageBadge"); if (!b) return;
  const total = state.songs.length;
  const withBpm = state.songs.filter((s) => getValidBpm(s) !== null).length;
  const verified = state.songs.filter((s) => getValidBpm(s) !== null && s.bpmVerified).length;
  b.textContent = verified > 0
    ? `Namapováno: ${withBpm} / ${total} · ✓ ${verified}`
    : `Namapováno: ${withBpm} / ${total}`;
}

async function runSingleAutoTag(title, artist, bpmInputId, btnId, songId = "") {
  if (!state.serverAvailable) { showToast("Lokální server není dostupný.", true); return; }
  const sid = songId || state.editingId || "";
  if (!sid) { showToast("Nejprve skladbu ulož s audio souborem, pak spusť analýzu BPM.", true); return; }
  const btn = $(btnId), orig = btn ? btn.textContent : "";
  if (btn) { btn.disabled = true; btn.textContent = "Analyzuji..."; }
  try {
    const r = await fetch("/api/bpm/detect", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ songId: sid, save: false }) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "Detekce BPM selhala");
    const foundBpm = getValidBpm(d);
    if (foundBpm !== null && $(bpmInputId)) $(bpmInputId).value = String(foundBpm);
    triggerHaptic("light");
    showToast(foundBpm !== null ? `Detekováno ${foundBpm} BPM (jistota: ${Math.round((Number(d.confidence) || 0) * 100)}%)` : (d.error || "BPM nebylo z audia jednoznačně zjištěno"), foundBpm === null);
  } catch (err) { showToast(err.message || "Detekce BPM selhala", true); }
  finally { if (btn) { btn.disabled = false; btn.textContent = orig; } }
}

function setBpmBatchButtonsState(stState) {
  const mBtn = $("bpmDetectMissingBtn"), aBtn = $("bpmDetectAllBtn");
  const pBtn = $("bpmBatchPauseBtn"), cBtn = $("cancelAutoTagAllBtn");
  const rBtn = $("bpmResetAllBtn");
  const active = stState === "running" || stState === "paused";
  if (mBtn) mBtn.disabled = active;
  if (aBtn) aBtn.disabled = active;
  if (rBtn) rBtn.disabled = active;
  if (pBtn) {
    pBtn.style.display = active ? "inline-flex" : "none";
    pBtn.textContent = stState === "paused" ? "Pokračovat" : "Pozastavit";
    pBtn.dataset.batchState = stState;
  }
  if (cBtn) cBtn.style.display = active ? "inline-flex" : "none";
}

async function pollAutoTagStatus(onlyRunning = false) {
  try {
    const r = await fetch("/api/bpm/batch/status"); if (!r.ok) return;
    const st = await r.json();
    if (onlyRunning && st.state !== "running" && st.state !== "paused") {
      if (st.state === "done" || st.state === "error") updateBgTaskCorner("autotag", st);
      return;
    }
    if (st.state !== "idle") updateBgTaskCorner("autotag", st);
    const box = $("autoTagStatusBox"), txt = $("autoTagStatusText"), fill = $("autoTagProgressFill");
    setBpmBatchButtonsState(st.state);

    const prevState = autoTagLastState;
    autoTagLastState = st.state;
    const remaining = Math.max(0, Number(st.remaining ?? ((Number(st.total) || 0) - (Number(st.current) || 0))));

    if (st.state === "running" || st.state === "paused") {
      if (box) box.style.display = "flex";
      const pct = st.total > 0 ? Math.min(99, Math.round((st.current / st.total) * 100)) : 5;
      if (fill) fill.style.width = `${pct}%`;
      const prefix = st.state === "paused" ? "Pozastaveno" : "Analyzuji";
      if (txt) txt.textContent = `${prefix}: ${st.current}/${st.total} (${pct}%) · zbývá: ${remaining} — ${st.currentTitle || ""} (uloženo: ${st.updated})`;
      const updatedChanged = (st.updated || 0) !== autoTagLastUpdated && (st.updated || 0) > 0;
      const justPaused = st.state === "paused" && prevState !== "paused";
      if (updatedChanged || justPaused) {
        autoTagLastUpdated = st.updated || 0;
        await refreshSongsAndPlaylistsOnly();
        updateAutoTagCoverageBadge();
        renderNowPlaying();
        if (USE_NATIVE_AUDIO) { try { window.AndroidApp.nativeReloadLibrary(); } catch {} }
      }
      if (!autoTagPollTimer) autoTagPollTimer = setInterval(() => pollAutoTagStatus(false), 1000);
    } else if (st.state === "done" || st.state === "error" || st.state === "cancelled") {
      clearInterval(autoTagTimerFallback()); autoTagPollTimer = null; autoTagLastUpdated = -1;
      if (box) box.style.display = "flex";
      if (fill) fill.style.width = st.state === "done" ? "100%" : "0%";
      if (txt) txt.textContent = st.state === "done"
        ? `Hotovo! Naměřeno ${st.updated} skladeb (přeskočeno: ${st.skipped}${st.failed ? `, chyby: ${st.failed}` : ""}).`
        : st.state === "cancelled" ? `Zrušeno: naměřeno ${st.updated} skladeb (zbývalo: ${remaining}).` : `Chyba: ${st.error}`;
      if (st.state === "done" || st.state === "cancelled") {
        await refreshSongsAndPlaylistsOnly();
        updateAutoTagCoverageBadge();
        renderNowPlaying();
        if (USE_NATIVE_AUDIO) { try { window.AndroidApp.nativeReloadLibrary(); } catch {} }
        if (st.state === "done") { triggerHaptic("medium"); showToast(`BPM detekce hotova (${st.updated} skladeb)`); }
      }
    }
  } catch {}
}

function autoTagTimerFallback() {
  return autoTagPollTimer;
}

async function startBpmBatch(mode = "missing") {
  if (!state.serverAvailable) { showToast("Lokální server není dostupný.", true); return; }
  if (mode === "all") {
    triggerHaptic("medium");
    openConfirmSheet({
      title: "Detekovat všechna BPM znovu?",
      descHtml: "Přepočítá tempo všech skladeb v knihovně včetně již naměřených nebo ověřených hodnot.",
      confirmLabel: "Spustit znovu",
      onConfirm: () => { closeConfirmSheet(); executeBpmBatchStart("all"); },
    });
    return;
  }
  executeBpmBatchStart("missing");
}

async function executeBpmBatchStart(mode) {
  setBpmBatchButtonsState("running");
  const box = $("autoTagStatusBox"), txt = $("autoTagStatusText"), fill = $("autoTagProgressFill");
  if (box) box.style.display = "flex";
  if (fill) fill.style.width = "4%";
  if (txt) txt.textContent = mode === "missing" ? "Spouštím detekci chybějících BPM..." : "Spouštím kompletní analýzu BPM...";
  autoTagLastUpdated = 0;
  try {
    const r = await fetch("/api/bpm/batch/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode }) });
    const d = await r.json(); if (!r.ok) throw new Error(d.error || "Nepodařilo se spustit detekci BPM");
    clearInterval(autoTagPollTimer); autoTagPollTimer = setInterval(() => pollAutoTagStatus(false), 1000);
    pollAutoTagStatus(false);
    triggerHaptic("light");
    showToast("Detekce BPM běží na pozadí i při zamčeném mobilu");
  } catch (err) {
    if (txt) txt.textContent = `Chyba: ${err.message}`;
    setBpmBatchButtonsState("idle");
  }
}

async function togglePauseBpmBatch() {
  const pBtn = $("bpmBatchPauseBtn");
  const isPaused = pBtn?.dataset.batchState === "paused";
  const url = isPaused ? "/api/bpm/batch/resume" : "/api/bpm/batch/pause";
  try {
    triggerHaptic("light");
    await fetch(url, { method: "POST" });
    showToast(isPaused ? "Detekce BPM pokračuje" : "Detekce BPM pozastavena");
    pollAutoTagStatus(false);
  } catch {}
}

async function cancelBpmBatch() {
  try { triggerHaptic("light"); await fetch("/api/bpm/batch/cancel", { method: "POST" }); showToast("Ruším detekci BPM..."); pollAutoTagStatus(false); } catch {}
}

function resetAllBpmWithConfirm() {
  if (!state.serverAvailable) { showToast("Lokální server není dostupný.", true); return; }
  triggerHaptic("medium");
  openConfirmSheet({
    title: "Vynulovat všechna BPM?",
    descHtml: "Vymaže všechny uložené hodnoty BPM, fáze i značky ověření u celé knihovny.",
    confirmLabel: "Vynulovat",
    onConfirm: async () => {
      closeConfirmSheet();
      try {
        const r = await fetch("/api/bpm/reset-all", { method: "POST" });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || "Reset BPM selhal");
        await refreshSongsAndPlaylistsOnly();
        updateAutoTagCoverageBadge();
        renderNowPlaying();
        if (USE_NATIVE_AUDIO) { try { window.AndroidApp.nativeReloadLibrary(); } catch {} }
        showToast(`BPM vynulováno u ${d.count || state.songs.length} skladeb`);
      } catch (err) { showToast(err.message || "Chyba resetu BPM", true); }
    },
  });
}

function readSmartRulesFromForm() {
  return {
    artistQuery: $("smartPlArtistInput").value.trim(),
    minPlays: Math.max(0, Number($("smartPlMinPlaysInput").value || 0)),
    minBpm: Math.max(0, Number($("smartPlMinBpmInput").value || 0)),
    maxBpm: Math.max(0, Number($("smartPlMaxBpmInput").value || 0)),
    sortBy: state.smartModalSortBy || "newest",
    limit: Math.max(0, Number($("smartPlLimitInput").value || 0)),
    hasLyrics: Boolean($("smartPlHasLyrics").checked),
  };
}

const BPM_PLAYLIST_PRESETS = {
  slow:  { minBpm: 1,   maxBpm: 95,  sortBy: "bpm-asc",  name: "Pomalé skladby (≤ 95 BPM)" },
  chill: { minBpm: 95,  maxBpm: 120, sortBy: "bpm-asc",  name: "Pohodové tempo (95–120 BPM)" },
  fast:  { minBpm: 120, maxBpm: 145, sortBy: "bpm-asc",  name: "Rychlé skladby (120–145 BPM)" },
  hyper: { minBpm: 145, maxBpm: 0,   sortBy: "bpm-desc", name: "Extrémní tempo (145+ BPM)" },
  any:   { minBpm: 0,   maxBpm: 0,   sortBy: null,       name: "" },
};

function syncSmartBpmPresetChips() {
  const mn = Math.max(0, Number($("smartPlMinBpmInput")?.value || 0));
  const mx = Math.max(0, Number($("smartPlMaxBpmInput")?.value || 0));
  document.querySelectorAll("#smartPlBpmPresets [data-bpm-preset]").forEach((btn) => {
    const p = BPM_PLAYLIST_PRESETS[btn.dataset.bpmPreset];
    btn.classList.toggle("active", Boolean(p && mn === p.minBpm && mx === p.maxBpm));
  });
}

function updateSmartPlaylistPreview() {
  const matched = evaluateSmartRules(readSmartRulesFromForm());
  const bpms = matched.map((s) => Number(s.bpm || 0)).filter((v) => v > 0);
  const rangeTxt = bpms.length ? ` (${Math.min(...bpms)}–${Math.max(...bpms)} BPM)` : "";
  const sample = matched.slice(0, 3).map((s) => s.title).join(", ");
  const countWord = matched.length === 1 ? "skladba" : matched.length >= 2 && matched.length <= 4 ? "skladby" : "skladeb";
  $("smartPlPreview").textContent = `Odpovídá ${matched.length} ${countWord}${rangeTxt}${sample ? ` • ${sample}${matched.length > 3 ? "…" : ""}` : ""}`;
  syncSmartBpmPresetChips();
}

function openSmartPlaylistSheet(plId = null) {
  state.editingSmartPlaylistId = plId;
  const pl = plId ? state.playlists.find((p) => p.id === plId) : null;
  const r = pl?.rules || {};
  $("smartPlModalTitle").textContent = pl ? "Upravit chytrý playlist" : "Nový chytrý / BPM playlist";
  $("smartPlNameInput").value = pl?.name || "";
  $("smartPlNameInput").dataset.autoFilled = "";
  state.smartModalSortBy = r.sortBy || "newest";
  $("smartPlSortLabel").textContent = optionLabel("smartSortBy", state.smartModalSortBy);
  $("smartPlArtistInput").value = r.artistQuery || "";
  $("smartPlMinPlaysInput").value = Number(r.minPlays || 0);
  $("smartPlMinBpmInput").value = Number(r.minBpm || 0);
  $("smartPlMaxBpmInput").value = Number(r.maxBpm || 0);
  $("smartPlLimitInput").value = Number(r.limit || 0);
  $("smartPlHasLyrics").checked = Boolean(r.hasLyrics);
  if ($("saveAsNormalPlBtn")) $("saveAsNormalPlBtn").style.display = pl ? "none" : "inline-flex";
  updateSmartPlaylistPreview();
  $("smartPlaylistSheet").classList.add("open");
}

async function saveSmartAsNormalPlaylist() {
  const matched = evaluateSmartRules(readSmartRulesFromForm());
  if (!matched.length) return showToast("Žádná skladba neodpovídá vybraným BPM / pravidlům.", true);
  const name = $("smartPlNameInput").value.trim() || "Můj BPM playlist";
  try {
    const res = await fetch("/api/playlists", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, smart: false, songIds: matched.map((s) => s.id) }),
    });
    if (!res.ok) throw new Error();
    const saved = await res.json();
    state.playlists.unshift(saved);
    $("smartPlaylistSheet").classList.remove("open");
    if (USE_NATIVE_AUDIO) { try { window.AndroidApp.nativeReloadLibrary(); } catch {} }
    renderPlaylists();
    showToast(`Playlist „${saved.name}“ vytvořen (${matched.length} skladeb)`);
  } catch { showToast("Nepodařilo se vytvořit playlist.", true); }
}

async function saveSmartPlaylist(e) {
  e.preventDefault();
  const name = $("smartPlNameInput").value.trim(); if (!name) return;
  const rules = readSmartRulesFromForm();
  try {
    const isEdit = Boolean(state.editingSmartPlaylistId);
    const res = await fetch(isEdit ? `/api/playlists/${state.editingSmartPlaylistId}` : "/api/playlists", {
      method: isEdit ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, smart: true, rules, songIds: [] }),
    });
    if (!res.ok) throw new Error();
    const saved = await res.json();
    const idx = state.playlists.findIndex((p) => p.id === saved.id);
    if (idx >= 0) state.playlists[idx] = saved; else state.playlists.unshift(saved);
    $("smartPlaylistSheet").classList.remove("open");
    if (USE_NATIVE_AUDIO) { try { window.AndroidApp.nativeReloadLibrary(); } catch {} }
    renderPlaylists();
    showToast(isEdit ? `Chytrý playlist „${saved.name}“ upraven` : `Chytrý playlist „${saved.name}“ vytvořen`);
  } catch { showToast("Nepodařilo se uložit chytrý playlist.", true); }
}

async function createQuickPlaylist() {
  const name = $("quickNewPlaylistInput").value.trim();
  if (!name) return;
  try {
    const res = await fetch("/api/playlists", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, songIds: state.addToPlaylistSongId ? [state.addToPlaylistSongId] : [] }),
    });
    if (!res.ok) throw new Error();
    const created = await res.json();
    state.playlists.unshift(created);
    $("quickNewPlaylistInput").value = "";
    renderPlaylists();
    renderAddToPlaylistChecklist();
    showToast(`Playlist „${name}“ vytvořen`);
  } catch { showToast("Nepodařilo se vytvořit playlist.", true); }
}

// ===================== SETTINGS PERSISTENCE & LIGHTWEIGHT MODE =====================
let saveSettingsTimer = null;
function pushSettingsToServer() {
  if (!state.serverAvailable) return;
  fetch("/api/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(state.settings),
    keepalive: true,
  }).catch(() => {});
}

function saveSettings(immediate = false) {
  try { localStorage.setItem("songapp_mobile_settings", JSON.stringify(state.settings)); } catch {}
  if (!state.serverAvailable) return;
  clearTimeout(saveSettingsTimer);
  if (immediate) {
    pushSettingsToServer();
  } else {
    saveSettingsTimer = setTimeout(pushSettingsToServer, 180);
  }
}

function applyLyricsFontSize() {
  const sz = state.settings.lyricsFontSize || "md";
  document.body.classList.toggle("lyrics-sm", sz === "sm");
  document.body.classList.toggle("lyrics-lg", sz === "lg");
}

function applyAmoledBlack() {
  document.body.classList.toggle("amoled-black", Boolean(state.settings.amoledBlack));
}

function formatBytesMb(bytes) {
  const b = Math.max(0, Number(bytes) || 0);
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

function renderStorageInfoUI(d) {
  if (!d) return;
  if ($("storageSizeBadge")) $("storageSizeBadge").textContent = formatBytesMb(d.totalBytes);
  const orphTxt = d.orphanCount > 0
    ? `${d.orphanCount} osiřelých souborů (${formatBytesMb(d.orphanBytes)} k uvolnění)`
    : "Žádné osiřelé soubory";
  if ($("storageDetailDesc")) {
    $("storageDetailDesc").textContent = `Audio: ${formatBytesMb(d.audioBytes)} • Covery: ${formatBytesMb(d.coverBytes)} • ${orphTxt}`;
  }
  const btn = $("cleanupStorageBtn");
  if (btn) btn.disabled = d.orphanCount === 0;
}

async function refreshStorageInfo() {
  if (!state.serverAvailable) return;
  try {
    const res = await fetch("/api/storage-info");
    if (res.ok) renderStorageInfoUI(await res.json());
  } catch {}
}

async function runStorageCleanup() {
  if (!state.serverAvailable) { showToast("Údržba úložiště vyžaduje lokální server.", true); return; }
  const btn = $("cleanupStorageBtn");
  if (btn) { btn.disabled = true; btn.textContent = "Čistím..."; }
  try {
    const res = await fetch("/api/storage-cleanup", { method: "POST" });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || "Chyba při čištění");
    renderStorageInfoUI(d);
    triggerHaptic("medium");
    if (d.deletedCount > 0) showToast(`Vyčištěno ${d.deletedCount} souborů (uvolněno ${formatBytesMb(d.freedBytes)})`);
    else showToast("Úložiště je čisté — žádné osiřelé soubory");
  } catch (err) {
    showToast(err.message || "Chyba při čištění úložiště", true);
  } finally {
    if (btn) btn.textContent = "Vyčistit nepoužívané soubory";
  }
}

const LW_PRESETS = {
  ultra: { lwKeepCovers: false, lwStaticColors: false, lwVisualizer: "off", lwTextOnlyFs: true, lwKeepAnimations: false, lwKeepFsBlur: false, lwCompactList: true, lwLyricInterval: 450 },
  balanced: { lwKeepCovers: true, lwStaticColors: true, lwVisualizer: "off", lwTextOnlyFs: false, lwKeepAnimations: false, lwKeepFsBlur: false, lwCompactList: false, lwLyricInterval: 250 },
  visual: { lwKeepCovers: true, lwStaticColors: true, lwVisualizer: "simple15", lwTextOnlyFs: false, lwKeepAnimations: true, lwKeepFsBlur: true, lwCompactList: false, lwLyricInterval: 100 },
};

function detectActiveLwPreset() {
  const s = state.settings;
  if (!s.lightweightMode) return "";
  for (const [k, p] of Object.entries(LW_PRESETS)) {
    const match = Boolean(s.lwKeepCovers) === p.lwKeepCovers
      && Boolean(s.lwStaticColors) === p.lwStaticColors
      && (s.lwVisualizer || "off") === p.lwVisualizer
      && Boolean(s.lwTextOnlyFs) === p.lwTextOnlyFs
      && Boolean(s.lwKeepAnimations) === p.lwKeepAnimations
      && Boolean(s.lwKeepFsBlur) === p.lwKeepFsBlur
      && Boolean(s.lwCompactList) === p.lwCompactList
      && Number(s.lwLyricInterval || 250) === p.lwLyricInterval;
    if (match) return k;
  }
  return "custom";
}

function renderLwStatusStrip() {
  const s = state.settings;
  const lw = Boolean(s.lightweightMode);
  if ($("navBadgeLw")) $("navBadgeLw").style.display = lw ? "inline-flex" : "none";
  const activePreset = detectActiveLwPreset();
  $("lwPresetChips")?.querySelectorAll("[data-lw-preset]").forEach((b) => {
    b.classList.toggle("active", b.dataset.lwPreset === activePreset);
  });
  const strip = $("lwStatusStrip");
  if (!strip) return;
  if (!lw) {
    strip.innerHTML = `<span class="lw-status-pill">Stav: Plný vizuál (${Number(s.visualizerFps || 30)} FPS)</span><span class="lw-status-pill">Klepnutím na profil zapneš LW</span>`;
    return;
  }
  const pills = [
    [s.lwVisualizer === "simple15" ? "Canvas: 15 FPS" : "Canvas: Vypnut", s.lwVisualizer !== "simple15"],
    [s.lwKeepCovers ? "Covery: Statické" : "Covery: Skryté", !s.lwKeepCovers],
    [s.lwStaticColors ? "Barvy: 1× statické" : "Barvy: Výchozí", !s.lwStaticColors],
    [s.lwKeepAnimations ? "Přechody: Lehké" : "Animace: 0 %", !s.lwKeepAnimations],
    [s.lwTextOnlyFs ? "FS: AMOLED Text-only" : (s.lwKeepFsBlur ? "FS: Statický blur" : "FS: Čistý"), !s.lwKeepFsBlur],
    [`Lyrics: ${Number(s.lwLyricInterval || 250)} ms`, Number(s.lwLyricInterval || 250) >= 250],
  ];
  strip.innerHTML = pills.map(([txt, eco]) => `<span class="lw-status-pill ${eco ? "eco" : ""}">${txt}</span>`).join("");
}

function applyLwPreset(name) {
  const p = LW_PRESETS[name];
  if (!p) return;
  Object.assign(state.settings, p, { lightweightMode: true });
  applyLightweightMode();
  saveSettings(true);
  triggerHaptic("medium");
  const labels = { ultra: "Ultra úspora", balanced: "Vyvážený LW", visual: "Lehký vizuál" };
  showToast(`Lightweight profil: ${labels[name] || name}`);
}

function applyAppearanceSettings() {
  const s = state.settings;
  document.body.classList.toggle("amoled-black", Boolean(s.amoledBlack));
  document.body.classList.toggle("ui-compact", s.uiDensity === "compact");
  document.body.classList.toggle("hide-time-badges", s.showPlayTimeBadges === false);
  document.body.classList.toggle("hide-lyric-times", s.showLyricTimestamps === false);
  if (state.fsLyricsOpen) setAndroidKeepScreenOn(s.keepScreenAwake !== false);
}

// Sleep Timer (Mobile: supports both Native ExoPlayer & HTML Audio)
let sleepTimerEndTs = 0, sleepTimerTrackOnly = false, sleepTimerTickId = null;
function pausePlaybackForTimer() {
  if (USE_NATIVE_AUDIO) {
    try { window.AndroidApp.nativePause(); } catch {}
  } else if (!audioEl.paused) {
    markIntentionalPause();
    audioEl.pause();
  }
}

function renderSleepTimerUI() {
  const badge = $("sleepTimerBadge"), desc = $("sleepTimerStatusDesc"), navB = $("navBadgeSleep");
  const chips = $("sleepTimerChips");
  if (sleepTimerTrackOnly) {
    if (badge) badge.textContent = "Po skladbě";
    if (desc) desc.textContent = "Přehrávání se zastaví po dohrání aktuální písničky.";
    if (navB) { navB.textContent = "1×"; navB.style.display = "inline-flex"; }
    chips?.querySelectorAll("[data-sleep-min]").forEach((b) => b.classList.toggle("active", b.dataset.sleepMin === "track"));
    return;
  }
  if (sleepTimerEndTs > Date.now()) {
    const remSec = Math.max(1, Math.ceil((sleepTimerEndTs - Date.now()) / 1000));
    const m = Math.floor(remSec / 60), sc = remSec % 60;
    const fmt = `${m}:${String(sc).padStart(2, "0")}`;
    if (badge) badge.textContent = fmt;
    if (desc) desc.textContent = `Hudba se automaticky zastaví za ${fmt}.`;
    if (navB) { navB.textContent = `${Math.max(1, Math.ceil(remSec / 60))}m`; navB.style.display = "inline-flex"; }
    return;
  }
  if (badge) badge.textContent = "Vypnuto";
  if (desc) desc.textContent = "Časovač není aktivní.";
  if (navB) navB.style.display = "none";
  chips?.querySelectorAll("[data-sleep-min]").forEach((b) => b.classList.toggle("active", b.dataset.sleepMin === "0"));
}

function setSleepTimer(mode) {
  clearInterval(sleepTimerTickId); sleepTimerTickId = null;
  sleepTimerEndTs = 0; sleepTimerTrackOnly = false;
  triggerHaptic("light");
  if (mode === "track") {
    sleepTimerTrackOnly = true;
    renderSleepTimerUI();
    showToast("Časovač: hudba se zastaví po této skladbě");
    return;
  }
  const mins = Number(mode) || 0;
  if (mins <= 0) {
    renderSleepTimerUI();
    showToast("Časovač vypnutí zrušen");
    return;
  }
  sleepTimerEndTs = Date.now() + mins * 60000;
  $("sleepTimerChips")?.querySelectorAll("[data-sleep-min]").forEach((b) => b.classList.toggle("active", b.dataset.sleepMin === String(mins)));
  renderSleepTimerUI();
  showToast(`Časovač nastaven na ${mins} min`);
  sleepTimerTickId = setInterval(() => {
    if (Date.now() >= sleepTimerEndTs) {
      clearInterval(sleepTimerTickId); sleepTimerTickId = null; sleepTimerEndTs = 0;
      renderSleepTimerUI();
      pausePlaybackForTimer();
      showToast("Časovač vypnutí: přehrávání zastaveno");
    } else {
      renderSleepTimerUI();
    }
  }, 1000);
}

// Settings Category Tabs, Search & JSON Backup
let activeSettingsTab = "lightweight";
function setSettingsTab(tab) {
  activeSettingsTab = tab || "lightweight";
  const main = $("settingsMain");
  $("settingsCatTabs")?.querySelectorAll("[data-settings-tab]").forEach((b) => b.classList.toggle("active", b.dataset.settingsTab === activeSettingsTab));
  if (main) {
    main.classList.toggle("show-all", activeSettingsTab === "all");
    main.querySelectorAll("[data-settings-pane]").forEach((p) => p.classList.toggle("active", p.dataset.settingsPane === activeSettingsTab));
    main.scrollTop = 0;
  }
}

function filterSettingsSearch(rawQ) {
  const q = String(rawQ || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const main = $("settingsMain"), empty = $("settingsSearchEmpty"), clr = $("settingsSearchClearBtn");
  if (!main) return;
  if (clr) clr.style.display = q ? "inline-flex" : "none";
  if (!q) {
    main.classList.remove("searching");
    main.querySelectorAll(".search-hidden").forEach((el) => el.classList.remove("search-hidden"));
    if (empty) empty.style.display = "none";
    setSettingsTab(activeSettingsTab);
    return;
  }
  main.classList.add("searching");
  let totalVisible = 0;
  main.querySelectorAll("[data-settings-pane]").forEach((pane) => {
    let paneHits = 0;
    pane.querySelectorAll(".settings-card, .lw-hero-card").forEach((box) => {
      const rows = box.querySelectorAll(".setting-row, .sleep-timer-card, .cover-grad-box");
      if (rows.length) {
        let boxHits = 0;
        rows.forEach((row) => {
          const hay = (row.textContent || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
          const ok = hay.includes(q);
          row.classList.toggle("search-hidden", !ok);
          if (ok) boxHits++;
        });
        box.classList.toggle("search-hidden", boxHits === 0);
        paneHits += boxHits;
      } else {
        const hay = (box.textContent || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        const ok = hay.includes(q);
        box.classList.toggle("search-hidden", !ok);
        if (ok) paneHits++;
      }
    });
    pane.classList.toggle("search-hidden", paneHits === 0);
    totalVisible += paneHits;
  });
  if (empty) empty.style.display = totalVisible === 0 ? "block" : "none";
}

function exportSettingsJson() {
  try {
    const blob = new Blob([JSON.stringify(state.settings, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `pulse-mobile-settings-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    triggerHaptic("medium");
    showToast("Nastavení exportováno do JSON");
  } catch { showToast("Export nastavení selhal", true); }
}

function importSettingsJson(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result || "{}"));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Neplatný JSON");
      state.settings = {
        ...DEFAULT_SETTINGS,
        ...parsed,
        songGradients: parsed.songGradients && typeof parsed.songGradients === "object" ? parsed.songGradients : {},
        lyricCardPrefs: { ...DEFAULT_SETTINGS.lyricCardPrefs, ...(parsed.lyricCardPrefs && typeof parsed.lyricCardPrefs === "object" ? parsed.lyricCardPrefs : {}) },
      };
      applyInitialSettings();
      saveSettings(true);
      renderCoverGradientPicker();
      triggerHaptic("medium");
      showToast("Nastavení úspěšně importováno");
    } catch { showToast("Neplatný soubor s nastavením", true); }
  };
  reader.readAsText(file);
}

function applyLightweightMode() {
  const lw = Boolean(state.settings.lightweightMode);
  const staticColors = Boolean(state.settings.lwStaticColors);
  const viz15 = state.settings.lwVisualizer === "simple15";
  const textOnlyFs = Boolean(state.settings.lwTextOnlyFs);
  document.body.classList.toggle("lightweight", lw);
  document.body.classList.toggle("lw-keep-covers", Boolean(state.settings.lwKeepCovers));
  document.body.classList.toggle("lw-static-colors", staticColors);
  document.body.classList.toggle("lw-viz-15", viz15);
  document.body.classList.toggle("lw-text-only-fs", textOnlyFs);
  document.body.classList.toggle("lw-keep-anim", Boolean(state.settings.lwKeepAnimations));
  document.body.classList.toggle("lw-keep-fs-blur", Boolean(state.settings.lwKeepFsBlur));
  document.body.classList.toggle("lw-compact-list", Boolean(state.settings.lwCompactList));
  if (USE_NATIVE_AUDIO) { try { window.AndroidApp.nativeSetLightweight(lw); } catch {} }
  // IMPORTANT: Reverb, EQ & Loudness Normalization stay 100% enabled and active in Lightweight mode!

  if (lw) {
    if (!staticColors) closeFsGradPopover();
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    clearVisualizers();
    ["bgVisualizerCanvas", "npVisualizerCanvas", "fsVisualizerCanvas"].forEach(releaseCanvas);
    if (!USE_NATIVE_AUDIO) updateAudioGraphRouting();
    if (staticColors) {
      lastAppliedColorKey = "";
      applyDynamicColor(getSongById(state.playingId || state.selectedId));
    } else {
      resetDefaultAccent();
    }
    if (viz15 && !isAudioPaused() && !state.isBackground) {
      if (!USE_NATIVE_AUDIO) ensureAudioGraph();
      startAnimationLoop();
    }
  } else {
    vizSizeCache.delete("fsVisualizerCanvas");
    lastAppliedColorKey = "";
    applyDynamicColor(getSongById(state.playingId || state.selectedId));
    if (!isAudioPaused() && !state.isBackground) {
      if (!USE_NATIVE_AUDIO) ensureAudioGraph();
      startAnimationLoop();
    }
  }
  if (USE_NATIVE_AUDIO && nativeAudio.playing) { stopNativePoll(); startNativePoll(); }
  applyReverb();
  applyEqPreset();
  applyLoudnessNormalization();
  syncSettingsControls();
  renderLwStatusStrip();
  syncFsVizLabel();
  renderAllSongLists();
  renderPlayer();
  renderNowPlaying();
  if (state.fsLyricsOpen) {
    renderFsLyrics(true);
    syncFsActiveLyric(state.activeLyricIdx, true);
  }
  updateMediaSession();
}

function syncSettingsControls() {
  const s = state.settings;
  $("setLightweightMode").checked = Boolean(s.lightweightMode);
  $("setAutoBackgroundLw").checked = s.autoBackgroundLw !== false;
  $("setLwKeepCovers").checked = Boolean(s.lwKeepCovers);
  $("setLwStaticColors").checked = Boolean(s.lwStaticColors);
  $("setLwVisualizerLabel").textContent = optionLabel("lwVisualizer", s.lwVisualizer || "off");
  $("setLwTextOnlyFs").checked = Boolean(s.lwTextOnlyFs);
  $("setLwKeepAnimations").checked = Boolean(s.lwKeepAnimations);
  $("setLwKeepFsBlur").checked = Boolean(s.lwKeepFsBlur);
  $("setLwCompactList").checked = Boolean(s.lwCompactList);
  $("setLwLyricIntervalLabel").textContent = optionLabel("lwLyricInterval", String(Number(s.lwLyricInterval || 250)));
  $("setLwAutoOnLagLabel").textContent = optionLabel("lwAutoOnLag", s.lwAutoOnLag || "throttle");
  $("setAmoledBlack").checked = Boolean(s.amoledBlack);
  $("setUiDensityLabel").textContent = optionLabel("uiDensity", s.uiDensity || "comfortable");
  $("setShowPlayTimeBadges").checked = s.showPlayTimeBadges !== false;
  $("setShowBpmBadges").checked = Boolean(s.showBpmBadges);
  $("setThemeModeLabel").textContent = optionLabel("themeMode", s.themeMode || "color-dynamic-dark");
  $("setVisualizerModeLabel").textContent = optionLabel("visualizerMode", s.visualizerMode || "background");
  $("setVisualizerStyleLabel").textContent = optionLabel("visualizerStyle", s.visualizerStyle || "waves");
  $("setVisualizerFpsLabel").textContent = optionLabel("visualizerFps", String(Number(s.visualizerFps || 30)));
  $("setLyricsFontSizeLabel").textContent = optionLabel("lyricsFontSize", s.lyricsFontSize || "md");
  $("setEqPresetLabel").textContent = optionLabel("eqPreset", s.eqPreset || "flat");
  $("setLoudnessNormalize").checked = Boolean(s.loudnessNormalize);
  $("setSmoothFadePause").checked = Boolean(s.smoothFadePause);
  $("setAutoPlayNext").checked = s.autoPlayNext !== false;
  $("setFsDefaultStyleLabel").textContent = optionLabel("fsDefaultStyle", s.fsDefaultStyle || "lyrics");
  $("setFsUpNextEnabled").checked = s.fsUpNextEnabled !== false;
  $("setFsUpNextLeadLabel").textContent = optionLabel("fsUpNextLeadSec", String(Number(s.fsUpNextLeadSec || 18)));
  if ($("rowFsUpNextLead")) $("rowFsUpNextLead").style.opacity = s.fsUpNextEnabled === false ? "0.48" : "";
  $("setKeepScreenAwake").checked = s.keepScreenAwake !== false;
  $("setShowLyricTimestamps").checked = s.showLyricTimestamps !== false;
  $("setDefaultVolume").value = Number(s.defaultVolume ?? 40);
  $("setDefaultVolLabel").textContent = `${Number(s.defaultVolume ?? 40)}%`;
  $("setSkipSecondsLabel").textContent = optionLabel("skipSeconds", String(Number(s.skipSeconds || 5)));
  $("setPauseOnDisconnect").checked = s.pauseOnDisconnect !== false;
  $("setHapticFeedback").checked = s.hapticFeedback !== false;
  $("setClipboardUrlPrompt").checked = Boolean(s.clipboardUrlPrompt);
  $("setMediaSession").checked = Boolean(s.mediaSession);
  $("setRememberVolume").checked = Boolean(s.rememberVolume);
  $("setRememberAudioFx").checked = Boolean(s.rememberAudioFx);
  $("setRememberPlaybackModes").checked = Boolean(s.rememberPlaybackModes);
  $("setRememberPlaybackState").checked = Boolean(s.rememberPlaybackState);
  $("setAutoScrollLyrics").checked = Boolean(s.autoScrollLyrics);
  $("setDefaultTranslationModeLabel").textContent = optionLabel("defaultTranslationMode", s.defaultTranslationMode || "both");
  $("setCheckDuplicates").checked = s.checkDuplicates !== false;
  $("setConfirmDelete").checked = Boolean(s.confirmDelete);
  $("setGithubRepo").value = s.githubRepo || "";
  $("setGithubToken").value = s.githubToken || "";
  $("sortTriggerLabel").textContent = optionLabel("sortBy", s.sortBy || "newest");
  $("translateLangLabel").textContent = optionLabel("translateLang", state.selectedTranslateLang || "cs");
  renderLwStatusStrip();
  renderSleepTimerUI();
}

function applyInitialSettings() {
  const s = state.settings;
  if (USE_NATIVE_AUDIO) {
    // Device STREAM_MUSIC controls real volume; do NOT override user's phone volume on startup!
    try {
      window.AndroidApp.nativeSetPauseOnDisconnect(s.pauseOnDisconnect !== false);
      window.AndroidApp.nativeSetSortBy(s.sortBy || "newest");
    } catch {}
  } else {
    const vol = Math.max(0, Math.min(100, Number((s.rememberVolume ? s.lastVolume : s.defaultVolume) ?? 40))) / 100;
    audioEl.volume = vol;
    audioEl.muted = vol === 0;
    syncVolumeUI(vol);
    if (IS_NATIVE_ANDROID && typeof window.AndroidApp.setPauseOnDisconnect === "function") {
      try { window.AndroidApp.setPauseOnDisconnect(s.pauseOnDisconnect !== false); } catch {}
    }
  }

  state.pitchSemitones = s.rememberAudioFx ? Number(s.lastPitch || 0) : 0;
  state.reverbPercent = s.rememberAudioFx ? Number(s.lastReverb || 0) : 0;
  applyPitchRate();
  applyReverb();
  applyPlayerStyle();
  applyFsStyle();
  syncFsVizLabel();

  state.shuffle = s.rememberPlaybackModes ? Boolean(s.lastShuffle) : false;
  state.repeatMode = s.rememberPlaybackModes && ["off", "all", "one"].includes(s.lastRepeat) ? s.lastRepeat : "off";
  if (USE_NATIVE_AUDIO) {
    try {
      window.AndroidApp.nativeSetShuffle(state.shuffle);
      window.AndroidApp.nativeSetRepeat(state.repeatMode);
    } catch {}
  }
  applyAppearanceSettings();
  applyLyricsFontSize();
  syncSettingsControls();
  applyLightweightMode();
}

let lastSavedPosTs = 0;
function persistPlaybackPosition(force = false) {
  if (!state.settings.rememberPlaybackState || !state.playingId) return;
  const now = Date.now();
  if (!force && now - lastSavedPosTs < 15000) return;
  lastSavedPosTs = now;
  state.settings.lastSongId = state.playingId;
  state.settings.lastSongTime = Math.floor(getAudioTime() || 0);
  try { localStorage.setItem("songapp_mobile_settings", JSON.stringify(state.settings)); } catch {}
  if (force) saveSettings(true);
}

// ===================== UI SESSION PERSISTENCE =====================
const UI_SESSION_KEY = "pulse_mobile_ui_session";
let uiSessionReady = false;

function captureUiSession() {
  let activeSheet = null;
  if ($("statsSheet")?.classList.contains("open")) activeSheet = "stats";
  else if ($("syncSheet")?.classList.contains("open")) activeSheet = "sync";
  else if ($("patchNotesSheet")?.classList.contains("open")) activeSheet = "patchNotes";
  else if (document.getElementById("lyricCardSheet")?.classList.contains("open")) activeSheet = "lyricCard";
  return {
    activeTab: state.activeTab || "Library",
    activePlaylistId: state.activePlaylistId || null,
    selectedId: state.selectedId || null,
    playingId: state.playingId || null,
    npOpen: Boolean(state.npOpen),
    npTab: state.npTab || "player",
    fsLyricsOpen: Boolean(state.fsLyricsOpen),
    fsStyle: state.settings.fsStyle || "lyrics",
    fsGradOpen: Boolean($("fsGradPopover")?.classList.contains("open")),
    activeSheet,
    statsTab: state.statsActiveTab || "overview",
  };
}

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
      try { state.stats = (await statsRes.json()) || {}; } catch {}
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

function shuffleAllSongs() {
  state.playQueuePlaylistId = null;
  state.shuffle = true;
  triggerHaptic("medium");
  if (USE_NATIVE_AUDIO) {
    try {
      window.AndroidApp.nativeSetQueuePlaylist("");
      window.AndroidApp.nativeSetShuffle(true);
    } catch {}
  }
  if (state.settings.rememberPlaybackModes) { state.settings.lastShuffle = true; saveSettings(true); }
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
  $("libraryModeChips").querySelectorAll(".chip").forEach((c) => c.classList.toggle("active", c === chip));
  triggerHaptic("light");
  renderLibrary();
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
  const moveBtn = e.target.closest("[data-move]");
  if (moveBtn && state.activePlaylistId) {
    e.stopPropagation();
    moveSongInPlaylist(state.activePlaylistId, moveBtn.dataset.id, moveBtn.dataset.move);
    return;
  }
  const moreBtn = e.target.closest("[data-more-id]");
  if (moreBtn) { e.stopPropagation(); openSongActionSheet(moreBtn.dataset.moreId, fromPlaylist); return; }
  const playBtn = e.target.closest("[data-play-id]");
  if (playBtn) { e.stopPropagation(); togglePlaySong(playBtn.dataset.playId, fromPlaylist ? state.activePlaylistId : null); return; }
  const row = e.target.closest("[data-song-id]");
  if (row) {
    togglePlaySong(row.dataset.songId, fromPlaylist ? state.activePlaylistId : null);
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
  togglePlaySong(songs[0].id, state.activePlaylistId);
  openNowPlaying("player");
});
on("shufflePlaylistBtn", "click", () => {
  state.playQueuePlaylistId = state.activePlaylistId;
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
    togglePlaySong(songs[0].id, playPl.dataset.playPl);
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
  if (!song || !song.audioFile || !song.lyrics?.trim()) return;
  const parsed = state.parsedLyrics && state.selectedId === song.id ? state.parsedLyrics : parseLyrics(song.lyrics);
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
audioEl.addEventListener("ended", () => {
  flushJsListeningTime(true);
  jsPlayCountedId = null;
  if (sleepTimerTrackOnly) { sleepTimerTrackOnly = false; renderSleepTimerUI(); showToast("Časovač vypnutí: přehrávání zastaveno"); return; }
  if (state.settings.autoPlayNext === false && state.repeatMode !== "one") return;
  if (!state.syncMode) playAdjacent(1, true);
});
audioEl.addEventListener("loadedmetadata", () => {
  applyPitchRate();
  notifyAndroidPlayback(!audioEl.paused);
  if (state.isBackground) return;
  updateSeekbarUI();
  renderAbLoop();
  updateActiveLyric(false);
});
audioEl.addEventListener("seeked", () => {
  notifyAndroidPlayback(!audioEl.paused);
  if (state.isBackground) return;
  updateSeekbarUI();
  updateActiveLyric(true);
});

let lastLwTick = 0;
audioEl.addEventListener("timeupdate", () => {
  enforceAbLoop();
  if (document.hidden || state.isBackground) return;
  persistPlaybackPosition(false);
  if (state.settings.lightweightMode) {
    const now = performance.now();
    const lwStep = Number(state.settings.lwLyricInterval || 250);
    const minStep = (state.fsLyricsOpen || (state.npOpen && state.npTab === "lyrics")) ? lwStep : Math.max(lwStep, 550);
    if (now - lastLwTick < minStep) return;
    lastLwTick = now;
  }
  updateSeekbarUI();
  updateActiveLyric(true);
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    window.handleAndroidBackgroundState(true);
  } else {
    window.handleAndroidBackgroundState(false);
  }
});

window.addEventListener("pagehide", saveUiSession);
window.addEventListener("beforeunload", () => {
  saveUiSession();
  setAndroidKeepScreenOn(false);
  flushJsListeningTime(true);
  persistPlaybackPosition(true);
  persistShuffleState(true);
  saveSettings(true);
});

let uiSessionObserved = false;
function observeUiSessionTargets() {
  if (uiSessionObserved || typeof MutationObserver === "undefined") return;
  uiSessionObserved = true;
  const obs = new MutationObserver(() => saveUiSession());
  ["fsLyricsOverlay", "fsGradPopover", "nowPlayingSheet", "statsSheet", "syncSheet", "patchNotesSheet", "lyricCardSheet"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) obs.observe(el, { attributes: true, attributeFilter: ["class", "data-fs-style"] });
  });
}

(function initMobileQol() {
  const libView = $("viewLibrary");
  const topBtn = $("scrollTopBtn");
  if (libView && topBtn) {
    let ticking = false;
    libView.addEventListener("scroll", () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const visible = libView.classList.contains("active") && libView.scrollTop > 420;
        topBtn.classList.toggle("visible", visible);
      });
    }, { passive: true });
    topBtn.addEventListener("click", () => {
      triggerHaptic("light");
      libView.scrollTo({ top: 0, behavior: state.settings.lightweightMode ? "auto" : "smooth" });
    });
  }
})();

loadAppData();
