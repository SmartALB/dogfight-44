'use strict';

// Shared by the flight model and the pilot's clean-aircraft prediction.
function pitchPressure(s, speed, qNorm) {
  const ratio = speed / s.cornerSpeed;
  const curve = 0.8 * (ratio < 1 ? ratio ** 1.6 : 1 / ratio);
  const low = s.stallSpeed * 1.25;
  const t = Math.max(0, Math.min(1, (speed - low) / (s.cornerMin - low)));
  return qNorm + (curve - qNorm) * t * t * (3 - 2 * t);
}

function cleanPitchRate(s, speed) {
  const q = Math.min(1.22, Math.max(0.18, (speed / s.cruiseSpeed) ** 1.35));
  const slow = Math.max(0, Math.min(1, (s.cruiseSpeed - speed) / (s.cruiseSpeed - s.stallSpeed)));
  const compression = Math.max(0.55, 1 - Math.max(0, speed - s.compressSpeed) / 140);
  return s.pitchRate * 0.84 * pitchPressure(s, speed, q) * compression *
    (1 + slow * (s.handling.slowPitch - 1));
}

/* ============================================================================
   1. AIRCRAFT SPECIFICATIONS (Simulation-oriented WWII stats)
   ============================================================================ */
// Handling profiles are gameplay tuning, not measured flight-test data.
// slowPitch/slowRoll: authority relative to normal at stall speed.
// torque: signed roll rate (rad/s) at full power in slow flight.
// spool: throttle response (1/s); rollFloor: minimum high-speed roll authority.
// Optional: rollStiffness [onset m/s, fade range m/s], lowBoost/highBoost
// (fractional thrust), cleanDrag (high-speed drag multiplier).
const AIRCRAFT_SPECS = {
  spitfire: {
    id: 'spitfire',
    handling: { slowPitch: 1.18, slowRoll: 1.10, torque: -0.035, spool: 7, rollFloor: 0.55 },
    serviceCeiling: 13100, // m (historical Mk.IX)
    optAlt: 6500,          // m (Merlin 66 two-stage supercharger)
    name: 'Spitfire Mk.IX',
    side: 'allied',
    sideLabel: 'Alliierte · RAF',
    color: 0x5c6b53,
    accent: 0xc9b46c,
    belly: 0x9aa9b2,
    roundel: '#2a64c8',
    maxSpeed: 185,       // m/s (~666 km/h at altitude, ~580 km/h SL)
    cruiseSpeed: 122,
    stallSpeed: 38,      // sehr niedrige Flächenbelastung
    critAoA: 0.33,       // gutmütiger Abriss
    stallSnap: 0.85,
    thrust: 43,
    climbRate: 21.0,     // historische SL-Steigrate (m/s) für relative Steigleistung
    wepMult: 1.24,
    dragCoeff: 0.00108,
    inducedDrag: 0.075,  // hält Fahrt gut im engen Kurvenkampf
    pitchRate: 1.85,     // wendigster Kurvenjäger
    rollRate: 2.55,
    yawRate: 0.78,
    inertia: 0.13,       // federleichtes, direktes Ansprechen
    rollInertia: 0.14,
    diveFactor: 1.0,
    compressSpeed: 155,  // Ruder verhärten bei sehr hohem Sturzflug
    liftFactor: 1.56,
    hp: 230,
    armor: 0.14,         // leichte Panzerung (flüssigkeitsgekühlter Reihenmotor)
    armorLabel: 'Leicht',
    mgAmmo: 1400,
    cannonAmmo: 240,
    mgDmg: 2.6,
    cannonDmg: 25,
    mgRate: 0.075,
    cannonRate: 0.16,
    mgSpeed: 760,
    cannonSpeed: 680,
    mgSpread: 0.022,     // breite Flügel-MG-Streuung (4 Läufe in den Flächen)
    cannonSpread: 0.008,
    mgGravity: 1.05,
    cannonGravity: 1.15,
    convergence: 320,
    gunsDesc: '4× .303 MG (breit) + 2× 20mm Hispano',
    stats: { speed: 78, turn: 95, climb: 96, fire: 80, armor: 46 }
  },
  bf109: {
    id: 'bf109',
    handling: { slowPitch: 1.04, slowRoll: 0.96, torque: -0.075, spool: 6.5, rollFloor: 0.40, rollStiffness: [155, 95] },
    serviceCeiling: 12000, // m (DB 605A)
    optAlt: 6000,
    name: 'Bf 109 G-6',
    side: 'axis',
    sideLabel: 'Achse · Luftwaffe',
    color: 0x626b73,
    accent: 0xd9c74a,
    belly: 0x8ea8b8,
    roundel: '#30343a',
    maxSpeed: 196,
    cruiseSpeed: 128,
    stallSpeed: 45,
    critAoA: 0.25,       // scharfer, bissiger Abriss (typisch 109)
    stallSnap: 1.65,
    thrust: 50.0,        // starkes Leistungsgewicht (Vertikal-Jäger)
    climbRate: 19.2,
    wepMult: 1.26,
    dragCoeff: 0.00096,
    inducedDrag: 0.112,
    pitchRate: 1.46,
    rollRate: 2.30,
    yawRate: 0.70,
    inertia: 0.19,
    rollInertia: 0.20,
    diveFactor: 1.12,
    compressSpeed: 168,
    liftFactor: 1.30,
    hp: 265,
    armor: 0.22,         // mittlere Panzerung (kompakter Rumpf, Reihenmotor)
    armorLabel: 'Mittel',
    mgAmmo: 600,
    cannonAmmo: 200,
    mgDmg: 6.8,
    cannonDmg: 28,
    mgRate: 0.09,
    cannonRate: 0.16,
    mgSpeed: 740,
    cannonSpeed: 700,
    mgSpread: 0.006,     // eng gebündelte Nasenbewaffnung
    cannonSpread: 0.005,
    mgGravity: 1.0,
    cannonGravity: 1.12,
    convergence: 500,
    gunsDesc: '2× 13mm MG + 1× 20mm MG151 (eng/Nase)',
    stats: { speed: 88, turn: 76, climb: 91, fire: 84, armor: 62 }
  },
  p51: {
    id: 'p51',
    handling: { slowPitch: 0.95, slowRoll: 0.98, torque: -0.045, spool: 6, rollFloor: 0.74, cleanDrag: 0.93 },
    serviceCeiling: 12800, // m (Packard V-1650-7)
    optAlt: 7600,
    name: 'P-51D Mustang',
    side: 'allied',
    sideLabel: 'Alliierte · USAAF',
    color: 0xb5bec7,
    accent: 0xc8372d,
    belly: 0x9aa4ae,
    roundel: '#1d4f9c',
    maxSpeed: 214,
    cruiseSpeed: 138,
    stallSpeed: 48,
    critAoA: 0.28,
    stallSnap: 1.15,
    thrust: 45.0,
    climbRate: 16.8,
    wepMult: 1.25,
    dragCoeff: 0.00076,  // extrem sauberer Energieerhalt
    inducedDrag: 0.105,
    pitchRate: 1.38,
    rollRate: 2.60,
    yawRate: 0.66,
    inertia: 0.26,
    rollInertia: 0.22,
    diveFactor: 1.26,
    compressSpeed: 195,  // bleibt im Hochgeschwindigkeitsflug präzise
    liftFactor: 1.26,
    hp: 280,
    armor: 0.24,         // mittlere Panzerung (empfindlicher Bauchkühler)
    armorLabel: 'Mittel',
    mgAmmo: 2400,
    cannonAmmo: 0,
    mgDmg: 7.3,
    cannonDmg: 0,
    mgRate: 0.068,
    cannonRate: 0.2,
    mgSpeed: 840,
    cannonSpeed: 840,
    mgSpread: 0.017,     // 6× .50 cal Flügel-Teppich, sehr flache Flugbahn
    cannonSpread: 0.017,
    mgGravity: 0.88,
    cannonGravity: 0.88,
    convergence: 360,
    gunsDesc: '6× .50 cal Browning M2 (flache Bahn)',
    stats: { speed: 96, turn: 74, climb: 81, fire: 86, armor: 66 }
  },
  fw190: {
    id: 'fw190',
    handling: { slowPitch: 0.94, slowRoll: 1.18, torque: -0.060, spool: 6, rollFloor: 0.82 },
    serviceCeiling: 11400, // m (BMW 801D-2, strongest low-to-mid alt)
    optAlt: 4500,
    name: 'Fw 190 A-8',
    side: 'axis',
    sideLabel: 'Achse · Luftwaffe',
    color: 0x5c646b,
    accent: 0xe0c83e,
    belly: 0x8ea6b5,
    roundel: '#282c32',
    radial: true,
    maxSpeed: 196,
    cruiseSpeed: 130,
    stallSpeed: 50,
    critAoA: 0.26,
    stallSnap: 1.45,
    thrust: 46.0,
    climbRate: 15.8,
    wepMult: 1.25,
    dragCoeff: 0.00092,
    inducedDrag: 0.135,  // verliert im engen Kurvenkampf spürbar Energie
    pitchRate: 1.22,
    rollRate: 3.65,      // legendäre Rollrate (Scherenmanöver!)
    yawRate: 0.72,
    inertia: 0.28,       // schwer in Nick, aber blitzschnell im Rollen
    rollInertia: 0.12,
    diveFactor: 1.32,
    compressSpeed: 190,
    liftFactor: 1.16,
    hp: 375,
    armor: 0.36,         // schwere Panzerung (luftgekühlter Sternmotor)
    armorLabel: 'Schwer',
    mgAmmo: 800,
    cannonAmmo: 320,
    mgDmg: 6.5,
    cannonDmg: 19,
    mgRate: 0.085,
    cannonRate: 0.145,
    mgSpeed: 740,
    cannonSpeed: 700,
    mgSpread: 0.007,
    cannonSpread: 0.014, // 4× 20mm in den Flächen -> spürbare Salven-Breite
    mgGravity: 1.0,
    cannonGravity: 1.15,
    convergence: 340,
    gunsDesc: '2× 13mm MG + 4× 20mm MG151 (Flügel)',
    stats: { speed: 86, turn: 72, climb: 76, fire: 96, armor: 86 }
  },
  // See docs/FW190D9.md for measured data vs gameplay units.
  fw190d9: {
    id: 'fw190d9', name: 'Fw 190 D-9 Dora',
    side: 'axis', sideLabel: 'Achse · Luftwaffe',
    color: 0x536052, accent: 0xe0c83e, belly: 0x9caeb3, roundel: '#282c32',
    wingSpan: 10.46,
    handling: { slowPitch: 0.96, slowRoll: 1.09, torque: -0.058, spool: 5.7, rollFloor: 0.78, cleanDrag: 0.97 },
    serviceCeiling: 12200, optAlt: 6600,
    maxSpeed: 204, cruiseSpeed: 134, stallSpeed: 49,
    critAoA: 0.265, stallSnap: 1.38,
    thrust: 48.5, climbRate: 17, wepMult: 1.30,
    dragCoeff: 0.00084, inducedDrag: 0.128,
    pitchRate: 1.26, rollRate: 3.32, yawRate: 0.70,
    inertia: 0.29, rollInertia: 0.15,
    diveFactor: 1.38, compressSpeed: 198, liftFactor: 1.18,
    hp: 350, armor: 0.31, armorLabel: 'Schwer',
    mgAmmo: 950, cannonAmmo: 500,
    mgOffsets: [-0.28, 0.28], cannonOffsets: [-1.12, 1.12],
    mgMuzzle: { y: 0.71, z: -3.2 }, cannonMuzzle: { y: -0.29, z: -1.95 },
    mgDmg: 6.5, cannonDmg: 19, mgRate: 0.085, cannonRate: 0.145,
    mgSpeed: 740, cannonSpeed: 700, mgSpread: 0.006, cannonSpread: 0.009,
    mgGravity: 1.0, cannonGravity: 1.15, convergence: 350,
    gunsDesc: '2× 13 mm MG 131 + 2× 20 mm MG 151/20',
    stats: { speed: 91, turn: 71, climb: 83, fire: 83, armor: 78 }
  },
  p47: {
    id: 'p47',
    handling: { slowPitch: 0.88, slowRoll: 0.86, torque: -0.055, spool: 4.8, rollFloor: 0.74, cleanDrag: 0.94 },
    serviceCeiling: 13100, // m (R-2800 turbosupercharger high-alt beast)
    optAlt: 8200,
    name: 'P-47D Thunderbolt',
    side: 'allied',
    sideLabel: 'Alliierte · USAAF',
    color: 0x616b55,
    accent: 0xd8d8d0,
    belly: 0x9aa4ac,
    roundel: '#1d4f9c',
    radial: true,
    maxSpeed: 206,
    cruiseSpeed: 134,
    stallSpeed: 53,      // hohe Flächenbelastung (6,5 Tonnen)
    critAoA: 0.26,
    stallSnap: 1.35,
    thrust: 47.0,
    climbRate: 14.5,
    wepMult: 1.28,
    dragCoeff: 0.00085,
    inducedDrag: 0.155,  // träge im engen Kurvenkampf, frisst dort Fahrt
    pitchRate: 1.02,     // deutlich träger als Spitfire
    rollRate: 1.92,
    yawRate: 0.58,
    inertia: 0.44,       // spürbare schwere Masse & Schwungmoment
    rollInertia: 0.40,
    diveFactor: 1.62,    // brutale Sturzflug-Beschleunigung ("The Jug")
    compressSpeed: 215,  // kaum Ruderverhärtung im Sturzflug
    liftFactor: 1.08,
    hp: 450,
    armor: 0.44,         // sehr schwere Panzerung ("The Jug")
    armorLabel: 'Sehr schwer',
    mgAmmo: 3400,
    cannonAmmo: 0,
    mgDmg: 8.8,
    cannonDmg: 0,
    mgRate: 0.062,
    cannonRate: 0.2,
    mgSpeed: 840,
    cannonSpeed: 840,
    mgSpread: 0.024,     // 8× .50 cal "Schrotflinten"-Wolke
    cannonSpread: 0.024,
    mgGravity: 0.88,
    cannonGravity: 0.88,
    convergence: 340,
    gunsDesc: '8× .50 cal Browning M2 (breite Wolke)',
    stats: { speed: 92, turn: 64, climb: 70, fire: 94, armor: 98 }
  },
  me262: {
    id: 'me262',
    handling: { slowPitch: 0.90, slowRoll: 0.92, torque: 0, spool: 0.42, rollFloor: 0.74 },
    serviceCeiling: 11500, // m (Twin Jumo 004B jets)
    optAlt: 6000,
    name: 'Me 262 A-1a',
    side: 'axis',
    sideLabel: 'Achse · Luftwaffe (Jet)',
    color: 0x56645a,
    accent: 0xe6c83e,
    belly: 0x8eaac0,
    roundel: '#282c32',
    jet: true,
    maxSpeed: 242,       // ~870 km/h — schnellster WWII-Jäger!
    cruiseSpeed: 168,
    stallSpeed: 58,      // hohe Abrissgeschwindigkeit (kein Kurvenjäger!)
    critAoA: 0.25,
    stallSnap: 1.35,
    thrust: 52.0,        // zwei Jumo-004-Strahltriebwerke
    climbRate: 19.5,
    wepMult: 1.22,
    dragCoeff: 0.00062,  // extrem sauberer Energieerhalt
    inducedDrag: 0.145,  // verliert bei engen Kurven schnell Fahrt
    pitchRate: 1.18,
    rollRate: 2.75,
    yawRate: 0.62,
    inertia: 0.30,
    rollInertia: 0.22,
    diveFactor: 1.48,
    compressSpeed: 235,
    liftFactor: 1.14,
    hp: 295,
    armor: 0.25,         // mittlere Panzerung, empfindliche Triebwerke
    armorLabel: 'Mittel',
    mgAmmo: 0,
    cannonAmmo: 360,     // 4× 30mm MK 108 in der Nase (langsam, extrem explosiv!)
    mgDmg: 0,
    cannonDmg: 36,
    mgRate: 0.15,
    cannonRate: 0.15,
    mgSpeed: 540,
    cannonSpeed: 540,    // historisch niedrige Mündungsgeschwindigkeit -> großer Vorhalt!
    mgSpread: 0.013,
    cannonSpread: 0.013, // kurze 30mm-Läufe: grobe Streuung & stark gekrümmte Bahn
    mgGravity: 1.55,
    cannonGravity: 1.55,
    convergence: 400,
    gunsDesc: '4× 30mm MK 108 (Nase, steile Ballistik)',
    stats: { speed: 100, turn: 58, climb: 92, fire: 100, armor: 68 }
  },
  yak3: {
    id: 'yak3',
    handling: { slowPitch: 1.12, slowRoll: 1.14, torque: 0.035, spool: 7.5, rollFloor: 0.55, lowBoost: 0.05 },
    serviceCeiling: 10700, // m (Klimov VK-105PF2 low-alt specialist)
    optAlt: 3800,
    name: 'Yak-3',
    side: 'allied',
    sideLabel: 'Alliierte · UdSSR (WWS)',
    color: 0x5c6862,
    accent: 0xc82c24,
    belly: 0x8eb4cc,
    roundel: '#cc2424',
    maxSpeed: 184,       // ~660 km/h, legendär in niedriger/mittlerer Höhe
    cruiseSpeed: 126,
    stallSpeed: 37,      // extrem leicht & wendig
    critAoA: 0.34,       // sehr gutmütiger Abriss
    stallSnap: 0.80,
    thrust: 47.5,        // starkes Leistungsgewicht
    climbRate: 20.0,
    wepMult: 1.24,
    dragCoeff: 0.00102,
    inducedDrag: 0.072,
    pitchRate: 1.92,     // extrem wendiger Kurvenjäger
    rollRate: 2.80,
    yawRate: 0.80,
    inertia: 0.12,       // federleichtes Ansprechen
    rollInertia: 0.13,
    diveFactor: 1.02,
    compressSpeed: 158,
    liftFactor: 1.60,
    hp: 225,
    armor: 0.14,         // leichte Holz-/Mischbauweise
    armorLabel: 'Leicht',
    mgAmmo: 500,
    cannonAmmo: 120,
    mgDmg: 7.2,
    cannonDmg: 24,
    mgRate: 0.08,
    cannonRate: 0.145,
    mgSpeed: 810,
    cannonSpeed: 760,
    mgSpread: 0.006,     // eng gebündelte Nasenbewaffnung
    cannonSpread: 0.005,
    mgGravity: 0.96,
    cannonGravity: 1.06,
    convergence: 500,
    gunsDesc: '2× 12,7mm UBS + 1× 20mm SchWAK (Nase)',
    stats: { speed: 78, turn: 98, climb: 94, fire: 76, armor: 44 }
  },
  la7: {
    id: 'la7',
    handling: { slowPitch: 1.02, slowRoll: 1.05, torque: 0.055, spool: 7, rollFloor: 0.62, lowBoost: 0.08 },
    serviceCeiling: 10500, // m (ASh-82FN low-to-mid alt brawler)
    optAlt: 4000,
    name: 'La-7',
    side: 'allied',
    sideLabel: 'Alliierte · UdSSR (WWS)',
    color: 0x677278,
    accent: 0xc82c24,
    belly: 0x90b4cc,
    roundel: '#cc2424',
    radial: true,
    maxSpeed: 198,       // ~712 km/h, schneller Tiefflug-Brawler
    cruiseSpeed: 134,
    stallSpeed: 44,
    critAoA: 0.29,
    stallSnap: 1.05,
    thrust: 48.5,        // starker ASh-82FN Sternmotor
    climbRate: 19.2,
    wepMult: 1.26,
    dragCoeff: 0.00090,
    inducedDrag: 0.098,
    pitchRate: 1.56,
    rollRate: 2.95,
    yawRate: 0.74,
    inertia: 0.21,
    rollInertia: 0.17,
    diveFactor: 1.25,
    compressSpeed: 182,
    liftFactor: 1.34,
    hp: 335,
    armor: 0.32,         // robuster Sternmotor, schwere Frontpanzerung
    armorLabel: 'Schwer',
    mgAmmo: 0,
    cannonAmmo: 390,     // 3× 20mm B-20 in der Nase (hohe Kadenz!)
    mgDmg: 0,
    cannonDmg: 19,
    mgRate: 0.115,
    cannonRate: 0.115,
    mgSpeed: 780,
    cannonSpeed: 780,
    mgSpread: 0.007,
    cannonSpread: 0.007,
    mgGravity: 1.04,
    cannonGravity: 1.04,
    convergence: 480,
    gunsDesc: '3× 20mm B-20 (eng/Nase, schnell)',
    stats: { speed: 90, turn: 84, climb: 91, fire: 92, armor: 80 }
  },
  hurricane: {
    id: 'hurricane',
    handling: { slowPitch: 1.12, slowRoll: 1.16, torque: -0.025, spool: 6, rollFloor: 0.40, rollStiffness: [155, 95] },
    serviceCeiling: 10900, // m (Merlin XX)
    optAlt: 4500,
    name: 'Hurricane Mk.IIc',
    side: 'allied',
    sideLabel: 'Alliierte · RAF',
    color: 0x5d5846,
    accent: 0xc9b46c,
    belly: 0x9aa9b2,
    roundel: '#2a64c8',
    maxSpeed: 168,       // langsamer, aber super gutmütig
    cruiseSpeed: 114,
    stallSpeed: 36,
    critAoA: 0.34,
    stallSnap: 0.72,
    thrust: 40.5,
    climbRate: 14.0,
    wepMult: 1.22,
    dragCoeff: 0.00120,
    inducedDrag: 0.072,
    pitchRate: 1.82,
    rollRate: 2.25,
    yawRate: 0.78,
    inertia: 0.16,
    rollInertia: 0.18,
    diveFactor: 1.0,
    compressSpeed: 148,
    liftFactor: 1.54,
    hp: 295,
    armor: 0.24,         // robuster Rohrrahmen
    armorLabel: 'Mittel',
    mgAmmo: 0,
    cannonAmmo: 360,     // 4× 20mm Hispano in den Flächen!
    mgDmg: 0,
    cannonDmg: 20,
    mgRate: 0.145,
    cannonRate: 0.145,
    mgSpeed: 700,
    cannonSpeed: 700,
    mgSpread: 0.015,
    cannonSpread: 0.015,
    mgGravity: 1.12,
    cannonGravity: 1.12,
    convergence: 320,
    gunsDesc: '4× 20mm Hispano (Flügel, stark)',
    stats: { speed: 66, turn: 92, climb: 68, fire: 90, armor: 66 }
  },
  corsair: {
    id: 'corsair',
    handling: { slowPitch: 0.96, slowRoll: 0.95, torque: -0.105, spool: 5.5, rollFloor: 0.74 },
    serviceCeiling: 12600, // m (R-2800-8W two-stage)
    optAlt: 6200,
    name: 'F4U-1D Corsair',
    side: 'allied',
    sideLabel: 'Alliierte · US Navy',
    color: 0x263a56,
    accent: 0xe6e8ec,
    belly: 0x5c7290,
    roundel: '#1d4f9c',
    radial: true,
    maxSpeed: 204,
    cruiseSpeed: 136,
    stallSpeed: 49,
    critAoA: 0.28,
    stallSnap: 1.25,
    thrust: 47.5,
    climbRate: 17.0,
    wepMult: 1.26,
    dragCoeff: 0.00083,
    inducedDrag: 0.118,
    pitchRate: 1.30,
    rollRate: 2.85,
    yawRate: 0.68,
    inertia: 0.30,
    rollInertia: 0.22,
    diveFactor: 1.44,
    compressSpeed: 202,
    liftFactor: 1.22,
    hp: 390,
    armor: 0.38,         // schwerer Sternmotor-Marinejäger
    armorLabel: 'Schwer',
    mgAmmo: 2400,
    cannonAmmo: 0,
    mgDmg: 7.4,
    cannonDmg: 0,
    mgRate: 0.066,
    cannonRate: 0.2,
    mgSpeed: 840,
    cannonSpeed: 840,
    mgSpread: 0.019,
    cannonSpread: 0.019,
    mgGravity: 0.88,
    cannonGravity: 0.88,
    convergence: 350,
    gunsDesc: '6× .50 cal Browning M2 (Flügel)',
    stats: { speed: 92, turn: 72, climb: 82, fire: 88, armor: 88 }
  },
  zero: {
    id: 'zero',
    handling: { slowPitch: 1.18, slowRoll: 1.20, torque: -0.030, spool: 7, rollFloor: 0.28, rollStiffness: [128, 72] },
    serviceCeiling: 10000, // m (Sakae 21)
    optAlt: 4200,
    name: 'A6M5 Zero',
    side: 'axis',
    sideLabel: 'Achse · Japan (IJN)',
    color: 0x3b4d38,
    accent: 0xcc2222,
    belly: 0xaab2a8,
    roundel: '#cc1e1e',
    radial: true,
    maxSpeed: 164,       // langsam, aber unschlagbar in engen Kurven!
    cruiseSpeed: 112,
    stallSpeed: 34,      // extrem leicht
    critAoA: 0.36,
    stallSnap: 0.70,
    thrust: 42.0,
    climbRate: 16.2,
    wepMult: 1.22,
    dragCoeff: 0.00118,
    inducedDrag: 0.062,
    pitchRate: 2.06,     // wendigste Maschine im Spiel!
    rollRate: 2.70,
    yawRate: 0.86,
    inertia: 0.11,
    rollInertia: 0.12,
    diveFactor: 0.96,
    compressSpeed: 145,
    liftFactor: 1.68,
    hp: 185,
    armor: 0.08,         // kaum Panzerung, extrem verwundbar!
    armorLabel: 'Sehr leicht',
    mgAmmo: 1000,
    cannonAmmo: 250,
    mgDmg: 2.8,
    cannonDmg: 23,
    mgRate: 0.08,
    cannonRate: 0.165,
    mgSpeed: 740,
    cannonSpeed: 640,
    mgSpread: 0.008,
    cannonSpread: 0.012,
    mgGravity: 1.05,
    cannonGravity: 1.22,
    convergence: 300,
    gunsDesc: '2× 7,7mm MG + 2× 20mm Typ 99',
    stats: { speed: 62, turn: 100, climb: 78, fire: 74, armor: 28 }
  },
  ki84: {
    id: 'ki84',
    handling: { slowPitch: 1.07, slowRoll: 1.08, torque: -0.050, spool: 6.8, rollFloor: 0.65, lowBoost: 0.035 },
    serviceCeiling: 10500, // m (Nakajima Homare)
    optAlt: 5500,
    name: 'Ki-84 Hayate',
    side: 'axis',
    sideLabel: 'Achse · Japan (IJA)',
    color: 0x525842,
    accent: 0xd63428,
    belly: 0xa2a89e,
    roundel: '#cc1e1e',
    radial: true,
    maxSpeed: 196,
    cruiseSpeed: 132,
    stallSpeed: 43,
    critAoA: 0.30,
    stallSnap: 1.05,
    thrust: 48.0,
    climbRate: 19.0,
    wepMult: 1.25,
    dragCoeff: 0.00090,
    inducedDrag: 0.092,
    pitchRate: 1.62,
    rollRate: 2.85,
    yawRate: 0.76,
    inertia: 0.19,
    rollInertia: 0.16,
    diveFactor: 1.22,
    compressSpeed: 180,
    liftFactor: 1.38,
    hp: 290,
    armor: 0.24,
    armorLabel: 'Mittel',
    mgAmmo: 700,
    cannonAmmo: 300,
    mgDmg: 6.8,
    cannonDmg: 22,
    mgRate: 0.082,
    cannonRate: 0.15,
    mgSpeed: 780,
    cannonSpeed: 710,
    mgSpread: 0.007,
    cannonSpread: 0.011,
    mgGravity: 0.98,
    cannonGravity: 1.12,
    convergence: 350,
    gunsDesc: '2× 12,7mm MG + 2× 20mm Ho-5',
    stats: { speed: 88, turn: 86, climb: 90, fire: 86, armor: 64 }
  },
  ta152: {
    id: 'ta152',
    handling: { slowPitch: 1.02, slowRoll: 0.92, torque: -0.055, spool: 5.8, rollFloor: 0.68, highBoost: 0.08 },
    serviceCeiling: 14800, // m (Jumo 213E + GM-1/MW-50 high-alt interceptor!)
    optAlt: 9500,
    name: 'Ta 152 H-1',
    side: 'axis',
    sideLabel: 'Achse · Luftwaffe',
    color: 0x505a54,
    accent: 0xe6c83e,
    belly: 0x8ea6b5,
    roundel: '#282c32',
    longWing: true,
    maxSpeed: 218,       // schnellster Kolbenjäger im Spiel!
    cruiseSpeed: 144,
    stallSpeed: 46,
    critAoA: 0.28,
    stallSnap: 1.20,
    thrust: 49.0,
    climbRate: 19.8,
    wepMult: 1.27,
    dragCoeff: 0.00074,
    inducedDrag: 0.095,
    pitchRate: 1.44,
    rollRate: 2.95,
    yawRate: 0.68,
    inertia: 0.25,
    rollInertia: 0.18,
    diveFactor: 1.36,
    compressSpeed: 205,
    liftFactor: 1.34,
    hp: 345,
    armor: 0.30,
    armorLabel: 'Schwer',
    mgAmmo: 0,
    cannonAmmo: 280,     // 2× 20mm MG151 + 1× 30mm MK 108
    mgDmg: 0,
    cannonDmg: 32,
    mgRate: 0.14,
    cannonRate: 0.14,
    mgSpeed: 640,
    cannonSpeed: 640,
    mgSpread: 0.009,
    cannonSpread: 0.009,
    mgGravity: 1.28,
    cannonGravity: 1.28,
    convergence: 380,
    gunsDesc: '2× 20mm MG151 + 1× 30mm MK 108 (Nase)',
    stats: { speed: 98, turn: 78, climb: 94, fire: 96, armor: 78 }
  },
  he162: {
    id: 'he162',
    handling: { slowPitch: 0.92, slowRoll: 1.05, torque: 0, spool: 0.58, rollFloor: 0.66 },
    serviceCeiling: 12000, // m (BMW 003E-1 jet)
    optAlt: 6000,
    name: 'He 162 A-2',
    side: 'axis',
    sideLabel: 'Achse · Luftwaffe (Jet)',
    color: 0x626b66,
    accent: 0xe6c83e,
    belly: 0x92a8b8,
    roundel: '#282c32',
    jet: true,
    dorsalJet: true,
    maxSpeed: 230,       // leichter, wendiger Volksjäger-Jet
    cruiseSpeed: 158,
    stallSpeed: 54,
    critAoA: 0.26,
    stallSnap: 1.30,
    thrust: 48.0,
    climbRate: 15.5,
    wepMult: 1.22,
    dragCoeff: 0.00068,
    inducedDrag: 0.130,
    pitchRate: 1.34,
    rollRate: 3.35,      // sehr hohe Rollrate
    yawRate: 0.66,
    inertia: 0.20,
    rollInertia: 0.15,
    diveFactor: 1.34,
    compressSpeed: 222,
    liftFactor: 1.20,
    hp: 235,
    armor: 0.16,         // leichte Holzbauweise
    armorLabel: 'Leicht',
    mgAmmo: 0,
    cannonAmmo: 240,     // 2× 20mm MG151 in der Nase
    mgDmg: 0,
    cannonDmg: 25,
    mgRate: 0.125,
    cannonRate: 0.125,
    mgSpeed: 720,
    cannonSpeed: 720,
    mgSpread: 0.006,
    cannonSpread: 0.006,
    mgGravity: 1.08,
    cannonGravity: 1.08,
    convergence: 450,
    gunsDesc: '2× 20mm MG151 (eng/Nase)',
    stats: { speed: 97, turn: 70, climb: 75, fire: 84, armor: 48 }
  },
  me410: {
    id: 'me410',
    handling: { slowPitch: 0.86, slowRoll: 0.82, torque: -0.035, spool: 5, rollFloor: 0.60 },
    serviceCeiling: 10000, // m (Twin DB 603A heavy Zerstörer)
    optAlt: 5800,
    name: 'Me 410 Hornisse',
    side: 'axis',
    sideLabel: 'Achse · Luftwaffe',
    color: 0x5c6662,
    accent: 0xe6c83e,
    belly: 0x8ea8b8,
    roundel: '#282c32',
    twinEngine: true,
    maxSpeed: 184,       // ~662 km/h (sehr schneller Zweimotorer)
    cruiseSpeed: 128,
    stallSpeed: 54,
    critAoA: 0.27,
    stallSnap: 1.05,
    thrust: 47.0,        // 2× DB 603A = 3.500 PS!
    climbRate: 12.5,
    wepMult: 1.24,
    dragCoeff: 0.00094,
    inducedDrag: 0.140,
    pitchRate: 1.14,     // schwerer Zerstörer: ruhig, stabil, Boom-&-Zoom
    rollRate: 2.05,
    yawRate: 0.68,
    inertia: 0.34,
    rollInertia: 0.28,
    diveFactor: 1.38,    // schwerer Zweimotorer zieht brutal im Sturzflug
    compressSpeed: 185,
    liftFactor: 1.18,
    hp: 460,             // sehr robustes Zweimotorer-Zellengewicht
    armor: 0.42,
    armorLabel: 'Sehr schwer',
    mgAmmo: 500,         // 2× 20mm MG 151/20 auf MG-Taste
    cannonAmmo: 160,     // 2× 30mm MK 103 (hohe Mündungsgeschwindigkeit!)
    mgDmg: 18,
    cannonDmg: 44,
    mgRate: 0.135,
    cannonRate: 0.20,
    mgSpeed: 720,
    cannonSpeed: 860,    // MK 103 Langrohr: flache Bahn!
    mgSpread: 0.005,     // eng gebündelte Nasenbewaffnung
    cannonSpread: 0.004,
    mgGravity: 1.08,
    cannonGravity: 0.92,
    convergence: 600,
    gunsDesc: '2× 20mm MG151 + 2× 30mm MK 103 (Nase)',
    stats: { speed: 82, turn: 58, climb: 60, fire: 100, armor: 94 }
  },
  p38: {
    id: 'p38',
    handling: { slowPitch: 1.00, slowRoll: 1.04, torque: 0, spool: 5.6, rollFloor: 0.74, highBoost: 0.04 },
    serviceCeiling: 13400, // m (Twin Allison V-1710 turbosupercharged!)
    optAlt: 7800,
    name: 'P-38L Lightning',
    side: 'allied',
    sideLabel: 'Alliierte · USAAF',
    color: 0xb6c0c9,
    accent: 0x2d66b8,
    belly: 0x9aa4ae,
    roundel: '#1d4f9c',
    twinEngine: true,
    twinBoom: true,
    maxSpeed: 198,       // ~713 km/h in großer Höhe
    cruiseSpeed: 134,
    stallSpeed: 49,
    critAoA: 0.29,
    stallSnap: 0.95,
    thrust: 49.0,        // 2× Allison V-1710 Turbolader = bärenstarke Steigrate!
    climbRate: 18.0,
    wepMult: 1.25,
    dragCoeff: 0.00084,
    inducedDrag: 0.112,
    pitchRate: 1.32,     // überraschend wendig dank Fowler-Klappen & Doppelrumpf
    rollRate: 2.45,      // hydraulische Querruder der P-38L!
    yawRate: 0.76,
    inertia: 0.28,
    rollInertia: 0.22,
    diveFactor: 1.30,
    compressSpeed: 192,
    liftFactor: 1.32,
    hp: 410,
    armor: 0.34,
    armorLabel: 'Schwer',
    mgAmmo: 2000,        // 4× .50 cal M2 gebündelt in der Nase
    cannonAmmo: 150,     // 1× 20mm Hispano in der Nase
    mgDmg: 6.7,
    cannonDmg: 29,
    mgRate: 0.08,
    cannonRate: 0.15,
    mgSpeed: 840,
    cannonSpeed: 740,
    mgSpread: 0.005,     // legendär präzise Nasenbewaffnung ohne Flügel-Konvergenz!
    cannonSpread: 0.004,
    mgGravity: 0.88,
    cannonGravity: 1.05,
    convergence: 650,
    gunsDesc: '4× .50 cal M2 + 1× 20mm Hispano (Nase)',
    stats: { speed: 90, turn: 72, climb: 86, fire: 92, armor: 84 }
  }
};

