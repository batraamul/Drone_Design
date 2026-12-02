# Changelog

All notable changes to AEROLAB X are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [1.0.0] — 2026-12-02 — Build 15: Open publication

All fifteen planned builds are complete.

### Added

- **Validation benchmarks** (`npm run benchmarks`): 48 cases against independent references, all within tolerance:
  - the 1976 U.S. Standard Atmosphere;
  - Totex balloon burst data;
  - the elliptic-wing limit of lifting-line theory;
  - the Friis equation;
  - the BPSK bit-error rate;
  - Buck's vapour-pressure formula;
  - the WMO tropopause on the ISA profile;
  - reproducibility and assurance-logic checks.

  Results are in `benchmarks/RESULTS.md`; the suite also runs in CI.
- **Manuscript draft:** `paper/main.tex` (IEEE style). `npm run figures` regenerates six figures from the models, and every number in the text comes from generated files; `npm run paper` builds the PDF.
- **Usability-study kit:** `docs/usability-study/`, with the protocol, tasks, SUS, concept test, consent and data templates, and `scripts/sus-score.mjs`.
- **Release metadata:** `.zenodo.json` and CITATION.cff 1.0.0; `docs/publication.md` covers reproducing, publishing the release with Zenodo for a DOI, and submitting.

### Changed

- Power, Components and Reports are marked available.

### Fixed

- Documentation: the balloon validation counts are corrected (4 inside the published range, 5 within 0.9 km of it).

## [0.15.0] — 2026-12-02 — Build 14: Defence applications and assurance (non-weapon)

### Added

- **Qualification planning** (Safety & Reliability → Qualification):
  - 38 tests from MIL-STD-810H (with Change 1), MIL-STD-461H (April 2026) and RTCA DO-160G;
  - each marked *applies*, *consider* or *not applicable* from the operating environment and the design (altitude, sounding mission, radios);
  - status and notes per test, and a CSV test plan;
  - weapon-related methods (gunfire shock, ballistic shock) are not offered.
- **Application profiles:** high-altitude cold, logistics resupply, coastal search and rescue, disaster relief and meteorological support. Each sets the environment and the operating altitude, so the whole design is re-sized.
- **Reliability & FMECA:**
  - mission reliability, MTBF and loss probability per flight against a target;
  - redundancy credit when one of six or more motors fails;
  - severity categories I–IV and the most critical modes;
  - a fault-tree export.
- **Traceability:** each requirement against its design value, with a verification method, evidence note, "verified" flag and status.
- **Baselines:** mark saved versions as baselines; see the results, parts and requirements that changed since.
- **Research checklists:** link security and GNSS-denied navigation, each item linked to its source.
- Four reliability formulas; project schema **v14** (`modules.assurance`).

### Fixed

- Engineering Reports: comparing with a saved version or another project compared against an empty design.

## [0.14.0] — 2026-12-02 — Build 13: Stratospheric sounding

### Added

- **Balloon model validated** against published Totex/Kaymont data for nine balloons (350–4000 g). At the published ascent rate and mid payload, every predicted burst altitude is within 1 km of the published range. The validation table is on the Sounding page.
- **Radiosonde (simulated):**
  - the sonde measures temperature, humidity, pressure and wind during the ascent;
  - temperature lag that grows with altitude, daytime solar heating, humidity lag that grows in the cold, and noise;
  - optional lag correction;
  - the WMO tropopause.
- **WMO-style profile:** standard pressure levels (temperature, dew point, RH, wind) and the full 1 s profile. It downloads as a text file labelled "SIMULATED DATA" and can be imported again and overlaid.
- Four more built-in formulas; project schema **v13** (`modules.sounding.radiosonde`).

## [0.13.0] — 2026-12-02 — Build 12: Release hardening

### Added

- Automated accessibility audit (axe-core, WCAG 2.1 A and AA) of 30 pages in the dark and light themes, part of every test run.
- Release tests:
  - the update flow (a newer release is found, offered with "Reload to update", applied, and projects are kept);
  - time budgets for opening every page and for the engineering engine;
  - damaged or newer-version project files are refused with a clear message.
