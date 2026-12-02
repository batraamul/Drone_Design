# Data model

All engineering quantities are stored in **SI units**. Every document carries a schema version so it can be migrated forward.

## 1. Project document (schema version 14)

| Field | Type | Description |
|---|---|---|
| `schemaVersion` | integer | Document schema version (currently 14; 1 = Build 1, 2 = Build 2, 3 = Build 3, 4 = Build 4, 5 = balloon mission, 6 = Build 5, 7 = Build 6, 8 = Build 7, 9 = Build 8, 10 = Build 9, 11 = Build 10, 12 = Build 11, 13 = Build 13, 14 = Build 14) |
| `id` | string `prj_…` | Stable project identifier |
| `revision` | integer | Persistence revision; increments on every save; used for conflict detection |
| `name` | string ≤ 120 | Project name |
| `description` | string ≤ 5000 | Purpose, environment, constraints |
| `category` | enum | `multirotor`, `fixed-wing`, `vtol`, `special`, `micro` |
| `application` | enum | Civilian application: `aerial-mapping`, `inspection`, `environmental`, `atmospheric`, `agriculture`, `search-rescue`, `communication-relay`, `scientific`, `education`, `other` |
| `stage` | enum | User-declared maturity: `concept`, `preliminary`, `detailed`, `prototype`, `testing` (deliberately no "flight-ready") |
| `tags` | string[] ≤ 20 | Free tags (each ≤ 40 characters) |
| `requirements` | object | Targets, see below |
| `notes` | Note[] ≤ 500 | Design log |
| `modules` | object | Module data: `configuration` (2), `components` (3), `propulsion` (4) and `sounding` (5), all required; see below. Unknown module keys are preserved |
| `createdAt`, `updatedAt` | ISO 8601 | Timestamps |
| `deletedAt` | ISO 8601 or null | Set when the project is in the Trash |
| `appVersion` | string | Application version that last wrote the document |

### Configuration (`modules.configuration`, schema 2)

`{ layout: string, options: { propulsion?: 'tractor' | 'pusher' }, params: { <key>: number (SI) } }`

- `layout` is one of the 24 ids in `LAYOUTS` (`js/engineering/configuration.js`); each belongs to a category.
- `params` holds exactly the parameters that `paramsFor(layout)` lists, each within its range: lengths in m, angles in rad, ratios dimensionless.
- Validation also requires the wing leading edge to lie within the fuselage length.
- A layout from another category is tolerated, for example after a Drive merge of a category change; the Architecture page then asks for a layout.
- Import and migration repair invalid values to the layout defaults, with warnings.

### Components (`modules.components`, schema 3)

`{ items: Component[] (≤ 200), connections: Connection[] (≤ 600) }`

| Component field | Type | Notes |
|---|---|---|
| `id` | `cmp_…` | Unique within the project |
| `type` | enum | `battery`, `regulator`, `flight-controller`, `companion`, `esc`, `receiver`, `telemetry`, `gnss`, `sensor`, `payload` |
| `name` | string ≤ 120 | |
| `catalogueId` | string or null | Library entry it came from |
| `quantity` | integer 1–64 | Only for ESC, GNSS, sensor and payload; 1 otherwise |
| `provenance` | enum | `illustrative`, `datasheet`, `user-input`, `measured` |
| `source` | string ≤ 500 | Datasheet or test reference; expected for datasheet and measured values |
| `specs` | object | The fields of its type, in SI units (V, A, C, kg, Hz, W) |
| `interfaces` | object | Port counts per interface kind allowed for its type |

A connection is `{ id: 'con_…', kind: 'power' | 'uart' | 'i2c' | 'spi' | 'can' | 'pwm' | 'usb' | 'ethernet', from, to }`, joining two different existing components.

Import and migration keep valid values, reset invalid ones to neutral defaults, and drop connections to missing components, with warnings.

### Propulsion (`modules.propulsion`, schema 4)

`{ motor: Part, propeller: Part, batteryId: cmp id | null, settings }`
- A Part is `{ name, catalogueId, provenance, source, specs }`.
- Motor specs: `kv` (rpm/V), `resistance` (Ω), `noLoadCurrent` (A), `maxCurrent` (A), `mass` (kg).
- Propeller specs: `diameter` of the data (m), `pitch` (m), `ct`, `cp`, `mass` (kg).
- Settings: `structureMass` (kg), `usableFraction`, `escEfficiency`, `isaDeltaT` (K), `cruiseLD`, `cruisePropEfficiency`, `cruiseMotorEfficiency`.

The 3→4 migration picks the illustrative propeller closest to the configured diameter and a matching motor.

