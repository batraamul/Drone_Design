# AEROLAB X — User guide

AEROLAB X is a browser application for the conceptual design, analysis and simulation of civilian drones and micro aerial vehicles. It runs entirely in your browser. Projects are stored on your device, can be exported as files, and can optionally be synchronised with your own Google Drive.

> **Educational and research tool.** No result in AEROLAB X establishes airworthiness or permission to fly. Simulations never connect to, or command, a real aircraft. Weapon, targeting and weapon-release functions are not provided.

## 1. Getting started

1. Open the application: <https://batraamul.github.io/Drone_Design/>. It can be installed as an app (browser menu → *Install*) and then works offline.
2. On **Projects**, choose **New project** for a blank design, or **Start from an example**. The examples are a survey quadcopter, a mapping fixed wing, a quadplane VTOL, a micro quadcopter, a hexacopter and a long-endurance wing.
3. The **Design Summary** shows the 14-step design flow, the key results and every open problem. Each step links to the page that completes it.

Changes save automatically ("Saved" appears in the top bar). **Undo** and **Redo** work everywhere (Ctrl/Cmd + Z, Ctrl/Cmd + Shift + Z).

## 2. The design flow

| Step | Page | What you do |
|---|---|---|
| 1 | Projects / Design Summary | Name the project and set requirements: mass, payload, endurance, range, speed, altitude, wind |
| 2 | Drone Architecture | Choose the category and layout; set the geometry |
| 3 | Avionics Laboratory | Add the battery, flight controller, ESCs, radios, GNSS and payload; connect power and data |
| 4 | Propulsion & Energy | Choose motor and propeller; check hover, cruise, endurance and the mass budget |
| 5 | Mass & Balance | Place parts; balance the CG |
| 6 | Aerodynamics | Aerofoil, drag polar, stall speed, static margin (winged aircraft) |
| 7 | Structures | Spar and arm sizing, deflection and vibration |
| 8 | Flight Dynamics | Stability modes (fixed wing) and the hover simulation (rotorcraft) |
| 9 | Payload Laboratory (optional) | Camera, ground resolution, overlap, blur |
| 10 | Mission Planner | Survey area, flight lines, wind, energy; QGroundControl and KML export |
| 11 | Radio Link Laboratory | Link budget to the furthest mission point |
| 12 | 3D Design Studio | Review the 3D model; export an OpenVSP script |
| 13 | Stratospheric Sounding Lab (optional) | Balloon ascent, release and glide-back |
| 14 | Design Summary | Resolve problems; print the build sheet |

Every number shows **where it comes from**: hover over or open any result to see its equation, its inputs and a provenance label. The labels are *Your input*, *Calculated*, *Concept estimate*, *Simulation*, *Measured*, *Illustrative* and *Datasheet*. Catalogue parts named "Example …" carry illustrative typical values; replace them with datasheet values for real work.

## 3. Laboratories

- **Micro Drone Laboratory:** why small drones fly for less time; flapping-wing hover.
- **Flight Simulator & Digital Twin:** fly the planned mission with wind, virtual sensors, the navigation filter, the radio link and failsafes. Inject GNSS loss, link loss or motor degradation. Replay the timeline, save runs in the project, and export JSON or CSV.
- **AI & Autonomous Intelligence Lab** (simulation only), in six tabs:
  - sensor fusion;
  - perception (a classical detector and a neural network trained in your browser);
  - path planning;
  - safe reinforcement learning;
  - health monitoring;
  - edge-computing estimates.
- **Safety & Reliability:**
  - FMEA filled from your design;
  - risk matrix;
  - qualification test planning: MIL-STD-810H, MIL-STD-461H and RTCA DO-160G matrices from your operating environment, with application profiles (high-altitude cold, logistics, coastal search and rescue, disaster relief, meteorological support) and a CSV test plan;
  - reliability and FMECA: mission reliability, MTBF, loss probability against a target, severity categories, the most critical modes and a fault-tree export;
  - requirements traceability: each requirement against its design value, with a verification method, evidence and status;
  - design baselines: mark saved versions as baselines and see every change since then;
  - research checklists: link security and GNSS-denied navigation, each item with its source.
- **Engineering Reports:** a versioned, printable report (HTML and Markdown); sensitivity (tornado) charts; comparison with saved versions, other projects or examples.
- **Formula Library:** every built-in formula with its model, test and documentation, plus your own formulas with units checked.
- **Learning Centre:** lessons with calculators and quizzes, and links to NPTEL, Coursera and tools.

## 4. Keeping your work safe

- **Versions:** *Save version* on the project page keeps a named snapshot. You can compare it with the current design, or restore it (a safety snapshot is kept first).
- **Export / Import:** *Export* writes a `.aerolab.json` file. *Import* reads one back as a copy. Files from older versions are upgraded automatically. Files from a newer version are refused with an explanation.
- **Backups:** *Settings → Backup* exports every project at once.
- **Google Drive** (optional): *Settings → Google Drive* synchronises projects with a folder in your own Drive. Nothing is sent anywhere else.
- **Storage:** the browser may clear site data under pressure. *Request persistent storage* in Settings asks it not to. Keep exported backups.

## 5. Updates and offline use

After the first visit the application works offline. When a new version is published, a notice offers **Reload to update**, and projects are kept. *Settings → Check for updates* checks immediately. The version and build are shown in Settings and in every report.

## 6. Accessibility

- Every page is checked automatically against WCAG 2.1 AA rules (axe-core) in both themes.
- Everything can be operated from the keyboard: Tab, Enter and Space, arrow keys in charts, sliders and the balance views, and Ctrl/Cmd + K for the command palette.
- Charts and diagrams have text descriptions.
- Light and dark themes and a compact density are in Settings.

## 7. Troubleshooting

| Symptom | What to do |
|---|---|
| "Close other AEROLAB X tabs" | Another tab is using an older version of the local database. Close it and reload. |
| A page shows "Open a project first" | Open or create a project on **Projects**. |
| A result shows "Not set" | An input it needs is missing; the Inspector (right panel) lists what is needed. |
| The Mission or Digital Twin page has nothing to fly | Complete Propulsion & Energy (battery and motor) and plan the mission. |
| The forecast wind does not load | It needs an internet connection to `api.open-meteo.com`; enter the wind by hand instead. |
| Data seems to be lost | Check **Projects → Trash**; restore from a version or an exported file. |

See also `docs/known-limitations.md`, `docs/engineering-models.md` (every model, with its equations and tests) and `docs/data-model.md`.
