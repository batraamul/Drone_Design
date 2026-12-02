# AEROLAB X

**Drone Design, Intelligence & Simulation Studio** — a modular, local-first engineering workstation for civilian and non-weapon defence UAVs and micro aerial vehicles: configuration, avionics, propulsion, energy, aerodynamics, structures, flight dynamics, mission planning, simulation, AI and engineering documentation, built around one shared project model.

> **Status: Build 1 of 12 (Foundation), version 0.2.0 (adds Google Drive sync).** The shell, project management, local persistence, engineering foundations and part of the Learning Centre are complete. Other modules are labelled *Planned* in the app and perform no calculations yet. See [`docs/roadmap.md`](docs/roadmap.md).

Hosted app (after deployment): **https://batraamul.github.io/Drone_Design/**

- **User guide:** [`docs/user-guide.md`](docs/user-guide.md) · **Known limitations:** [`docs/known-limitations.md`](docs/known-limitations.md)

## What it does

- **Start from an example** — six complete working designs (survey quad, heavy-lift hexa, mapping fixed wing, VTOL quadplane, micro quad, balloon glide-sonde) to learn from and edit; or start blank and follow the nine-step design flow.

- **Projects** — create, duplicate, tag, describe, version, compare, restore, Trash, import/export and full backups; autosave with protection against two tabs overwriting each other; undo/redo.
- **Design requirements** — MTOW, payload, endurance, range, cruise airspeed, operating altitude and maximum wind, stored in SI units with display units of your choice, with live consistency checks (each shows its equation, inputs, assumptions and provenance).
- **Standard atmosphere** — ISA (U.S. Standard Atmosphere 1976) to 86 km, validated against the published tables; air properties at the operating altitude.
- **Drone Architecture** (Build 2) — pick one of 24 layouts:
  - quad, hexa, octo, coaxial and H multirotors;
  - conventional, V-tail, flying-wing, delta and glider fixed wings;
  - quadplane, tilt-rotor and tailsitter VTOL;
  - special and micro layouts.

  Set its dimensions in any unit. Scale top, front and side drawings and a geometry review update as you type: propeller clearance, disc loading, ideal hover power, wing area, aspect ratio, MAC and tail volume coefficients, each with its equation.
- **3D Design Studio** (Build 2) — rotate, pan and zoom a 3D conceptual model built from the same numbers, with standard views. The 2D drawings are shown if WebGL is unavailable.
- **Avionics Laboratory** (Build 3) — add batteries, regulators, flight controller, ESCs, radios, GNSS, sensors and payloads. Connect power and data and see a block diagram. A worst-case power budget per rail and compatibility checks cover voltages, current ratings, ports and 3.3 V/5 V logic levels. The **Component Library** offers illustrative example parts; your own parts carry their datasheet source.
- **Propulsion & Energy** (Build 4) — match motor, propeller and battery: hover power, throttle, thrust-to-weight, battery sag, mass budget, endurance and range, including hot-and-high conditions.
- **Aerodynamics** (Build 5) — aerofoil, lifting-line span efficiency, drag build-up, drag polar, stall and best-glide/endurance speeds, power required, neutral point, static margin and suggested CG.
- **Structural Analysis** (Build 5) — wing spar and arm/boom tubes, auto-sized from common sizes: stress and margin of safety, deflection, and arm vibration against the rotor frequencies.
- **Mass & Balance** (Build 6) — drag parts on top and side views; see the centre of gravity, inertia and per-rotor hover load; balance with the battery in one click.
- **Flight Dynamics** (Build 6, simulation only) — fixed-wing stability modes (short period, phugoid, roll, spiral, Dutch roll) with responses; a 6-DoF hover simulation with a tuned controller, gusts and motor limits.
- **Payload Laboratory** (Build 7) — choose a camera class or enter your own: ground resolution, footprint, overlap, trigger interval and motion blur; add it to the parts list so its mass and power count.
- **Mission Planner** (Build 7) — survey a rectangle or a pasted polygon: flight lines from the camera, wind (with forecast wind), time, energy, flights needed and photos; export a QGroundControl plan or KML.
- **Radio Link Laboratory** (Build 8) — will telemetry reach the whole mission? Path loss with ground reflection, margin, range, radio horizon and Fresnel zone, plus a software-defined-radio constellation view.
- **Micro Drone Laboratory** (Build 8) — why small drones fly for less time (rotor Reynolds number, motor and cell scaling) and how flapping wings hover. Teaching models only.
- **Safety & Reliability** (Builds 11 and 14) — FMEA filled from your design and its checks, with risk priority numbers and a risk matrix; qualification test planning (MIL-STD-810H, MIL-STD-461H, RTCA DO-160G) with non-weapon application profiles; reliability, FMECA and a fault tree; requirements traceability; design baselines; and link-security and GNSS-denied navigation checklists with sources.
- **Engineering Reports** (Build 11) — a versioned, printable report with every equation, assumption and check; sensitivity (tornado) charts; comparison with saved versions, other projects or examples.
- **Flight Simulator & Digital Twin** (Build 10, simulation only) — fly the planned mission with wind, virtual sensors, the navigation filter, radio link, battery and motor-health monitor; inject GNSS loss, link loss or motor faults and watch the failsafes; replay, save and export the run.
- **AI & Autonomous Intelligence Lab** (Builds 8–9, simulation only) — six tabs:
  - sensor fusion: complementary filter, Kalman filter and EKF with outages and faults;
  - perception: tree counting with a classical detector and a neural network trained in the browser;
  - path planning: A*, Dijkstra, RRT and RRT* around no-fly zones;
  - safe learning: Q-learning with a safety shield;
  - health monitoring: motor-wear alarms and battery remaining life;
  - edge computing: will a model run on board?
