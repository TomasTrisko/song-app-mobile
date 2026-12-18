# Pulse (Android `.apk` hudební přehrávač)

Samostatná Android aplikace **Pulse** (`com.tomas.songapp`) s **vestavěným lokálním HTTP serverem v Kotlinu**, **přehráváním i při zamčeném displeji** (`MusicForegroundService` + WakeLock + MediaSession), **stahováním skladeb a celých playlistů na pozadí** (`DownloadForegroundService` + nativní `yt-dlp` & `ffmpeg`), **synchronizací PC ↔ Mobil** a **100 % offline přehráváním**.

Po nainstalování `.apk` není potřeba PC ani žádný externí server — všechny skladby, čtvercové covery `1:1`, synchronizované lyrics, BPM, statistiky poslechu, playlisty i nastavení zůstávají uložené přímo v telefonu. Aktualizace přes stejné `applicationId` (`com.tomas.songapp`) a podpisový klíč (`app/songapp-signing.jks`) probíhá jako **bezproblémový update bez ztráty jakýchkoliv dat**.

---

## Jak sestavit `SongApp-Mobile.apk` přes GitHub Actions (zdarma, bez SDK na PC)

1. Na [GitHub.com](https://github.com/new) vytvoř repozitář (např. `song-app-mobile`).
2. Nahraj obsah složky `song-app-mobile` (při dalších aktualizacích stačí aktualizovat složku `app/`).
3. V záložce **Actions** se automaticky spustí workflow **Build Android APK** (cca 2–3 minuty).
4. V sekci **Releases** stáhni **`SongApp-Mobile.apk`** přímo do mobilu a nainstaluj.

### Automatické aktualizace v aplikaci
- Všechny buildy jsou podepsané stejným klíčem (`app/songapp-signing.jks`), takže instalace nové verze **zachová všechny stažené písničky, playlisty, statistiky i nastavení** (zálohované v `settings.json` i nativních Android `SharedPreferences`).
- V aplikaci stačí otevřít **Nastavení → Zkontrolovat aktualizace** *(u privátního repozitáře zadej jednou GitHub Token v Nastavení GitHub zdroje)*.

---

## Hlavní funkce

### Přehrávání, Fronta, 8D Audio a Vinyl režim
- **Stabilní přehrávání na pozadí i při zamčeném displeji** – `MusicForegroundService` drží MediaSession notifikaci s coverem, posuvníkem a tlačítky na zamykací obrazovce, plynule přechází na další skladbu po dohrání a automaticky pozastaví při odpojení Bluetooth/drátových sluchátek.
- **Fronta přehrávání** – vysouvací panel *Fronta* z Now Playing i karty FX s aktuálně hrající skladbou, ruční frontou *„Přehrát jako další“* (přesun šipkami, odebrání) i deterministickým náhledem následujících skladeb a tlačítkem přemíchání.
- **100 % Shuffle Bag + 80 % ochrana přes přelom cyklu** – každá skladba zazní přesně jednou před novým zamícháním, s obousměrnou historií Zpět / Další a ukládáním stavu.
- **Vinyl Pitch (`-12` až `+12 st`), Reverb (`0–100 %`) a 8D Audio** – real-time Web Audio efekty (fungují i na pozadí se zamčeným displejem); 8D Audio plynule otáčí zvuk kolem hlavy ve sluchátkách (`StereoPannerNode` + LFO) a při vypnutých efektech se DSP řetězec kompletně přemosťuje pro šetření baterie.
- **Vinyl režim (točící se gramofon)** – jedním klepnutím v Now Playing přepneš obal na realistickou točící se gramofonovou desku s animovaným raménkem (rychlost otáčení se přizpůsobuje Pitchi).
- **4 styly ve Fullscreen módu** – **Lyrics** (klasický text), **Vinyl** (velký gramofon + živý řádek), **Plakát** (filmový obal se září a metadaty) a **Zen** (čistý minimalistický focus), s udržením rozsvíceného displeje (`FLAG_KEEP_SCREEN_ON`).

### Knihovna, stahování na pozadí, BPM a export
- **Vyhledávání na YouTube přímo v aplikaci & import celých playlistů** – stahování jednotlivých skladeb i celých playlistů z YouTube / YouTube Music / Spotify **na pozadí** přes `DownloadForegroundService` (běží i při zamčeném telefonu nebo v jiné aplikaci) s plovoucím ukazatelem průběhu v rohu.
- **Export skladby do `Stažené/Pulse`** – z akčního menu skladby lze uložit audio soubor přímo do složky `Stažené/Pulse` s čistě v Kotlinu zapsanými **ID3v2.3 tagy (cover art, lyrics, BPM, interpret, album)**.
- **Auto-BPM & Chytré BPM playlisty** – hromadné doplňování BPM přes Deezer + audio DSP analýza na pozadí, řazení `BPM ↑ / ↓` a chytré playlisty podle tempa BPM.
- **Karta s citátem z lyrics (HD PNG)** – z karty Lyrics nebo Fullscreenu naklikáš 1–5 řádků, zvolíš styl (*Color-Dynamic / Minimal / Vinyl / Neon*) a formát (*1:1* nebo *9:16*) a uložíš HD PNG rovnou do **`Stažené/Pulse`**.

### Zábava: Turnaj písniček & Hudební kvíz
- **Turnaj písniček (1v1 pavouk)** – dostupný z hlavního Menu i Nastavení; vybereš celou knihovnu, playlist, náhodnou část nebo si ručně vybereš konkrétní skladby, posloucháš 14s ukázky v 1v1 duelech až do **TOP 1 šampiona** a výsledný žebříček můžeš jedním klepnutím uložit jako playlist.
- **Hudební kvíz („Poznej písničku“)** – 4 režimy (*Mix všeho / Audio ukázka / Rozmazaný cover / Lyrics*), 5 / 10 / 20 kol nebo *Nekonečný (3 životy)*, rychlostní body, streak násobič a osobní rekordy.

### Synchronizace PC ↔ Mobil
- **1-tap nalezení PC na Wi-Fi + synchronizace přes mobilní data** – automatický sken lokální Wi-Fi sítě (`POST /api/sync/discover`) nebo připojení přes HTTPS tunel (`cloudflared`) s PIN kódem.
- **Chytré sloučení** – sloučí skladby, playlisty, BPM i statistiky poslechu mezi PC a mobilem, s 3× retry při výpadku a automatickou opravou chybějícího audia/coveru.

### Gesta, vzhled a optimalizace výkonu
- **Color-Dynamic-Dark, AMOLED Pure Black & Lightweight režim** – barvy z obalu skladby, vlastní 2-barevný gradient, čistě černý režim pro OLED, nastavitelný vizualizér (`15–120 FPS`) a úsporný Lightweight režim se zachováním audio efektů.
- **Gesta a haptika** – swipe dolů zavře Now Playing, swipe vlevo/vpravo přepíná **Přehrávač ↔ Lyrics ↔ FX a Fronta**, swipe na mini-přehrávači přepíná skladby, haptická odezva přes `VibrationEffect`.
- **Optimalizace paměti a rychlosti**:
  - Thread-safe RAM cache pro JSON (`ConcurrentHashMap`), HTTP `ETag` + `304 Not Modified` pro webové assety i covery, `onTrimMemory` uvolnění RAM na pozadí, uvolňování GPU canvasů při zavření Now Playing / Fullscreenu a předpočítaný vyhledávací index (`songSearchMap`).

---

## Struktura projektu

```text
song-app-mobile/
├── .github/workflows/build-apk.yml          # Automatický CI build podepsaného APK + GitHub Release
├── build.gradle.kts                         # Kořenová Gradle konfigurace
├── settings.gradle.kts                      # Nastavení modulu app
├── gradle.properties                        # Gradle & AndroidX parametry
├── README.md                                # Dokumentace projektu
└── app/
    ├── build.gradle.kts                     # Závislosti (AndroidX, youtubedl-android + ffmpeg)
    ├── songapp-signing.jks                  # Podpisový klíč pro zachování dat při aktualizacích
    └── src/main/
        ├── AndroidManifest.xml              # Oprávnění, Foreground Services, FileProvider
        ├── java/com/tomas/songapp/
        │   ├── MainActivity.kt              # Edge-to-edge BackgroundWebView, onTrimMemory, haptika, bridge
        │   ├── MusicForegroundService.kt    # MediaSession notifikace, WakeLock, pauza při odpojení sluchátek
        │   ├── DownloadForegroundService.kt # Stahování playlistů a Auto-BPM na pozadí s notifikací
        │   └── LocalAppServer.kt            # Lokální HTTP server (RAM cache, ETag, sync, export MP3/PNG, yt-dlp)
        ├── assets/web/
        │   ├── index.html                   # Mobilní Pulse UI (Now Playing, Vinyl, Fullscreen styly, menu, nastavení)
        │   ├── style.css                    # Color-Dynamic-Dark, AMOLED, Vinyl gramofon, Fun sheets
        │   ├── script.js                    # Přehrávač, fronta, 8D/Reverb/Pitch, lyrics, sync, statistiky, gesta
        │   ├── fun.js                       # Turnaj písniček (1v1), Hudební kvíz, generátor PNG karet z lyrics
        │   └── icon.svg                     # Pulse vektorová ikona
        └── res/                             # Launcher & notifikační ikony, téma a FileProvider cesty
```
