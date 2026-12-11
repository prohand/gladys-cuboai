# CuboAi

Binden Sie Ihre **CuboAi**-Babyphones in Gladys Assistant ein: Wein-, Husten- und Temperaturalarme mit Foto, Kamerastatus und Alarme des Tages, für Ihre Szenen und Dashboards.

> Inoffizielle Integration: CuboAi veröffentlicht keine öffentliche API. Sie nutzt dieselbe Cloud wie die CuboAi-App, wie die Home-Assistant-Community-Integration, an der sie sich orientiert.

## Installation

1. Öffnen Sie in Gladys **Integrationen** und dann den Store der externen Integrationen.
2. Suchen Sie **CuboAi** und klicken Sie auf **Installieren**.
3. Warten Sie, bis der Container startet: Die Integration erscheint in der Liste.

## Konfiguration

Öffnen Sie den Reiter **Konfiguration** der Integration:

- **E-Mail** und **Passwort**: die Ihres Kontos der CuboAi-App. Ein geteiltes (eingeladenes) Konto funktioniert ebenfalls.
- **Zwei-Faktor-Code**: nur wenn Ihr Konto die Zwei-Faktor-Anmeldung nutzt. Speichern Sie einmal: CuboAi sendet Ihnen einen Code per SMS (oder Ihre Authentifizierungs-App zeigt einen an). Tragen Sie ihn in dieses Feld ein und speichern Sie **innerhalb von 3 Minuten** erneut.
- **Aktualisierungsintervall**: wie oft die CuboAi-Cloud gelesen wird (standardmäßig 60 s, mindestens 30 s). Ein neuer Alarm erreicht Gladys innerhalb dieser Zeit.

Die Schaltfläche **Verbindung testen** meldet sich an und nennt die Anzahl der gefundenen Kameras. Der Status oben im Bildschirm erklärt ein eventuelles Problem (Passwort abgelehnt, Code erwartet, Cloud nicht erreichbar).

Die Sitzung wird im privaten Volume der Integration gespeichert: Ein Neustart verlangt keinen neuen Code.

## Geräte

Jede Kamera des Kontos wird zu einem Gerät **CuboAi &lt;Name des Babys&gt;**, das Sie im Reiter **Entdecken** hinzufügen:

| Funktion                 | Inhalt                                                                                   |
| ------------------------ | ---------------------------------------------------------------------------------------- |
| Status                   | `online`, `offline` oder `unknown` (unbekannt)                                           |
| Last alert               | Typ des letzten Alarms: `cry` (Weinen), `cough` (Husten), `temperature`… (`other` sonst) |
| Alerts (24 h)            | Anzahl der Alarme der letzten 24 Stunden                                                 |
| Temperature (last alert) | Raumtemperatur laut dem letzten Temperaturalarm (°C)                                     |
| Last alert photo         | Foto der Kamera beim letzten Alarm                                                       |

## Szenen und Dashboards

**Szenenauslöser**

- **CuboAi-Alarm**: Ein Babyphone hat einen Alarm ausgelöst. Filtern Sie nach Kamera und Alarmtyp (Weinen, Husten, Temperatur, Gesicht bedeckt, Umdrehen, Gefahrenzone, anderer). Die Szene erhält den Typ, den CuboAi-Rohtyp, die Temperatur und die Uhrzeit des Alarms. Beim Start bereits vorhandene Alarme werden nie erneut ausgelöst.
- **Babyphone online oder offline**: Eine Kamera ist offline gegangen oder wieder da. Filtern Sie nach Kamera und neuem Status.

**Szenenaktionen**

- **CuboAi aktualisieren**: liest die Cloud sofort. Gibt die Anzahl neuer Alarme und der Kameras online zurück.
- **Letzten CuboAi-Alarm lesen**: gibt für eine gewählte Kamera zurück, ob es in den letzten 24 Std. einen Alarm gab, seinen Typ und vor wie vielen Minuten — zum Beispiel, um ein Nachtlicht nur einzuschalten, wenn das Baby vor weniger als 5 Minuten geweint hat.

Für das Foto verwenden Sie die Gladys-Aktion „Kamerabild senden“ mit der Kamera des Geräts.

**Dashboard-Widget**

Das Widget **CuboAi-Babyphone** zeigt eine Kamera (in seinen Einstellungen gewählt, sonst die erste): ihre Verbindung, den letzten Alarm und wie lange er her ist, das Foto dieses Alarms, die Anzahl der Alarme des Tages, die Temperatur, das Abonnement und eine Schaltfläche **Aktualisieren**.

## Grenzen

- Die CuboAi-Cloud erlaubt nur **Lesezugriff**: Nachtlicht, Schlaflieder, Live-Video und Gegensprechen nutzen ein proprietäres Peer-to-Peer-Protokoll, das die Integration nicht umsetzt.
- Die Temperatur kommt nur mit Temperaturalarmen (wenn der Raum den in der App eingestellten Bereich verlässt): Es ist keine laufende Messung.
- Wein- und Hustenalarme hängen vom CuboAi-Abonnement der Kamera ab.

## Hilfe

Eine Frage oder ein Problem? Fragen Sie im [Forum der Gladys-Community](https://community.gladysassistant.com) oder eröffnen Sie ein Issue im [GitHub-Repository](https://github.com/prohand/gladys-cuboai/issues).