- **OpenVSP export** — a `.vspscript` that rebuilds the geometry in OpenVSP for VSPAERO analysis.
- **Formula Library** (Build 5) — every built-in equation with a calculator and links to its code, test and reference; add, change and delete your own unit-checked formulas that use any design value and appear in the review and summary ([procedure](docs/formulas.md)).
- **Design flow and Design Summary** — fourteen steps from targets to a printable build sheet with parts list (CSV), key results with provenance, and paper and patent guidance.
- **Stratospheric Sounding Lab** (Build 13) — carry the aircraft to 33 km on a balloon (burst model validated against published Totex data), simulate the release, stall and pull-out, the glide and a hybrid powered return; a simulated radiosonde with lag correction, WMO standard levels and tropopause, and a labelled WMO-style profile that exports and re-imports; wind-aware ascent prediction (SondeHub/Tawhiri) with KML export.
- **Open-source tools** — export the 3D model to STL/glTF for FreeCAD, OpenVSP, Blender or 3D printing; the Learning Centre links NPTEL, Coursera and MIT courses, books, UIUC propeller data, and tools such as XFLR5, ArduPilot, PX4 and QGroundControl.
- **Learning Centre** — lessons on data provenance and model fidelity, SI units, the standard atmosphere, multirotor layout and hover, wing planform and tail sizing, avionics power budgets, propulsion matching and balloon glide-sondes, wing aerodynamics and balance, and spar and arm sizing, with calculators and knowledge checks; searchable glossary.
- **Workstation** — dark/light themes, command palette (`Ctrl/⌘ + K`), resizable inspector and engineering console (log, problems, calculation register), offline use and installable PWA.

## Install it

Open **https://batraamul.github.io/Drone_Design/** and install it from the browser. No download or administrator rights are needed; it gets its own window and icon, works offline, and updates itself whenever a new version is published here.

| System | How |
|---|---|
| Windows | Chrome or Edge → install icon at the right of the address bar (or menu → *Install AEROLAB X*) |
| macOS | Chrome or Edge as above; Safari (macOS 14+) → File → *Add to Dock* |
| Ubuntu / Kali Linux | Chrome or Chromium → install icon in the address bar |
| Android / iPhone | Chrome → *Install app*; Safari → Share → *Add to Home Screen* |

Settings → *Install the app* has a one-click install button where the browser supports it.

## Your data in Google Drive (multi-device sync)

Like E-Diary, AEROLAB X can keep your projects as JSON files in **your own Google Drive** and merge changes made on different computers:

1. Settings → **Google Drive sync** → paste your Google OAuth Client ID (the same one E-Diary uses; its *Authorized JavaScript origins* must include `https://batraamul.github.io`, and the Google Drive API must be enabled in that Google Cloud project).
2. Give this device a name (e.g. *Office PC*) and click **Connect Google Drive and sync**.
3. Repeat on each computer. Each device writes `AEROLAB X — <device>.json` in the Drive folder *AEROLAB X sync* and merges the others item by item: edits on different computers are combined, the later edit wins on the same field, deleted items stay deleted, nothing is lost.

The browser keeps a working copy so the app opens instantly and works offline; changes go to Drive a few seconds later. On a shared computer, **Erase this browser's copy** removes it once everything is in Drive.

## Engineering honesty

Every value is labelled with its provenance (requirement, user input, assumption, illustrative, datasheet, conceptual estimate, analytical, simulation, measured, validated). Results are preliminary estimates for learning and early design exploration — **not** certified engineering analysis, validated CFD/FEA, flight approval or regulatory authorisation. AEROLAB X never labels a design flight-ready.

## Responsible use

For civilian, scientific, educational, inspection, mapping, environmental-monitoring and search-and-rescue aircraft, and non-weapon defence roles: logistics and resupply, surveillance and reconnaissance, meteorological support and high-altitude operations. AEROLAB X contains no weapon design or integration, targeting, weapon release or delivery, autonomous attack or harmful-payload functions. AI and autonomy experiments run only in simulation and are never connected to physical flight controls.

## Run locally

No build step is needed to run the app; it must be served over `http(s)` (ES modules do not load from `file://`).