- User guide (`docs/user-guide.md`) and known limitations (`docs/known-limitations.md`).

### Fixed

- Contrast of the design-flow step numbers (dark theme), of the description in selected layout cards and of the selected option in settings switches (light theme).
- The Mass & Balance views are now labelled groups, so their draggable parts are correctly exposed to assistive technology.

## [0.12.0] — 2026-12-02 — Build 11: Engineering intelligence and reports

### Added

- **Engineering Reports** (new page):
  - a self-contained, printable HTML report (and Markdown) with a version stamp (app version, build, schema, project revision, date);
  - it covers key results, requirements, every design check with its basis, every calculation with its equation, inputs, provenance and assumptions, the FMEA, saved twin runs and limitations;
  - design data as JSON.
- **Sensitivity analysis:** a tornado chart and elasticities showing which inputs (battery size, payload, speed, propeller, K_v, span, height, wind, site altitude) move a chosen result most.
- **Compare designs:** key results side by side with a saved version, another project or an example, with the better value marked.
- **Safety & Reliability** (new page): FMEA filled from your parts list and propulsion, with occurrence raised where the design's own checks give evidence. Every row is editable, with RPN, priority, status and a 5 × 5 risk matrix.
- Project schema **v12** (`modules.safety`).

## [0.11.0] — 2026-12-02 — Build 10: Integrated digital twin

### Added

- **Flight Simulator & Digital Twin** (new page):
  - flies your Mission Planner route in simulation with the mission wind plus gusts, your power model and battery;
  - virtual GNSS, IMU, barometer, power monitor and camera;
  - the navigation filter steers the aircraft, so sensor errors show up in the flown path;
  - a motor-health monitor (CUSUM) and the radio-link margin run on the same clock;
  - inject GNSS loss, link loss or motor degradation and choose the failsafes (loiter, return to launch, land, continue); low battery always returns home;
  - map of planned, flown and estimated paths with photo positions and events; a replay slider with a synchronised readout; timeline charts and an event log;
  - save runs in the project (with seed and app version) and download them as JSON or CSV.
- Lesson "Digital twins"; three more built-in formulas (78 in all).
- Project schema **v11** (`modules.twin`).

### Changed

- The navigation EKF is now a shared component with mid-step heading rotation, which is more accurate in tight turns, and an optional heading update.

## [0.10.0] — 2026-12-02 — Build 9: Learned perception, path planning, safe learning and health monitoring

### Added

- **AI & Autonomous Intelligence Lab** has six tabs. Each computes only when opened. All work is simulation only, seeded and repeatable.
  - **Perception:** a small neural network (7–8–8–1, written out in full with back-propagation and Adam) is trained in the browser on simulated photos. It is compared with the Build 8 classical detector on an unseen photo and across ground resolution, with learning curves. It keeps working with fewer pixels per tree.
  - **Path planning:** A*, Dijkstra, smoothed A*, RRT and RRT* around no-fly zones with safety buffers, drawn on a map. A table gives length, work and computation time, plus transit time and energy at the survey speed.
  - **Safe learning:** Q-learning agents with and without a safety shield in a windy gridworld, against the optimal policy from value iteration. The shielded agent never breaks the geofence while learning.
  - **Health monitoring:** a simulated flight log with motor-bearing wear. A vibration limit is compared with a multivariate Mahalanobis detector (alarm flight, delay, false alarms). Battery remaining useful life comes with an uncertainty band.
  - **Edge computing:** time and energy per frame for the detectors and your own model (GMAC) on four illustrative compute classes, with CPU and accelerator work separated.
- Lesson "Learning machines: neural networks, planning, safe learning and health", with a network-size calculator; seven more built-in formulas (75 in all).
- Project schema **v10** (`modules.ai.network`, `planning`, `rl`, `health`, `edge`).

## [0.9.0] — 2026-12-02 — Build 8: Micro drones, radio links, sensor fusion and perception

### Added