// Share engine-family defaults, but specify gun stations in metres and
// ammunition as total rounds across all stations.
Object.assign(AIRCRAFT_SPECS, {
  beaufighter: {
    ...AIRCRAFT_SPECS.me410,
    id: 'beaufighter', name: 'Beaufighter TF Mk.X', groundAttack: true, radial: true,
    side: 'allied', sideLabel: 'Alliierte · RAF', accent: 0x38443b, roundel: '#2a64c8',
    wingSpan: 17.63, serviceCeiling: 5800, optAlt: 1600,
    maxSpeed: 143, cruiseSpeed: 105, stallSpeed: 46, thrust: 39, climbRate: 10.0, dragCoeff: 0.00142,
    pitchRate: 1.08, rollRate: 1.76, liftFactor: 1.27, compressSpeed: 148,
    hp: 440, armor: 0.38, mgAmmo: 0, cannonAmmo: 960, cannonDmg: 22,
    cannonOffsets: [-0.36, -0.12, 0.12, 0.36], cannonRate: 0.10, cannonSpeed: 880,
    cannonGravity: 0.95, gunsDesc: '4× 20mm Hispano',
    stats: { speed: 55, turn: 38, climb: 46, fire: 94, armor: 92 }
  },
  a36: {
    ...AIRCRAFT_SPECS.p51,
    id: 'a36', name: 'A-36A Apache', groundAttack: true, wingSpan: 11.28,
    serviceCeiling: 7650, optAlt: 3200, maxSpeed: 163, cruiseSpeed: 116, stallSpeed: 43,
    thrust: 42, climbRate: 13.5, dragCoeff: 0.00112, pitchRate: 1.5, rollRate: 2.45, liftFactor: 1.35,
    hp: 310, armor: 0.27, mgAmmo: 1800, mgSpread: 0.009, convergence: 510,
    mgOffsets: [-2.7, -2.1, -0.32, 0.32, 2.1, 2.7], gunsDesc: '6× 12,7mm Browning M2',
    stats: { speed: 68, turn: 74, climb: 65, fire: 86, armor: 69 }
  },
  il2: {
    ...AIRCRAFT_SPECS.yak3,
    id: 'il2', name: 'Il-2 Sturmovik', groundAttack: true, wingSpan: 14.6,
    handling: { slowPitch: 0.94, slowRoll: 0.88, torque: 0.05, spool: 5, rollFloor: 0.50, lowBoost: 0.10 },
    serviceCeiling: 6000, optAlt: 1500, maxSpeed: 114, cruiseSpeed: 90, stallSpeed: 39,
    thrust: 32, climbRate: 9.0, dragCoeff: 0.00186, inducedDrag: 0.14, pitchRate: 1.12, rollRate: 1.56,
    yawRate: 0.60, inertia: 0.31, rollInertia: 0.30, compressSpeed: 127, liftFactor: 1.46,
    hp: 475, armor: 0.45, armorLabel: 'Sehr schwer',
    mgOffsets: [-2, 2], mgAmmo: 1500, mgDmg: 3.1, mgRate: 0.034, mgSpeed: 825,
    cannonOffsets: [-2.85, 2.85], cannonAmmo: 300, cannonRate: 0.105, cannonDmg: 34,
    cannonSpeed: 905, cannonGravity: 0.93, convergence: 500, gunsDesc: '2× 7,62mm SchKAS + 2× 23mm WJa',
    stats: { speed: 34, turn: 45, climb: 38, fire: 91, armor: 100 }
  },
  hs129: {
    ...AIRCRAFT_SPECS.me410,
    id: 'hs129', name: 'Hs 129 B-2', groundAttack: true, radial: true, wingSpan: 14.2,
    serviceCeiling: 7000, optAlt: 2500, maxSpeed: 113, cruiseSpeed: 88, stallSpeed: 41,
    thrust: 31, climbRate: 8.2, dragCoeff: 0.00191, pitchRate: 1.12, rollRate: 1.84,
    liftFactor: 1.38, compressSpeed: 128, hp: 435, armor: 0.44,
    mgOffsets: [-0.42, 0.42], mgAmmo: 2000, mgDmg: 3.1, mgRate: 0.055, mgSpeed: 855,
    cannonOffsets: [-0.34, 0.34], cannonAmmo: 250, cannonRate: 0.09, cannonDmg: 25,
    cannonSpeed: 720, cannonGravity: 1.08, gunsDesc: '2× 7,92mm MG 17 + 2× 20mm MG 151/20',
    stats: { speed: 33, turn: 42, climb: 33, fire: 84, armor: 97 }
  },
  ki51: {
    ...AIRCRAFT_SPECS.ki84,
    id: 'ki51', name: 'Ki-51 Sonia', groundAttack: true, fixedGear: true, wingSpan: 12.1,
    serviceCeiling: 8270, optAlt: 3000, maxSpeed: 117.5, cruiseSpeed: 88, stallSpeed: 33,
    thrust: 32, climbRate: 10.5, dragCoeff: 0.00184, pitchRate: 1.55, rollRate: 2.24, liftFactor: 1.55,
    compressSpeed: 128, hp: 285, armor: 0.23, mgOffsets: [-2.1, 2.1],
    mgAmmo: 1000, mgSpread: 0.006, convergence: 520, cannonAmmo: 0,
    gunsDesc: '2× 12,7mm Ho-103', stats: { speed: 37, turn: 79, climb: 49, fire: 47, armor: 61 }
  },
  tempest: {
    ...AIRCRAFT_SPECS.hurricane,
    id: 'tempest', name: 'Tempest Mk.V', wingSpan: 12.49, invasionStripes: true,
    handling: { slowPitch: 0.96, slowRoll: 0.98, torque: -0.06, spool: 6.5, rollFloor: 0.72, cleanDrag: 0.94 },
    serviceCeiling: 11125, optAlt: 5600, maxSpeed: 194.5, cruiseSpeed: 138,
    stallSpeed: 46, critAoA: 0.29, stallSnap: 1.06, thrust: 49, climbRate: 17.5, wepMult: 1.26,
    dragCoeff: 0.00087, inducedDrag: 0.104, pitchRate: 1.49, rollRate: 2.64,
    yawRate: 0.72, inertia: 0.22, rollInertia: 0.2, diveFactor: 1.36,
    compressSpeed: 202, liftFactor: 1.32, hp: 325, armor: 0.29, armorLabel: 'Schwer',
    cannonOffsets: [-2.85, -2.15, 2.15, 2.85], cannonAmmo: 800, cannonRate: 0.085,
    cannonSpeed: 840, cannonGravity: 0.98, cannonSpread: 0.009, convergence: 380,
    stats: { speed: 96, turn: 76, climb: 84, fire: 94, armor: 75 }
  },
  typhoon: {
    ...AIRCRAFT_SPECS.hurricane,
    id: 'typhoon', name: 'Typhoon Mk.IB', wingSpan: 12.67, invasionStripes: true,
    handling: { slowPitch: 0.93, slowRoll: 0.91, torque: -0.065, spool: 6, rollFloor: 0.49, lowBoost: 0.12 },
    serviceCeiling: 10730, optAlt: 4200, maxSpeed: 183.3, cruiseSpeed: 125,
    stallSpeed: 48, critAoA: 0.28, stallSnap: 1.12, thrust: 47, climbRate: 15.0, wepMult: 1.25,
    dragCoeff: 0.00103, inducedDrag: 0.117, pitchRate: 1.36, rollRate: 2.12,
    yawRate: 0.66, inertia: 0.27, rollInertia: 0.25, diveFactor: 1.29,
    compressSpeed: 169, liftFactor: 1.27, hp: 370, armor: 0.36, armorLabel: 'Schwer',
    cannonOffsets: [-2.85, -2.15, 2.15, 2.85], cannonAmmo: 560, cannonRate: 0.1,
    cannonSpeed: 880, cannonGravity: 0.95, cannonSpread: 0.01, convergence: 425,
    stats: { speed: 84, turn: 65, climb: 72, fire: 94, armor: 88 }
  },
  mosquito: {
    ...AIRCRAFT_SPECS.me410,
    id: 'mosquito', name: 'Mosquito FB Mk.VI', wingSpan: 16.51, invasionStripes: true,
    side: 'allied', sideLabel: 'Alliierte · RAF', accent: 0xb6cab0, roundel: '#2a64c8',
    handling: { slowPitch: 0.84, slowRoll: 0.8, torque: -0.025, spool: 5.3, rollFloor: 0.59 },
    serviceCeiling: 11280, optAlt: 4000, maxSpeed: 169.5, cruiseSpeed: 122,
    stallSpeed: 51, thrust: 43.5, climbRate: 14.0, dragCoeff: 0.00104, inducedDrag: 0.134,
    pitchRate: 1.08, rollRate: 1.91, inertia: 0.36, rollInertia: 0.31,
    hp: 380, armor: 0.24, armorLabel: 'Mittel',
    mgOffsets: [-0.24, -0.08, 0.08, 0.24], mgAmmo: 2000, mgDmg: 2.6,
    mgRate: 0.055, mgSpeed: 760, mgGravity: 1.05,
    cannonOffsets: [-0.36, -0.12, 0.12, 0.36], cannonAmmo: 600, cannonDmg: 20,
    cannonRate: 0.1, cannonSpeed: 880, cannonGravity: 0.95,
    gunsDesc: '4× 7,7mm Browning + 4× 20mm Hispano',
    stats: { speed: 78, turn: 48, climb: 68, fire: 100, armor: 68 }
  },
  la5fn: {
    ...AIRCRAFT_SPECS.la7,
    id: 'la5fn', name: 'La-5FN', wingSpan: 9.8,
    handling: { ...AIRCRAFT_SPECS.la7.handling, slowPitch: 1.09, lowBoost: 0.15 },
    serviceCeiling: 10750, maxSpeed: 180, cruiseSpeed: 125,
    stallSpeed: 42, critAoA: 0.315, stallSnap: 0.87, climbRate: 18.5, dragCoeff: 0.00106,
    pitchRate: 1.62, rollRate: 2.76, compressSpeed: 168, liftFactor: 1.39,
    hp: 325, armor: 0.30,
    cannonOffsets: [-0.24, 0.24], cannonAmmo: 340, cannonRate: 0.145,
    cannonDmg: 24, cannonSpeed: 760, cannonSpread: 0.005, cannonGravity: 1.06,
    gunsDesc: '2× 20mm SchWAK (Nase)',
    stats: { speed: 82, turn: 86, climb: 88, fire: 82, armor: 78 }
  },
  yak9t: {
    ...AIRCRAFT_SPECS.yak3,
    id: 'yak9t', name: 'Yak-9T', wingSpan: 9.74,
    handling: { slowPitch: 1.02, slowRoll: 1.04, torque: 0.045, spool: 6.4, rollFloor: 0.56 },
    serviceCeiling: 10000, optAlt: 4000, maxSpeed: 166, cruiseSpeed: 116,
    stallSpeed: 42, critAoA: 0.31, stallSnap: 1.02, thrust: 41, climbRate: 15.5, dragCoeff: 0.00112,
    pitchRate: 1.59, rollRate: 2.45, yawRate: 0.72, inertia: 0.19, rollInertia: 0.17,
    liftFactor: 1.4, hp: 255, armor: 0.19, armorLabel: 'Mittel',
    mgOffsets: [0], cannonOffsets: [0], mgAmmo: 220, cannonAmmo: 30,
    cannonRate: 0.25, cannonSpeed: 880, cannonGravity: 0.96, cannonDmg: 112,
    cannonSpread: 0.003, cannonRecoil: 2.8,
    gunsDesc: '1× 12,7mm UBS + 1× 37mm NS-37',
    stats: { speed: 69, turn: 80, climb: 75, fire: 97, armor: 52 }
  },
  yak9u: {
    ...AIRCRAFT_SPECS.yak3,
    id: 'yak9u', name: 'Yak-9U', wingSpan: 9.74,
    handling: { slowPitch: 1.04, slowRoll: 1.05, torque: 0.052, spool: 6.9, rollFloor: 0.62 },
    serviceCeiling: 10600, optAlt: 5000, maxSpeed: 187, cruiseSpeed: 134,
    stallSpeed: 42, critAoA: 0.31, stallSnap: 1, thrust: 49, climbRate: 20.5, dragCoeff: 0.00094,
    pitchRate: 1.68, rollRate: 2.7, inertia: 0.16, rollInertia: 0.15,
    diveFactor: 1.18, compressSpeed: 178, liftFactor: 1.43, fullPowerHeat: 26,
    hp: 255, armor: 0.19, armorLabel: 'Mittel',
    mgOffsets: [-0.3, 0.3], cannonOffsets: [0], mgAmmo: 340,
    stats: { speed: 87, turn: 85, climb: 95, fire: 76, armor: 52 }
  },
  ki61: {
    ...AIRCRAFT_SPECS.ki84,
    id: 'ki61', name: 'Ki-61 Hien', wingSpan: 12, radial: false,
    handling: { slowPitch: 1, slowRoll: 0.97, torque: -0.035, spool: 6.1, rollFloor: 0.64 },
    serviceCeiling: 10000, optAlt: 5000, maxSpeed: 164, cruiseSpeed: 119,
    stallSpeed: 44, thrust: 41, climbRate: 15.2, dragCoeff: 0.00108, pitchRate: 1.5, rollRate: 2.48,
    inertia: 0.21, rollInertia: 0.19, diveFactor: 1.38, compressSpeed: 202, diveLimit: 235,
    mgOffsets: [-2.15, 2.15], cannonOffsets: [-0.32, 0.32], mgAmmo: 500, cannonAmmo: 240,
    cannonSpread: 0.005, mgSpread: 0.011, convergence: 380,
    stats: { speed: 68, turn: 76, climb: 73, fire: 84, armor: 64 }
  },
  n1k1: {
    ...AIRCRAFT_SPECS.ki84,
    id: 'n1k1', name: 'N1K1-J Shiden', wingSpan: 12, sideLabel: 'Achse · Japan (IJN)',
    color: 0x29402e, serviceCeiling: 12500, optAlt: 5900, maxSpeed: 162, cruiseSpeed: 115,
    stallSpeed: 45, thrust: 45, climbRate: 16.5, dragCoeff: 0.00118, pitchRate: 1.56, rollRate: 2.52,
    inertia: 0.22, rollInertia: 0.21, autoCombatFlaps: true,
    hp: 305, armor: 0.25, mgAmmo: 0, cannonAmmo: 400,
    cannonOffsets: [-2.85, -2.15, 2.15, 2.85], cannonSpeed: 750, cannonRate: 0.125,
    cannonDmg: 21, cannonGravity: 1.08, convergence: 320,
    gunsDesc: '4× 20mm Typ 99 Mk. 2',
    stats: { speed: 67, turn: 91, climb: 79, fire: 96, armor: 66 }
  },
  ki44: {
    ...AIRCRAFT_SPECS.ki84,
    id: 'ki44', name: 'Ki-44 Shōki', wingSpan: 9.45,
    handling: { slowPitch: 0.86, slowRoll: 0.88, torque: -0.062, spool: 7.2, rollFloor: 0.48 },
    serviceCeiling: 11200, optAlt: 5200, maxSpeed: 168, cruiseSpeed: 125,
    stallSpeed: 49, critAoA: 0.265, stallSnap: 1.32, thrust: 51, climbRate: 21.5, dragCoeff: 0.00109,
    inducedDrag: 0.124, pitchRate: 1.32, rollRate: 2.95, yawRate: 0.67, liftFactor: 1.24,
    hp: 265, armor: 0.19, mgOffsets: [-2.15, -0.32, 0.32, 2.15],
    mgAmmo: 1000, cannonAmmo: 0, mgSpread: 0.009, gunsDesc: '4× 12,7mm Ho-103',
    stats: { speed: 71, turn: 55, climb: 98, fire: 61, armor: 52 }
  },
  ho229: {
    ...AIRCRAFT_SPECS.me262,
    id: 'ho229', name: 'Horten Ho 229 V3 „Nachtschatten“',
    // Permanent radar stealth is a game mechanic, not a historical claim.
    radarStealth: true, aiWeight: 0.1, flyingWing: true,
    jetSpacing: 1.12, jetHeight: 0.24, jetOutletZ: 0.62,
    color: 0x34383d, accent: 0x888e94, belly: 0x41464b, wingSpan: 16.8,
    handling: { slowPitch: 0.86, slowRoll: 0.9, torque: 0, spool: 1.8, rollFloor: 0.62 },
    maxSpeed: 960 / 3.6, cruiseSpeed: 176, thrust: 47, dragCoeff: 0.00049,
    pitchRate: 1.08, rollRate: 2.45, yawRate: 0.48, compressSpeed: 258,
    hp: 210, armor: 0.10, armorLabel: 'Leicht',
    cannonAmmo: 240, cannonOffsets: [-0.65, 0.65], gunsDesc: '2× 30 mm MK 108',
    cannonMuzzle: { y: -0.10, z: -3.67 },
    stats: { speed: 100, turn: 51, climb: 87, fire: 80, armor: 30 }
  },
  meteor: {
    ...AIRCRAFT_SPECS.me262,
    id: 'meteor', name: 'Gloster Meteor F.Mk.III', side: 'allied', sideLabel: 'Alliierte · GB (RAF Jet)',
    color: 0x525e4a, wingSpan: 13.11,
    handling: { slowPitch: 0.96, slowRoll: 0.98, torque: 0, spool: 3.1, rollFloor: 0.56 },
    serviceCeiling: 13400, optAlt: 6000, maxSpeed: 218, cruiseSpeed: 158,
    stallSpeed: 50, thrust: 54, climbRate: 19.5, dragCoeff: 0.00072,
    pitchRate: 1.50, rollRate: 2.65, inertia: 0.24, rollInertia: 0.22,
    hp: 340, armor: 0.24, armorLabel: 'Schwer',
    mgAmmo: 0, cannonAmmo: 780, cannonOffsets: [-0.46, -0.26, 0.26, 0.46],
    cannonDmg: 22, cannonRate: 0.088, cannonSpeed: 840, cannonGravity: 1.0,
    gunsDesc: '4× 20mm Hispano Mk.V (Nase)',
    stats: { speed: 94, turn: 71, climb: 88, fire: 95, armor: 72 }
  },
  hellcat: {
    ...AIRCRAFT_SPECS.corsair,
    id: 'hellcat', name: 'F6F-5 Hellcat', side: 'allied', sideLabel: 'Alliierte · USA (USN)',
    color: 0x1b2d48, wingSpan: 13.06,
    handling: { slowPitch: 1.04, slowRoll: 1.0, torque: 0.068, spool: 6.4, rollFloor: 0.62 },
    serviceCeiling: 11370, optAlt: 6200, maxSpeed: 170, cruiseSpeed: 122,
    stallSpeed: 40, thrust: 43, climbRate: 16.5, dragCoeff: 0.00105,
    pitchRate: 1.62, rollRate: 2.65, inertia: 0.23, rollInertia: 0.21,
    hp: 350, armor: 0.31, armorLabel: 'Schwer',
    mgAmmo: 2400, cannonAmmo: 0, mgOffsets: [-2.4, -2.0, -1.6, 1.6, 2.0, 2.4],
    gunsDesc: '6× 12,7mm M2 Browning',
    stats: { speed: 73, turn: 82, climb: 77, fire: 80, armor: 84 }
  },
  p39: {
    ...AIRCRAFT_SPECS.p51,
    id: 'p39', name: 'P-39Q Airacobra', side: 'allied', sideLabel: 'Alliierte · USA (USAAF)',
    color: 0x4b533b, wingSpan: 10.36,
    handling: { slowPitch: 0.98, slowRoll: 1.02, torque: 0.048, spool: 6.5, rollFloor: 0.60, lowBoost: 0.14 },
    serviceCeiling: 10670, optAlt: 3600, maxSpeed: 168, cruiseSpeed: 122,
    stallSpeed: 43, thrust: 42, climbRate: 16.0, dragCoeff: 0.00104,
    pitchRate: 1.58, rollRate: 2.80, inertia: 0.19, rollInertia: 0.17,
    hp: 295, armor: 0.24, armorLabel: 'Mittel',
    mgAmmo: 1000, mgOffsets: [-2.1, -0.25, 0.25, 2.1],
    cannonAmmo: 30, cannonOffsets: [0], cannonDmg: 78, cannonRate: 0.42, cannonSpeed: 610, cannonGravity: 1.35,
    gunsDesc: '1× 37mm M4 (Nase) + 4× 12,7mm M2',
    stats: { speed: 71, turn: 79, climb: 75, fire: 93, armor: 65 }
  },
  mig3: {
    ...AIRCRAFT_SPECS.yak3,
    id: 'mig3', name: 'MiG-3', side: 'allied', sideLabel: 'Alliierte · UdSSR (VVS)',
    color: 0x4b5e46, wingSpan: 10.20,
    handling: { slowPitch: 0.90, slowRoll: 0.92, torque: 0.056, spool: 6.4, rollFloor: 0.54, highBoost: 0.16 },
    serviceCeiling: 12000, optAlt: 7800, maxSpeed: 178, cruiseSpeed: 128,
    stallSpeed: 47, critAoA: 0.275, stallSnap: 1.22, thrust: 46, climbRate: 17.5, dragCoeff: 0.00095,
    pitchRate: 1.42, rollRate: 2.65, inertia: 0.21, rollInertia: 0.19, diveFactor: 1.36,
    hp: 270, armor: 0.20, armorLabel: 'Mittel',
    mgAmmo: 1500, mgOffsets: [-0.25, 0, 0.25], mgDmg: 4.0,
    cannonAmmo: 290, cannonOffsets: [-1.85, 1.85], cannonDmg: 9.5, cannonRate: 0.085, cannonSpeed: 840,
    gunsDesc: '3× 12,7mm UBS/BK + 2× 7,62mm ShKAS',
    stats: { speed: 82, turn: 66, climb: 84, fire: 70, armor: 55 }
  },
  ki45: {
    ...AIRCRAFT_SPECS.me410,
    id: 'ki45', name: 'Ki-45 Toryu', side: 'axis', sideLabel: 'Achse · Japan (IJA)',
    color: 0x3b4933, wingSpan: 15.02, radial: true,
    handling: { slowPitch: 0.90, slowRoll: 0.88, torque: 0, spool: 5.8, rollFloor: 0.48 },
    serviceCeiling: 10000, optAlt: 5000, maxSpeed: 152, cruiseSpeed: 112,
    stallSpeed: 43, thrust: 43, climbRate: 14.2, dragCoeff: 0.00116,
    pitchRate: 1.32, rollRate: 2.05, inertia: 0.30, rollInertia: 0.30,
    hp: 365, armor: 0.27, armorLabel: 'Schwer',
    mgAmmo: 100, mgOffsets: [0], mgDmg: 20, mgRate: 0.10, mgSpeed: 750,
    cannonAmmo: 16, cannonOffsets: [0], cannonDmg: 82, cannonRate: 0.45, cannonSpeed: 575, cannonGravity: 1.35,
    gunsDesc: '1× 37mm Ho-203 + 1× 20mm Ho-5 (Nase)',
    stats: { speed: 62, turn: 60, climb: 67, fire: 95, armor: 76 }
  }
});

