// Patch notes (newest first). PATCHNOTES[0].version is the content version used by the live updater.

export interface Patch { version: string; date: string; title: string; items: string[] }

export const PATCHNOTES: Patch[] = [
  {
    version: '0.3.0', date: '03.12.2026', title: 'Wachsende Metropole',
    items: [
      'Neues Hauptmenü: im Hintergrund lebt eine komplette Vorzeige-Stadt mit Verkehr, Bürgern, Tag-Nacht-Wechsel und Feuerwerk, dazu animiertes Logo, Live-Anzeige und Feature-Kacheln',
      'Alle Läden, Fabriken, Büros und Freizeitbetriebe haben generierte Firmennamen (z. B. „Brauerei Hartmann“, „Nordlicht Software AG“, „Café Seeblick“) – Bürger arbeiten dort mit passenden Berufen',
      'Animationen: Gebäude wachsen aus einem Baugerüst mit Kran und Funken, Abriss-Staubwolken, Rauch und Dampf aus Schornsteinen und Kühltürmen, Springbrunnen, Vogelschwärme, Flugwarnlichter auf Hochhäusern, Neon-Blinklichter, Feuerwerk bei Meilensteinen',
      'Kamera-Anflug beim Spielstart, einfahrende Bedienleisten, animierte Zähler für Geld und Einwohner',
      'Neue Zone „Freizeit“ (Hotels, Restaurants, Kinos, Entertainment) – lockt Touristen an',
      'Neue Straßen: Tunnel durch Berge, Radwege und Fußgängerzonen; Kreisverkehre per Tipp auf eine Kreuzung',
      'Grundstücke: Im Karrieremodus startest du mit einem kleinen Gebiet und kaufst angrenzende Grundstücke dazu',
      'Neue Versorgung: Kohlekraftwerk, Wasserwerk, Kläranlage, Mülldeponie, Recyclinghof, Müllverbrennung (liefert Strom)',
      'Neue Dienste: Krankenhaus, Gymnasium, Universität, Freibad – mit eigenen 3D-Modellen',
      'Bürger haben Bildung, Einkommensschicht und Bedürfnisse (Wohnen, Arbeit, Sicherheit, Gesundheit, Bildung, Freizeit, Einkaufen, Umwelt)',
      'Wirtschaft: Inflation, Preis- und Lohnindex, Grundstückspreise, Immobilienmarkt, Aufschwung und Krise, Tourismus-Einnahmen',
      'Verordnungen: Energiesparen, Wassersparen, Recyclingpflicht, Höhenbegrenzung, Grüne Industrie, Tourismuswerbung, Mittelstand, Gesundheitsvorsorge',
      'Rückgängig-Knopf und Strg+Z (letzte 12 Aktionen)',
      'Kleine Städte unter 400 Einwohnern brauchen noch keine Kläranlage und Müllabfuhr',
      'Entf bleibt die Taste zum Entfernen von Objekten unter der Maus',
    ],
  },
  {
    version: '0.2.0', date: '02.12.2026', title: 'Die Stadt lebt',
    items: [
      'Bürger mit eigenem Leben: Name, Alter, Beruf, Wohnung, Arbeitsplatz und Tagesablauf – sie fahren oder gehen zur Arbeit, in die Schule, zum Einkaufen, in den Park und abends nach Hause',
      'Bürger antippen: Steckbrief mit Tagebuch, „Kamera folgt“ und „Zuhause“',
      'Fußgänger auf den Gehwegen, Berufsverkehr morgens und abends',
      '7 Automodelle (Limousine, Kleinwagen, SUV, Kombi, Transporter, Pickup, Taxi) + Lieferwagen',
      'Autos parken am Ziel am Straßenrand, statt plötzlich zu verschwinden; keine Dauerstaus mehr an Kreuzungen',
      '92 Gebäudemodelle: 24 Wohnen, 24 Gewerbe, 23 Industrie, 21 Büro – u. a. Fachwerkhaus, Villa, Bungalow, Altbau mit Turm, Rundturm, Café, Tankstelle, Kino, Hotel, Brauerei, Autofabrik, Containerhafen, Rechenzentrum',
      'Musik: eigene, live erzeugte Musik mit Tag- und Nacht-Stimmung + Soundeffekte beim Bauen und Abreißen (Lautstärke im Menü)',
      'Entf-Taste: Objekt unter der Maus entfernen (wird rot markiert)',
      'Längerer Tag-Nacht-Zyklus (4 Minuten bei 1×)',
    ],
  },
  {
    version: '0.1.2', date: '02.12.2026', title: 'Sichere Live-Updates',
    items: [
      'Automatischer Rollback: startet eine neue Version nicht richtig, kehrt die App von selbst zur letzten funktionierenden Version zurück und überspringt die fehlerhafte',
      'Update-Ankündigung im Spiel mit 15-Sekunden-Countdown und „Jetzt aktualisieren“ – das Spiel wird vorher automatisch gespeichert',
      'Neues Fenster „Was ist neu?“ nach jedem Update',
      'Downloads werden bei Verbindungsfehlern automatisch wiederholt',
      'Die vorherige Version bleibt als Sicherung auf dem Gerät',
      'Veröffentlichung geprüft: Typprüfung, Simulationstest und Versionsprüfung laufen vor jedem Live-Update',
    ],
  },
  {
    version: '0.1.1', date: '02.12.2026', title: 'PC-Version mit Launcher',
    items: [
      'Neu: Windows-Version (Installer und portable .exe) mit eigenem Launcher',
      'Launcher: großer Spielen-Button, Update-Anzeige mit Fortschritt, Patchnotes, Fan-Wünsche, Tastenbelegung, Vollbild-Option',
      'Live-Updates auch auf dem PC: Spiel und Launcher aktualisieren sich beim Start und alle 10 Minuten automatisch (SHA-256-geprüft)',
      'Im Spiel: „Zum Launcher“ im Menü (speichert automatisch), F11 für Vollbild, Screenshots landen in Bilder/MEGACITY',
      '„Nach Updates suchen“ im Menü funktioniert jetzt in der Android- und der Windows-App',
    ],
  },
  {
    version: '0.1.0', date: '02.12.2026', title: 'Phase 1 – Die Welt erwacht',
    items: [
      'Prozedurale 3D-Welt (2 × 2 km) mit Bergen, Flüssen, Seen, Küsten, Stränden, Wäldern und Klimazonen – 5 Kartentypen, jede Karte per Seed reproduzierbar',
      'Landschaftsbau: Anheben, Absenken, Glätten, Ebnen, Gewässer graben (Seen & Kanäle), Bäume pflanzen und roden',
      'Straßenbau: Straße, Allee, Schnellstraße, Fußweg – verbinden sich automatisch, Kreuzungen mit Zebrastreifen, Brücken über Wasser, Laternen',
      'Zonen: Wohnen, Gewerbe, Industrie, Büro, Landwirtschaft – Gebäude wachsen nach Nachfrage in 3 Stufen',
      'Versorgung: Windrad, Solarpark, Gaskraftwerk, Wasserpumpe, Wasserturm – ohne Strom und Wasser ziehen Bewohner aus',
      'Dienste: Polizei, Feuerwehr, Klinik, Schule; Parks, Stadtpark, Sportplatz',
      'Verkehr: Autos und Lkw fahren wirklich – mit Berufsverkehr morgens und abends und echten Staus',
      'Wirtschaft: Steuern je Zone, Budget, Unterhalt, Kredite, Meilensteine (Karriere) oder unbegrenzt Geld (Sandbox)',
      'Tag-Nacht-Wechsel mit beleuchteten Fenstern und Straßenlaternen, Jahreszeiten mit Schnee, Herbstlaub und Ernte',
      'Fan-Wünsche umgesetzt: Fotomodus, Info-Ansichten (Heatmaps), „Warum?“-Analyse jedes Gebäudes, frei platzierbare Deko, organische Felder statt Kastenfarmen',
      'Speichern: 3 Slots + Autosave, Android-App mit automatischen Live-Updates',
    ],
  },
];

