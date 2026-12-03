[README.md](https://github.com/user-attachments/files/35834355/README.md)
# Song App Mobile (Nativní Android `.apk` aplikace)

Samostatná nativní Android aplikace (`com.tomas.songapp`) navržená jako mobilní protějšek k `song-database` s **vestavěným lokálním serverem**, **stahováním skladeb i celých playlistů přímo v telefonu** (YouTube / YouTube Music přes nativní `yt-dlp` + `ffmpeg`) a **100 % offline přehráváním** včetně pozadí, zamykací obrazovky a agresivní optimalizace baterie.

Po nainstalování `.apk` není potřeba PC ani žádný externí server — všechny skladby, čtvercové covery `1:1`, synchronizované lyrics, playlisty i nastavení zůstávají uložené přímo v telefonu.

---

## Jak sestavit `SongApp-Mobile.apk` přes GitHub Actions (zdarma, bez SDK na PC)

1. Na [GitHub.com](https://github.com/new) vytvoř repozitář (např. `song-app-mobile`).
2. Nahraj obsah složky `song-app-mobile` (včetně `.github/workflows/build-apk.yml`, `app/songapp-signing.jks`, `app/src/`, `build.gradle.kts`, `settings.gradle.kts` a `gradle.properties`).
3. V záložce **Actions** se automaticky spustí workflow **Build Android APK** (cca 2–3 minuty).
4. V sekci **Releases** stáhni **`SongApp-Mobile.apk`** přímo do mobilu a nainstaluj.

### Automatické aktualizace v aplikaci
- Všechny buildy jsou podepsané stejným klíčem (`app/songapp-signing.jks`), takže instalace nové verze **zachová všechny stažené písničky, playlisty i veškeré nastavení** (zálohované v `settings.json` i nativních Android `SharedPreferences`).
- V aplikaci stačí otevřít **Nastavení → Zkontrolovat aktualizace** *(u privátního repozitáře zadej jednou svůj GitHub Token v sekci Nastavení GitHub zdroje)*.

---

## Hlavní funkce

### UI, gesta a design (sladěno se `song-database`)
- **Color-Dynamic-Dark** – dynamické barvy a plynulé gradienty generované z obalu přehrávané skladby (s mezipamětí pro okamžité přepínání) a čisté vektorové SVG ikony bez emoji.
- **Optimalizováno pro moderní displeje (vč. POCO F9 Ultra)** – plná podpora edge-to-edge zobrazení a reálných `WindowInsets` / výřezu displeje (`--safe-top`, `--safe-bottom`) bez přetékání prvků.
- **Výchozí mřížka (Grid View) a čisté rozvržení** – vyhledávání a hlavní menu vpravo nahoře, vlastní plynulé in-app bottom sheety místo nativních Android rozbalovacích menu a spouštěcí animace.
- **Gesta v přehrávači (Now Playing)**:
  - **Tažení dolů (Swipe Down)** – plynule minimalizuje přehrávač zpět do knihovny.
  - **Tažení zprava doleva / zleva doprava** – plynule přepíná mezi kartami **Přehrávač ↔ Lyrics ↔ FX & Fronta**.
  - **Tažení vlevo/vpravo na mini-přehrávači** – přepne na další / předchozí skladbu.

### Přehrávání, Shuffle a zvukové efekty
- **100 % Shuffle Bag + 80 % ochrana přes přelom cyklu** – každá skladba v knihovně nebo playlistu zazní přesně jednou, než se cyklus zamíchá znovu, a při přechodu na další kolo je blokováno posledních 80 % nedávno hraných skladeb. Využívá `crypto.getRandomValues`, pamatuje si **obousměrnou historii Zpět / Další** a ukládá stav přes restart aplikace.
- **HyperOS / Android Media karta** – zobrazení obalu, živého posuvníku času a ovládání na zamykací obrazovce i v oznamovací liště přes `MediaSessionCompat`.
- **Vinyl Pitch (`-12` až `+12 st`) & Reverb (`0–100 %`)** – prostorový Reverb zůstává aktivní i v Lightweight režimu.
- **A–B smyčka, Repeat a Fronta „Přehrát jako další“**.
- **Bez ztlumování při notifikacích** – nativní servis si nekrade AudioFocus proti WebView přehrávači.

### Stahování, Lyrics a překlad
- **Stahování skladeb i celých playlistů z YouTube / YouTube Music** – stahuje audio (MP3), automaticky ořezává obaly do čtverce `1:1` (`cover.jpg`), doplňuje metadata a vyhledává synchronizované lyrics (**LRCLIB**, **NetEase LRC**, **Lyrist**, **lyrics.ovh**).
- **Synchronizované lyrics, Sync editor a překlad** – ruční synchronizace řádků, překlad v paměti (bez zápisu překladů na disk) a **Fullscreen Karaoke režim** s funkcí **Keep Screen On** (`FLAG_KEEP_SCREEN_ON`), aby displej u textů nezhasínal.
- **Patch Notes v Nastavení** – přehled změn a oprav jednotlivých verzí přímo v aplikaci.

---

## Optimalizace baterie a výkonu

- **Skutečný Audio-Only režim na pozadí / při vypnutém displeji**:
  - Při zamčení telefonu nebo přechodu na pozadí se přepne `body.app-background` (`display: none !important` na celé grafické UI — nulové GPU vrstvy, žádné `blur` ani `backdrop-filter`).
  - Na pozadí neběží vizualizér, `requestAnimationFrame`, Dynamic Color výpočty, DOM překreslování, automatický překlad ani periodické zápisy do `localStorage`.
- **Úsporný Web Audio engine**:
  - Používá `{ latencyHint: "playback" }` (velké buffery = výrazně méně probuzení CPU).
  - Pokud je **Reverb = 0 %** a **Vizualizér = Vypnuto**, `AudioContext` se vůbec nevytvoří a hraje přímo nativní Android `<audio>` cesta.
  - `ConvolverNode` se připojuje pouze při Reverbu `> 0 %`; `AnalyserNode` se na pozadí odpojuje; při pauze se `AudioContext` ihned uspí (`suspend()`).
- **Hluboké uspání WebView při pauze**:
  - `BackgroundWebView` drží proces aktivní jen ve chvíli, kdy skutečně hraje hudba. Po zapauzování na pozadí/zamykací obrazovce se WebView po 450 ms přepne do skutečného skrytého stavu (`onPause` + `pauseTimers`) a uvolní se `WakeLock`. Klepnutí na Play na zamykací obrazovce ho okamžitě probudí.
- **Rychlý start a plynulý 120Hz scroll**:
  - `yt-dlp` se inicializuje líně až při importu odkazu/playlistu (nezatěžuje start ani běžný poslech).
  - Lokální `LocalAppServer.kt` využívá `TCP_NODELAY`, `BufferedOutputStream`, paměťovou cache statických assetů, `Cache-Control: immutable` pro cover obrázky a 1 MB audio `Range` chunky.
  - Frontend používá O(1) `songMap`, in-place aktualizaci stavu karet, 30 FPS vizualizér s kešovanými gradienty a CSS `content-visibility: auto`.

---

## Struktura projektu

```text
song-app-mobile/
├── .github/workflows/build-apk.yml     # Automatický CI build podepsaného APK + GitHub Release
├── build.gradle.kts                    # Kořenová Gradle konfigurace
├── settings.gradle.kts                 # Nastavení modulu app
├── gradle.properties                   # Gradle & AndroidX parametry
├── README.md                           # Dokumentace projektu
└── app/
    ├── build.gradle.kts                # Závislosti (AndroidX, Media, youtubedl-android + ffmpeg)
    ├── songapp-signing.jks             # Podpisový klíč pro zachování dat při aktualizacích
    └── src/main/
        ├── AndroidManifest.xml         # Oprávnění, Foreground Service a FileProvider
        ├── java/com/tomas/songapp/
        │   ├── MainActivity.kt         # Edge-to-edge WebView, WindowInsets, spánek/probuzení, bridge
        │   ├── MusicForegroundService.kt # MediaSessionCompat, notifikace, zamykací obrazovka, WakeLock
        │   └── LocalAppServer.kt       # Lokální HTTP server, API, yt-dlp/ffmpeg import, auto-updater
        ├── assets/web/
        │   ├── index.html              # Mobilní UI (SVG ikony, custom sheety, Now Playing, Lyrics)
        │   ├── style.css               # Color-Dynamic-Dark, POCO F9 Ultra insets, Lightweight & BG režim
        │   ├── script.js               # Přehrávač, 100% Shuffle Bag, gesta, FX, úsporný Web Audio engine
        │   └── icon.svg                # Ikona aplikace
        └── res/                        # Ikony aplikace, notifikační ikony, téma a FileProvider cesty
```