- **Radio Link Laboratory** (new page):
  - uses the telemetry radio from the parts list, an illustrative radio class (sub-GHz telemetry, LoRa, 2.4 GHz control, Wi-Fi, 5.8 GHz video) or your own values;
  - free-space and two-ray (ground reflection) path loss, noise floor, sensitivity, link margin, range with a fade margin, radio horizon, Fresnel-zone clearance and Shannon capacity;
  - checks the furthest point of the mission plan automatically;
  - margin-against-distance chart showing ground-reflection nulls, and a link-budget table;
  - **software-defined radio view:** BPSK, QPSK and 16-QAM constellations with noise at any SNR, simulated symbol errors against theory.

  Five new checks. The design flow gains a "Radio link" step (14 steps).
- **Micro Drone Laboratory** (teaching models):
  - why small drones fly for less time: rotor Reynolds number, figure of merit, small-motor and small-cell efficiency, and a hover-time-against-mass curve with your design on it;
  - quasi-steady flapping-wing hover (Ellington): lift coefficient needed, induced and profile power, power per kilogram, with hummingbird, bumblebee, insect-robot and ornithopter examples.

  States plainly that simplified models cannot validate insect-scale hardware.
- **AI & Autonomous Intelligence Lab** (simulation only):
  - attitude: gyro only, complementary filter and Kalman filter (which also finds the gyro bias);
  - navigation: GNSS only, dead reckoning and a 6-state extended Kalman filter, with a GNSS outage and a gyro-bias fault;
  - perception: counting young trees on synthetic aerial imagery with a classical detector, using your camera's ground resolution and motion blur; precision, recall and F1 against GSD.

  All data are seeded and repeatable; nothing connects to an aircraft.
- Lesson "Small drones, radio links and sensor fusion", with a link-budget calculator; eleven more built-in formulas (68 in all).
- Project schema **v9** (`modules.micro`, `modules.link`, `modules.ai`). Existing projects with a telemetry radio are linked to it.

### Changed

- The Design Summary lists link margin and range.
- Charts can use a logarithmic distance or mass axis.

## [0.8.0] — 2026-12-02 — Build 7: Payload Laboratory and Mission Planner

### Added

- **Payload Laboratory:**
  - five illustrative camera classes (1-inch, APS-C, small 12 MP, thermal, multispectral) or your own datasheet values;
  - ground sample distance, footprint, photo and line spacing, trigger interval, motion blur, field of view and coverage rate, with a footprint diagram;
  - "Fly at X m" for a target GSD;
  - **Add to the parts list:** the camera becomes a linked payload part, powered from a suitable rail and triggered by the flight controller, so its mass and power enter every budget.

  Five new checks.
- **Mission Planner** (planning aid):
  - survey a rectangle, or paste a polygon as lat/lon lines or KML;
  - lawn-mower lines spaced from the camera overlap;
  - wind triangle: fixed wings hold airspeed, multirotors hold ground speed and tilt; **Get the forecast wind** from Open-Meteo at the flight height;
  - time, energy per phase, flights needed, photos, and power-versus-speed charts with best-range and best-endurance speeds;
  - export a **QGroundControl `.plan`** (ArduPilot or PX4, multirotor, fixed wing or VTOL) and **KML** for Google Earth.

  Seven new checks, including the 120 m height note (India Drone Rules 2021).
- **Multirotor forward flight:** induced velocity from Glauert's model plus body drag.
- Lesson "Payloads and mission planning", with a GSD calculator; seven more built-in formulas (57 in all).
- The survey quadcopter and mapping wing examples now carry cameras.
- Project schema **v8** (`modules.payload`, `modules.mission`).

### Changed

- The design flow has 13 steps (Payload is optional).
- The payload mass target counts only mass not yet listed as payload parts, so nothing is counted twice.
- The Design Summary lists GSD, line spacing, mission time, energy and flights.
- Content Security Policy allows `https://api.open-meteo.com` for the forecast.

## [0.7.0] — 2026-11-26 — Build 6: Mass & balance, flight dynamics, OpenVSP

### Added

- **Mass & Balance:**
  - every part of the mass budget placed in 3D, with structure as rods, plates and discs;
  - centre of gravity and full inertia tensor;
  - **drag parts** on the top and side views, nudge them with the arrow keys, or type positions;
  - **Balance with the battery**, plus automatic battery placement for a 10 % static margin on fixed wings;
  - hover thrust split per rotor.

  Five new checks. The static margin in Aerodynamics now uses this computed CG until you enter a measured one.