// Clean turn targets in km/h, tuned for the game's wing loading and handling.
// These are gameplay values, not certified flight-test limits.
const CORNER_KMH = {
  zero: 265, ki51: 255, hurricane: 285, spitfire: 300, yak3: 305,
  il2: 285, hs129: 295, hellcat: 325, yak9t: 330, yak9u: 340,
  ki84: 335, n1k1: 330, ki61: 340, la5fn: 335, la7: 350,
  p39: 345, bf109: 350, a36: 340, ki45: 335, beaufighter: 345,
  mig3: 370, ki44: 375, p38: 380, corsair: 390, mosquito: 385,
  ta152: 400, p51: 400, typhoon: 390, fw190: 405, fw190d9: 410, tempest: 405,
  me410: 410, p47: 435, meteor: 455, he162: 475, me262: 510, ho229: 535
};
for (const spec of Object.values(AIRCRAFT_SPECS)) {
  spec.cornerSpeed = CORNER_KMH[spec.id] / 3.6;
  spec.cornerMin = spec.cornerSpeed * 0.92;
  spec.cornerMax = spec.cornerSpeed * 1.08;
}

// Representative loaded kg, total shaft kW (0 for jets), static kN, rolling
// coefficient. Estimated gameplay profiles, not certified performance data.
const RUNWAY_PROFILES = {
  spitfire: [3400, 1170, 11.6, .022],
  bf109: [3150, 1085, 11.9, .022],
  p51: [4300, 1110, 12.8, .021],
  fw190: [4350, 1250, 14.2, .023],
  fw190d9: [4300, 1290, 14.6, .023],
  p47: [6100, 1490, 16.4, .024],
  // Installed, not bench thrust. Approx. 1 km roll (low-confidence target):
  // https://www.flugzeugforum.de/threads/me262-nachbau-leistung.85578/
  me262: [7100, 0, 15.6, .021],
  // VK-105PF2 ground roll 275 m, not obstacle clearance:
  // https://military.wikireading.ru/h3GCYPTxUu
  yak3: [2690, 950, 8.4, .020],
  la7: [3260, 1360, 12.7, .022],
  hurricane: [3650, 955, 10.1, .023],
  corsair: [5450, 1490, 16.8, .024],
  zero: [2500, 700, 8.2, .020],
  ki84: [3600, 1360, 13.9, .021],
  ta152: [4750, 1290, 14.5, .023],
  he162: [2600, 0, 7.8, .020],
  me410: [9650, 2570, 28.5, .025],
  p38: [7900, 2200, 25.2, .022],
  beaufighter: [9900, 2570, 28.1, .026],
  a36: [4500, 990, 11.8, .022],
  il2: [6150, 1280, 14.3, .025],
  hs129: [5050, 1030, 12.4, .025],
  ki51: [2800, 700, 8.3, .024],
  tempest: [5200, 1630, 17.7, .023],
  typhoon: [5300, 1620, 17.2, .023],
  mosquito: [8600, 2420, 26.5, .024],
  la5fn: [3300, 1360, 12.4, .022],
  yak9t: [3025, 870, 9.7, .021],
  yak9u: [3200, 1100, 11.5, .021],
  ki61: [3150, 865, 9.9, .021],
  n1k1: [3900, 1360, 14.2, .023],
  ki44: [2800, 1130, 11.7, .021],
  meteor: [6250, 0, 17.8, .022],
  ho229: [7000, 0, 17.6, .021],
  hellcat: [5650, 1490, 16.1, .024],
  p39: [3550, 895, 10.4, .021],
  mig3: [3350, 995, 10.8, .022],
  ki45: [5300, 1610, 18.1, .023]
};
for (const spec of Object.values(AIRCRAFT_SPECS)) {
  const [massKg, shaftKW, staticKN, rolling] = RUNWAY_PROFILES[spec.id];
  spec.runway = { massKg, shaftKW, staticKN, rolling };
}