```bash
git clone https://github.com/batraamul/Drone_Design.git
cd Drone_Design
python3 -m http.server 8080        # or: npm run serve
# open http://localhost:8080/
```

Data lives in your browser's IndexedDB for that address. Use **Settings → Export full backup** to keep a copy.

## Develop and test

Requires Node.js 22 or newer.

```bash
npm ci
npm run check        # structural quality gate
npm run test:unit    # unit, engineering, integration and regression tests (Node test runner)
npm run build        # assemble _site/ (what GitHub Pages serves)
npx playwright install chromium
npm run test:e2e     # browser tests against _site/ under /Drone_Design/
npm test             # all of the above
npm run benchmarks   # validation against published references (writes benchmarks/RESULTS.md)
npm run figures      # regenerate the manuscript figures from the models (paper/figures/)
npm run paper        # compile paper/main.pdf (needs pdflatex)
```

## Validation and publication

The validation suite compares the models with independent references:
- the 1976 U.S. Standard Atmosphere;
- published Totex balloon burst data;
- lifting-line theory;
- the Friis equation;
- textbook bit-error rates;
- Buck's vapour-pressure formula.

**48 of 48 cases pass.** See [`benchmarks/RESULTS.md`](benchmarks/RESULTS.md).

Other material:
- **Manuscript draft:** `paper/`. Every number and figure in it is generated by the code.
- **Usability-study kit:** [`docs/usability-study/`](docs/usability-study/README.md).
- **Reproducing, archiving and submitting:** [`docs/publication.md`](docs/publication.md).

## How to cite

Use the metadata in [`CITATION.cff`](CITATION.cff) (GitHub shows a "Cite this repository" button). Once the release is archived on Zenodo, cite its DOI.

## Deployment

GitHub Actions (`.github/workflows/ci-deploy.yml`) tests every push and deploys `main` to GitHub Pages after all gates pass. One-time setting: **Settings → Pages → Source: GitHub Actions**. Update behaviour for installed apps and local copies is described in [`docs/deployment.md`](docs/deployment.md).

## Repository layout

```
index.html, manifest.json, service-worker.js, version.json
css/            main, dashboard, engineering, responsive
js/
  app.js, router.js, database.js, project-manager.js, project-schema.js, state-manager.js, version.js
  engineering/  units, provenance, atmosphere, requirements, configuration, geometry, components, catalogue, electrical, propulsion, sounding   (pure, tested models)
  modules/      dashboard, projects, architecture, design-studio, avionics, component-library, propulsion, sounding, summary, settings, planned-module, module-registry, learning/
  ui/           shell, inspector, bottom panel, command palette, dialogs, notifications, components, icons
  utils/        dom, events, ids, immutable data, diff, format, logger, preferences, file, PWA
  visualisation/ plots, views2d (scale drawings), view3d (three.js model), block-diagram
vendor/three/   three.js 0.170.0 (MIT), see its README
assets/icons/   app icons
tests/          unit/, engineering/, integration/, regression/, e2e/
scripts/        serve, build-site, check-structure, benchmarks, figures, sus-score
benchmarks/     validation cases and results (npm run benchmarks)
paper/          manuscript draft, generated figures and tables
docs/           architecture, roadmap, engineering-models, data-model, ai-models, deployment
```

## Documentation

- [`PROJECT_STATE.md`](PROJECT_STATE.md) — current build, completed and pending work, known issues, next task
- [`CHANGELOG.md`](CHANGELOG.md)
- [`docs/architecture.md`](docs/architecture.md) — architecture, libraries, simulation/AI approach, risks, acceptance evidence
- [`docs/engineering-models.md`](docs/engineering-models.md) — equations, assumptions, validation
- [`docs/data-model.md`](docs/data-model.md) — project schema, storage, file formats, migrations
- [`docs/formulas.md`](docs/formulas.md) — how to add, change or delete formulas (yours and built-in)
- [`docs/ai-models.md`](docs/ai-models.md) — AI scope and rules
- [`docs/deployment.md`](docs/deployment.md) — CI/CD, updates, rollback
- [`docs/roadmap.md`](docs/roadmap.md)
- [`docs/publication.md`](docs/publication.md) — reproduce results, archive with a DOI, submit the paper
- [`docs/usability-study/`](docs/usability-study/README.md) — study protocol, tasks, SUS and consent templates
- [`benchmarks/RESULTS.md`](benchmarks/RESULTS.md) — validation results

## Licence

AEROLAB X is open source under the **Apache License 2.0** (see [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE)). You may use, study, modify and redistribute it, including commercially. Keep the copyright and licence notices, and state the changes you make. The licence includes a patent grant from contributors and comes with no warranty.

Third-party code keeps its own licence: three.js is MIT (`vendor/three/LICENSE`).

To cite AEROLAB X in a publication, use [`CITATION.cff`](CITATION.cff); GitHub shows a "Cite this repository" button.