- **Flight Dynamics** (simulation only):
  - **Fixed wing:** stability derivatives from the geometry; short-period, phugoid, roll, spiral and Dutch-roll modes with verdicts and an eigenvalue plot; elevator-step, vertical-gust and rudder-pulse responses. The eigen-solver reproduces Nelson's Navion example.
  - **Rotorcraft:** nonlinear 6-DoF hover simulation with motor lag, thrust limits, rotor allocation and a cascaded controller tuned from the inertia. A repeatable scenario (climb, move, side gust, yaw turn) gives settling times, overshoot, gust drift and motor saturation.

  Nine new checks.
- **Propeller at forward speed:**
  - cruise is now solved at the real advance ratio, giving propeller and motor efficiency instead of fixed estimates;
  - paste measured C_T/C_P-versus-J data (UIUC format) or use a documented generic curve;
  - a VTOL can have a **separate cruise motor and propeller**;
  - new check: the motor cannot reach cruise speed.
- **OpenVSP script export** from the 3D Design Studio: wing, fuselage, tail, booms and rotor discs, ready for VSPAERO.
- Lesson "Balance, inertia and how a drone flies", with a CG calculator; ten more built-in formulas (50 in all).
- Project schema **v7** (`modules.massProperties`, `modules.dynamics`, `propulsion.cruise`). The migration gives existing quadplanes a cruise set.

### Changed

- The design flow has eleven steps: Mass & balance after Propulsion, Flight dynamics after Structures.
- The VTOL quadplane example now uses a dedicated 13 × 8 in cruise propeller. Its cruise endurance is now 68 min.
- Line charts can show several series with a legend.

## [0.6.0] — 2026-11-26 — Build 5: Aerodynamics, structures, Formula Library

### Added

- **Aerodynamics** (fixed wing and VTOL):
  - aerofoil presets (Clark Y, NACA 2412/0012, SD7037, E387, MH 45; typical values) or your own data with provenance and source;
  - lifting-line (Glauert) span efficiency and lift slope with a DATCOM sweep correction;
  - a component drag build-up (skin friction, form factors, wetted areas) shown part by part;
  - the drag polar, cruise L/D, stall speed, best-glide and best-endurance speeds and a power-required curve;
  - neutral point, static margin and a suggested centre of gravity, drawn on a nose-to-tail balance strip.

  Eight new checks. Cruise power in Propulsion & Energy now uses the L/D from this polar, and the balloon glide uses its drag recomputed at the local Reynolds number.
- **Structural Analysis:**
  - wing spar and multirotor arm / VTOL boom tubes, auto-sized from common tube sizes or entered by you;
  - bending stress with a safety factor and margin of safety, deflection, and the arm's first bending frequency against the rotor 1P/2P excitations;
  - typical material records;
  - the balloon-release pull-out load used when it is the larger load.

  Seven new checks.
- **Formula Library:**
  - all 40 built-in formulas, each with a calculator and links to its code, test, documentation section and reference;
  - **your own formulas** per project: add, change and delete them, use any target, layout dimension or design result, and set optional pass/fail limits;
  - a safe expression engine (no eval) with unit checking: numbers can carry units, e.g. `1.225[kg/m³]`.

  Results appear in the design review and the Summary. The procedure for changing formulas is in `docs/formulas.md`.
- **Start from an example:** six complete working designs:
  - survey quadcopter;
  - heavy-lift hexacopter;
  - mapping fixed wing;
  - VTOL quadplane;
  - micro quadcopter;
  - balloon-launched glide-sonde.
- **Suggest a balloon** on the sounding page: the smallest example balloon with at least 3 km burst margin.
- Dashboard **welcome** screen and **Design health** card (flow progress ring, problems, warnings and headline numbers).
- Lessons "Wing aerodynamics, drag and balance" and "Sizing spars and arms", with drag-polar and tube-beam calculators.
- Project schema **v6** (`modules.aerodynamics`, `modules.structures`, `modules.formulas`), with an automatic migration.