// Gameplay effects at full extension. Assign after airframe inheritance so
// variants like the Tempest can differ from their base aircraft.
const FLAP_PROFILES = {
  fowler: { pitch: 0.30, stallReduction: 0.21, lift: 0.30, cl: 0.21, drag: 0.00040, combat: true },
  plain:  { pitch: 0.20, stallReduction: 0.16, lift: 0.22, cl: 0.16, drag: 0.00055, combat: true },
  split:  { pitch: 0.06, stallReduction: 0.11, lift: 0.15, cl: 0.12, drag: 0.00095, combat: false }
};
for (const [type, profile] of Object.entries(FLAP_PROFILES)) profile.type = type;
// Keep the Mosquito and Beaufighter on the balanced default: both repeatedly
// miss the runway alignment gate with split flaps in the damaged approach test.
for (const spec of Object.values(AIRCRAFT_SPECS)) spec.flaps = FLAP_PROFILES.plain;
for (const id of ['p38', 'ki84', 'ki44', 'n1k1']) {
  AIRCRAFT_SPECS[id].flaps = FLAP_PROFILES.fowler;
}
for (const id of ['spitfire', 'hurricane', 'fw190', 'fw190d9', 'ta152', 'yak3', 'yak9t', 'yak9u',
  'zero', 'la5fn', 'la7', 'il2', 'p39', 'mig3', 'typhoon', 'meteor']) {
  AIRCRAFT_SPECS[id].flaps = FLAP_PROFILES.split;
}

