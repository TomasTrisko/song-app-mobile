# Pulse (Android `.apk` hudební přehrávač)

Samostatná Android aplikace **Pulse** (`com.tomas.songapp`) s **vestavěným lokálním HTTP serverem v Kotlinu**, **přehráváním i při zamčeném displeji** (`MusicForegroundService` + WakeLock + MediaSession), **stahováním skladeb a celých playlistů na pozadí** (`DownloadForegroundService` + nativní `yt-dlp` & `ffmpeg`), **synchronizací PC ↔ Mobil** a **100 % offline přehráváním**.

## Vlastní lyrics a synchronizace s Androidem v1.0.59

[Stáhnout APK](https://github.com/TomasTrisko/song-app-mobile/releases/download/v1.0.59/SongApp-Mobile.apk) · [Pulse pro Windows](https://github.com/TomasTrisko/song-database)

1. Na PC v detailu skladby stiskni **+ vedle Lyrics**. Na telefonu otevři přehrávač → **Lyrics → ＋ Lyrics**.
2. Zadej jazyk nebo název, vlož text nebo vyber soubor TXT či LRC v UTF-8. Ulož verzi. Výběrem **Originál** se vrátíš k původnímu textu.
3. Časy z LRC mají přednost. U prostého textu se časování přebírá z originálu podle neprázdných řádků. Při různém počtu řádků je přibližné. Bez časů v originálu Pulse použije délku skladby.
4. Aktualizuj obě zařízení. Na PC zachovej složku `data/`, restartuj `spustit.bat` a obnov stránku přes Ctrl+F5. V **Sync PC ↔ Mobil** zapni synchronizaci na PC, na telefonu zadej adresu a PIN z PC a spusť obousměrné sloučení. Po dokončení obnov otevřenou knihovnu. Před prvním sloučením si vytvoř zálohu.
5. Každá verze se přenáší samostatně včetně úprav a smazání. U stejné verze vyhraje novější změna podle času zařízení, proto používej automatické nastavení hodin. Dvě nezávisle založené verze se stejným názvem zůstanou oddělené. Výběr zobrazené verze zůstává místní.


## Sestavení a aktualizace

Do samostatného repozitáře vlož pouze obsah song-app-mobile včetně .github. Zkontroluj i historii repozitáře. Původní verze obsahovala hesla i podpisový soubor. Při dřívějším zveřejnění považuj klíč za potenciálně kompromitovaný.

V Settings → Secrets and variables → Actions nastav PULSE_KEY_B64 (Base64 původního JKS), PULSE_STORE_PASSWORD a PULSE_KEY_PASSWORD. Lokální sestavení používá soubory z ../../Pulse-private. Složka se nikdy nenahrává. Debug sestavení používá samostatné ID.

V Actions ručně spusť Build Android APK pouze z důvěryhodné větve. Workflow vydá APK do Releases. Zachovej původní repozitář a číslování workflow. Pro aktualizaci potřebuješ vyšší versionCode a stejný podpis. Zkontroluj SHA256SUMS. Play Protect může vyžádat kontrolu i u podepsaného APK.

### Automatické aktualizace v aplikaci
- V aplikaci stačí otevřít **Nastavení → Zkontrolovat aktualizace** *(u privátního repozitáře zadej jednou GitHub Token v Nastavení GitHub zdroje)*.

---

## Hlavní funkce

### Přehrávání, Fronta a Vinyl režim
- **Stabilní přehrávání na pozadí i při zamčeném displeji** – `MusicForegroundService` drží MediaSession notifikaci s coverem, posuvníkem a tlačítky na zamykací obrazovce, plynule přechází na další skladbu po dohrání a automaticky pozastaví při odpojení Bluetooth/drátových sluchátek.
- **Fronta přehrávání** – vysouvací panel *Fronta* z Now Playing i karty FX s aktuálně hrající skladbou, ruční frontou *„Přehrát jako další“* (přesun šipkami, odebrání) i deterministickým náhledem následujících skladeb a tlačítkem přemíchání.
- **100 % Shuffle Bag + 80 % ochrana přes přelom cyklu** – každá skladba zazní přesně jednou před novým zamícháním, s obousměrnou historií Zpět / Další a ukládáním stavu.
- **Vinyl Pitch (`-12` až `+12 st`) & Reverb (`0–100 %`)** – real-time Web Audio efekty (fungují i na pozadí se zamčeným displejem); při vypnutých efektech se DSP řetězec kompletně přemosťuje pro šetření baterie.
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
├── .github/workflows/build-apk.yml          # Ručně spuštěný CI build podepsaného APK + GitHub Release
├── build.gradle.kts                         # Kořenová Gradle konfigurace
├── settings.gradle.kts                      # Nastavení modulu app
├── gradle.properties                        # Gradle & AndroidX parametry
├── README.md                                # Dokumentace projektu
└── app/
    ├── build.gradle.kts                     # Závislosti (AndroidX, youtubedl-android + ffmpeg)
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
        │   ├── modules.txt                  # Pořadí částí přehrávače pro /script.js
        │   ├── fun.js                       # Turnaj písniček (1v1), Hudební kvíz, generátor PNG karet z lyrics
        │   └── icon.svg                     # Pulse vektorová ikona
        └── res/                             # Launcher & notifikační ikony, téma a FileProvider cesty
```

## Interpret, rádio a Pulse Connect

Klikni na interpreta u skladby. Připnutí skladby nebo playlistu najdeš na PC pod pravým tlačítkem a na mobilu dlouhým podržením. Připnuté položky mají ikonu a zůstávají na zařízení. Hromadně lze změnit interpreta a album přes Přehled.

Pulse Radio přidá do fronty až 15 skladeb podle blízkosti BPM, interpreta a alba. Přehled → Přechody zapíná automatické prolínání a hledání ticha. Výchozí stav je vypnuto. Funkce vyžaduje otevřený přehrávač v popředí, běžnou rychlost a podporovaný formát.

Pro Pulse Connect aktualizuj obě zařízení, zapni Sync na PC, na mobilu ulož adresu a PIN pomocí náhledu synchronizace. V Přehledu na PC povol Pulse Connect a na telefonu otevři stejnou položku. Používej jen v důvěryhodné síti. Pro přenos pozice musí být stejná skladba v obou knihovnách. Audio se nepřenáší.