### Changed

- The design flow has nine steps (Aerodynamics and Structures after Propulsion & energy); a step that does not apply to the layout says so.
- "Add example quadcopter set" became **Add example parts set**: it now matches the layout. Micro designs get a 2S set; fixed wings get one ESC and an airspeed sensor; hexacopters and VTOL get 6S.
- Visual refresh: page and card icons, result tiles with accent bars, and calmer layouts on the new pages.

### Fixed

- Pages with the design-flow bar no longer scroll sideways on phones. The mobile test now measures at the real screen width, after each page has rendered.

## [0.5.0] — 2026-11-23 — Build 4: Propulsion and energy, design flow, balloon glide-sonde

### Added

- **Propulsion & Energy** (Propulsion Laboratory and Power & Energy):
  - motor and propeller selection (illustrative library or your own datasheet or measured values, with a source);
  - the hover operating point (speed, torque, current, voltage, efficiency, throttle), total thrust versus throttle and full-throttle thrust-to-weight;
  - hot-and-high conditions;
  - a battery model with an open-circuit voltage curve, internal resistance and sag;
  - time-stepped endurance and range;
  - a mass budget against the take-off mass target;
  - fixed-wing cruise power.

  Thirteen new checks.
- **Design flow:** seven simple steps from targets to build sheet, with a step bar and Back/Next on every design page and a progress card on the dashboard.
- **Design Summary and build sheet:** flow status, open problems, scale drawing, dimensions, parts list (CSV), key results with model and provenance, and guidance for a journal paper (for example the Defence Science Journal) or a patent (InPASS prior-art search first). It prints cleanly.
- **Stratospheric Sounding Lab (early Build 13):**
  - balloon ascent to 33 km (gas, free lift, ascent rate, burst altitude and margin);
  - release, stall drop and pull-out within a load-factor limit (2-D simulation, Mach and Reynolds number);
  - glide with sonde vertical resolution;
  - a hybrid powered stage on the battery energy left;
  - a mission profile chart and stage table;
  - wind-aware ascent through the open SondeHub/Tawhiri predictor, with KML export.
- **Courses, books & tools:** NPTEL, Coursera and MIT courses, reference books, UIUC measured data, open-source tools (OpenVSP, XFLR5, FreeCAD, Blender, ArduPilot, PX4, QGroundControl, Gazebo, QGIS), and defence publication and patent services.
- **3D export** to STL (FreeCAD, OpenVSP, 3D printing) and glTF (Blender).
- Lessons "Matching motor, propeller and battery" and "Balloon-launched glide-sondes", with calculators.
- Non-weapon **defence applications** (logistics, surveillance and reconnaissance, met support, high-altitude operations) and disaster relief.
- Project schema **v4** (propulsion) and **v5** (balloon mission), with automatic migrations. Batteries gain an optional internal-resistance field.

### Changed

- "Propulsion Laboratory" is now titled "Propulsion & Energy"; "Civilian application" is now "Application".

## [0.4.0] — 2026-11-22 — Build 3: Avionics and electronics

### Added

- **Avionics Laboratory** (partial; link budget and SDR in Build 7):
  - add components from the library, add your own with a datasheet source, or start from an example quadcopter set;
  - connect power and data (UART, I²C, SPI, CAN, PWM/DShot, USB, Ethernet);
  - an auto-laid-out block diagram with colour-coded links and outlined problems;
  - a component editor for SI specifications, quantity, ports, provenance and source.
- **Electrical model** (`js/engineering/electrical.js`):
  - battery and regulator rails, and the pass-through flight-controller rail;
  - worst-case power budget per rail with utilisation, and converter input current at the lowest input voltage;
  - battery current, power and life;
  - checks for over-voltage, under-voltage, overload, 80 % derating, unpowered parts, power loops, missing ports, port overuse, 3.3 V/5 V logic mismatch, unconnected devices and unsourced data.

  The checks feed the design review, the inspector and the Problems panel.
