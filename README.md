# Paulali

(Projektname intern: Mockster.) Musik-Zeitleisten-Partyspiel für 1 bis 10 Teams. Ohne Karten: Die App zieht die Songs, spielt sie ab und führt die Zeitleisten.

**Spielen:** https://jonaschramm.github.io/mockster-app/
Auf dem Handy über „Teilen → Zum Home-Bildschirm“ als App installieren.

## So geht's

1. Teams anlegen (1 bis 10), Ziel wählen (5, 7, 10 oder 15 Karten), Musik und Ton wählen.
2. Jedes Team startet mit einer offenen Karte.
3. Das Team am Zug tippt auf den Abspielknopf, hört den Song und wählt die Lücke in seiner Zeitleiste: vor, zwischen oder nach den Jahren.
4. Andere Teams können für 1 Joker Einspruch einlegen und eine andere Lücke wählen.
5. Aufdecken: Richtig gesetzt, die Karte bleibt. Falsch, aber Einspruch richtig, das einsprechende Team bekommt sie. Sonst ist sie weg.
6. Titel und Interpret richtig genannt: +1 Joker (Start 2, höchstens 5). 1 Joker = Song überspringen.
7. Gleiches Jahr zählt auf beiden Seiten als richtig.
8. Erreicht ein Team das Ziel, wird die Runde zu Ende gespielt. Es gewinnt, wer die meisten Karten hat, bei Gleichstand mehr Joker.

Solo: kein Einspruch, nach 3 Fehlern ist Schluss.

Ein Gerät reicht: Es liegt in der Mitte oder wird weitergegeben. Der Spielstand wird gespeichert und lässt sich nach dem Neuladen fortsetzen.

## Spielmodi, Genres, Profile

- **Spielmodi:** Klassisch; Profi (Karte zählt nur mit Titel und Interpret); Gemeinsam (alle an einer Reihe, 3 Leben); Blitz (30 Sekunden pro Karte, die Uhr läuft um die Scheibe).
- **Genres:** In der Einrichtung frei wählbar (Pop, Rock, Hip-Hop, Dance, R&B, Indie, Schlager, NDW, Disco, Metal, Country, Latin, Film, Weihnachten). Ohne Auswahl alle außer Weihnachten. Genres je Song in `data/genres.json`, Weihnachtslieder in `data/xmas.json` (`scripts/build-xmas.mjs`).
- **Raten:** Alle dürfen raten; wer Titel und Interpret zuerst nennt, tippt in seiner Reihe auf „Erraten“ und bekommt 1 Joker.
- **Profile:** Name und Foto, auf dem Gerät gespeichert, löschbar. Das Foto steht in der Kopfzeile der Reihe und leuchtet beim Team am Zug.
- **Sitzordnung:** Im Tischmodus jede Reihe an ihrer Kopfzeile an eine andere Kante ziehen, auch übers Eck.
- **Korrigieren:** Im Menü (Spiel) und auf dem Ergebnisbildschirm: Joker und Leben mit Plus und Minus, Karten entfernen oder einem anderen Team geben, eine verlorene Karte doch vergeben, letzten Schritt zurücknehmen (bis zu 30 Schritte).
- **Animationen:** Austeilen, Ablegen, Umdrehen mit hochzählender Jahreszahl, Ring bei richtig, Schütteln bei falsch, Joker +1. Bei „Bewegung reduzieren“ aus.

## Ton

| Modus | Was läuft | Voraussetzung |
|---|---|---|
| Vorschau | 30 Sekunden pro Song (iTunes) | nichts, läuft überall |
| Spotify, dieser Browser | ganzer Song im Browser | Spotify Premium, Desktop-Browser |
| Spotify, anderes Gerät | ganzer Song auf Handy-App oder Box (Spotify Connect) | Spotify Premium, Spotify dort geöffnet |

Spotify-Login per PKCE (kein Secret im Code), App „Music Guess“ im Spotify-Dashboard, Personal-Tier: höchstens 5 freigeschaltete Konten zusätzlich zum Besitzer. Weitere Konten unter *User Management* eintragen.

## iPad-App und Tischmodus

Im **Tischmodus** liegt das iPad flach in der Mitte. Jedes Team hat seine Kartenreihe an seiner Kante, zu ihm ausgerichtet: 2 Teams gegenüber, 3 als Dreieck, 4 an allen Kanten, ab 5 reihum an den Kanten (Team 1 unten, dann im Uhrzeigersinn; der Sitzplan steht in der Einrichtung).

In der Mitte liegt der aktuelle Song als verdeckte Karte, ohne Jahr und Titel. Das Team am Zug hört, nimmt die Karte mit dem Finger und zieht sie in seine Reihe; die Lücke öffnet sich unter dem Finger, Loslassen legt fest. Andere Teams tippen in ihrer Reihe auf „Einspruch“ und dann auf eine Lücke. Ein Tipp auf die verdeckte Karte startet oder pausiert den Song. Die Hinweise in der Mitte sind zu jeder belegten Seite ausgerichtet. Das Auge deckt auf, das Cover startet den nächsten Zug. Bei langen Reihen bleiben die Jahre als schmale senkrechte Streifen sichtbar.

`ios/` enthält eine kleine iPad-App (SwiftUI + WKWebView), die die Website im Vollbild zeigt: nur quer, Bildschirm bleibt an, Ton auch im Stumm-Modus, Tischmodus standardmäßig an.

```sh
cd ios && ./install.sh   # iPad per Kabel verbinden; baut, installiert und startet
# Tontest: App startet ein Spiel, spielt 6 s und meldet Spielzeit und Status
xcrun devicectl device process launch --console --device <iPad> de.jonaschramm.mockster -selftest
```

