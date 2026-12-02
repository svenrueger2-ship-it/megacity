# PROJECT MEGACITY – Patch 0.1.0 „Die Welt erwacht“
*02.12.2026 · Phase 1 + Kern von Phase 2*

## Neu
### Welt & Landschaft
- Prozedurale 3D-Welt (2 × 2 km) mit Bergen, Flüssen, Seen, Küsten, Stränden, Wäldern und Klimazonen
- 5 Kartentypen: Flusstal, Küste, Alpenvorland, Seenplatte, Ebene – jede Karte per Seed reproduzierbar
- Landschaftsbau: Anheben, Absenken, Glätten, Ebnen, Gewässer graben (Seen & Kanäle)
- Bäume pflanzen und roden, Büsche und Felsen als Landschaftsdetails

### Stadtbau
- Straßen: Straße, Allee, Schnellstraße, Fußweg – verbinden sich automatisch, Kreuzungen mit Zebrastreifen, Brücken über Wasser, Straßenlaternen
- Zonen: Wohnen, Gewerbe, Industrie, Büro, Landwirtschaft – Gebäude wachsen nach Nachfrage in 3 Stufen
- Versorgung: Windrad, Solarpark, Gaskraftwerk, Wasserpumpe, Wasserturm
- Dienste: Polizei, Feuerwehr, Klinik, Grundschule; Parks, Stadtpark mit Teich, Sportplatz
- 7 frei platzierbare Deko-Objekte (Baum, Bank, Laterne, Blumenbeet, Brunnen, Statue, Hecke)
- Abriss-Werkzeug (50 % Rückerstattung)

### Simulation
- Einwohner, Arbeitsplätze, Arbeitslosigkeit, Altersgruppen
- RGIB-Nachfrage abhängig von Jobs, Bevölkerung, Bildung und Steuern
- Zufriedenheit pro Gebäude mit „Warum?“-Analyse aller Einflüsse
- Ohne Strom/Wasser oder bei langer Unzufriedenheit werden Gebäude verlassen
- Verkehr: Autos und Lkw fahren echt, Berufsverkehr morgens/abends, Staus bei schlechter Planung
- Wirtschaft: Steuern je Zone, Dienste-Budget, Unterhalt, 3 Kredit-Stufen, Meilensteine mit Bonus und Freischaltungen
- Jahreszeiten mit Folgen: Heizstrom im Winter, Wasserbedarf im Sommer, Ernte im Herbst, Solar im Winter schwächer

### Grafik
- Heller, detailreicher Stil: Zäune, Markisen, Gauben, Balkone, Solardächer, Silos mit Leitern, Hochhäuser mit Rücksprüngen
- 2 LOD-Stufen + Instancing für flüssige Performance auf dem Handy
- Tag-Nacht-Wechsel mit Sternenhimmel, beleuchteten Fenstern und Laternen
- Wasser-Shader mit Wellen, Tiefenfarbe und Uferschaum
- 4 Grafikstufen (niedrig bis ultra)

### Bedienung
- Kamera: Vogel-, Stadt- und Straßenperspektive, Fotomodus mit Tageszeit-Regler und Bild speichern
- Touch: 1 Finger bauen/schieben, 2 Finger zoomen/drehen, 3 Finger neigen
- Tastatur: WASD, Q/E, R/F, Leertaste, 1–3, B, Esc
- 10 Info-Ansichten (Heatmaps): Grundstückswert, Zufriedenheit, Strom & Wasser, Verkehr, Verschmutzung, Polizei, Feuerwehr, Gesundheit, Bildung, Parks

### Technik
- 3 Speicherplätze + Autosave (alle 3 Min. und beim Verlassen der App)
- Android-App mit Live-Updates: Prüfung beim Start und alle 10 Min., SHA-256-geprüft, Spielstand bleibt erhalten
- Fan-Wünsche-Liste mit Roadmap im Hauptmenü

## Bekannte Grenzen
- Freizeitpark, Zoo, ÖPNV, Wetter und Katastrophen folgen in Phase 4–6
- Noch keine Rückgängig-Funktion (geplant für 0.2)
- Gebäude belegen derzeit je 1 Feld (größere Grundstücke folgen)
