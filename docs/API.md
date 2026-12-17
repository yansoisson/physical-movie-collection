# Private Film-API

Öffne [Einstellungen](https://physical-movies.web.app/settings) und erstelle unter **Private API** einen Schlüssel pro Programm. Kopiere ihn direkt in den Passwortspeicher oder die Secret-Verwaltung des Programms. Der Server speichert nur den SHA-256-Hash. Über das Papierkorbsymbol lässt sich der Schlüssel einzeln sperren.

Der Schlüssel erlaubt auch Löschungen und den Abruf von E-Mail-Adressen der Anfragenden. Verwende ihn nur auf vertrauenswürdigen Geräten. Gib ihn weder in URLs noch in öffentlichen Apps weiter. Für die Beispiele enthält die Umgebungsvariable `MOVIES_API_KEY` den Schlüssel.

## Ausleihwünsche lesen

```bash
base=https://physical-movies.web.app/api/v1
curl --fail-with-body --silent --show-error \
  -H "Authorization: Bearer $MOVIES_API_KEY" "$base/requests"
```

Eine Antwort mit einem fiktiven Beispiel sieht so aus.

```json
[
  {
    "guestId": "testperson",
    "email": "gast@example.org",
    "movieId": "film123",
    "title": "Example",
    "titleDe": "Beispiel",
    "year": 2024,
    "requestedAt": "2026-12-17T09:00:00.000Z"
  }
]
```

Du bekommst eine Zeile pro aktivem Wunsch und Gast, auch bei mehreren Anfragen für denselben Film. Die ältesten stehen zuerst. Die Liste ist leer, wenn keine Wünsche vorliegen. Zurückgezogene Wünsche und gesperrte Gäste verschwinden. Wünsche zu gelöschten Filmen werden ausgeblendet und sind bei einer Wiederherstellung derselben Film-ID wieder sichtbar. Watchlists bleiben privat. Nur der jeweilige Gast kann seinen Wunsch eintragen oder zurückziehen.

## Sammlung bearbeiten

Alle Pfade beziehen sich auf die oben gesetzte Basis-URL. Sende den Schlüssel bei jedem Aufruf als `Authorization: Bearer …`. Sende Daten als JSON mit `Content-Type: application/json`. Zeitpunkte haben einen UTC-Offset oder ein abschließendes `Z`. Kalendertage verwenden `JJJJ-MM-TT`.

| Methode          | Pfad                                              | Wirkung                                                                                                                                                                    |
| ---------------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET              | `/requests`                                       | Alle aktiven Ausleihwünsche samt Kontakt und Film                                                                                                                          |
| GET              | `/movies`, `/watches`, `/wishlist`                | Alle Einträge als Array, einschließlich Papierkorb bei der Wunschliste                                                                                                     |
| GET              | `/movies/{id}`, `/watches/{id}`, `/wishlist/{id}` | Einzelner Datensatz                                                                                                                                                        |
| POST             | `/movies`                                         | Film erstellen. Nur `title` ist erforderlich                                                                                                                               |
| PATCH            | `/movies/{id}`                                    | Metadaten, `personalNote`, `addedAt` oder vollständiges Array `copies` ändern                                                                                              |
| DELETE           | `/movies/{id}`                                    | Film mit allen zugehörigen Sichtungen löschen                                                                                                                              |
| POST             | `/watches`                                        | Sichtung zu `movieId` anlegen. Ohne `watchedAt` gilt jetzt                                                                                                                 |
| PATCH, DELETE    | `/watches/{id}`                                   | Sichtung korrigieren, einem anderen Film zuordnen oder löschen                                                                                                             |
| POST             | `/wishlist`                                       | Kaufwunsch anlegen. Nur `title` ist erforderlich                                                                                                                           |
| PATCH, DELETE    | `/wishlist/{id}`                                  | Bearbeiten oder dauerhaft löschen. Für den Papierkorb `deletedAt` per PATCH setzen, zum Zurückholen auf `null` setzen                                                      |
| POST             | `/wishlist/{id}/buy`                              | Mit `{"format":"4k"}` in die Sammlung übernehmen                                                                                                                           |
| GET, PUT, DELETE | `/settings`                                       | Orte und Sortierung lesen, vollständig ersetzen oder zurücksetzen                                                                                                          |
| POST             | `/import`                                         | Arrays `movies`, `watches`, `wishlist` aus einem Export nach ID zusammenführen, optional `settings`. Exporthülle mit `schema`, `appVersion`, `exportedAt` vorher entfernen |
| POST             | `/purge`                                          | Mit `{"ids":["…"]}` höchstens 400 seit mindestens 30 Tagen gelöschte Kaufwünsche endgültig entfernen                                                                       |

Die vollständigen [Felder](DATA_MODEL.md) und die [Validierung](../functions/collection.mjs) beschreiben die erlaubten Daten. Beim Erstellen vergibt der Server die Dokument-ID. POST und PATCH liefern das gespeicherte Objekt zurück. Bei PATCH bleiben ausgelassene Felder erhalten. Arrays werden als Ganzes ersetzt. Die Felder `watchCount`, `lastWatchedAt` und `updatedAt` pflegt der Server. Sichere ein verändertes Exemplar immer zusammen mit allen übrigen Exemplaren und deren IDs.

### Film, Sichtung und Kommentar

Dieses Python-Beispiel legt echte Einträge an. Es benötigt nur die Standardbibliothek.

```python
import json
import os
import urllib.request

def call(method, path, body=None):
    request = urllib.request.Request(
        "https://physical-movies.web.app/api/v1/" + path,
        data=None if body is None else json.dumps(body).encode(),
        headers={
            "Authorization": "Bearer " + os.environ["MOVIES_API_KEY"],
            "Content-Type": "application/json",
        },
        method=method,
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        return json.load(response)

movie = call("POST", "movies", {
    "title": "Beispiel", "year": 2024, "runtime": 108,
    "copies": [{"format": "combo", "edition": "Steelbook", "purchasedAt": "2026-12-10"}],
})
watch = call("POST", "watches", {
    "movieId": movie["id"], "watchedAt": "2026-12-12T20:00:00+01:00",
    "rating": 4, "note": "Sehr schöne Kameraarbeit.",
})
call("PATCH", "watches/" + watch["id"], {"rating": 5})
call("PATCH", "movies/" + movie["id"], {"personalNote": "Noch einmal im Original ansehen."})

copies = movie["copies"]
copies[0]["loan"] = {"to": "Alex", "since": "2026-12-13"}
call("PATCH", "movies/" + movie["id"], {"copies": copies})
# Für die Rückgabe loan auf None setzen und das Array erneut speichern.
# call("DELETE", "movies/" + movie["id"])  # löscht auch die Sichtungen
```

Bewertungen sind ganze Zahlen von 1 bis 5 oder `null`. Zulässige Formate sind `hd`, `4k` und `combo`. Ein Filmkommentar heißt `personalNote`, eine Sichtungsnotiz `note`, eine Exemplarnotiz `notes`.

HTTP 400 bedeutet ungültige Daten, 401 fehlende oder ungültige Anmeldung, 403 fehlende Berechtigung und 404 unbekannter Pfad oder Eintrag. POST zum Anlegen nach einem Timeout zuerst durch Lesen prüfen, um Duplikate zu vermeiden. API-Schlüssel dürfen weder Einladungen und Schlüssel verwalten noch auf den Versionsverlauf zugreifen. Zur Wiederherstellung steht **Einstellungen → Versionsverlauf** im Google-Konto des Besitzers zur Verfügung.