Mit dem kostenlosen Personal Team läuft die App 7 Tage, dann `./install.sh` erneut ausführen. Beim ersten Mal auf dem iPad dem Entwickler vertrauen: Einstellungen > Allgemein > VPN und Geräteverwaltung. Inhalte kommen von der Website, Updates brauchen also keine Neuinstallation.

## Songliste

`data/songs.json`: 402 geprüfte Songs (143 deutsch, 259 international, 1950er bis 2020er) mit Originaljahr, Spotify-ID, iTunes-ID und Cover. Alle sind auf Spotify (Markt DE) und als iTunes-Vorschau abspielbar.

Entstehung:
1. Kandidaten (`data/candidates.json`): international von Codex, deutschsprachig von Gemini.
2. `scripts/verify-songs.mjs` gleicht jedes Jahr mit Spotify und iTunes ab. Das Jahr wird nie automatisch geändert: Katalogdaten sind oft Remaster-, Compilation- oder Labeldaten, auch wenn beide Kataloge übereinstimmen. Weicht ein Katalog ab, kommt der Song auf die Prüfliste `.cache/verify/review.json`.
3. Prüfliste von Hand entscheiden (mit einer Blindschätzung von Gemini als Gegenprobe), Ergebnis in `data/overrides.json`: `confirm`, `year`, `drop`, `spotify` (andere Version) oder `it`.
4. `scripts/check-playable.mjs` prüft, dass alle Songs abspielbar sind.

```sh
node scripts/spotify-auth.mjs        # einmal: Login für die Prüfskripte
node scripts/verify-songs.mjs spotify
node scripts/verify-songs.mjs itunes
node scripts/verify-songs.mjs merge  # schreibt songs.json und die Prüfliste
node scripts/find-spotify.mjs "<Suche>"                       # Versionen ansehen
node scripts/pick-spotify.mjs "<Interpret>" "<Titel>" "<Suche>" "<Trackname>"
node scripts/confirm-review.mjs "<Begründung>"                # Prüfliste nach Sichtung bestätigen
node scripts/check-playable.mjs
```

### Ergänzungen (data/mix.json)

Zusätzlich zu den Klassikern: Lieblingssongs aus Spotify und bekannte Titel von Künstlern, die dort oft vorkommen. Rohdaten bleiben lokal in `.cache/` (nicht im Repo).

1. `node scripts/fetch-favorites.mjs` liest gespeicherte Songs und Top-Titel (Spotify-Login mit `scripts/spotify-auth.mjs`).
2. `node scripts/build-favorites.mjs collect`, dann `mb` (MusicBrainz), `itunes` (Vorschau) und `decide`.
3. `node scripts/gemini-years.mjs` prüft offene Jahre blind mit Gemini (nur Künstler und Titel).
4. `node scripts/build-mix.mjs` schreibt `data/mix.json`. Ein Jahr wird nur übernommen, wenn Spotify-Datum und Gemini übereinstimmen und MusicBrainz nicht widerspricht, oder bei Songs ab 2018 ohne Sampler, wenn keine Quelle widerspricht.

Songs ohne bestätigte iTunes-Vorschau laufen nur mit Spotify; im Vorschau-Modus fallen sie aus dem Stapel.

## Entwicklung

```sh
npm install
npm run dev          # http://127.0.0.1:5173/
npm test             # Unit-Tests der Spiellogik
npm run test:e2e     # ganze Partien im Browser (Playwright, Handy und Desktop)
npm run simulate -- --games 3000 --players 4 --target 10
npm run build
```

Testmodus ohne Ton: `http://127.0.0.1:5173/?test&seed=1&teams=Rot,Blau`

Aufbau:

```
src/game/    Spiellogik ohne Oberfläche (engine.js, deck.js, rng.js)
src/audio/   Tonquellen (Vorschau, Spotify SDK, Spotify Connect)
src/ui/      Bildschirme als Render-Funktionen
src/main.js  Ablauf und Ereignisse
scripts/     Simulation, Songprüfung, Spotify-Login
tests/       Unit- und E2E-Tests
```

## Simulation

Bots mit unterschiedlichem Musikwissen spielen tausende Partien mit der echten Spiellogik. Dabei werden Invarianten geprüft: Zeitleisten bleiben sortiert, keine Karte geht verloren oder ist doppelt.

| Ergebnis (4 Teams, Ziel 10) | sofortiger Sieg | Runde zu Ende spielen |
|---|---|---|
| Siege Sitz 1 / 2 / 3 / 4 | 32 / 26 / 23 / 19 % | 26 / 25 / 25 / 24 % |

Darum ist „Runde zu Ende spielen“ Standard. Spieldauer laut Simulation (55 s pro Zug):

| Teams | Ziel 5 | Ziel 7 | Ziel 10 |
|---|---|---|---|
| 2 | 7 min | 11 min | 18 min |
| 4 | 11 min | 18 min | 33 min |
| 6 | 17 min | 28 min | 44 min |

## Git

- `origin` = `jonaschramm/Mockster` (privat, ganze Historie). Arbeit in `feat/...`- und `fix/...`-Branches, Zusammenführen nach `main` per Merge-Commit (`--no-ff`).
- `public` = `jonaschramm/mockster-app` (öffentlich, nur Dateistand). `scripts/publish.sh` überträgt den Stand von `main` als neuen Commit ohne die private Historie. Jeder Push dorthin testet und veröffentlicht über GitHub Actions auf GitHub Pages.
- Die private Historie enthält ein altes Spotify-Client-Secret und darf darum nicht öffentlich werden.
