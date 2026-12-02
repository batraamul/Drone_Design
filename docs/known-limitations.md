# AEROLAB X — Known limitations

AEROLAB X is for education and conceptual design. These are the known limits of the models and of the application. Each model's own section in `docs/engineering-models.md` gives its assumptions in full.

## Scope and use

- No result establishes airworthiness, certification, qualification or permission to fly. Regulatory notes, such as India's Drone Rules 2021 and Digital Sky, are reminders and not legal advice.
- Simulations never connect to, or command, a real aircraft. Learned policies, detectors and estimators are teaching implementations, not flight software.
- Weapon, targeting, weapon-release and harmful-payload functions are deliberately absent. Defence content is limited to non-weapon roles and assurance planning.

## Data

- Catalogue parts named "Example …" have illustrative typical values, not manufacturer data. The same applies to the aerofoils marked "typical values", the camera and radio classes, the compute classes and the reliability failure rates.
- Empirical fits are illustrative: small-rotor figure of merit, small-motor efficiency, cell specific energy and component failure rates.
- Seeded random data drive every simulation (fusion, perception, planning, learning, health, digital twin). They are labelled as simulated.

## Models

| Area | Main limitation |
|---|---|
| Atmosphere | ISA (U.S. Standard Atmosphere 1976) only, up to 86 km; the actual weather differs |
| Propulsion | Steady-state motor and propeller models; no thermal model; generic propeller curves unless you paste measured data |
| Battery | Constant internal resistance; no temperature or ageing effects on capacity (except the health-monitoring exercise) |
| Aerodynamics | Lifting line and component drag build-up for conventional layouts; no CFD; low-Reynolds-number effects only approximately |
| Structures | Beam sizing of spars and arms; no joints, buckling of thin skins or fatigue life |
| Flight dynamics | Linearised modes for fixed wings; hover 6-DoF for rotorcraft; no full nonlinear fixed-wing simulation |
| Digital twin | Point mass with heading and height (no attitude dynamics); flat ground, no terrain or obstacles; idealised track-frame IMU |
| Mission | Flat earth near the area; constant wind (plus gusts in the twin); exported plans must be checked in the ground station |
| Radio link | Flat ground, no terrain, buildings, airframe shadowing, antenna patterns or interference |
| Payload | Pinhole nadir camera; no gimbal, lens distortion or rolling shutter |
| Micro drones | Scaling fits and quasi-steady flapping wings; cannot validate insect-scale hardware |
| AI lab | Synthetic data; feature-based network, not a convolutional network on pixels; 2-D planning with static zones; tabular reinforcement learning |
| Safety | Generic FMEA starting scores; parts-count reliability with illustrative failure rates, independent modes and no common-cause failures; test matrices are planning aids that cite, not reproduce, the standards (revisions checked 2 December 2026); no formal change requests |
| Sounding | Spherical-balloon ascent model; simplified radiosonde sensor models; WMO-style text export (not a coded TEMP or BUFR message) |

## Application

- Data live in the browser's IndexedDB. The browser can clear them under storage pressure unless persistent storage is granted, so keep exported backups.
- The Perception tab trains a small network each time its settings change, which takes about 1–2 s.
- Google Drive sync needs a Google account and the browser's pop-ups for sign-in.
- Tested in Chromium (desktop and mobile emulation). Other modern browsers are expected to work but are not covered by the automated tests.