// Normal gear travel, after airframe inheritance. Inputs are unscaled gameplay
// references in seconds, NOT factory timings. See #58 for sources and caveats.
const GEAR_TIME_FACTOR = 2 / 3;
function gearProfile(ids, gearType, retract, extend) {
  for (const id of ids) {
    Object.assign(AIRCRAFT_SPECS[id], {
      gearType,
      gearRetractTime: retract * GEAR_TIME_FACTOR,
      gearExtendTime: extend * GEAR_TIME_FACTOR
    });
  }
}
gearProfile(['spitfire', 'tempest', 'he162', 'la5fn', 'la7', 'ki84', 'ki44'], 'hydraulic', 10, 8);
gearProfile(['ta152', 'hs129', 'hurricane', 'typhoon', 'meteor', 'zero', 'ki61',
  'p51', 'corsair', 'hellcat', 'a36'], 'hydraulic', 12, 10);
gearProfile(['bf109', 'me410', 'beaufighter', 'ki45', 'p47', 'p38'], 'hydraulic', 15, 12);
gearProfile(['mosquito', 'n1k1'], 'hydraulic', 20, 15);
gearProfile(['me262', 'ho229'], 'hydraulic', 20, 18);
gearProfile(['fw190', 'fw190d9'], 'electric', 10, 10);
gearProfile(['p39'], 'electric', 22, 18);
gearProfile(['yak3', 'yak9u'], 'pneumatic', 6, 5);
gearProfile(['yak9t', 'mig3'], 'pneumatic', 7, 6);
gearProfile(['il2'], 'pneumatic', 10, 8);

