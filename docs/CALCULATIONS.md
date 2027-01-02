# Dashboard und Berechnungen

[Zurück zum README](../README.md)

## Diagramm: mehrere Kurven ein-/ausblenden

Das Diagramm zeigt bereits Hausverbrauch, Einspeisung, Netzbezug und
PV-Leistung übereinander. Auf einen Eintrag in der Legende klicken blendet
die jeweilige Kurve ein oder aus (Standardverhalten von Chart.js). Über die
Buttons oberhalb des Diagramms lässt sich der Zeitraum wechseln (24 Std,
7 Tage, 30 Tage) – für die 7-Tage-Ansicht braucht es entsprechend ein paar
Tage Laufzeit, bis sie vollständig gefüllt ist. Die "24 Std"-Ansicht zeigt
immer die feste Achse 00:00–24:00 Uhr des aktuellen Tages (lokale
Mitternacht als Start, 24 Uhr als Ende) statt eines rollierenden
24-Stunden-Fensters – der noch nicht vergangene Teil des Tages bleibt dabei
einfach leer.

## Tagesvergleich: Tage übereinanderlegen

Unterhalb des normalen Diagramms gibt es einen zweiten Bereich
("Tagesvergleich"), der einzelne Kalendertage direkt vergleichbar macht:
die X-Achse zeigt immer fest 00:00–24:00 Uhr, und jeder ausgewählte Tag
erscheint als eigene Kurve darüber gelegt, jeweils in einer eigenen, festen
Farbe (der aktuellste Tag etwas dicker gezeichnet). Zeitraum wählbar von
1 Tag bis 30 Tage – Standard beim Start ist bewusst "1 Tag" (nur der
aktuellste Tag), passend zum Leistungsverlauf ("24 Std") und zum
Wechselrichter-Vergleich ("1 Tag"); weitere Tage lassen sich jederzeit über
die Buttons dazuwählen.

Drei Kennzahlen stehen zur Auswahl:

- **PV-Erzeugung** – reine PV-Leistungskurve je Tag.
- **Verbrauch aus Solar & Batterie** – Hausverbrauch aufgeteilt in den
  Anteil, der direkt aus PV gedeckt wurde (durchgezogene Linie), und den
  Anteil aus der Batterie (gestrichelte Linie, gleiche Farbe wie der
  zugehörige Tag). Die Aufteilung wird rein aus der Leistungsbilanz
  berechnet (PV + Netzbezug + Batterie = Hausverbrauch + Einspeisung) und
  braucht daher Netzbezugs-/Einspeisungswerte – bei importierten Altdaten
  ohne Netzmessung bleibt sie leer, es
  funktioniert nur mit live erfassten Daten. Aus Lesbarkeitsgründen ist der
  Zeitraum hierfür auf 7 Tage begrenzt.
- **Verbrauch aus dem Netz** – reine Netzbezugskurve je Tag.

Auch hier lässt sich per Klick auf die Legende ein einzelner Tag ein-/
ausblenden, z.B. um gezielt nur zwei Tage gegenüberzustellen.

## Auswertungen

Der Reiter "Auswertungen" bündelt die Säulendiagramme. Über das Menü am
Reiter wählt man die Ansicht: "Energiebilanz", "Erzeugung je Tag",
"Tagesverbrauch", "Wechselrichter-Vergleich" oder "Speicher-Erweiterung".

## Energiebilanz: Erzeugung und Verbrauch je Jahr oder Monat

Zeigt für ein gewähltes Jahr oder einen Monat zwei Karten mit Summe und
Anteilsbalken:

