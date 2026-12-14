# Vom Zeiteintrag zur Live-Ticker-Meldung

Animierte, interaktive Darstellung eines n8n-Workflows, der Tätigkeitseinträge aus einer Zeiterfassung entgegennimmt, sie mit einem **lokal betriebenen Sprachmodell** zu kurzen Live-Ticker-Meldungen aufbereitet, das Ergebnis prüft und an eine Website zur Speicherung übergibt.

**Live-Ansicht:** nach Aktivierung von GitHub Pages unter `https://<benutzername>.github.io/n8n-live-ticker-dataflow/`

## Was die Seite zeigt

- **Überblick** über den Datenfluss in fünf Stationen: Zeiterfassung → Webhook → KI-Verarbeitung → Datenbank → Live-Ticker
- **Workflow im Detail:** alle Nodes des n8n-Workflows mit animierten Datenpaketen, Schritt für Schritt oder automatisch abgespielt
- **Vier Szenarien:** erfolgreicher Eintrag, fehlender Autor, ungültige KI-Antwort, Fehler am Webhook
- **Daten an jedem Schritt:** Request, Items, KI-Ausgabe, Prüfergebnis, E-Mail, gespeicherter Datensatz
- **Node-Details per Klick:** Konfiguration und Code der Code-Nodes, unverändert aus dem Workflow übernommen
- **Vorher/Nachher-Beispiele** und die Regeln des System-Prompts

## Der Workflow

| Baustein | Aufgabe |
| --- | --- |
| Webhook (POST, Basic Auth) | nimmt neue Einträge aus der Zeiterfassung entgegen, Fehlerausgang aktiv |
| Splitter (Code) | trennt Autor und Originaltext in eigene Items |
| If „Text vorhanden?“ | schickt nur den Text zur KI, der Autor läuft daran vorbei |
| KI-Agent + Ollama (`gpt-oss:20b`) | formuliert den Rohtext lokal zu einem sachlichen Satz um, Ausgabe als JSON |
| Window Buffer Memory | kurzer Kontext für einheitliche Formulierungen |
| Merge + Konsolidieren (Code) | führt Autor und KI-Ausgabe zu einem Item zusammen |
| JSON-Validator (Code) | parst die KI-Antwort und fängt Formatfehler ab |
| If „Fehler / leer?“ | lässt nur vollständige Datensätze zur Speicherung durch |
| DB-POST (HTTP, Basic Auth) | übergibt den Datensatz an die Website (MySQL) |
| Send Email + Stop and Error | Warn-Mail und kontrollierter Abbruch im Fehlerfall |

## Projektstruktur

```
index.html                         Seite
assets/css/style.css               Gestaltung
assets/js/flow-data.js             Nodes, Verbindungen, Szenarien, Beispieldaten
assets/js/flow.js                  Diagramm, Animation, Steuerung
assets/favicon.svg
workflow/live-ticker.workflow.json bereinigter n8n-Export
```

Keine Abhängigkeiten, kein Build-Schritt. `index.html` lässt sich direkt im Browser öffnen.

## Veröffentlichen mit GitHub Pages

1. Repository auf GitHub anlegen und den Inhalt pushen.
2. **Settings → Pages → Build and deployment → Source: Deploy from a branch**.
3. Branch und Ordner `/ (root)` wählen und speichern.

## Datenschutz

- Alle gezeigten Einträge, Namen und KI-Texte sind **frei erfunden**.
- Entfernt wurden Zugangsdaten, Credential-IDs, Authorization-Header, Hostnamen, IP-Adressen, URLs, E-Mail-Adressen sowie Firmen- und Personennamen.
- Die Seite lädt **keine externen Ressourcen** (keine Web-Fonts, kein CDN), setzt **keine Cookies** und enthält **kein Tracking**.
- Die Animation respektiert die Systemeinstellung „Bewegung reduzieren“: Dann startet nichts automatisch, und die Schritte lassen sich manuell durchgehen.

## Workflow importieren

In n8n über **Import from File** die Datei `workflow/live-ticker.workflow.json` laden. Danach müssen neu angelegt bzw. angepasst werden:

- Basic-Auth-Zugangsdaten für den Webhook und für den DB-POST
- Ollama-Verbindung und SMTP-Zugang
- Ziel-URL des DB-POST und die E-Mail-Adressen (aktuell Platzhalter auf `example.com`)