// Secondary role only: these aircraft still fill fighter slots, not the
// reserved ground-attack slots. Assign after sharing airframe defaults.
for (const id of ['spitfire', 'hurricane', 'tempest', 'typhoon', 'mosquito',
  'p51', 'p47', 'p38', 'corsair', 'hellcat', 'p39', 'fw190', 'fw190d9', 'me410', 'yak9t', 'ki84', 'ki45']) {
  AIRCRAFT_SPECS[id].multirole = true;
}

// Fit defensive guns after airframe inheritance: neither the Hs 129 nor the
// Mosquito inherits the Me 410's remote mounts. Angles and ranges are gameplay limits.
AIRCRAFT_SPECS.me410.rearGun = {
  label: '2× 13 mm MG 131', ammo: 1000, speed: 750, damage: 6.8, interval: 0.075,
  range: 570, yaw: 54, minPitch: -35, maxPitch: 42, sound: 'bf109',
  mounts: [[-0.65, 0.03, 1.65], [0.65, 0.03, 1.65]]
};
AIRCRAFT_SPECS.il2.rearGun = {
  label: '12,7 mm UBT', ammo: 300, speed: 810, damage: 7.2, interval: 0.079,
  range: 500, yaw: 38, minPitch: -5, maxPitch: 48, sound: 'yak3',
  mounts: [[0, 0.98, 1.68]]
};
AIRCRAFT_SPECS.beaufighter.rearGun = {
  label: '7,7 mm Vickers K', ammo: 480, speed: 745, damage: 3, interval: 0.065,
  range: 450, yaw: 56, minPitch: -6, maxPitch: 55, sound: 'spitfire',
  mounts: [[0, 0.85, 1.92]]
};
AIRCRAFT_SPECS.ki51.rearGun = {
  label: '7,7 mm Te-4', ammo: 414, speed: 735, damage: 3, interval: 0.085,
  range: 420, yaw: 48, minPitch: -5, maxPitch: 52, sound: 'spitfire',
  mounts: [[0, 0.98, 1.68]]
};
AIRCRAFT_SPECS.ki45.rearGun = {
  label: '7,92 mm Typ 98', ammo: 450, speed: 750, damage: 3.4, interval: 0.072,
  range: 460, yaw: 52, minPitch: -8, maxPitch: 52, sound: 'spitfire',
  mounts: [[0, 0.88, 1.85]]
};