- **Component Library** (partial; motors and propellers in Build 4): 20 illustrative "Example …" parts with search, type filter and "Add to project". There is no real product data; a test enforces this.
- Project schema **v3**: `modules.components`, with the 2→3 migration and import repair.
- Lesson "Avionics power budgets, regulators and logic levels" with a regulator and battery-life calculator, and 7 glossary terms.
- **Apache-2.0 licence** (`LICENSE`, `NOTICE`) and `CITATION.cff`.
- Roadmap Builds **13** (Stratospheric Sounding Laboratory), **14** (defence-style assurance with civilian scope) and **15** (open publication for IEEE Transactions). The Stratospheric Sounding Lab appears as a planned module.

### Changed

- Engineering checks without an equation or inputs no longer show empty sections.

## [0.3.0] — 2026-11-22 — Build 2: Configuration and 3D design

### Added

- **Drone Architecture** (partial, Build 2 scope done). Choose the aircraft category and one of 24 layouts:
  - multirotor X, +, H, Y, hexa, octo and coaxial Y6/X8;
  - fixed-wing conventional, V-tail, flying wing, delta and glider;
  - VTOL quadplane, tilt-rotor and tailsitter;
  - special and micro layouts.

  Set the key dimensions in any unit. Top, front and side scale drawings redraw as you type. A geometry review shows every derived value with its equation, inputs and provenance.
- **Geometry model** (`js/engineering/geometry.js`), each value documented and tested:
  - rotor positions and spin directions, wheelbase, propeller tip clearance, disc area, disc loading, and ideal hover induced velocity and power (momentum theory, ISA density at the operating-altitude target);
  - wing area, aspect ratio, mean aerodynamic chord and its position, quarter-chord sweep and aerodynamic centre;
  - tail areas and tail volume coefficients (conventional and V-tail), wing loading and fuselage fineness.
- **Geometry checks** in the design review, the inspector and the Problems panel: overlapping or crowded propellers, propellers over the body or fuselage, small tails, and a tail overlapping the wing.
- **3D Design Studio** (partial). An interactive 3D conceptual model built from the same geometry: rotate, pan, zoom, and perspective, top, front and side views. The dimension form sits beside the model. The 2D drawings are shown when WebGL is unavailable. three.js 0.170.0 is vendored with its MIT licence (`vendor/three`) and loaded only on this page.
- Project schema **v2**: `modules.configuration` with a 1→2 migration that keeps all content. Imports, Drive-merged copies and old versions are migrated and repaired with warnings. Changing the category switches to a layout of that category in one undo step.

## [0.2.2] — 2026-11-22 — E-Diary and AEROLAB X fully separate on the Mac

### Fixed

- **Root cause: shared app identity.** The manifest `id` was `"./"`, the same as E-Diary's. Chrome resolves a relative id against the origin, so both apps had the identity `https://batraamul.github.io/`. The browser treated AEROLAB X as a new version of E-Diary: the E-Diary icon opened AEROLAB X, and Chrome offered to "update" E-Diary's name and logo to AEROLAB X. The id is now `/Drone_Design/aerolab-x`, unique to AEROLAB X. A regression test stops it ever matching E-Diary again.
- **Repair for already-installed E-Diary apps.** While the ids collided, the browser could overwrite E-Diary's saved start address with AEROLAB X's. AEROLAB X's start_url now carries `launch=aerolab-x`. Any installed-app window on this host that opens AEROLAB X without it is sent to `/e-diary/index.html`. The browser then re-reads E-Diary's own manifest and restores E-Diary.
- The 0.2.1 guard let AEROLAB X keep running inside the E-Diary Safari window. The rule is now strict: on batraamul.github.io, AEROLAB X never runs inside any Safari Dock window on a Mac; it sends the window straight to E-Diary (`/e-diary/index.html`) before anything starts. The `?app=aerolab` exception and the address tagging are removed, and any stored exception is cleared.
- The service worker activates immediately for this release, so the corrected guard reaches windows that still run 0.2.1.
- macOS install help now says to install AEROLAB X with Chrome or Edge, not Safari "Add to Dock".

## [0.2.1] — 2026-11-22 — Keep E-Diary and AEROLAB X apart in Safari

