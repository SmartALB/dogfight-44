# Dogfight '44

Ein leichtgewichtiges **WWII-Cockpit-Dogfight-Spiel** für den Browser (Three.js / WebGL & prozedurales Web Audio) – inspiriert von klassischen 3D-Flugkampf-Simulationen der späten 90er und frühen 2000er Jahre.

Läuft ohne Build-Schritt direkt im Browser (auch lokal per `index.html` oder gehostet über **GitHub Pages**).

## Features

- **6 historische WWII-Jagdflugzeuge** mit eigenem Flugverhalten, Trägheitsmoment, Bewaffnung und Panzerung:
  - **Spitfire Mk.IX** – wendiger Kurvenjäger, leichte Panzerung, 4× .303 MG + 2× 20mm Hispano
  - **Bf 109 G-6** – starke Steigrate, bissiger Abriss, mittlere Panzerung, 2× 13mm MG + 1× 20mm MG151
  - **P-51D Mustang** – höchste Kolbenmotor-Geschwindigkeit & Energieerhalt, mittlere Panzerung, 6× .50 cal
  - **Fw 190 A-8** – Sternmotor, extreme Rollrate, schwere Panzerung, 2× 13mm MG + 4× 20mm MG151
  - **P-47D Thunderbolt** – schweres 6,5-Tonnen-Sturzflug-Monster, sehr schwere Panzerung, 8× .50 cal
  - **Me 262 A-1a** – gepfeilter Strahljäger (~870 km/h), Boom-&-Zoom-Profil, 4× 30mm MK 108
- **Simulationsorientierte Flugphysik:** Energiemanagement (Steig-/Sturzflug), Strömungsabriss (Stall), G-Kräfte (Blackout/Redout), Motortemperatur & WEP (110 %), Kampfklappen und Luftkollisionen.
- **3D-Cockpit:** Reflexvisier, beweglicher Steuerknüppel und live aktualisierte analoge Instrumente (IAS, künstlicher Horizont, Höhenmesser, RPM, G-Meter, Temperatur, Stall-Warnlampe).
- **Trefferzonen-Schadensmodell:** Motor, Cockpit, linker/rechter Flügel, Leitwerk und Rumpf mit realistischen Folgen (Leistungsverlust, Ölrauch/Brand, Wegrollen, schwammige Steuerung) und unterschiedlichen Absturzursachen (Explosion, Motorbrand, Trudeln, Kontrollverlust).
- **3 Spielmodi:** Team-Arena (Alliierte vs. Achse), Jeder gegen Jeden (FFA) und Übungsmodus (Zieltraining mit unbewaffneten Zielmaschinen & Trefferquote).
- **3 Steuerungsarten** (jederzeit per `M` umschaltbar): Nur Tastatur, Maus-Joystick (Sim-Stick) und Maus-Zielsteuerung (Mouse-Aim) + Schub per Mausrad.
- **Prozedurales 3D-Audio:** Eigene Motor- und Waffensounds pro Flugzeugtyp, Doppler-Vorbeiflüge der anderen Maschinen, entferntes Waffenfeuer und vorbeizischende Geschosse.

## Steuerung

| Taste / Eingabe | Funktion |
|---|---|
| `W / S` oder `↑ / ↓` | Nick (Höhenruder) |
| `A / D` oder `← / →` | Roll (Querruder) |
| `Q / E` | Seitenruder |
| `R / F`, `Shift / Strg` oder **Mausrad** | Schub (über 100 % = WEP) |
| `Tab` | WEP (Notleistung 110 %) umschalten |
| `G` | Kampfklappen |
| `Leertaste` / `Linksklick` | Maschinengewehre (MG) |
| `X` / `B` / `Rechtsklick` | Kanonen (20mm / 30mm) |
| `T` / `Mittelklick` | Ziel vor dem Visier aufschalten |
| `M` | Steuerung wechseln (Tastatur / Maus-Stick / Mouse-Aim) |
| `C` | Ansicht wechseln (Cockpit / Verfolger) |
| `H` | Zielmarker & Vorhaltepunkt ein/aus |
| `U` | Ton stumm schalten |
| `P` / `Esc` | Pause / Hangar |

## Lokal starten

Einfach `index.html` direkt im Browser öffnen – es werden keine externen Server oder Pakete benötigt.

## Lizenz & Drittanbieter

- Projektcode: **MIT-Lizenz** (siehe [LICENSE](LICENSE)).
- Enthält `three.min.js` (Three.js, MIT-Lizenz, Copyright © Three.js Authors).