### Balloon mission (`modules.sounding`, schema 5)

`{ enabled, gas: 'helium' | 'hydrogen', balloon: { name, catalogueId, provenance, source }, useDesignMass, useDesignWing, params, site: { latitude, longitude } }`

The params, all in SI, are:
- balloon and launch: `launchElevation`, `balloonMass`, `burstDiameter`, `balloonCd`, `freeLift` (kg), `trainMass`, `payloadMass`, `releaseAltitude` (AGL);
- aircraft: `wingArea`, `wingSpan`, `cd0`, `oswald`, `clMax`, `maxLoadFactor`;
- sonde and hybrid stage: `sampleInterval`, `hybridAltitude`, `poweredLD`, `poweredEfficiency`.

`enabled` is false by default; the 4→5 migration adds it disabled.

### Aerodynamics (`modules.aerodynamics`, schema 6)

`{ aerofoil: { name, catalogueId, provenance, source, specs }, settings }`

- Aerofoil specs (SI; angles in rad): `thickness`, `xMaxThickness`, `liftSlope` (per rad), `alphaZeroLift`, `clMax`, `reRef`, `cm0`.
- Settings: `cg` (m behind the nose, or `null` to show a suggested CG), `laminarFraction`, `miscDrag`, `extraDragArea` (m²), `boomDiameter` (m), `tailEfficiency`.

The 5→6 migration picks an aerofoil preset for the layout: MH 45 for flying wings and deltas, SD7037 for gliders, Clark Y otherwise.

### Structures (`modules.structures`, schema 6)

`{ material, armMaterial, settings: { loadFactor, safetyFactor, sparOuter, sparWall, armOuter, armWall } }`

- `material` and `armMaterial` are ids from `MATERIALS`.
- The four tube dimensions (m) are `null` when the tube is auto-sized.

### Mass & balance (`modules.massProperties`, schema 7)

`{ placements: { [componentId]: { x, y, z } }, payload: { x, y, z } | null }`

- Positions are in metres in the body frame: x forward, nose at 0 for fixed wings; z up.
- Parts without a placement use a default by type; on fixed wings an unplaced battery balances automatically.
- Placements of deleted components are dropped on import.

### Flight dynamics (`modules.dynamics`, schema 7)

`{ settings: { motorTimeConstant: s | null, attitudeBandwidth: rad/s | null, gustSpeed: m/s, elevatorStep: rad } }`

`null` means automatic (estimated from the propeller diameter, or a third of the motor bandwidth).

### Propulsion additions (schema 7)

- `propeller.table` (optional): `[{ J, ct, cp }]`, 3–60 rows with J increasing. This is measured forward-speed data.
- `cruise` (optional): `{ motor, propeller }` for VTOL layouts with separate cruise rotors. It has the same shape as the main motor and propeller, and may have its own `table`.
- The 6→7 migration adds a cruise set to existing quadplanes.

### Payload (`modules.payload`, schema 8)

`{ camera: null | { name, catalogueId | null, provenance, source, specs }, componentId: string | null, settings: { frontOverlap, sideOverlap, exposureTime: s, targetGsd: m | null } }`

- `specs`: `sensorWidth`, `sensorHeight`, `focalLength` (m), `imageWidth`, `imageHeight` (pixels, integers), `minInterval` (s), `mass` (kg), `power` (W), `supplyVoltage` (V).
- `componentId` links the camera to a `payload` part in `modules.components`; a dangling link is cleared on import.
- Overlaps are fractions (0.3–0.95).

### Mission (`modules.mission`, schema 8)

`{ area: { mode: 'rectangle' | 'polygon', centre: { lat, lon }, points: [{ lat, lon }] }, settings: { altitude, speed | null, width, length, rotation, heading | null, lineSpacing, windSpeed, windFrom, reserve, homeOffset }, autopilot: 'ardupilot' | 'px4' }`