const CALLSIGNS_ALLIED = [
  'Red-1', 'Blue-2', 'Eagle-4', 'Spit-7', 'Hawk-3', 'Viper-5', 'Ace-9', 'Falcon-6',
  'Green-1', 'Gold-2', 'Mustang-8', 'Bolt-3', 'Corsair-5', 'Yak-11', 'Sokol-2', 'Tiger-4',
  'Lancer-6', 'Dagger-7', 'Comet-9', 'Fox-10'
];
const CALLSIGNS_AXIS = [
  'Falke-1', 'Adler-2', 'Blitz-4', 'Sturm-3', 'Wolf-6', 'Habicht-5', 'Kranich-7', 'Bär-8',
  'Bussard-1', 'Greif-2', 'Pfeil-3', 'Donner-4', 'Luchs-5', 'Rabe-6', 'Tatsu-7', 'Hayabusa-8',
  'Kaze-9', 'Sperber-10', 'Würger-11', 'Schwalbe-12'
];

// Applies to human pilots only. Solo uses the signed-in account; arena
// callers supply the verified session identity, never just a relay key.
function canFlyAircraft(id, identity = null) {
  if (typeof id !== 'string' || !Object.hasOwn(AIRCRAFT_SPECS, id)) return false;
  const spec = AIRCRAFT_SPECS[id];
  return !!identity || !(spec.jet || spec.rearGun || id === 'spitfire');
}

function shortAircraftType(name) {
  const parts = String(name || '').split(' ');
  return (parts.length > 1 && /^\d/.test(parts[1])) ? `${parts[0]} ${parts[1]}` : parts[0];
}
