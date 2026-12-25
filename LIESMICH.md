# Essensplan einrichten

Einmalig etwa eine halbe Stunde am PC. Die Menünamen bei GitHub und Firebase können leicht abweichen.

## 1. Firebase anlegen (gemeinsamer Speicher)

1. Auf https://console.firebase.google.com mit einem Google-Konto anmelden und ein Projekt erstellen. Google Analytics wird nicht gebraucht, der kostenlose Spark-Tarif reicht.
2. **Authentication** öffnen, starten und unter „Anmeldemethode“ **E-Mail/Passwort** aktivieren.
3. Unter „Nutzer“ zwei Nutzer hinzufügen, je einen pro Person. Vergebt eigene, gute Passwörter. Danach steht neben jedem Nutzer eine **UID**, die braucht ihr gleich.
4. **Firestore Database** öffnen und eine Datenbank im **Produktionsmodus** erstellen, Standort zum Beispiel `europe-west3` (Frankfurt).
5. Dort den Reiter **Regeln** öffnen, alles durch den Inhalt von `firestore.rules` ersetzen, `UID_KONTO_1` und `UID_KONTO_2` durch eure beiden UIDs ersetzen und veröffentlichen.
6. In den **Projekteinstellungen** unter „Meine Apps“ eine **Web-App** hinzufügen (ohne Hosting). Firebase zeigt dann einen Block `firebaseConfig`.
7. Die Datei `config.js` mit einem Texteditor öffnen und die Werte zwischen den Anführungszeichen eintragen.

Die Werte in `config.js` sind keine Passwörter. Eure Daten schützen der Login und die Regeln aus Schritt 5.

## 2. Auf GitHub Pages stellen

1. Auf https://github.com ein neues Repository anlegen, zum Beispiel `essensplan`, Sichtbarkeit **Public** (im kostenlosen Tarif für Pages nötig).
2. „uploading an existing file“ anklicken und den **Inhalt** dieses Ordners hineinziehen, also alle Dateien und Unterordner. `index.html` muss ganz oben liegen. Mit „Commit changes“ bestätigen.
3. Unter **Settings > Pages** als Quelle „Deploy from a branch“, Branch `main` und Ordner `/ (root)` wählen und speichern.
4. Nach ein paar Minuten läuft die App unter `https://DEIN-NAME.github.io/essensplan/`.

**Die Datei `startdaten.json` nicht hochladen.** Sie enthält Körperdaten, euer Frühstück und die Ausschlussliste, und das Repository ist öffentlich.

## 3. Erster Start

1. Link öffnen und anmelden.
2. Auf „Startdatei laden“ tippen und `startdaten.json` auswählen. Das ist nur einmal auf einem Gerät nötig.
3. iPhone: Link in Safari öffnen, Teilen-Symbol, „Zum Home-Bildschirm“. Windows: in Edge oder Chrome über das Installieren-Symbol in der Adresszeile, oder einfach als Lesezeichen.

## Rezepte ergänzen

- In der App: Rezepte > Rezept anlegen.
- Mit Claude: Foto, Link oder Text eurer Lieblingsgerichte in den Chat laden. Ihr bekommt eine Datei zurück und ladet sie über Rezepte > Rezepte importieren.

## Neue Version einspielen

Die neuen Dateien bei GitHub über „Add file > Upload files“ hochladen, aber **`config.js` nicht überschreiben**. Eure Daten liegen in Firebase und bleiben erhalten.

## Wenn etwas nicht klappt

- „Dieses Konto hat keinen Zugriff“: Die UID in den Firestore-Regeln stimmt nicht.
- „Noch keine gemeinsame Speicherung“: `config.js` ist noch leer oder die Seite zeigt eine alte Version. Seite neu laden.
- Seite nicht gefunden (404): `index.html` liegt in einem Unterordner oder Pages braucht noch ein paar Minuten.

Enthaltene Fremdsoftware: Firebase JavaScript SDK (Apache-Lizenz 2.0), Schrift Bricolage Grotesque (SIL Open Font License, siehe `fonts/LICENSE.txt`).
