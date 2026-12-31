---
title: Einen lokalen Screenshot-MCP-Server für einen KI-Agenten einrichten
description: Verbinde OpenScreenShot mit einem stdio-MCP-Client und fordere PNG-Screenshots mit ausdrücklicher URL, Viewport und Ganzseiten-Option an.
audience: developers
order: 5
published: 2026-09-18
updated: 2026-12-31
---

OpenScreenShot bietet einen lokalen MCP-Server mit einem Tool: `capture_screenshot`. Ein MCP-Client kann es mit der URL einer Webseite aufrufen und bekommt PNG-Bildinhalt zurück. Standardmäßig startet der Server einen separaten Chrome-kompatiblen Headless-Browser auf deinem Gerät; die Browsererweiterung ist nicht nötig.

## Den Server zu deinem MCP-Client hinzufügen

Installiere zuerst Node.js, pnpm und einen Chrome-kompatiblen Browser. Füge einen Server-Eintrag im Konfigurationsformat deines Clients hinzu. Clients, die ein `mcpServers`-Objekt akzeptieren, können Folgendes nutzen:

```json
{
  "mcpServers": {
    "openscreenshot": {
      "command": "pnpm",
      "args": ["dlx", "openscreenshot"]
    }
  }
}
```

Der Client muss `pnpm` in seinem Suchpfad für ausführbare Dateien finden können. Starte seine MCP-Verbindungen nach dem Speichern der Konfiguration neu oder lade sie neu. Der Server nutzt stdio, der Client startet also einen lokalen Prozess, und es gibt keine URL einzugeben. Für Clients, die nur entfernte MCP-URLs annehmen, hat OpenScreenShot API einen Remote-Endpunkt, der unten beschrieben ist.

Ist Chrome an einem ungewöhnlichen Ort installiert, gib `CHROME_PATH` über die Umgebungskonfiguration des Clients weiter. Nutze den vollständigen Pfad zur ausführbaren Datei und nicht den Ordner, der die Anwendung enthält.

## capture_screenshot aufrufen

Eine minimale Tool-Eingabe ist:

```json
{ "url": "https://example.com" }
```

Das ergibt eine Viewport-Aufnahme in der Standardgröße 1280 × 800. Setze Viewport und Ganzseiten-Option ausdrücklich für eine reproduzierbare Anfrage:

```json
{
  "url": "https://example.com",
  "fullPage": true,
  "width": 1440,
  "height": 900
}
```

`width` akzeptiert Ganzzahlen von 200 bis 3840 und `height` von 200 bis 2160. Das Tool gibt MCP-Bildinhalt mit dem MIME-Typ `image/png` zurück. Für dieses Tool gibt es kein Argument für einen Ausgabepfad. Ob das Ergebnis angezeigt oder gespeichert wird, hängt vom Client ab; nutze die [CLI](/de/blog/screenshot-cli/), wenn du direkt eine benannte Datei brauchst.

## Daten schwärzen, bevor das Bild das Tool verlässt

Füge ein `redact`-Objekt hinzu, um Daten vor dem Screenshot mit schwarzen Kästen auf der Seite abzudecken. Der Client bekommt nur das geschwärzte Bild:

```json
{
  "url": "https://example.com",
  "redact": {
    "selectors": ["#account-menu"],
    "patterns": ["email", "phone", "secret"],
    "rects": [{ "x": 0, "y": 0, "width": 200, "height": 40 }]
  }
}
```

`selectors` deckt jedes passende Element mit allen seinen Kindelementen ab. `patterns` deckt passenden Text und passende Formularwerte ab: `email`, `phone` (9 bis 15 Ziffern) und `secret` (übliche Formen von API-Schlüsseln und Tokens sowie lange Hashes). `rects` deckt Rechtecke in Pixeln des Ausgabebilds ab, für Canvas, Bilder und Cross-Origin-iframes. Das Tool gibt einen Fehler und kein Bild zurück, wenn ein Selektor nichts trifft, ein Rechteck außerhalb des Bilds liegt oder die Seite während der Aufnahme ein Ziel verschiebt. Muster können Text übersehen, der über mehrere Elemente verteilt oder in einem Bild gezeichnet ist.

## Auf OpenScreenShot API rendern

Setze `api: true`, um die Seite statt im lokalen Chrome auf [OpenScreenShot API](https://openscreenshot.app/api) zu rendern, einer optionalen gehosteten Screenshot-API:

```json
{ "url": "https://example.com", "fullPage": true, "api": true }
```

Der API-Modus braucht einen API-Schlüssel. Führe einmal `pnpm dlx openscreenshot auth login` aus, um einen zu speichern, oder setze `OPENSCREENSHOT_API_KEY` in der Umgebungskonfiguration des Servers im Client. `redact` funktioniert in beiden Modi. Im API-Modus zeichnet der API-Server die schwarzen Kästen, bevor er das Bild zurückgibt.

OpenScreenShot bietet außerdem einen entfernten MCP-Endpunkt über Streamable HTTP unter `https://api.openscreenshot.app/mcp`, mit demselben Tool `capture_screenshot`. Sende den API-Schlüssel im Header `Authorization: Bearer <key>`. Nutze ihn mit Clients, die nur entfernte MCP-URLs annehmen. Der kostenlose Plan bietet 100 Aufnahmen pro Monat ohne Kreditkarte; die [Preisseite](https://openscreenshot.app/api/pricing) listet die weiteren Pläne.

## Was der Agent sehen kann und was nicht

Die Aufnahme startet in einem frischen Headless-Browser. Sie übernimmt weder die Cookies noch die angemeldete Sitzung aus deinem normalen Chrome-Fenster. Eine Seite hinter einer Anmeldung kann daher einen Login-Bildschirm ergeben. Das aktuelle Tool bietet keine Login-Schritte, kein Einschleusen von Cookies, kein Warten auf Selektoren und keine interaktiven Klicks.

Bitte den Agenten, zu benennen, was im zurückgegebenen Bild tatsächlich sichtbar ist, bevor er Schlüsse zieht. Ein Screenshot hilft, Layout, Abstände und sichtbare Fehler zu prüfen; er kann nicht belegen, dass ein Formular richtig absendet oder dass die Tastaturnavigation funktioniert.

## Wohin geht der Screenshot?

Standardmäßig wird der Screenshot lokal erzeugt und an den MCP-Client zurückgegeben. Nutzt dieser Client ein gehostetes Modell, kann er das zurückgegebene Bild gemäß seinen eigenen Einstellungen an den Modellanbieter übertragen. Eine lokale Aufnahme heißt nicht, dass die ganze Unterhaltung mit dem Agenten auf dem Gerät bleibt. Nutze `redact` für Daten, die den Anbieter nicht erreichen dürfen. Mit `api: true` gehen die URL und die Optionen an OpenScreenShot API, und die Seite wird auf dessen Servern gerendert; siehe die [Datenschutzerklärung von API](https://openscreenshot.app/api/privacy).

Für automatisierte Aufnahmen mit vorhersehbaren Maßen siehe [Screenshots für CI](/de/blog/screenshots-for-ci/). Der [Agent-Skill zur Aufnahme](/skills/capture-screenshot.md) und der [Server-Quellcode](https://github.com/pghqdev/OpenScreenShot/blob/main/mcp/src/serve.ts) liefern die maschinenorientierten Anweisungen und die Tool-Definition. Der Server ist auch auf [Glama](https://glama.ai/mcp/servers/PGHQdev/OpenScreenShot) gelistet.