- **Hausverbrauch** nach Quelle: direkt von der PV-Anlage, aus dem Speicher,
  aus dem Netz. Gleiche Aufteilung wie im Tagesverbrauch-Diagramm (siehe
  [Hausverbrauch nach Quelle](#hausverbrauch-nach-quelle)).
- **Erzeugt** (reiner PV-Ertrag) und wohin die Energie ging: direkt im Haus
  verbraucht, in den Speicher geladen, eingespeist. Der Rest sind
  Wandlungsverluste (siehe
  [Warum die Zeitraum-Übersichten nicht exakt aufgehen](#warum-die-zeitraum-übersichten-nicht-exakt-aufgehen)).

Darunter stehen Autarkiegrad, Eigenverbrauchsquote (Anteil der Erzeugung, der
nicht eingespeist wurde) und die Speicherbilanz. Die Vergleichstabelle listet
alle Jahre bzw. alle Monate des gewählten Jahres und zusätzlich denselben
Monat in anderen Jahren. Die Herkunftsbalken in der Tabelle sind auf den
größten Verbrauch skaliert, damit sich die Zeiträume vergleichen lassen.

Der Autarkiegrad wird wie in der [Autarkie-Ansicht](#autarkiegrad) nur aus
Tagen mit Netzmessung berechnet. Die Veränderung zum Vorjahr bzw. zum selben
Monat im Vorjahr erscheint nur, wenn beide Zeiträume vollständig erfasst und
abgeschlossen sind. Angebrochene Zeiträume (laufender Monat, Beginn der
Aufzeichnung) sind als „läuft“ bzw. „lückenhaft“ markiert und werden nicht
hochgerechnet.

Alle Werte stammen aus den vorhandenen Tages-Caches (siehe
[Energie-Zeitraum-Cache](#performance-energie-zeitraum-cache)). Beim ersten
Aufruf werden die noch nicht gecachten Tage der gesamten Historie einmalig
nachgerechnet, das kann einige Sekunden dauern.

## Speicher-Erweiterung: lohnt sich ein größerer Speicher?

Die Ansicht beantwortet, wie viel Netzbezug ein um ein oder zwei Module
erweiterter Speicher (BYD HVM: 11,04 → 13,8 / 16,56 kWh) **in der
Vergangenheit** vermieden hätte. Berechnet in `backend/app/battery_sizing.py`,
geliefert von `GET /api/readings/battery-sizing`. Sie ist hausweit und
ignoriert den oben gewählten Wechselrichter.

**Datenbasis.** Je abgeschlossenem Kalendertag werden die Messwerte zu
5-Minuten-Schritten verdichtet: reine PV aller Wechselrichter, Hausverbrauch
aus der korrigierten Energiebilanz (dieselbe Mehrgeräte-Logik wie überall,
siehe unten), gemessener Netzbezug/Einspeisung, Batterieleistung und
Ladestand. Diese Tagesreihen landen in `battery_sizing_days` und werden nur
einmal berechnet; ein Logdaten-Import verwirft die betroffenen Tage. Der
heutige Tag zählt nicht mit. Monate ohne Messdaten werden **nicht
hochgerechnet**, sondern als „keine Daten“ angezeigt – die Aussage wird mit
jedem Tag vollständiger und ist erst nach einem vollen Jahr über alle
Jahreszeiten belastbar.

**Kalibrierung des vorhandenen Speichers** (Werte aus dem Admin-Bereich haben
Vorrang, sonst aus den Messdaten, sonst eine ausgewiesene Annahme):

- *Mindestladung*: Median des Ladestands in Schritten, in denen trotz
  Bedarf nicht mehr entladen wird.
- *Lade-/Entladeleistung*: höchste gemessene Leistung (5-Minuten-Mittel).
  Bei mehr Modulen wächst sie anteilig mit (höhere Systemspannung bei
  gleichem Strom), optional begrenzt durch den Wechselrichter.
- *Kapazität und Wirkungsgrade*: Regression über einstündige Fenster
  `ΔSoC = a·E_laden − b·E_entladen − s·Stunden` mit `a = η_laden/C`,
  `b = 1/(η_entladen·C)`. Ohne eingetragene Kapazität wird
  `η_laden = η_entladen` angenommen; mit eingetragener Kapazität (SoH) werden
  beide Wirkungsgrade getrennt bestimmt. Fenster nahe 100 % oder an der
  Mindestladung bleiben außen vor.
- *Wandlungsstufe*: Überschuss und Bedarf entstehen AC-seitig, die Batterie
  misst DC-seitig. Je Richtung wird eine Gerade `Batterie = Faktor · AC +
  Versatz` angepasst; sie enthält Wandlungsverluste und den Eigenverbrauch
  des Wechselrichters (typisch z. B. Entladen 1,03 × Bedarf + 70 W). Ohne
  diese Stufe liegt der nachgerechnete Ladestand systematisch zu hoch.
- *Standby*: aus der Regression, sonst 10 W (Annahme).

**Simulation.** Drei Speicher mit identischer Logik werden fortlaufend über
alle Tage simuliert – der Ladestand wird über Mitternacht mitgeführt, beliebig
viele Zyklen pro Tag. Positiver Überschuss lädt (Leistungsgrenze, freier
Platz, Ladewirkungsgrad), der Rest wird eingespeist; Bedarf wird bis zur
Mindestladung aus dem Speicher gedeckt, der Rest kommt aus dem Netz. Weil
die Schritte zeitlich abgearbeitet werden, hilft nur Überschuss, der **vor**
dem Bedarf anfällt. Lädt der echte Wechselrichter den leeren Speicher aus
dem Netz nach (Notladung), wird die gemessene Menge als Netzbezug angesetzt –
aber nur, wenn der nachgerechnete Speicher in diesem Schritt ebenfalls leer
ist (höchstens 2 % der Kapazität über der Mindestladung). Ein größerer
Speicher, der noch Energie hat, vermeidet die Notladung. Neue Module gehen mit
Nennkapazität ein, die vorhandenen mit der kalibrierten; alle Varianten
starten mit der gemessenen gespeicherten Energie.

**Validierung.** Das simulierte Modell des jetzigen Speichers wird gegen den
gemessenen Ladestand (mittlere Abweichung und RMSE in %-Punkten) und den
gemessenen Netzbezug (beide inklusive Netzladung) geprüft (absolut, je Tag
und in Prozent – bei sehr kleinem Netzbezug im Sommer ist die Prozentangabe
allein irreführend).

**Kennzahlen.**

- *Nutzen* = simulierter Netzbezug (jetziger Speicher) − simulierter Netzbezug (Variante),
  je Tag; Monats- und Gesamtwerte sind Summen dieser Tageswerte. Einspeisung
  und Netzbezug werden nie über Monatssummen gegeneinander verrechnet.
  Die Einsparung zählt an dem Tag, an dem der Speicher **entlädt**, nicht an
  dem, an dem er geladen wurde (fortlaufende Simulation, Ladestand über
  Mitternacht mitgeführt). Ein Tageswert ist deshalb nicht „mindestens die
  Zusatzkapazität“: Er hängt davon ab, wie viel Energie zum Zeitpunkt des
  Bedarfs noch in den Zusatzmodulen steckt. Siehe das Beispiel unten.
- *Beispiel* (fiktive Werte: Tag B mit 8 kWh Netzbezug, +1 Modul vermeidet
  0,5 kWh, +2 Module 2,5 kWh): Der gesamte Netzbezug fällt nachts und früh
  morgens an, vor der PV. Der Vortag A war schwach und hat die Speicher fast
  geleert: Mit +1 Modul ist um Mitternacht nur noch wenig Energie übrig (kurz
  danach leer), mit +2 Modulen reicht sie bis in die Morgenspitze. Danach
  sind alle Varianten leer. Was die Module an Tag B tagsüber laden, wird am
  Abend nicht gebraucht und erscheint erst an Tag C als Ersparnis; ihre volle
  Kapazität haben sie bereits an Tag A genutzt.
- *Einen Tageswert nachrechnen*: `load_day_inputs` und `calibrate` wie in
  `build_battery_sizing` aufrufen und dann `simulate` für jede Variante
  (`variant_params(cal, n)`) mit `record_soc=True`. Für eine stündliche
  Auflösung jeden 5-Minuten-Schritt als eigenen Schlüssel übergeben
  (`{"2026-01-15#0001": [slot], …}`): `simulate` führt den Ladestand über die
  Schlüssel fort und liefert den Netzbezug je Schritt. Im Container ausführen
  (`docker exec -w /app -e PYTHONPATH=/app kostal-monitor python …`), weil die
  API einen Login verlangt.
- *Nutzungshäufigkeit* je Tag = zusätzlich ans Haus abgegebene Energie
  gegenüber dem jetzigen Speicher ÷ nutzbare Zusatzkapazität nach Verlusten
  (Module × Modulkapazität × (1 − Mindestladung) × η_entladen). Unter 5 %
  ungenutzt, 5–85 % teilweise, 85–100 % vollständig, über 100 % mehrfach
  (mehrere Zyklen am Tag).
- *Tage mit Netzbezug > 0,5 kWh*: zum Vergleich je Monat die Tage, an denen
  **gemessen** mehr als 0,5 kWh aus dem Netz kamen (inklusive Netzladung).
  Nicht jeder dieser Tage zählt bei der Nutzungshäufigkeit – etwa wenn schon
  der jetzige Speicher vorher nicht voll wurde, wären zusätzliche Module
  ebenfalls leer gewesen.
- *Netzladung*: Laden, das nicht aus PV-Überschuss stammen kann, bei
  gleichzeitigem Netzbezug.
- *Abregelung*: nicht messbar. Gezählt wird nur, wie lange die Einspeisung
  an der eingetragenen Grenze (oder ohne Grenze an einem auffälligen Plateau)
  lag.
- *Wirtschaftlichkeit* erscheint erst, wenn Strompreis, Einspeisevergütung
  und mindestens eine Kostenangabe eingetragen sind; Amortisation erst mit
  einem vollen Jahr Daten.

## Erzeugung je Tag: PV-Ertrag je Wechselrichter

Gestapeltes Säulendiagramm mit der gesamten PV-Erzeugung je Kalendertag
(kWh), je Wechselrichter in einer eigenen Farbe (dieselbe Zuordnung wie im
Wechselrichter-Vergleich). Wählbar sind 1 Tag (heute, Standard), 7, 14 und
"Monat" (die letzten 30 Tage). Gerechnet wird wie beim PV-Ertrag der
Übersicht die reine PV-Erzeugung (`pv_power_w` abzüglich der am PV3-String
hängenden Batterie), je Gerät und Tag aus der Leistung integriert –
unabhängig davon, ob die Energie eingespeist oder direkt verbraucht wurde.
Abgeschlossene Tage kommen aus dem Tages-Cache (je Gerät ein eigener
Eintrag), nur der heutige Tag wird bei jedem Aufruf neu integriert. Ist oben
ein einzelner Wechselrichter gewählt, zeigt das Diagramm nur dessen Reihe.

## Tagesverbrauch: Säulendiagramm

Ein gestapeltes Säulendiagramm den Hausverbrauch je Tag als
Summe (kWh) – wählbar über 14/30/90/365 Tage zurück. Jede Säule ist danach
eingefärbt, zu welchem Anteil der Verbrauch aus PV (direkt), Speicher
(Batterieentladung) bzw. Netzbezug gedeckt wurde (gleiche Farbgebung wie
beim Tagesvergleich "Verbrauch aus Solar & Batterie"/"aus dem Netz") – Maus
über eine Säule zeigt die genaue Aufteilung samt Gesamtsumme im Tooltip.
Anders als die "heute"-Kachel wird hier immer direkt aus den gespeicherten
Messwerten integriert (Trapezregel), nicht aus vom Wechselrichter gemeldeten
Tageswerten. Das funktioniert daher auch für vergangene Tage, die nur über
den Logdaten-Import (nicht live) erfasst wurden. Fehlen für einen
Messpunkt nur Netzbezug/Einspeisung (z.B. weil die Zähler-Abfrage kurz
fehlschlägt, oder bei importierten Altdaten ohne Netzmessung, siehe
KSEM-Limitation oben), wird dafür 0 angenommen statt den ganzen Messpunkt
zu verwerfen – bei Altdaten ganz ohne Netzmessung heißt das konkret: die
Aufteilung geht davon aus, dass der gesamte Verbrauch aus PV/Speicher kam
(0 % Netzbezug), auch wenn das an einzelnen Tagen nicht ganz stimmen muss.
Fehlen dagegen Haus- oder PV-Werte selbst, bleibt der Messpunkt
unberücksichtigt; für Tage ganz ohne Messwerte bleibt die Säule leer.
Hausverbrauch ist eine
hausweite Größe (siehe [Berechnungen bei mehreren Wechselrichtern](CALCULATIONS.md#mehrere-wechselrichter-hausverbrauchnetz-korrekt-berechnen)) – bei
mehreren konfigurierten Wechselrichtern zeigt dieses Diagramm daher immer
die Gesamtsumme, unabhängig vom oben ausgewählten Tab.

## Autarkiegrad

Die Ansicht "Autarkie" (Reiter "Verlauf") zeigt den **Autarkiegrad** – welcher Anteil des
Hausverbrauchs aus eigener Erzeugung (PV, direkt oder über die Batterie
zwischengespeichert) statt aus dem Netz gedeckt wurde – je Kalendermonat
(oder -woche), gruppiert nach Jahr: wie der Jahresvergleich beim PV-Ertrag
zeigt jedes Jahr eine eigene Kurve auf einer festen Januar–Dezember- bzw.
KW1–53-Achse (Standard 3 Jahre, wählbar 1/2/5, maximal 5 gleichzeitig,
damit die Farben unterscheidbar bleiben), statt einer einzigen
durchgehenden Linie über die gesamte Historie – so lassen sich einzelne
Jahre direkt vergleichen. Zusätzlich zeigt die Übersicht oben eine Kachel
"Autarkiegrad heute" mit dem Wert für den laufenden Tag.

Anders als die übrigen Diagramme im Dashboard (feste 0 %-/0-Start-Achse)
skaliert die Y-Achse hier dynamisch auf die tatsächlich vorkommenden Werte
(kleinster/größter Wert der angezeigten Jahre jeweils mit etwas Marge, die
0 muss dabei nicht auf der Achse auftauchen) – bei den in der Praxis meist
recht nah beieinander liegenden Autarkiegraden (z.B. 40–60 %) würde eine
feste 0–100 %-Skala Unterschiede kaum sichtbar machen. Wie beim
Alle Diagramme zeigen am Desktop die Werte (Tooltip/Hover) an; auf
Touch-Geräten bleibt die Anzeige aus, damit die Seite frei scrollt.

Berechnung: `Autarkiegrad = (PV-Anteil + Speicher-Anteil) / Hausverbrauch
gesamt`, in Prozent – dieselbe PV-/Speicher-/Netz-Aufteilung, die auch das
"Tagesverbrauch"-Diagramm verwendet (siehe oben,
`daily_home_source_breakdown_kwh`). Ein Positionswert (Monat/Woche) ist
dabei **nicht** der Mittelwert der täglichen Prozentsätze, sondern wird aus
den darüber aufsummierten kWh-Anteilen gebildet – sonst würden Tage mit
wenig Hausverbrauch (z.B. Abwesenheit) das Ergebnis unverhältnismäßig
verzerren, obwohl sie kaum zum tatsächlichen Verbrauch beitragen. Wie beim
Tagesverbrauch ist dies eine hausweite Größe, unabhängig vom oben
gewählten Wechselrichter-Tab.

Wie bei der PV-Ertrag-/Einspeisungs-Übersicht (siehe "Performance:
Energie-Zeitraum-Cache" unten) werden abgeschlossene Tage über den
`daily_energy_cache` zwischengespeichert – nur der laufende Monat/Tag wird
bei jeder Anfrage frisch berechnet. Positionen (Monat/Woche) ganz ohne
Messwerte (z.B. vor Inbetriebnahme) bleiben `null`, statt mit 0 %
aufzutauchen – anders als bei Monaten ganz ohne Daten behält aber jedes
zurückgegebene Jahr immer alle 12 bzw. 53 Positionen, damit die feste
Achsen-Zuordnung nicht durcheinandergerät (siehe "Jahresvergleich" oben).
Für Zeiträume ohne tatsächlich gespeicherte Netzmessung wird ebenfalls kein
Autarkiegrad ausgewiesen. Insbesondere ältere Importdaten ohne KSEM-Werte
dürfen dadurch nicht fälschlich als 100 % autark erscheinen.

## Wechselrichter-Vergleich: PV-Ertrag pro Stunde

Ganz unten zeigt ein gestapeltes Säulendiagramm den PV-Ertrag je Stunde,
farblich getrennt nach Wechselrichter – so lässt sich direkt sehen, welches
Gerät wie viel zum Gesamtertrag in einer bestimmten Stunde beigetragen hat.
Gezeigt wird die gesamte erzeugte Energie (`pv_power_w`), unabhängig davon,
ob sie eingespeist oder direkt im Haus verbraucht wurde – nicht nur die
Einspeisung. Zeitraum wählbar über 1/7/30 Tage; bei mehr Tagen werden die
Balken entsprechend schmaler (mit Tooltip trotzdem einzeln ablesbar).

Dieser Abschnitt ist nur sichtbar, wenn oben "Alle (Summe)" ausgewählt ist
und mehr als ein Wechselrichter konfiguriert ist – bei einem einzelnen
ausgewählten (oder einzigen vorhandenen) Gerät gäbe es nichts zu
vergleichen, entsprechend bleibt der Abschnitt dann ausgeblendet.

## Mehrere Wechselrichter: Hausverbrauch/Netz korrekt berechnen

Bei zwei (oder mehr) Wechselrichtern am selben Hausanschluss – typisch: ein
Wechselrichter mit Batterie und dem echten Netzzähler (Kostal Smart Energy
Meter, KSEM) als "Master", ein zweiter ohne eigenen Zähler, der per AC die
Batterie des ersten mitlädt – kann der einfache Ansatz "jeden Wert über alle
Geräte summieren" für Hausverbrauch und Netzbezug/Einspeisung **falsche,
teils stark negative Werte** liefern.

### Warum das passiert

Jeder Plenticore-Wechselrichter kennt nur sich selbst. Sein `Home_P`
("Hausverbrauch") ist keine direkte Messung, sondern ein interner
Rechenwert, der stillschweigend davon ausgeht, dass er die einzige
PV-/Batterie-Quelle im Haus ist. Speist ein zweiter, unabhängiger
Wechselrichter zusätzliche Energie ein (z.B. um die Batterie des ersten per
AC mitzuladen), kann der erste Wechselrichter das nicht einordnen – er
verbucht die zusätzliche, nicht erklärbare Energie fälschlich als
"Ladung aus dem Netz" und rechnet sich daraufhin einen negativen,
unsinnigen Hausverbrauch zusammen (sichtbar auch direkt im
Kostal-Portal/der Kostal-App für das einzelne Gerät). Das ist ein bekanntes
Verhalten bei Kostal-"Schwarm"-Installationen, nicht ein Fehler dieser App –
in der Kostal-eigenen Dokumentation für Mehr-Wechselrichter-Setups mit KSEM
wird deshalb ausdrücklich empfohlen, alle Geräte UND das KSEM ins Kostal
Solar Portal einzupflegen, weil nur dort korrekt aggregiert wird.

Der Netzbezug/die Einspeisung (`Grid_P`) ist davon dagegen **nicht**
betroffen, sofern das jeweilige Gerät tatsächlich am echten Netzzähler
hängt (Energiemanagement-Sensorposition "Netzanschlusspunkt", meist über
KSEM) – das lässt sich empirisch bestätigen: der von einem so konfigurierten
Gerät gemeldete `Grid_P`-Wert stimmt mit den kumulierten Zählerständen
(`devices:local:powermeter/Imp_E`/`Exp_E`) und der Anzeige im Kostal-Portal
überein. Ein zweites Gerät ohne eigenen Zähler ("kein Sensor verwendet" im
eigenen Energiemanagement) liefert dagegen keinen sinnvollen `Grid_P`-Wert
und darf nicht mit summiert werden.

### Die Lösung dieser App

In `config/inverters.json` lässt sich pro Gerät festlegen, ob es den echten
Netzzähler hat:

```json
[
  { "id": "wr1", "name": "Dach Süd (Batterie)", "host": "...", "password": "...", "has_grid_meter": true },
  { "id": "wr2", "name": "Dach Nord",            "host": "...", "password": "...", "has_grid_meter": false }
]
```

Genau **ein** Gerät sollte `has_grid_meter: true` haben (Standard, falls
weggelassen: `true` – bei nur einem konfigurierten Gerät entsprechend
unkritisch). Sobald mindestens ein Gerät explizit `false` ist, ändert sich
für die "Alle (Summe)"-Ansicht die Berechnung:

- **PV-Leistung** (Anzeige) wird weiterhin über alle Geräte summiert (jedes
  Gerät kennt zuverlässig nur seine eigenen PV-Strings).
- **Batterieleistung** (Anzeige) wird ebenfalls über alle Geräte summiert
  (nur das Gerät mit Batterie liefert überhaupt einen Wert).
- **Netzbezug/Einspeisung** werden NICHT summiert, sondern nur vom als
  `has_grid_meter: true` markierten Gerät übernommen.
- **Hausverbrauch** wird nicht mehr aus den (potenziell falschen)
  `Home_P`-Werten der Geräte summiert, sondern aus der Energiebilanz neu
  berechnet – bevorzugt über die AC-seitige Nettoleistung jedes Geräts
  (`devices:local:ac/P`, intern `ac_power_w`): `Hausverbrauch = AC-Leistung
  gesamt + Netzbezug − Einspeisung`. Das ist genauer als eine Rechnung mit
  der PV-**DC**-Erzeugung (die vor den geräteeigenen
  Umwandlungsverlusten liegt und diese sonst fälschlich als Hausverbrauch
  erscheinen lässt) und schließt das eigene Batterieladen/-entladen jedes
  Geräts automatisch mit ein. Für Messwerte von **vor** diesem Feature
  (`ac_power_w` noch nicht erfasst) greift als Fallback die ältere,
  etwas ungenauere Variante: `PV gesamt (DC) + Netzbezug − Einspeisung +
  Batterieleistung` (Batterieleistung positiv = Entladen, negativ = Laden).

Ohne diese Konfiguration (Standardfall: ein einzelnes Gerät, oder alle
Geräte unverändert `true`) bleibt das bisherige Verhalten (einfache Summe)
unverändert erhalten – es ändert sich nichts an bestehenden
Ein-Geräte-Installationen.

Diese korrigierte Berechnung gilt für Hausverbrauch, Netzbezug und
Einspeisung **überall im Dashboard** – auch in den Live-Kacheln, dem
Hauptdiagramm, dem Tagesvergleich und dem Tagesverbrauch, und zwar
unabhängig davon, welcher Tab oben (welches Einzelgerät oder "Alle
(Summe)") gerade ausgewählt ist. Grund: Hausverbrauch/Netzbezug/Einspeisung
sind hausweite Größen, die sich keinem einzelnen Wechselrichter sinnvoll
zuordnen lassen – der eigene, potenziell falsche Rohwert eines einzelnen
Geräts wird daher nie mehr angezeigt. Nur die PV-Erzeugung (und, falls
vorhanden, die Batterie) bleiben bei einem ausgewählten Einzelgerät auch
dessen eigene Werte.

Falls die Batterie-Vorzeichen-Konvention bei einem Gerät umgekehrt sein
sollte (positiv = Laden statt Entladen), zusätzlich
`"battery_power_inverted": true` bei diesem Gerät setzen (wirkt sich nur
auf den [DC-Fallback](#die-lösung-dieser-app) aus).

Ohne passende Konfiguration bei mehreren Geräten gibt die App beim Start
eine Warnung in den Logs aus (`docker compose logs -f`).

**Wichtig:** Ob die korrigierte Berechnung greift, hängt nur von der
Konfiguration ab (`has_grid_meter`), nicht davon, ob der nicht gemessene
Wechselrichter für den gerade betrachteten Zeitraum tatsächlich Messwerte
in der Datenbank hat. Hatte dieser z.B. an einem bestimmten Tag einen
Ausfall (keine gespeicherten Werte), wird für diesen Tag trotzdem die
korrigierte Formel verwendet (nur eben ohne dessen PV-/Batteriebeitrag,
da dafür schlicht keine Daten vorliegen) – nicht die rohe, potenziell
falsche Home_P-Summe des Master-Geräts alleine.

**Restungenauigkeit:** Auch mit der AC-basierten Formel bleibt eine kleine
Abweichung (in der Praxis meist niedriger einstelliger Prozentbereich der
Gesamtleistung) möglich, weil Netzzähler (KSEM) und die AC-Sensoren der
einzelnen Wechselrichter nicht exakt zeitsynchron messen und PV-Erzeugung
sich (z.B. bei Wolken) innerhalb von Sekunden ändern kann – das ist eine
grundsätzliche Grenze verteilter Messtechnik, kein Fehler dieser
Berechnung. Da Hausverbrauch physikalisch nie negativ sein kann, wird ein
durch diese Restungenauigkeit rechnerisch leicht negativer Wert immer auf
0 begrenzt (nie als negative Zahl angezeigt) – das gilt für Live-Kacheln,
alle Diagramme und die Tagesverbrauch-Aufteilung nach PV/Speicher/Netz
gleichermaßen.

### Diagnose: welches Gerät hat den echten Zähler?

Mit dem mitgelieferten Diagnose-Werkzeug lassen sich die Rohwerte eines
Geräts direkt einsehen (rein lesend, verändert nichts):

```bash
docker compose exec kostal-monitor python -m app.debug_live --device-id wr1
```

Besonders relevant: `devices:local/Grid_P` (sollte mit dem echten
Netzbezug/der Einspeisung im Kostal-Portal übereinstimmen – am besten
gleichzeitig geöffnet halten) sowie `devices:local:powermeter/*` (falls
vorhanden: das ist meist der direkt durchgereichte KSEM-Wert, zur
Gegenprobe). Stimmen diese Werte mit der Portal-Anzeige überein, ist das
Gerät der richtige Kandidat für `has_grid_meter: true`.

### Diagnose: unplausibler Wert an einem vergangenen Tag

`debug_live.py` zeigt nur AKTUELLE Werte. Wirkt eine Kennzahl für einen
vergangenen Tag unplausibel (z.B. "0 kWh aus PV, komplett aus dem
Speicher" an einem Tag, an dem das kaum sein kann), zeigt
`debug_day.py` die dafür gespeicherten Rohmesswerte je Gerät (inkl. Anzahl
fehlender Werte) sowie die daraus berechnete "Alle (Summe)"-Bilanz und die
Tagesverbrauch-Aufteilung – also genau das, was auch das Dashboard für
diesen Tag anzeigen würde:

```bash
docker compose exec kostal-monitor python -m app.debug_day --date 2026-07-11
```

### Datenlücken: keine Interpolation über große Zeitlücken hinweg

Mit `debug_day.py` wurde ein konkreter Fall gefunden: an einem Tag mit
vielen fehlenden Netzbezugswerten (Zähler-Abfrage zeitweise fehlgeschlagen)
ergab die Tagessumme über 100 kWh PV-Ertrag für eine deutlich kleinere
Anlage – die Ursache war, dass `integrate_kwh()` (die Trapezregel-Funktion
hinter allen kWh-Summen dieser App) den letzten bekannten Leistungswert
über mehrstündige Datenlücken hinweg linear fortgeschrieben hat, statt die
Lücke als "unbekannt" zu behandeln. Ab jetzt wird ein Intervall zwischen
zwei Messpunkten, das mehr als 30 Minuten auseinanderliegt, nicht mehr
interpoliert, sondern übersprungen (trägt 0 zur Summe bei) – das
unterschätzt die tatsächliche Energiemenge in der Lücke leicht, ist aber
deutlich näher an der Wahrheit als eine grobe Fortschreibung über Stunden.
Betrifft alle kWh-Summen der App (Tagesverbrauch, PV-Ertrag,
Tagesvergleich, "heute"-Kacheln als Fallback), nicht nur die neue
PV/Speicher/Netz-Aufteilung.

### Neues Feld ac_power_w (automatische Datenbank-Migration)

Für die AC-basierte Hausverbrauchs-Berechnung erfasst die App seit diesem
Update zusätzlich `devices:local:ac/P` je Wechselrichter (`ac_power_w`). Die
bestehende `readings`-Tabelle wird beim nächsten Start automatisch um diese
Spalte ergänzt (einfaches `ALTER TABLE`, keine bestehenden Daten gehen
verloren oder werden verändert) – ein normales
`docker compose build --pull && docker compose up -d` reicht aus. Für Messwerte von vor diesem Update bleibt das Feld
leer (`NULL`); für diese greift automatisch die [ältere Fallback-Formel](#die-lösung-dieser-app).

### Neue Felder pv1_power_w/pv2_power_w/pv3_power_w (rein informativ)

Zusätzlich zum bereits vom Wechselrichter aufsummierten `pv_power_w`
(`_virt_`/`pv_P`) erfasst die App seit diesem Update auch die Leistung je
einzelnem PV-String (`devices:local:pv1/pv2/pv3`, jeweils `P`). Das dient
aktuell nur der Datensammlung für eine spätere Analyse bzw. eine mögliche
stringgenaue Prognose – **keine bestehende Berechnung nutzt diese Felder**,
sie fließen also nirgends in Anzeigen oder die Prognose mit ein. Migration
und Rückwirkungslosigkeit für Bestandsdaten wie bei `ac_power_w` oben (NULL
für ältere Zeilen, kein Datenverlust). Fehlt ein String am Gerät (z.B. nur
2 belegte Eingänge) oder unterstützt die Firmware den Datenpunkt nicht,
bleibt das jeweilige Feld dauerhaft `NULL`, ohne einen Fehler auszulösen.
Bei Installationen, bei denen PV3 tatsächlich die Batterie ist (siehe
[PV-Ertrag = reine PV-Erzeugung](#pv-ertrag--reine-pv-erzeugung) weiter
unten bzw. `aggregation.pure_pv_power_w`), spiegelt `pv3_power_w`
entsprechend die Batterieleistung wider, nicht echte PV-Erzeugung.

## Kennzahlen: PV-Ertrag, Hausverbrauch & Einspeisung – wie sie berechnet werden

Damit dieselbe Größe überall denselben Wert zeigt, gelten feste Regeln.

### PV-Ertrag = reine PV-Erzeugung

Der PV-Ertrag (Kachel „PV-Ertrag heute", Wechselrichter-Tabelle,
PV-Ertrag-Übersicht je Zeitraum, Kurve „PV-Leistung" im Leistungsverlauf und
der Mail-Report) ist die **reine Erzeugung der PV-Module**, integriert aus
der Momentanleistung (Trapezregel).

Bewusst **nicht** der geräteeigene Tageszähler `Statistic:Yield:Day`: dieser
misst den *Wechselrichter-Ausgang* und enthält bei Hybrid-Geräten auch die
Batterieentladung. Er zeigt deshalb nachts einen „PV-Ertrag" > 0, obwohl die
Module nichts erzeugen.

**Batterie am PV3-String:** Hängt die Batterie am dritten PV-Eingang (PV3),
steckt ihre Leistung bereits in `pv_power_w` (= pv1 + pv2 + pv3). Die reine
PV wird deshalb als `pv_power_w − battery_power_w` berechnet. Beide Werte
werden roh gespeichert, die Subtraktion ist damit vorzeichensicher
(unabhängig von Laden/Entladen) und auf ≥ 0 begrenzt; nachts ergibt sich so
0. Der Gesamtwert („Alle (Summe)") ist die Summe der Wechselrichter, da PV
additiv ist.

### Einspeisung im Leistungsverlauf (Tagesansicht): kumuliert statt Momentanwert

Alle Kurven im Leistungsverlauf zeigen die Momentanleistung (Watt) - außer
der Einspeisung in der **Tagesansicht** ("24 Std"): dort wächst sie
kumulativ seit Mitternacht (kWh, eigene rechte Achse), damit man z.B. um
13:30 Uhr direkt ablesen kann, wie viel an diesem Tag bereits insgesamt
eingespeist wurde, statt nur die aktuelle Momentanleistung zu sehen. Die
Kumulation läuft im Frontend per Trapezregel (`cumulativeKwhSeries()` in
`app.js`) und folgt derselben 30-Minuten-Lückenregel wie
`aggregation.integrate_kwh()` im Backend: ein Intervall zwischen zwei
Messpunkten, das länger als 30 Minuten auseinanderliegt, wird nicht
überbrückt, die Summe bleibt dort einfach stehen. In der Wochen-/Monats-/
Jahresansicht bleibt die Einspeisungskurve unverändert eine Momentanleistung
wie die übrigen Kurven.

### Gerätezähler vs. Integration

Für Hausverbrauch (`Statistic:EnergyHome:Day`) und Einspeisung/Netz wird der
geräteeigene Tageszähler als maßgeblich genutzt, sofern vorhanden. Fehlt er
(z.B. bei per Logdaten-Import eingespielten Altdaten), wird aus den
gespeicherten Momentanleistungen integriert. Die Integration ist eine
Näherung und kann um wenige Prozent vom Zählerwert abweichen.

### Hausverbrauch nach Quelle

Die Aufschlüsselung des Hausverbrauchs in PV / Batterie / Netz wird immer per
Integration aus der Energiebilanz gebildet und summiert sich (bis auf
Rundung) zum Hausverbrauch des Tages. Bei **mehreren** Wechselrichtern nutzen
sowohl die Kachel „Hausverbrauch heute" als auch die Aufschlüsselung dieselbe
integrierte, korrigierte Hausbilanz und stimmen überein. Bei **nur einem**
Wechselrichter kann die Kachel (Gerätezähler) minimal von der Summe der drei
Anteile (Integration) abweichen – zwei legitime Methoden derselben Größe.

**Batterie am PV3-String:** Die Aufteilung leitet den Batterie-Anteil aus der
Energiebilanz her (`home + feed_in − PV − grid_draw`) – dabei **muss** die
*reine* PV eingesetzt werden, nicht der rohe `pv_power_w`. Hängt die Batterie
am PV3-String (siehe oben), steckt ihre Leistung bereits in `pv_power_w`; mit
dem rohen Wert kürzt sich die Formel algebraisch immer exakt zu 0
(`home + feed_in − pv_power_w − grid_draw` = `home + feed_in − reine_PV −
battery_power_w − grid_draw`, und der verbleibende Teil ist per Definition
`battery_power_w`) – jegliche Speicherentladung wäre dann fälschlich
vollständig der Solarerzeugung zugeschlagen worden, statt als eigener Anteil
zu erscheinen. Der Autarkiegrad selbst (Anteil PV **+** Batterie am
Hausverbrauch) ist von diesem Fehler nicht betroffen, da sich die
Fehlzuordnung zwischen den beiden Anteilen beim Summieren wieder aufhebt –
nur die Aufschlüsselung „aus Solar" vs. „aus Batterie" (Tagesvergleich-Kurven
und gestapelter Tagesverbrauch-Balken) zeigte zu wenig bzw. gar keinen
Batterie-Anteil.

### Speicherbilanz je Zeitraum: geladen und entnommen getrennt

Die Übersicht zeigt für jeden der neun Zeiträume auch, wie viel Energie in
den Speicher **geladen** und wie viel aus ihm **entnommen** wurde
(`/api/readings/battery-summary`).

Beide Werte werden direkt aus der gemessenen Batterieleistung integriert –
bewusst nicht aus der Energiebilanz (`home + feed_in − pv − grid_draw`), die
für die Aufschlüsselung des Hausverbrauchs nach Quelle genutzt wird: die
Batterieleistung ist ein direkt gemessener Wert und liegt auch dann vor, wenn
Haus- oder Netzwerte zu einem Zeitpunkt fehlen.

Zwischen Messpunkten wird die Leistung linear interpoliert. Wechselt ihr
Vorzeichen, wird das Intervall am Nulldurchgang in Laden und Entladen
geteilt. Beispiel: Von −4 kW auf +4 kW in 15 Minuten ergeben sich je
0,25 kWh Laden und Entladen. Auch lokale Tagesgrenzen werden aufgeteilt;
Lücken über 30 Minuten bleiben unbekannt. Geräte mit umgekehrter
Vorzeichen-Konvention werden über `battery_power_inverted` korrigiert.
Beide Richtungen werden gemeinsam verarbeitet. Versionierte Cache-Schlüssel
berücksichtigen die Formel und die Vorzeichen-/Zeitzonenkonfiguration.

### Warum die Zeitraum-Übersichten nicht exakt aufgehen

Naheliegende Erwartung: PV-Ertrag = Einspeisung + Hausverbrauch +
Speicherladung. Diese Rechnung geht systematisch **nicht** genau auf, auch
nicht bei 100 % Autarkie – und das ist korrekt so:

- Der **PV-Ertrag** ist die DC-Erzeugung der Module (pv1 + pv2), also der
  Wert **vor** dem Wechselrichter.
- **Einspeisung** und **Hausverbrauch** sind AC-Größen **hinter** dem
  Wechselrichter, gemessen am Netzanschluss bzw. vom Gerät gemeldet.
- Dazwischen liegen die DC→AC-Wandlungsverluste (typischerweise einige
  Prozent) und beim Speicher zusätzlich die Ladeverluste.

Die Differenz `PV-Ertrag − Einspeisung − Direktverbrauch − Speicherladung`
ist keine allgemeine Verlustmessung: Netzladung erhöht die Speicherladung,
und Einspeisung kann auch aus dem Speicher stammen. Messlücken und
unterschiedliche Messgrenzen beeinflussen die Bilanz ebenfalls. Die
Speicherzeilen zeigen deshalb Energieflüsse, keinen Speicherwirkungsgrad.

Zusätzlich zu beachten: die Kachel „PV-Ertrag heute" und die Zeile
„PV-Ertrag gesamt / Heute" sind zwei legitime Methoden derselben Größe (siehe
„Gerätezähler vs. Integration" oben) und können daher leicht voneinander
abweichen.

## Performance: Core-Select mit nur den benoetigten Spalten fuer Bulk-Zeitraum-Anfragen

Alle Endpunkte/Funktionen, die Rohmesswerte fuer einen Zeitraum laden und
direkt an eine Aggregationsfunktion weiterreichen (`/api/readings/history`,
`/day-profile`, `/daily-totals`, `/hourly-per-device`,
`/battery-soc-history` sowie `daily_summary._load_readings_range` - Letztere
die Grundlage ALLER Zeitraum-Uebersichten oben) nutzen `select(*cols)` mit
nur den tatsaechlich benoetigten Spalten statt `select(Reading)`. Zwei
unabhaengige Effekte tragen dazu bei, beide gemessen an einer synthetischen
Datenbank mit realistischer Groesse (2 Wechselrichter, 15s-Polling,
~4,6 Mio. Zeilen):

1. **ORM-Objekterzeugung vermeiden.** `select(Reading)` liefert
   vollstaendige SQLAlchemy-ORM-Objekte (Identity-Map, alle 20+ Spalten
   materialisiert, aenderbar/loeschbar) - eine Core-Query liefert
   leichtgewichtige `Row`-Objekte mit denselben Attributen. Fuer eine
   90-Tage-Anfrage (~1 Mio. Zeilen) brauchte `select(Reading)` **>20
   Sekunden**, ein reiner SQL-Scan derselben Daten dagegen **~1 Sekunde** -
   die ORM-Objekterzeugung war mit Abstand der teuerste Teil, nicht die
   Datenbankabfrage selbst. Ein SQLite- oder gar ein Wechsel auf ein
   Client-Server-DBMS haette an diesem Engpass nichts geaendert, da die
   Datenbank selbst nie das Problem war.
2. **Nur benoetigte Spalten laden.** `Reading` hat ueber 20 Spalten (drei
   PV-String-Werte, drei Tageszaehler, device_name, ...), von denen die
   meisten Aufrufer nur eine Handvoll brauchen (typischerweise
   `HISTORY_FIELDS` - sechs Leistungsfelder - plus device_id/timestamp).
   Eine erste Version dieser Umstellung nutzte trotzdem `select(Reading.
   __table__)` (alle Spalten, nur ohne ORM-Mapping) - das spart bereits
   die ORM-Objekterzeugung, laedt aber weiterhin unnoetige Spalten mit. Bei
   ~4,2 Mio. Zeilen (ein Jahr, 2 Geraete) machte allein das nochmal einen
   Faktor **~2x** aus (gemessen: ~72s vs. ~35s fuer denselben Datensatz, im
   selben Lauf). Zusammengenommen sinkt eine 90-Tage-Anfrage von
   `select(Reading)` auf `select(*cols)` um schaetzungsweise das
   **10-15-fache**.

Diese Umstellung ist rein mechanisch und aendert keine Berechnungslogik:
die betroffenen Aggregationsfunktionen (`aggregate_per_device`,
`day_profile`, `integrate_kwh`, ...) greifen ausschliesslich per `getattr()`
auf einzelne Felder zu - das funktioniert mit Core-`Row`-Objekten identisch
zu ORM-Objekten (siehe `test_readings_query_perf.py` fuer den
Korrektheitsnachweis). Stellen, die geladene Zeilen nachtraeglich AENDERN
(z.B. `import_logdata.import_rows()`, das bestehende Zeilen per `setattr()`
nachtraeglich befuellt) bleiben bewusst bei `select(Reading)`, da Core-
`Row`-Objekte unveraenderlich sind.

**Kaltstart-Kosten nach einer Formelaenderung bleiben unabhaengig davon
bestehen:** `build_battery_energy_summary()` (siehe "Speicherbilanz je
Zeitraum" oben) verwendet einen versionierten Cache-Schluessel
(`battery:v2:...`), der bei einer Korrektur der Berechnungsformel bewusst
NICHT mit alten (nach der alten, fehlerhaften Formel berechneten)
Cache-Eintraegen kollidiert. Nach einem Update, das die Formel aendert,
muss die komplette Historie (Standard: seit Anfang des Vorjahres) daher
einmalig neu berechnet werden, bevor der Cache wieder greift - je nach
Datenmenge kann dieser EINMALIGE erste Seitenaufruf spuerbar dauern,
folgende Aufrufe sind wieder schnell (siehe "Performance:
Energie-Zeitraum-Cache" unten).

**Nicht umgesetzt: numpy-Vektorisierung der Trapezregel-Integration.**
Naheliegender naechster Schritt waere gewesen, die Python-Schleife in
`integrate_kwh()` mit numpy zu vektorisieren (numpy ist bereits eine
Abhaengigkeit, siehe `energy_forecast.py`). Gemessen ueber mehrere
Groessenordnungen (5 bis 4,2 Mio. Punkte) war das jedoch durchgehend
**langsamer** als die bestehende reine Python-Schleife - bis zu 9x bei
sehr vielen Punkten. Grund: der Engpass ist dort nicht die Arithmetik
(billig, da nur eine Trapezformel), sondern die Umwandlung von Python-
`datetime`-Objekten in numpy-Arrays, die pro Element mehr kostet als die
vektorisierte Rechnung einspart. Deshalb weiterhin eine reine
Python-Schleife.

## Performance: Energie-Zeitraum-Cache

Die Zeitraum-Übersichten (PV-Ertrag, Einspeisung und Speicher
laden/entladen von "heute" bis "letztes Jahr") integrieren die Rohmesswerte je Kalendertag. Damit das
Dashboard sie nicht bei jeder automatischen Aktualisierung (alle 5 Minuten)
komplett neu aus sämtlichen Rohmesswerten seit Anfang des Vorjahres
berechnen muss (bei 15s-Poll-Intervall potenziell mehrere Millionen Zeilen
pro Anfrage), werden abgeschlossene (vergangene) Kalendertage in der
Tabelle `daily_energy_cache` zwischengespeichert - nur "heute" (der noch
laufende, sich ändernde Tag) wird bei jeder Anfrage frisch berechnet.

Ein [nachträglicher Logdaten-Import](DATA_IMPORT.md), der rückwirkend Messwerte
für vergangene Tage ergänzt, invalidiert automatisch die Cache-Einträge
der Tage mit neuen oder ergänzten Messwerten (siehe `app/auto_import.py`),
damit sich geänderte Altdaten auch tatsächlich in den Übersichten
niederschlagen.

Fehlende Tage berechnet immer nur eine Anfrage, und zwar in Blöcken von
höchstens sieben Tagen. Gleichzeitige Anfragen warten und lesen danach den
Cache. Das begrenzt den Speicherbedarf, wenn das Dashboard nach einem Import
mehrere Auswertungen auf einmal abruft.

Dass lesende Zugriffe (Dashboard/API) und der alle paar Sekunden
schreibende Poller sich nicht gegenseitig blockieren, erledigt PostgreSQL
von sich aus (MVCC) – dafür ist nichts zu konfigurieren. Hinzu kommt ein
Index rein auf `readings.timestamp`: der zusammengesetzte Index beginnt mit
`device_id` und hilft Abfragen ohne Geräte-Filter kaum.

### Performance: Stündlicher PV-Historie-Cache (Prognosekontrolle)

Analog zum Energie-Zeitraum-Cache oben, nur auf Stundenebene statt
Kalendertagen: `/api/forecast/accuracy` und `/api/forecast/yesterday`
(Prognosekontrolle) vergleichen gespeicherte Stundenprognosen mit der
tatsächlichen PV-Leistung je Wechselrichter. Ohne Cache müsste dafür bei
jedem Dashboard-Reload (der Prognose-Tab wird im Hintergrund vorgeladen,
danach alle 30 Minuten erneut) das komplette Vergleichsfenster (Standard 30
Tage) erneut aus den Rohmesswerten zu Stundenmittelwerten aggregiert
werden. Abgeschlossene (vollständig vergangene) Stunden werden deshalb in
der Tabelle `hourly_pv_cache` zwischengespeichert (siehe
`energy_forecast.load_hourly_pv_history`); nur die gerade laufende Stunde
wird weiterhin bei jedem Aufruf frisch berechnet. Ein nachträglicher
[Logdaten-Import](DATA_IMPORT.md) invalidiert auch diesen Cache automatisch
für die betroffenen Tage (`energy_forecast.invalidate_hourly_pv_cache`,
aufgerufen aus `app/auto_import.py`).

### Prognose-Balkendiagramme (Heute/Morgen/Gestern): Aufschlüsselung je Wechselrichter

Die stündlichen Prognose-Balkendiagramme (Tab "Prognose", Ansichten "Heute",
"Morgen" und "Gestern") zeigen im Gesamt-Tab ("Alle") nicht mehr nur einen
einzigen kombinierten Prognose- bzw. Tatsächlich-Balken je Stunde, sondern
einen eigenen, gestapelten Balken je Wechselrichter - analog zur
bestehenden Aufschlüsselung im Wechselrichter-Vergleich
(`refreshHourlyCompareChart()`). So lässt sich direkt ablesen, welches
Gerät wie viel zur jeweiligen Stunde beigetragen hat, ohne erst manuell
zwischen den Wechselrichter-Tabs wechseln zu müssen.

Grundlage dafür sind die pro Gerät bereits vorhandenen Felder in
`ForecastHourOut.devices[]` bzw. `ForecastYesterdayHourOut.devices[]`
(Backend liefert diese Aufschlüsselung längst mit, siehe
`backend/app/schemas.py`) sowie - für "heute" - die Ist-Werte aus
`/api/readings/hourly-per-device` je Gerät und Stundenbucket. Die
Balken je Gerät werden über `dataset.stack` in zwei Gruppen gestapelt
("expected" für die Prognose, "actual" für den gemessenen Ertrag), der
Tooltip-Footer nennt zusätzlich die jeweilige Gesamtsumme über alle Geräte
(siehe `buildForecastDeviceDatasets()`/`forecastStackFooter()` in
`frontend/app.js`). Für "morgen" entfällt der "actual"-Stapel naturgemäß,
da dieser Tag noch nicht stattgefunden hat.

Ist dagegen ein einzelner Wechselrichter über die Tabs ausgewählt, bleibt
es unverändert beim bisherigen, einzelnen Floating-Bar-Balken (Prognose
inkl. gelerntem Spannbereich) plus einem "Tatsächlich"-Balken - die
Pro-Geräte-Aufschlüsselung wäre dort redundant, da schon auf ein Gerät
gefiltert ist.

### Prognosekontrolle: Genauigkeit mit Toleranz statt auf das Watt genau

`accuracy_percent` (siehe `backend/app/forecast_evaluation.py`) misst, wie
gut die stündliche Prognose mit dem tatsächlichen Ertrag übereinstimmt:
100 % minus (Summe der absoluten stündlichen Fehler ⁄ tatsächlicher
Ertrag). Bewusst die Summe der Beträge je Stunde statt der Netto-Differenz
über den Tag - sonst würde ein Tag mit vormittags zu hoher und nachmittags
zu niedriger Prognose fälschlich als treffsicher gelten, nur weil sich die
Fehler beim Aufsummieren gegenseitig aufheben.

Eine Wetterprognose kann und soll aber nicht auf das Watt genau treffen -
das wäre eine unrealistische Erwartung an das Modell. Deshalb zieht
`_tolerant_hour_error_w()` von jedem stündlichen Fehler zunächst eine
Toleranz ab, bevor er überhaupt in die Genauigkeit einfließt: das Maximum
aus einem festen Sockel (100 W, deckt Mess-/Rundungsrauschen bei kleinen
Leistungen ab) und 5 % des tatsächlichen Stundenwerts (skaliert mit der
Anlagengröße/Tageszeit). Eine Stunde, die z. B. nur 80 W daneben lag,
zählt dadurch als vollständig getroffen.

Wichtig: das betrifft ausschließlich `accuracy_percent`. Die tatsächliche,
ungefilterte Abweichung (`difference_kwh`/`difference_percent`) bleibt
davon unberührt und wird nirgends verschleiert - nur die Genauigkeits-
Kennzahl selbst bewertet nicht mehr unrealistisch streng.

### Prognosekontrolle: "im Rahmen"-Markierung (reine Anzeige-Toleranz)

Zusätzlich zur obigen (echten) Toleranz in `accuracy_percent` markiert das
Frontend (`isDeviationWithinDisplayTolerance()` in `app.js`) Tage bzw.
"Heute (bisher)", deren *Netto*-Abweichung innerhalb einer eigenen, rein
kosmetischen Anzeige-Toleranz liegt, zusätzlich mit dem Hinweis "im
Rahmen" - das Maximum aus einem festen Sockel (0,5 kWh, damit auch kleine
Tage profitieren) und 10 % des erwarteten Tageswerts. Diese Anzeige-
Toleranz ist unabhängig von der obigen Berechnung und ändert keine Zahlen
- sie kann inzwischen seltener zusätzlich etwas anzeigen, weil bereits
kleine Abweichungen durch die echte Toleranz oben oft schon zu 100 %
Genauigkeit führen.

## Jahresvergleich: PV-Erzeugung je Kalendermonat oder -woche, mehrere Jahre übereinandergelegt

Im "Verlauf"-Tab (Unteransicht "Jahresvergleich") lässt sich die gesamte
PV-Erzeugung mehrerer Jahre direkt vergleichen: pro Jahr eine Kurve auf
einer gemeinsamen, festen Januar–Dezember- (oder KW1–53-)Achse, statt
wie sonst üblich einer fortlaufenden Zeitachse. Hausweite Größe (kein
Wechselrichter-Filter), wie Tagesverbrauch/Autarkiegrad. Die
Autarkiegrad-Ansicht (siehe oben) folgt demselben Muster, nur für den
Autarkiegrad statt den PV-Ertrag.

Bei mehreren Wechselrichtern gibt es zusätzlich die Darstellung "Je
Wechselrichter" (Parameter `per_device=true`): pro Monat bzw. Woche steht
eine Säule je Jahr nebeneinander, in der die Wechselrichter gestapelt sind.
Jedes Jahr behält seine Jahresfarbe, die Wechselrichter erscheinen als
hellere bzw. dunklere Variante davon – so bleibt sowohl das Jahr als auch das
Gerät an der Farbe erkennbar. Die Werte je Gerät stammen aus denselben
Tages-Cache-Einträgen wie "Erzeugung je Tag" (je Gerät ein Schlüssel
`pv_yield:dev:<Hash der Geräte-ID>`).

`build_yearly_comparison()` (`daily_summary.py`) nutzt denselben
Tages-Cache (`_cached_daily_totals`, Feld `"pv_yield"`) wie die
PV-Ertrag-Zeitraumübersicht - beide teilen sich dieselben zwischen-
gespeicherten Tageswerte, es wird also nichts doppelt berechnet.
`build_autarky_yearly_comparison()` nutzt entsprechend denselben
Tages-Cache wie die Autarkiegrad-heute-Kachel/`daily-home-breakdown`
(`_cached_home_source_breakdown`).

### Feste Positionen statt weggelassener Lücken

Sowohl der PV-Ertrag- als auch der Autarkiegrad-Jahresvergleich liefern
für jedes Jahr immer ein volles 12er- (Monate) bzw. 53er-Array (ISO-
Kalenderwochen), mit `null` an Positionen ohne Daten - anders als z.B. die
tägliche Home-Breakdown-Übersicht, die Tage ganz ohne Messdaten einfach
weglässt. Grund: nur so haben alle Jahre exakt dieselbe Achse und lassen
sich im Liniendiagramm direkt übereinanderlegen - ein Jahr, das bei "Mär"
einfach fehlen würde (statt `null` zu sein), würde die folgenden Monate
der anderen Jahre gegenüber falsch verschieben.

### Wochen-Granularität: ISO-Kalenderwoche, nicht Kalenderjahr

Bei der Ansicht "Wochen" wird nach `date.isocalendar()` gruppiert (ISO-
Jahr + ISO-Kalenderwoche), nicht nach `date.year`. Das ist wichtig an
Jahresgrenzen: der 30.12.2024 liegt z. B. bereits in ISO-Woche 1 des
Jahres **2025** (`date(2024, 12, 30).isocalendar()` → `(2025, 1, 1)`),
obwohl sein Kalenderjahr noch 2024 ist. Würde stattdessen nach
Kalenderjahr gruppiert, würde dieser Tag fälschlich der letzten Woche von
2024 statt KW 1/2025 zugerechnet.

### Maximal 5 Jahre gleichzeitig

Der Endpoint `/api/readings/yearly-comparison` begrenzt den Parameter
`years` auf 1-5 (mehr Jahre gleichzeitig wären mit der festen Farbpalette
kaum noch unterscheidbar). Im Frontend sind über die Buttons 1/2/3
(Standard)/5 Jahre wählbar. Die Werte-Anzeige (Tooltip/Hover) ist am
Desktop immer an (siehe `chartEvents()`), auf Touch-Geräten aus.

## Speicherstand: Ladezustand (SoC) über die Zeit, je Gerät eine eigene Kurve

Im "Verlauf"-Tab (Unteransicht "Speicherstand") zeigt ein Liniendiagramm
den Ladezustand (State of Charge, %) des Batteriespeichers über die Zeit.
Der Wert (`battery_soc_percent`, siehe `plenticore_client.py`,
`devices:local:battery/SoC`) wird bei jeder Messung ohnehin schon
gespeichert - dieses Diagramm macht ihn erstmals sichtbar.

Wie der Tagesvergleich zeigt die Standardansicht nur den aktuellen Tag auf
einer festen 00:00–24:00-Achse; über die Buttons sind zusätzlich 2, 3, 7
oder 14 Tage wählbar - dann als eigene, übereinandergelegte Kurven auf
derselben Achse (nicht als eine fortlaufende Linie über mehrere Tage
hinweg), damit sich einzelne Tage direkt vergleichen lassen. Die Farbe
richtet sich wie beim Tagesvergleich nach der Aktualität des Tages (heute
= erster Palettenton, gestern = zweiter, ...), nicht nach dem Gerät; bei
mehreren Geräten mit Batterie unterscheidet stattdessen der Strichstil
(durchgezogen/gestrichelt) die Geräte innerhalb derselben Tagesfarbe. Die
Werte-Anzeige (Tooltip/Hover) ist am Desktop immer an.

### Warum hier NICHT wie sonst kombiniert/summiert wird

Bei mehreren konfigurierten Wechselrichtern werden Hausverbrauch, PV- und
Batterieleistung im Leistungsverlauf normalerweise zu einer Gesamtgröße
kombiniert (`combine_devices()`, siehe Abschnitt "Mehrere Wechselrichter"
oben). Für den Ladezustand ist das nicht sinnvoll: ein Prozentwert darf
nicht über mehrere Geräte aufsummiert werden (zwei Batterien bei je 50 %
wären zusammen nicht "100 %", ein einzelnes Gerät bei 50 % nicht die
Hälfte eines Durchschnitts mehrerer Geräte ohne Gewichtung nach
Kapazität, die dem System gar nicht bekannt ist).

Der Speicherstand-Verlauf verwendet deshalb eine eigene, von
`HISTORY_FIELDS`/`combine_devices()` unabhängige Aggregation
(`build_battery_soc_day_series()` in `aggregation.py`, analog zu
`day_profile()`): jedes Gerät mit Batterie bekommt seine eigene Kurve.
Geräte ganz ohne SoC-Messwert im betrachteten Zeitraum (z. B. weil sie
keine Batterie haben) tauchen in der Antwort gar nicht erst auf - es gibt
also keine leere/flache Phantom-Kurve für batterielose Wechselrichter.
