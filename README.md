# Pulse (Nativní Android `.apk` hudební přehrávač)

Samostatná nativní Android aplikace **Pulse** (`com.tomas.songapp`) s **nativním Media3 ExoPlayer audio enginem**, **vestavěným lokálním serverem**, **stahováním skladeb i celých playlistů přímo v telefonu** (YouTube / YouTube Music přes nativní `yt-dlp` + `ffmpeg`) a **100 % offline přehráváním** při minimální spotřebě baterie.

Po nainstalování `.apk` není potřeba PC ani žádný externí server — všechny skladby, čtvercové covery `1:1`, synchronizované lyrics, statistiky poslechu, playlisty i nastavení zůstávají uložené přímo v telefonu. Aktualizace přes stejné `applicationId` (`com.tomas.songapp`) a podpisový klíč (`app/songapp-signing.jks`) probíhá jako **bezproblémový update bez ztráty jakýchkoliv dat**.

---

## Jak sestavit `SongApp-Mobile.apk` přes GitHub Actions (zdarma, bez SDK na PC)

1. Na [GitHub.com](https://github.com/new) vytvoř repozitář (např. `song-app-mobile`).
2. Nahraj obsah složky `song-app-mobile` (včetně `.github/workflows/build-apk.yml`, `app/songapp-signing.jks`, `app/src/`, `build.gradle.kts`, `settings.gradle.kts` a `gradle.properties`).
3. V záložce **Actions** se automaticky spustí workflow **Build Android APK** (cca 2–3 minuty).
4. V sekci **Releases** stáhni **`SongApp-Mobile.apk`** přímo do mobilu a nainstaluj *(soubor si zachovává název pro bezproblémové aktualizace v aplikaci)*.

### Automatické aktualizace v aplikaci
- Všechny buildy jsou podepsané stejným klíčem (`app/songapp-signing.jks`), takže instalace nové verze **zachová všechny stažené písničky, playlisty, statistiky i veškeré nastavení** (zálohované v `settings.json` i nativních Android `SharedPreferences`).
- V aplikaci stačí otevřít **Nastavení → Zkontrolovat aktualizace** *(u privátního repozitáře zadej jednou svůj GitHub Token v sekci Nastavení GitHub zdroje)*.

---

## Hlavní funkce

### Nativní Android Audio Engine (AndroidX Media3 ExoPlayer)
- **Skutečné nativní přehrávání v `MusicForegroundService.kt`** – hudba už neběží přes Chromium WebView `<audio>`, ale přímo v nativním **ExoPlayeru** s podporou **Hardware Audio Offload** (`AUDIO_OFFLOAD_MODE_ENABLED`), kdy při vypnutém displeji dekóduje audio přímo úsporný DSP čip.
- **Plné uspání WebView na pozadí (0 % CPU/GPU)** – jakmile zamkneš telefon nebo přejdeš do jiné aplikace, WebView zavolá skutečné `onPause()` + `pauseTimers()`. ExoPlayer sám plynule přepíná skladby, řeší shuffle, A–B smyčku, statistiky i ovládání na zamykací obrazovce.
- **Automatická pauza při odpojení sluchátek** – nativní `setHandleAudioBecomingNoisy` (lze kdykoliv vypnout/zapnout v Nastavení).
- **Nativní Vinyl Pitch (`-12` až `+12 st`) & Nativní Reverb (`0–100 %`)** – `PlaybackParameters` pro vinyl pitch a hardwarový `EnvironmentalReverb` (s fallbackem na `PresetReverb`) přímo v ExoPlayeru.
- **100 % Shuffle Bag + 80 % ochrana přes přelom cyklu** – běží nativně v Kotlinu s kryptografickým `SecureRandom`, obousměrnou historií Zpět / Další a trvalým uložením v `shuffle_state.json`.
- **A–B smyčka, Repeat (`Vyp / Seznam / 1`), Fronta „Přehrát jako další“ a bez ztlumování při notifikacích** (`handleAudioFocus = false`).

### Statistiky poslechu, Lyrics a Quality of Life
- **Statistiky a „Nejhranější / Nedávno hrané“** – nativní měření přesných odposlouchaných minut a počtu přehrání každé skladby (`stats.json`). Rychlé filtry **Vše / Nejhranější / Nedávno hrané** v knihovně, přehledný štítek s odposlouchanými minutami na skladbách a kompletní obrazovka **Statistiky poslechu** v menu a v Nastavení.
- **Kopírování a sdílení řádku lyrics** – dlouhým podržením libovolného řádku (v běžném i Fullscreen Karaoke režimu) nebo tlačítkem sdílení lze zkopírovat konkrétní verš, celý text nebo poslat citaci přes nativní Android Share Sheet.
- **Volitelné vložení odkazu ze schránky (opt-in)** – v Nastavení lze povolit nenápadné tlačítko pro rychlé vložení URL ze schránky při přidání skladby nebo importu playlistu *(ve výchozím stavu vypnuto)*.
- **Haptická odezva (jemné vibrace)** – nativní Android `VibrationEffect` při přehrávání, gestech a akcích (přepínatelné v Nastavení).
- **AMOLED Pure Black režim** – čistě černé pozadí `#000000` v Nastavení pro maximální úsporu OLED displeje.

### UI, gesta, stahování a překlad
- **Color-Dynamic-Dark** – dynamické barvy z obalu skladby, čisté Pulse vektorové SVG ikony bez emoji a podpora edge-to-edge výřezu displeje (`WindowInsets`).
- **Gesta** – swipe dolů zavře Now Playing, swipe vlevo/vpravo přepíná **Přehrávač ↔ Lyrics ↔ FX & Fronta**, swipe na mini-přehrávači přepíná skladby.
- **Stahování skladeb i celých playlistů z YouTube / YouTube Music** – audio (MP3), automatický ořez coveru `1:1`, metadata a synchronizované lyrics (**LRCLIB**, **NetEase LRC**, **Lyrist**, **lyrics.ovh**).
- **Synchronizované lyrics, Sync editor, překlad v paměti a Fullscreen Karaoke** s `FLAG_KEEP_SCREEN_ON`.

---

## Struktura projektu

```text
song-app-mobile/
├── .github/workflows/build-apk.yml       # Automatický CI build podepsaného APK + GitHub Release
├── build.gradle.kts                      # Kořenová Gradle konfigurace
├── settings.gradle.kts                   # Nastavení modulu app
├── gradle.properties                     # Gradle & AndroidX parametry
├── README.md                             # Dokumentace projektu
└── app/
    ├── build.gradle.kts                  # Závislosti (Media3 ExoPlayer, AndroidX, youtubedl-android + ffmpeg)
    ├── songapp-signing.jks               # Podpisový klíč pro zachování dat při aktualizacích
    └── src/main/
        ├── AndroidManifest.xml           # Oprávnění (vč. VIBRATE, WAKE_LOCK), Foreground Service, FileProvider
        ├── java/com/tomas/songapp/
        │   ├── MainActivity.kt           # Edge-to-edge WebView s pravým spánkem, haptika, share, bridge
        │   ├── MusicForegroundService.kt # Nativní Media3 ExoPlayer, DSP offload, Reverb, Shuffle Bag, statistiky
        │   └── LocalAppServer.kt         # Lokální HTTP server, REST API (/api/stats), yt-dlp/ffmpeg, updater
        ├── assets/web/
        │   ├── index.html                # Pulse UI (statistiky, filtry, sdílení lyrics, schránka, nastavení)
        │   ├── style.css                 # Color-Dynamic-Dark, AMOLED Pure Black, edge-to-edge, responzivita
        │   ├── script.js                 # Nativní bridge, statistiky, gesta, haptika, lyrics share & sync
        │   └── icon.svg                  # Pulse vektorová ikona
        └── res/                          # Pulse launcher & notifikační ikony, téma a FileProvider cesty
```
