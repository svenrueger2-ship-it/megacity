# PROJECT MEGACITY

3D-Aufbau- und Wirtschaftssimulation (Stadt, später Freizeitpark, Zoo, Verkehr, Tourismus) – Three.js + TypeScript.
Eine einzige HTML-Datei läuft im Browser und in der Android-App; neue Versionen kommen als **Live-Update** ohne Neuinstallation.

## Starten
- Browser: `npm install && node build.mjs` → `dist/index.html` öffnen (läuft offline).
- Android: `MEGACITY-Android.apk` installieren.
- Windows: `MEGACITY-Setup.exe` (Installer) oder `MEGACITY-Portable.exe` – startet mit Launcher.

## Entwicklung
```bash
npm install
npx tsc --noEmit -p .          # Typprüfung
node build.mjs                 # dist/index.html + manifest.json (Live-Update)
npx esbuild tests/sim.test.ts --bundle --platform=node --format=esm --outfile=.test/sim.mjs && node .test/sim.mjs   # Headless-Simulation (2 Spieljahre)
node tests/shot.mjs            # Screenshots (Playwright)
```

## Live-Updates (wie FUSSBALL MANAGER 2027)
1. Patchnotes oben in `src/data/patchnotes.ts` mit neuer Version eintragen.
2. Auf `main` pushen → Workflow **Live-Update** lädt `index.html` + `manifest.json` ins Release `live`.
3. Die App prüft beim Start (Pflicht-Update) und alle 10 Min., lädt, prüft SHA-256, speichert automatisch und lädt neu.
4. Nur wenn sich `android/` ändert: `SHELL_API` in `MainActivity.java` erhöhen → Workflow **Android APK** baut die neue APK; alte Apps bieten den Download an.

Windows-App (Launcher + Spiel, Electron) liegt in `desktop/`; Workflow **Windows App** baut Installer + portable .exe. Bei Änderungen am Programm selbst `SHELL_API` in `desktop/main.cjs` **und** `MainActivity.java` erhöhen.

Secrets für signierte APKs: `MEGACITY_KEYSTORE_B64` (base64 von megacity.jks) und `MEGACITY_KEYSTORE_PASSWORD`.
Lokal ohne Gradle: `tools/build-apk.sh` (aapt2, javac, dx, apksigner).

## Architektur (`src/`)
| Ordner | Inhalt |
|---|---|
| `core/` | Seed-Zufall, Perlin-Noise |
| `world/` | Terrain: Generierung (5 Kartentypen, Klima, Flüsse, Seen, Küste), Terraforming, Bäume |
| `city/` | Stadtzustand & Aktionen, Simulation (Nachfrage, Wachstum, Strom/Wasser, Zufriedenheit mit Gründen, Wirtschaft, Kredite, Meilensteine), Verkehr (A*, Stau, Berufsverkehr) |
| `render/` | Szene/Tag-Nacht/Himmel, Terrain-Chunks, Wasser-Shader, Straßen-Atlas, prozedurale Modelle mit 2 LOD-Stufen + Instancing, Overlays/Heatmaps |
| `game/` | Spiel-Loop, Werkzeuge, Kamera |
| `ui/` | HUD, Panels, Eingabe (Maus/Touch/Tastatur), Icons |
| `storage/` | IndexedDB-Spielstände (3 Slots + Autosave) |

Simulation und Rendering sind getrennt: `city/` und `world/` laufen ohne Grafik (Tests in Node).