- Angles are radians clockwise from north; `windFrom` is where the wind blows from.
- `speed: null` uses the cruise-speed target; `heading: null` follows the longest polygon edge (or the rectangle's long side).
- A polygon needs 3–200 points; otherwise the area falls back to the rectangle.
- The 7→8 migration adds both modules with defaults (no camera, a 300 m × 400 m rectangle).

### Micro Drone Laboratory (`modules.micro`, schema 9)

`{ scaling: { batteryFraction, discLoading: Pa }, flapping: { mass: kg, wingLength: m, chord: m, frequency: Hz, amplitude: rad }, presetId: string | null }`

### Radio link (`modules.link`, schema 9)

`{ source: 'manual' | 'component', componentId: string | null, presetId: string | null, model: 'free-space' | 'two-ray', modulation: 'bpsk' | 'qpsk' | 'qam16', settings: { frequency: Hz, txPower: dBm, txGain: dBi, rxGain: dBi, cableLoss: dB, bandwidth: Hz, noiseFigure: dB, requiredSnr: dB, groundHeight: m, fadeMargin: dB, distance: m | null, altitude: m | null } }`

- With `source: 'component'`, frequency and transmit power come from the telemetry part `componentId` (or the first telemetry part with a frequency).
- `distance: null` checks the furthest mission point; `altitude: null` uses the mission height.
- Decibel quantities are stored as plain numbers in their decibel unit.

### AI lab (`modules.ai`, schema 9)

`{ fusion: { seed, attitude: { gyroNoise: rad/s, gyroBias: rad/s, accelNoise: rad, burst: rad, tau: s }, nav: { gnssNoise: m, gnssRate: Hz, accelNoise: m/s², accelBias: m/s², gyroBias: rad/s, biasStep: rad/s, outageStart: s, outageLength: s, useVelocity: boolean } }, perception: { crownMin: m, crownMax: m, spacing: m, noise, threshold, weeds, seed } }`

The 8→9 migration adds all three with defaults. A project whose parts list has a telemetry radio with a frequency is linked to it.

Schema 10 (Build 9) adds to `modules.ai`:
- `network`: `{ hidden, epochs, learningRate, trainingScenes, seed }` for the learned detector;
- `planning`: `{ width: m, height: m, zones, zoneRadius: m, buffer: m, cell: m, rrtStep: m, rrtIterations, seed }`, with at most 250 000 grid cells;
- `rl`: `{ episodes, alpha, gamma, epsilon, wind, seed }`;
- `health`: `{ flights, wearStart, wearRate, noise, training, fade, seed }`;
- `edge`: `{ gmac, rate: Hz, megapixels }`.

The 9→10 migration fills them with defaults.

### Digital twin (`modules.twin`, schema 11)

`{ seed, gust: m/s, gnssLossAt: s, gnssLossLength: s, linkLossAt: s, linkLossLength: s, motorFaultAt: s, motorSeverity, failsafe: { gnss: 'loiter' | 'continue', link: 'rtl' | 'continue', motor: 'rtl' | 'land' | 'continue' }, runs: [RunRecord] }`

- Fault times are measured from take-off; 0 means the fault is off.
- A `RunRecord` is `{ id, at, appVersion, label, seed, outcome, reason, duration, distance, energyUsed, socEnd, photos, maxNavError, events, faults }`. At most 20 are kept.
- The full timeline is not stored; it is regenerated from the settings and seed, or exported as JSON or CSV.

### Radiosonde (`modules.sounding.radiosonde`, schema 13)

`{ tempOffset: K, surfaceRH, surfaceWind: m/s, jetWind: m/s, tauT: s, tauU: s, daytime, correctLag, seed }`

These are the settings of the simulated radiosonde flown during the balloon ascent. The 12→13 migration adds the defaults.

### Assurance (`modules.assurance`, schema 14)

`{ profile, tests, verification, baselines, checklists, reliability }`:
- `profile`: `{ minTemp: °C, maxTemp: °C, rain, saltFog, dust, icing, solar, lightning }`, the operating environment;
- `tests`: `{ [testId]: { status: 'planned' | 'in-progress' | 'passed' | 'failed' | 'waived', note } }`, keyed by the ids in `QUAL_TESTS` (for example `810-514`, `461-RE102`, `160-8`);
- `verification`: `{ [requirementKey]: { method: 'analysis' | 'simulation' | 'test' | 'inspection' | 'demonstration', note, verified } }`;
- `baselines`: `[{ versionId, number, label, at }]`, saved versions marked as baselines;
- `checklists`: `{ [itemId]: 'todo' | 'done' | 'na' }`;
- `reliability`: `{ hours: h | null (null = from the mission plan), target: probability of loss per flight }`.

The 13→14 migration adds the defaults. Unknown test, requirement or checklist ids are dropped on import.

### Safety (`modules.safety`, schema 12)

`{ rows: [FmeaRow], seededAt: ISO | null, environment: 'gb' | 'gf' | 'au' | 'harsh' }`

`FmeaRow` is `{ id, item, itemType, quantity, function, failureMode, effect, cause, severity, occurrence, detection, controls, actions, status: 'open' | 'closed', lambda, modeRatio, effectProbability, generated, evidence: [checkId] }`:
- severity, occurrence and detection are whole numbers from 1 to 10;
- `lambda` is in failures per 10⁶ h;
- `modeRatio` and `effectProbability` are fractions from 0 to 1;
- `lambda`, `modeRatio`, `effectProbability` and `environment` are used by the Build 14 FMECA and reliability prediction;
- at most 500 rows are kept.

### Your formulas (`modules.formulas`, schema 6)

`{ items: [{ id: 'fml_…', name, symbol, expression, unit, description, check: null | { op: '<=' | '>=', limit, severity: 'warning' | 'error' | 'info' } }] }`

- At most 100 formulas.
- Symbols are unique identifiers and must not be a function or constant name.
- `unit` is a key of `UNIT_DIMENSIONS` in `js/engineering/expression.js`.
- On import, invalid entries are dropped with a warning.

### Requirement entry

Each key holds `{ value: number | null, unit: <SI unit>, provenance: 'requirement' }`.

| Key | SI unit | Validation |
|---|---|---|
| `maxTakeoffMass` | kg | > 0 |
| `payloadMass` | kg | ≥ 0 |
| `endurance` | s | > 0 |
| `range` | m | > 0 (total distance per sortie) |
| `cruiseSpeed` | m/s | > 0 (true airspeed) |
| `operatingAltitude` | m | −5000 … ≈86 000 (AMSL, ISA range) |
| `maxWindSpeed` | m/s | ≥ 0 |

### Note

`{ id: 'note_…', title: string ≤ 200, body: string ≤ 50 000 (plain text), createdAt, updatedAt }`

## 2. IndexedDB stores (database `aerolab-x`, version 1)

| Store | Key | Indexes | Contents |
|---|---|---|---|
| `projects` | `id` | `updatedAt` | Current project documents (including Trash) |
| `versions` | `id` | `projectId` | Version snapshots: `{ id, projectId, number, label, note, reason, createdAt, appVersion, schemaVersion, revision, snapshot }` |
| `preferences` | `key` | — | `{ key, value, updatedAt }` — theme, layout, display units, autosave, last project, last backup |
| `meta` | `key` | — | Database metadata: `schemaVersion`, `migrations` log, `createdAt` |
| `learningProgress` | `id` (lesson id) | — | `{ id, attempts, lastScore, lastAttemptAt, completedAt }` |

Version `reason` values: `created`, `manual`, `pre-restore`, `pre-migration`, `import`, `duplicate`.

## 3. Exchange formats

### Project file (`*.aerolab.json`)

```json
{
  "format": "aerolab-x/project",
  "formatVersion": 1,
  "exportedAt": "2026-11-21T18:00:00.000Z",
  "appVersion": "0.1.0",
  "project": { "...": "project document" },
  "versions": [ { "...": "version records (optional)" } ]
}
```

A bare project document is also accepted on import. Imports never overwrite: if the ID already exists, the project is added as a copy with a new ID.

### Full backup (`aerolab-x-backup-*.json`)

`{ format: 'aerolab-x/backup', formatVersion: 1, exportedAt, appVersion, databaseVersion, projects[], versions[], preferences[], learning[] }`

Restoring a backup **merges**: missing projects are added, identical ones (same revision and timestamp) are skipped, differing ones are added as copies, and existing preferences are kept.

### Google Drive device copy (`AEROLAB X — <device>.json`)

Stored in the Drive folder *AEROLAB X sync* (Drive `appProperties`: `aerolab=folder` for the folder; `aerolab=device`, `dev=<device id>`, `name=<device name>` for each copy):

`{ app: 'AEROLAB X', kind: 'device-copy', format: 1, appVersion, device: { id, name }, savedAt, data: { projects[], versions[], learning[], gone: { projectId: deletedAt } } }`

Merging (`js/sync/merge.js`) is three-way against the copy merged from that device last time (`meta` store key `gd-base:<device>`): changed on one side → that side; changed on both → later `updatedAt`; deleted on one side and unchanged on the other → deleted; deleted versus edited → edit kept; notes merged by id; permanently deleted projects listed in `gone` never return. The per-device `revision` counter is not synced. Sync settings live in `localStorage` (`aerolab:gdrive`, `aerolab:device`); the Google access token only in `sessionStorage`.

## 4. Migration policy

- **Database:** numbered, additive migrations only (new stores and indexes). Never delete stores, indexes or records.
- **Documents:** `MIGRATIONS[n]` upgrades schema n → n + 1 on a deep copy and must preserve all user content. The original document is saved as a `pre-migration` version before the upgraded one replaces it.
- **Newer files:** documents or files written by a newer schema are refused with a clear "update the application" message, never partially read.