export const GAME_VERSION = PATCHNOTES[0].version;

/** What fans of Cities: Skylines, Planet Coaster & Co. keep asking for – and where it lands in MEGACITY */
export const FAN_WISHES: { wish: string; status: 'drin' | 'geplant'; phase?: string }[] = [
  { wish: 'Jahreszeiten, die das Spiel verändern (Heizstrom im Winter, Ernte im Herbst)', status: 'drin' },
  { wish: 'Berufsverkehr und Tagesablauf der Einwohner', status: 'drin' },
  { wish: 'Fotomodus mit Tageszeit-Regler', status: 'drin' },
  { wish: 'Zufällige Karten per Seed', status: 'drin' },
  { wish: 'Organische Felder statt eckiger Farm-Gebäude', status: 'drin' },
  { wish: 'Transparente Wirtschaft – jedes Gebäude zeigt, warum es (un)zufrieden ist', status: 'drin' },
  { wish: 'Heatmaps / Info-Ansichten', status: 'drin' },
  { wish: 'Frei platzierbare Deko-Objekte', status: 'drin' },
  { wish: 'Flüssige Performance auch bei großen Städten (Instancing, Chunks)', status: 'drin' },
  { wish: 'Öffentlicher Nahverkehr: Bus, Tram, U-Bahn, Zug', status: 'geplant', phase: 'Phase 6' },
  { wish: 'Verkehrsmanagement: Spurpfeile, Vorfahrt, Ampeln', status: 'geplant', phase: 'Phase 6' },
  { wish: 'Parkplätze und Parkhäuser', status: 'geplant', phase: 'Phase 6' },
  { wish: 'Wetter mit Folgen (Regen, Schnee räumen, Sturm)', status: 'geplant', phase: 'Phase 6' },
  { wish: 'Achterbahn-Mitfahrkamera (POV)', status: 'geplant', phase: 'Phase 4' },
  { wish: 'Beliebtheits-Ranking der Attraktionen', status: 'geplant', phase: 'Phase 4' },
  { wish: 'Automatische Achterbahn-Stützen', status: 'geplant', phase: 'Phase 4' },
  { wish: 'Wasserparks und Freibäder', status: 'geplant', phase: 'Phase 5' },
  { wish: 'Hotels mit Sternen, Zimmern und Gästen', status: 'geplant', phase: 'Phase 5' },
  { wish: 'Läden mit eigenem Sortiment und Preisen', status: 'geplant', phase: 'Phase 4' },
  { wish: 'Kinokamera / Kamerafahrten', status: 'geplant', phase: 'Phase 7' },
  { wish: 'Rückgängig-Funktion beim Bauen', status: 'geplant', phase: 'Phase 2' },
  { wish: 'Naturkatastrophen mit Reaktionsmöglichkeiten', status: 'geplant', phase: 'Phase 6' },
];