### Fixed

- **E-Diary window showing AEROLAB X (Safari on macOS).** A Safari "Add to Dock" web app claims the whole host, and E-Diary shares `batraamul.github.io`. When AEROLAB X now loads inside a standalone Safari window that was not launched as AEROLAB X, it does not start; it shows "Returning to E-Diary…" and sends the window back to `/e-diary/` after 1.5 s. A button keeps a genuine AEROLAB X web app if one was installed before this release.
- AEROLAB X's own launch address carries `?app=aerolab` (manifest `start_url` and the address of a normal tab), so its own Dock app is recognised. Chrome, Edge, iOS and Android are unaffected.

## [0.2.0] — 2026-11-22 — Build 1.1: Google Drive sync and usability

### Added

- **Google Drive sync** (same design as E-Diary): sign in with your own OAuth Client ID (scope `drive.file`); each device keeps its copy as a JSON file in the Drive folder "AEROLAB X sync"; copies from all devices are merged item by item (three-way merge: edits on different devices are combined, the later edit wins on the same field, deletions stay deleted, nothing is lost). Syncs a few seconds after each change, every two minutes, on returning to the tab and when back online. Top-bar chip shows the sync state.
- **Erase this browser's copy**: once everything is in Google Drive, a shared computer can keep nothing; the data comes back at the next sign-in.
- **Install the app** card with a one-click install button where the browser supports it and instructions for Windows, macOS, Ubuntu/Kali Linux, Android and iOS.
- **Getting started** checklist on the dashboard that ticks off as you go; plain-English summary of the design review on the dashboard and inspector.
- Permanent deletions leave a deletion marker so other devices never bring a deleted project back.

## [0.1.0] — 2026-11-21 — Build 1: Foundation

### Added

- **Application shell**: top bar (current project, save state, undo/redo, simulation status, search, notifications, theme, inspector toggle, settings), grouped collapsible navigation for all 20 modules, resizable inspector and engineering console, mobile drawers, keyboard shortcuts, command palette (modules, projects, commands, glossary).
- **Dark aerospace theme** (default), light and system themes, compact density, reduced motion; strict Content-Security-Policy.
- **Dashboard** with current project, requirements, design review, recent projects, build roadmap, data safety and scope.
- **Project manager**: create, open, rename, describe, categorise, tag, duplicate, Trash/restore, permanent delete, notes (design log), named versions, version compare and restore (with safety snapshot, undoable), project import/export, full backup and merge-only restore.
- **IndexedDB persistence** with additive schema migrations and a migration log; document schema versioning with step-wise migrations and pre-migration snapshots.
- **Autosave** (debounced with maximum wait; also on hide, switch and before updates), optimistic concurrency with conflict resolution, cross-tab synchronisation, persistent-storage request.
- **State store** with immutable documents, coalesced undo/redo and a dependency-tracked derived-calculation graph.
- **Engineering foundations**: SI unit system with explicit conversions; provenance and model-fidelity taxonomy; International Standard Atmosphere (U.S. Standard Atmosphere 1976, to 86 km) validated against tabulated values; requirement-consistency checks with equations, inputs, assumptions and provenance.
- **Learning Centre (partial)**: three lessons (data provenance and fidelity; SI units; standard atmosphere) with calculators and knowledge checks; 41-term glossary.
- **Honest planned-module pages** for modules scheduled in later builds.
- **PWA**: manifest, icons, versioned offline cache, user-controlled update flow.
- **Quality gates**: structural checks, unit/engineering/integration/regression tests (Node), browser tests (Playwright, desktop and mobile).
- **CI/CD**: GitHub Actions workflow that tests every push and deploys `main` to GitHub Pages.
- **Documentation**: README, PROJECT_STATE, architecture, roadmap, engineering models, data model, AI models, deployment.

### Known limitations

- Modules other than Dashboard, My Projects, Settings and (partly) the Learning Centre are planned for later builds and perform no calculations yet.
- Requirement checks test only the consistency of targets, not whether a design meets them.
- Projects are stored per browser and origin; export backups to keep copies elsewhere.
