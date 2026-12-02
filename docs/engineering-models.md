# Engineering models

This file documents every engineering model implemented in AEROLAB X: equations, variables, SI units, assumptions, validity range, provenance, references and the tests that validate it. A model may only be used by a module once it is documented here.

Build 1 models: unit system, provenance taxonomy, International Standard Atmosphere, requirement-consistency checks.

---

## 1. Unit system — `js/engineering/units.js`

- All quantities are stored in SI units: kg, m, s, A, K and derived units (N, J, W, Pa, C, V, Ω, rad, …).
- Conversion happens only at the user-interface boundary, explicitly, with the unit shown next to every value.
- Multiplicative units are defined by an exact factor to SI where an exact definition exists (1 ft = 0.3048 m, 1 lb = 0.45359237 kg, 1 kn = 1852/3600 m/s, 1 Wh = 3600 J, 1 mAh = 3.6 C, 1 kgf = 9.80665 N, 1 atm = 101 325 Pa, 1 psi = 6894.757293168 Pa).
- Temperature is affine: K = °C + 273.15; K = (°F − 32)·5/9 + 273.15.
- Conversions between different dimensions, unknown units and non-finite numbers throw `UnitError`.

**Validation:** `tests/engineering/units.test.mjs` — exact definitions, battery charge/energy, pressure, affine temperature round-trips, angular units, round trip for every unit, error cases.

## 2. Provenance and model fidelity — `js/engineering/provenance.js`

| Label | Meaning |
|---|---|
| Requirement (REQ) | Target or constraint set by the user; not a property of the design |
| User input (USER) | Design parameter entered by the user, not checked against hardware |
| Assumption (ASSUME) | Value assumed to proceed (e.g. an efficiency); must be revisited |
| Illustrative (ILLUS) | Example data for learning; describes no real product |
| Datasheet (DATA) | From a manufacturer datasheet; source reference required |
| Conceptual estimate (EST) | Rule-of-thumb/statistical estimate; large uncertainty |
| Analytical calculation (CALC) | Closed-form calculation from documented equations and assumptions |
| Numerical simulation (SIM) | Output of a documented numerical model; not measured |
| Measured (MEAS) | Measured on hardware; test reference required |
| Experimentally validated (VALID) | Model result confirmed by measurement within a stated tolerance and range |

## 3. International Standard Atmosphere — `js/engineering/atmosphere.js`

**Model:** U.S. Standard Atmosphere 1976 (identical to the ICAO Standard Atmosphere below 32 km), seven geopotential layers from −5 km to 84.852 km geopotential (≈ 86 km geometric).

**Equations**

| Quantity | Equation |
|---|---|
| Geopotential altitude | H = r₀·z / (r₀ + z) |
| Temperature | T = T_b + L·(H − H_b) |
| Pressure, gradient layer (L ≠ 0) | p = p_b·(T/T_b)^(−g₀/(R·L)) |
| Pressure, isothermal layer (L = 0) | p = p_b·exp(−g₀·(H − H_b)/(R·T_b)) |
| Density | ρ = p/(R·T) |
| Speed of sound | a = √(γ·R·T) |
| Dynamic viscosity (Sutherland) | μ = β·T^1.5/(T + S) |
| Kinematic viscosity | ν = μ/ρ |
| Density altitude (troposphere) | H_ρ = (T₀/|L|)·(1 − (ρ/ρ₀)^(1/(g₀/(R·|L|) − 1))) |
| Non-standard day (pressure altitude) | p = p_ISA(H), T = T_ISA(H) + ΔT, ρ = p/(R·T) |

**Constants:** g₀ = 9.80665 m/s²; R = 287.05287 J/(kg·K) (= R*/M₀ = 8.31432/0.0289644); γ = 1.4; T₀ = 288.15 K; p₀ = 101 325 Pa; ρ₀ = p₀/(R·T₀) ≈ 1.2250 kg/m³; r₀ = 6 356 766 m; β = 1.458×10⁻⁶ kg/(m·s·K^½); S = 110.4 K.

**Layers** (base geopotential altitude, lapse rate): 0 km −6.5 K/km; 11 km 0; 20 km +1.0 K/km; 32 km +2.8 K/km; 47 km 0; 51 km −2.8 K/km; 71 km −2.0 K/km; top 84.852 km. Base temperatures and pressures are computed by integrating upward from sea level.

**Assumptions and validity:** dry air, ideal gas, hydrostatic equilibrium, standard gravity; valid for −5 km ≤ z ≤ ≈86 km. ISA is a reference atmosphere, not a forecast; site work should use measured soundings or weather-model data. Density altitude is provided only in the troposphere.

**Provenance:** analytical (standard model).

**Validation:** `tests/engineering/atmosphere.test.mjs` compares the model with the U.S. Standard Atmosphere 1976 tables at all seven layer bases:

| H (geopotential) | T (K) | p (Pa) table | ρ (kg/m³) table | Tolerance |
|---|---|---|---|---|
| 0 m | 288.15 | 101 325 | 1.2250 | p 1e-5, ρ 2e-4 (relative) |
| 11 000 m | 216.65 | 22 632.06 | 0.3639176 | ″ |
| 20 000 m | 216.65 | 5 474.889 | 0.08803486 | ″ |
| 32 000 m | 228.65 | 868.0187 | 0.01322497 | ″ |
| 47 000 m | 270.65 | 110.9063 | 0.001427527 | ″ |
| 51 000 m | 270.65 | 66.93887 | 0.0008616011 | ″ |
| 71 000 m | 214.65 | 3.956420 | 0.00006421 | ″ |

Also tested: sea-level speed of sound (340.294 m/s) and viscosity (1.7894×10⁻⁵ Pa·s), 1000 m point, geometric/geopotential conversion, ΔT behaviour, density-altitude inversion, range errors.

**References:** U.S. Standard Atmosphere, 1976 (NOAA-S/T 76-1562); ICAO Doc 7488/3, Manual of the ICAO Standard Atmosphere, 3rd ed., 1993.

## 4. Requirement-consistency checks — `js/engineering/requirements.js`

Requirements are user-set targets (provenance: requirement), stored in SI. The checks test whether the targets are consistent with each other using exact kinematics or the ISA model. They do **not** assess whether a particular design meets them; that requires the propulsion, energy and aerodynamic models of Builds 4–5.

| ID | Severity | Condition | Equation | Assumptions |
|---|---|---|---|---|
| REQ-MASS-001 | error | Payload target not less than take-off mass limit | m_pl < m_TO required | All masses are targets |
| REQ-PERF-001 | warning | Endurance shorter than the time to fly the range | t_E ≥ t_R = R/V_c | Still air; straight and level at cruise airspeed; no take-off, climb, descent, loiter or reserve |
| REQ-WIND-001 | warning | Wind speed ≥ cruise airspeed | V_g,upwind = V_c − V_w ≤ 0 | Wind along the flight path; constant airspeed |
| REQ-WIND-002 | warning | Endurance covers the range in still air but not in maximum wind | t_E ≥ k_w·R/V_c | Out-and-back route along the wind direction |
| REQ-ATM-001 | info | ISA density ratio at operating altitude < 0.8 | T_rotor ∝ ρ·n²·D⁴; L = ½ρV²SC_L | ISA standard day |

**Derived values:** payload fraction f_pl = m_pl/m_TO; minimum still-air flight time t_R = R/V_c; out-and-back wind factor k_w = 1/(1 − (V_w/V_c)²) (derivation: legs of R/2 at V_c − V_w and V_c + V_w give t = R·V_c/(V_c² − V_w²)); ISA density, density ratio and temperature at the operating altitude.

Invalid stored values (failing field validation) are ignored by the checks rather than used.

**Validation:** `tests/engineering/requirements.test.mjs` (each check triggers exactly at its boundary; derived values match hand calculations, e.g. 20 km at 15 m/s ⇒ 1333.3 s; V_w/V_c = 0.5 ⇒ k_w = 4/3; ISA density at 200 m ≈ 1.2016 kg/m³).

## 5. Conceptual geometry — `js/engineering/configuration.js`, `js/engineering/geometry.js` (Build 2)

**Configuration.** `project.modules.configuration = { layout, options, params }`. The 24 layouts each belong to one category and one geometry family:
- `multirotor`;
- `fixed-wing`;
- `vtol`, which is wing geometry plus lift rotors;
- `none`, which is recorded only and not modelled (balloon-assisted, flapping-wing).

Each parameter has an SI unit, a validity range and help text. Starting values are *illustrative*. Every parameter has provenance `user-input`.

**Body frame.** x forward, y right, z up (m). Multirotor origin: frame centre. Winged origin: fuselage nose, so the aircraft lies at x ≤ 0.

### 5.1 Multirotor
| Quantity | Equation | Provenance |
|---|---|---|
| Rotor axes, X pattern | φᵢ = π/n + 2πi/n, (x, y) = R(cos φ, sin φ) | user-input |
| Rotor axes, + pattern | φᵢ = 2πi/n | user-input |
| Rotor axes, Y (tri, Y6) | φ = 60°, 180°, 300° | user-input |
| Rotor axes, H | x = ±R k/√(1+k²), y = ±R/√(1+k²), k = length/width | user-input |
| Wheelbase | W = max ‖rᵢ − rⱼ‖ | analytical |
| Tip clearance | c_tip = min ‖rᵢ − rⱼ‖ − D (regular ring: 2R sin(π/n) − D) | analytical |
| Disc area | A = n_axes · πD²/4 (a coaxial pair counts once) | analytical |
| Disc loading | DL = m_TO g₀ / A | analytical |
| Ideal induced velocity | v_h = √(DL / 2ρ) | analytical (momentum theory) |
| Ideal hover power | P_ideal = m_TO g₀ v_h | analytical; lower bound (figure of merit = 1) |

ρ is the ISA density at the operating-altitude target, or at sea level when no target is set. Spin directions alternate around the ring; coaxial pairs counter-rotate.

| Check | Condition | Severity |
|---|---|---|
| GEO-MR-001 | c_tip < 0 | error |
| GEO-MR-002 | 0 ≤ c_tip < 0.1 D | warning (rule of thumb) |
| GEO-MR-003 | R − D/2 < d_b/2 | warning (disc over the body) |

### 5.2 Wing, fuselage and tail
| Quantity | Equation |
|---|---|
| Tip chord | c_t = λ c_r |
| Reference area | S = b (c_r + c_t)/2 |
| Aspect ratio | AR = b²/S |
| Mean aerodynamic chord | c̄ = (2/3) c_r (1+λ+λ²)/(1+λ) |
| MAC position | ȳ = (b/6)(1+2λ)/(1+λ), x_LE,MAC = ȳ tan Λ_LE |
| Quarter-chord sweep | tan Λ_c/4 = tan Λ_LE − (1−λ)/(AR(1+λ)) |
| Aerodynamic centre | x_ac = x_w + ȳ tan Λ_LE + 0.25 c̄ (conceptual estimate: subsonic, thin aerofoil) |
| Wing loading | W/S = m_TO g₀ / S |
| Conventional tail | S_h = b_h c_h, S_v = h_v c_v |
| V-tail | S_V = b_h c_h / cos Γ_v, S_h = S_V cos²Γ_v, S_v = S_V sin²Γ_v |
| Tail volume coefficients | V_H = S_h l_t /(S c̄), V_V = S_v l_t /(S b) |

The tail arm l_t is measured from the wing aerodynamic centre to the tail quarter-chord.

| Check | Condition | Severity |
|---|---|---|
| GEO-TAIL-001 | V_H < 0.3 | warning |
| GEO-TAIL-002 | V_H > 1.2 | info |
| GEO-TAIL-003 | V_V < 0.015 | warning |
| GEO-TAIL-004 | tail leading edge ahead of the wing root trailing edge | error |
| GEO-FW-001 | AR < 3 (not for delta or VTOL layouts) | info |

The typical tail-volume ranges are about 0.4–0.7 for V_H and 0.02–0.05 for V_V (Raymer, *Aircraft Design: A Conceptual Approach*, table 6.4). They are guidance from historical statistics, not stability limits. Stability is analysed in Build 6.

### 5.3 VTOL lift systems
| Layout | Lift rotors | Notes |
|---|---|---|
| Quadplane | 4 lift rotors at (x_ac ± x_L, ±y_L) on two booms, analysed as in §5.1 | GEO-LIFT-004 warns when a disc reaches over the fuselage |
| Tilt-rotor (tri) | Two wing-tip rotors drawn in hover, plus one rear rotor drawn at 0.8 D_L | The disc area uses D_L for all three, which is an upper bound |
| Tailsitter | 4 rotors on the leading edge at (±b/4, ±0.6 D_L) in the hover plane, axis along x | Spacing is checked in the hover plane |

**Verification.** `tests/engineering/geometry.test.mjs` checks the following against hand calculations:
- rotor positions;
- the quad-X wheelbase, clearance, disc area, disc loading, v_h and P_ideal;
- the trapezoidal-wing area, AR, MAC, ȳ and quarter-chord sweep, including rectangular-wing limits;
- the tail volumes;
- the V-tail split (cos² + sin² = 1);
- the quadplane rotor placement.

It also checks that every layout's default is valid and raises no warnings.

**Limitations.** Plan-form geometry only:
- no aerofoil thickness, twist or incidence;
- no mass or CG estimate;
- no aerodynamic coefficients;
- no rotor-rotor or rotor-wing interference;
- no structural sizing.

Ideal hover power ignores every loss.

## 6. Electrical architecture — `js/engineering/components.js`, `electrical.js`, `catalogue.js` (Build 3)

**Data.** `project.modules.components = { items, connections }`.
- Each component has a type, quantity, provenance (`illustrative`, `datasheet`, `user-input` or `measured`), a source reference, SI specifications and port counts.
- Each connection is a power link or a data link (`uart`, `i2c`, `spi`, `can`, `pwm`, `usb`, `ethernet`).
- Power links run from supplier to consumer.

**Rails.**
- Battery of n cells: [n V_cell,min, n V_cell,max] with nominal n V_cell,nom.

  | Chemistry | min (V) | nominal (V) | max (V) |
  |---|---|---|---|
  | LiPo | 3.3 | 3.7 | 4.2 |
  | LiPo HV | 3.3 | 3.8 | 4.35 |
  | Li-ion | 2.8 | 3.6 | 4.2 |

  The minima are loaded, near-empty values.
- A regulator supplies [V_out, V_out].
- A flight controller with an output within 0.5 V of its input is a pass-through: its rail equals its input rail and the current passes unchanged. Otherwise it is an on-board converter with an assumed η = 0.85.

**Loads (worst case, all consumers at maximum at once).**

| Quantity | Equation |
|---|---|
| Consumer current | I = I_max × quantity (ESC: the user's operating-current estimate × quantity) |
| Converter input current | I_in = I_q + V_out ΣI_out / (η V_in,min) |
| Battery current | I_batt = Σ input currents of everything on the battery |
| Battery power | P_batt = I_batt V_nom |
| Battery life at constant load | t = Q V_nom / P_batt (no reserve, ideal capacity) |

**Checks.**

| ID | Rule | Severity |
|---|---|---|
| AV-PWR-000 | Power connections form a loop | error |
| AV-PWR-001 | V_rail,max > V_supply,max (over-voltage) | error |
| AV-PWR-002 | V_rail,min < V_supply,min (brown-out risk) | warning |
| AV-PWR-003 | ΣI_load > I_rated | error |
| AV-PWR-004 | ΣI_load > 0.8 I_rated (derating guideline) | warning |
| AV-PWR-005 | Consumer without a power connection | warning |
| AV-PWR-006 | Power drawn from a part without an output | error |
| AV-PWR-007 | ESC without a current estimate (propulsion excluded) | info |
| AV-PWR-008 | More than one supply (back-feed caution) | info |
| AV-IF-001 | Link kind missing on one end | error |
| AV-IF-002 | Point-to-point links exceed available ports (PWM counts one channel per unit) | error |
| AV-IF-003 | Logic levels differ and the lower-level input is not 5 V tolerant (UART, I²C, SPI, PWM) | error |
| AV-IF-004 | ESC or peripheral without a data or control link | warning |
| AV-DATA-001 | Datasheet or measured component without a source reference | warning |
| AV-DATA-002 | Illustrative catalogue values in use | info |

**Catalogue.**
- Every built-in entry is named "Example …" and labelled `illustrative`, with typical rounded values.
- No real product or manufacturer value is reproduced.
- A test enforces both rules.

**Verification.** `tests/engineering/electrical.test.mjs` checks:
- battery rail limits;
- the pass-through rail;
- the power-module load (1.07 A) and input current 0.01 + 5.3 × 1.07/(0.9 × 13.2) A, by hand;
- that ESC estimates enter the budget;
- that every check fires on a minimal case;
- that the example set is free of errors and warnings;
- sanitisation.

**Limitations.**
- Steady-state, worst-case currents only. No transients, inrush, cable losses, regulator thermal limits or ground loops.
- The motor current comes from the user's estimate until the propulsion models of Build 4.
- The link budget and SDR visualisations follow in Build 8.

## 7. Propulsion, battery, mass and endurance — `js/engineering/propulsion.js` (Build 4)

**Data.** `project.modules.propulsion`:
- `motor`: name, catalogue id, provenance, source, and `specs` {kv rpm/V, resistance Ω, noLoadCurrent A, maxCurrent A, mass kg};
- `propeller`: the same metadata, with `specs` {diameter of the data, pitch, ct, cp, mass};
- `batteryId`;
- `settings` {structureMass, usableFraction, escEfficiency, isaDeltaT, cruiseLD, cruisePropEfficiency, cruiseMotorEfficiency}.

The propeller diameter used in every calculation is the one in the configuration (§5). The propeller entry supplies only coefficients, pitch and mass, and a warning (PR-PROP-001) appears if its data diameter differs by more than 8 %.

**Air.** ISA at the operating-altitude target with ΔT (hot day): ρ = p/(R T).

| Quantity | Equation |
|---|---|
| Hover thrust per lift rotor | T = m_est g₀ / n_lift |
| Propeller speed | n = √(T/(C_T ρ D⁴)) (rev/s, UIUC convention) |
| Shaft power | P = C_P ρ n³ D⁵ (× 1.2 for coaxial pairs: Leishman's interference factor, about 1.16–1.28) |
| Torque | Q = P/(2π n) |
| Motor | K_t = 60/(2π K_v), I = Q/K_t + I₀, V = 60 n/K_v + I R, η = P/(V I) |
| Total hover power | P_hover = n V I/η_ESC + P_avionics (P_avionics from §6) |
| Battery | V_oc = n_cells × OCV(SOC) (typical per-cell curves for LiPo, LiPo HV and Li-ion); R_pack from the datasheet, else ≈ n_cells k/C[Ah] with k = 0.015 Ω·Ah (LiPo) or 0.08 Ω·Ah (Li-ion) |
| Battery current | I = (V_oc − √(V_oc² − 4 R P))/(2R); infeasible if V_oc² < 4RP |
| Throttle | δ ≈ V_motor / V_terminal |
| Full-throttle thrust | bisection on n of 60n/K_v + R(Q(n)/K_t + I₀) = η_ESC V_terminal(end of usable capacity) |
| Endurance | time-stepped discharge dSOC/dt = −I/Q until SOC = 1 − f_use or the loaded cell voltage < V_min |
| Fixed-wing cruise (until Build 5) | T = W/(L/D), P = T V/(η_prop η_mot η_ESC) + P_avionics; range = V t |
| Mass budget | m_est = Σ components + n(m_motor + m_prop) + m_structure + m_payload |

**Checks.**

| ID | Rule | Severity |
|---|---|---|
| PR-MASS-001 | m_est > MTOW target | error |
| PR-HOV-001 | V_motor > V_terminal, or the battery cannot deliver the power | error |
| PR-HOV-002 | Hover throttle > 0.75 | warning |
| PR-HOV-003 | T/W < 1.5 (error if < 1.1) | warning |
| PR-MOT-001 | Hover current > motor rating | error |
| PR-MOT-002 | Full-throttle current > motor rating | warning |
| PR-ESC-001 | Full-throttle current > ESC rating | warning |
| PR-ESC-002 | ESC quantity ≠ motor count | info |
| PR-BAT-001 | Battery current > rating | error |
| PR-PROP-001 | Propeller data diameter differs from the drawing | warning |
| PR-PROP-002 | Figure of merit C_T^1.5/(√2 C_P) > 0.85 | warning |
| PR-CRU-001 | Static thrust < 0.3 W (fixed wing) | warning |
| PR-END-001 | Endurance below the requirement | warning |

**Verification.** `tests/engineering/propulsion.test.mjs` covers:
- the operating point by hand, and the solved speed reproducing the thrust;
- the full-throttle root satisfying the voltage equation;
- OCV interpolation and monotonic curves;
- the battery current satisfying I(V_oc − IR) = P;
- discharge time within 5 % of the energy estimate;
- every category's default;
- the mass-budget identity;
- every check firing, including hot-and-high needing more than 20 % extra power.

**Propeller at forward speed (Build 6).** Cruise uses the operating point at advance ratio J = V/(nD).
- C_T(J) and C_P(J) come from your measured table (linear interpolation; paste "J C_T C_P" rows, e.g. UIUC data). Without data, the generic model is used (concept estimate; peak η ≈ 0.6): x = J/J₀, J₀ = 1.15 P/D, C_T = C_T0 (1 − 0.6x − 0.4x²), C_P = C_P0 (1 − 0.85x²).
- The speed n solving C_T(J) ρ n² D⁴ = T/N is found by bisection. Then P = C_P ρ n³ D⁵, Q = P/(2πn), I = Q/K_t + I₀ and U = 60n/K_v + IR, giving η_prop = TV/P and η_mot = P/(UI).
- Cruise electrical power = N U I / η_ESC + avionics. The cruise L/D comes from the drag polar (§9) when the layout has a wing.
- A VTOL with separate cruise rotors can have its own cruise motor and propeller (`propulsion.cruise`).
- Check PR-CRU-002: the motor voltage needed is more than the battery voltage under load at the end of the flight.

**Limitations.**
- Lift rotors use static coefficients (no edgewise or climbing flight); constant battery internal resistance.
- No temperature or ageing of the battery, and no ESC or motor thermal model.

## 8. Balloon-launched glide-sonde mission — `js/engineering/sounding.js` (Build 13, early)

**Ascent.** The lifting gas is at ambient temperature and pressure (zero superpressure), with M_air = 0.0289644 kg/mol, M_He = 0.0040026 and M_H₂ = 0.00201588.

| Quantity | Equation |
|---|---|
| Gas amount | n_gas = L_gross/(M_air − M_gas), with L_gross = m_balloon + m_train + m_aircraft + F (kg) |
| Volume | V(z) = n_gas R T(z)/p(z) |
| Ascent rate | w = √(2 F g/(ρ C_D π r²)), r from V, C_D ≈ 0.3 |
| Burst | V(z_b) = π d_burst³/6 (bisection) |
| Time to release | t = Σ Δz/w |

Assumption: with constant C_D the model's ascent rate rises with height (w ∝ ρ^(−1/6)). Real balloons climb at a more nearly constant rate, so ascent times are indicative.

**Release, stall and pull-out, glide.**
- 2-D point mass, RK4 integration:
  - m V̇ = −D − W sin γ, m V γ̇ = L − W cos γ;
  - L = C_L q S, D = (C_D0 + k C_L²) q S, k = 1/(π e AR).
- Release from V = 1 m/s, γ ≈ −90° (nose down).
- Pull-out: C_L = min(C_Lmax, n_max W/(q S)) until γ reaches the equilibrium glide angle γ_eq = −atan(1/(L/D)).
- Glide: flight-path hold C_L = clamp(C_L* + 2.5(γ_eq − γ)), with C_L* = √(C_D0/k) (capped at 0.9 C_Lmax).
- The simulation reports Mach = V/a and Re = ρ V c̄/μ (Sutherland viscosity).

**Sonde resolution.** Δz = w_sink Δt_s, with w_sink = V/(L/D) and V = √(2W/(ρ S C_L)).

**Hybrid stage.**
- Energy left = E_usable − P_avionics (t_ascent + t_glide).
- P = W V/((L/D) η) + P_avionics, t = E_left/P, range = V t.

**Checks.**

| ID | Rule | Severity |
|---|---|---|
| SD-ASC-001 | Burst below release | error |
| SD-ASC-002 | Burst − release < 2 km | warning |
| SD-ASC-003 | Launch ascent rate outside 3–8 m/s | warning |
| SD-GL-001 | M_max > 0.6 | warning |
| SD-GL-002 | Re < 60 000 after the pull-out | warning |
| SD-GL-003 | No recovery to a steady glide | error |
| SD-PW-001 | Battery exhausted before the powered stage | error |

**Wind-aware ascent.**
- Optional: the SondeHub instance of the Tawhiri predictor (NOAA GFS winds), standard profile, with burst_altitude = release altitude. The descent stage is ignored.
- The ascent track is exported as KML.
- Online only, for non-commercial use.

**Verification.** `tests/engineering/sounding.test.mjs` checks:
- the lift budget, launch volume and ascent rate by hand;
- the burst volume identity;
- that more free lift rises faster but bursts lower, and that hydrogen needs less gas;
- burst-before-release handling;
- glide-polar formulas;
- that the pull-out respects n_max;
- that glide distance ≈ (L/D) × height lost, to within 10 %;
- the hybrid energy bookkeeping;
- the Tawhiri query, parsing and KML.

**Limitations.**
- No wind in the glide.
- No gas temperature lag or superpressure.
- Constant C_D0 and C_Lmax: low-Re data must be supplied by the user.
- No thermal model of the battery: the cold-soak note only.
- Simulation for planning; airspace approval is the operator's responsibility.

## 9. Aerodynamics of winged aircraft — `js/engineering/aerodynamics.js` (Build 5)

Applies to fixed-wing and VTOL layouts (any layout with a wing). Results are **conceptual estimates** for comparing designs, not validated aerodynamic data; confirm the final design with XFLR5/OpenVSP, wind-tunnel or flight test.

**Inputs.** Wing plan-form and tail from §5; aerofoil record `modules.aerodynamics.aerofoil.specs` (t/c, x/c of maximum thickness, section slope a₀, α₀, c_l,max at Re_ref, c_m0) — presets are illustrative rounded values; settings (CG, laminar fraction, miscellaneous allowance, extra drag area D/q, boom diameter, tail efficiency η_t). Reference condition: ISA at the operating-altitude target, cruise-speed target (15 m/s if unset).

**Lift-curve slope and span efficiency (lifting line).** Prandtl's lifting-line equation for an untwisted straight-tapered wing is solved by Glauert's method with 12 odd Fourier terms at stations θ_i = iπ/(2N):

Σ A_n sin(nθ_i) [4b/(a₀ c(θ_i)) + n/sin θ_i] = α − α₀ (= 1 rad),

giving C_Lα = π AR A₁ and e_LL = 1/(1 + δ), δ = Σ_{n≥3} n (A_n/A₁)². Verified: rectangular AR 6 gives e = 0.954 and a = 4.53/rad (Anderson, *Fundamentals of Aerodynamics*). Sweep is applied as the ratio of the DATCOM/Helmbold slope at the mid-chord sweep to its unswept value: C_Lα = 2πAR / (2 + √(AR²(1 + tan²Λ_c/2)/κ² + 4)), κ = a₀/2π. Lifting-line theory loses accuracy below AR ≈ 4 and at high sweep (deltas).

**Maximum lift.** c_l,max(Re) = c_l,max,ref (Re/Re_ref)^0.1, clamped to 0.6–1.15 × the reference (empirical); wing C_Lmax ≈ 0.9 c_l,max cos Λ_c/4 (Raymer). Clean wing, no flaps.

**Zero-lift drag (component build-up, Raymer ch. 12).** C_D0 = (Σ C_f FF Q S_wet / S + (D/q)/S)(1 + Δ_misc).
- Skin friction: C_f = f_lam · 1.328/√Re + (1 − f_lam) · 0.455/(log₁₀ Re)^2.58, Re on each part's length (MAC, fuselage length, tail chords, boom length). Bodies use half the laminar fraction.
- Surfaces: FF = (1 + 0.6/(x/c)_t · t/c + 100 (t/c)⁴) cos^0.28 Λ_t (low-speed: compressibility term omitted); S_wet = S_exposed (1.977 + 0.52 t/c); tails t/c 0.09, Q = 1.05.
- Fuselage/booms: FF = 1 + 60/f³ + f/400 (f = L/d); S_wet = π d L (1 − 2/f)^⅔ (1 + 1/f²) (Torenbeek) for f > 3, else 0.75 π d L; booms Q = 1.1.
- `cd0At(Re)` recomputes the build-up at another Reynolds number; the glide simulation (§8) calls it at every step when the design's aerodynamics are used.

**Drag polar.** C_D = C_D0 + k C_L², k = 1/(π AR e), Oswald factor after Kroo: 1/e = 1/(e_LL (1 − 2(d_f/b)²)) + 0.38 C_D0 π AR. Then (L/D)max = ½√(π AR e / C_D0) at C_L* = √(C_D0/k).

**Performance at the estimated take-off mass (from §7).** V_s = √(2W/(ρ S C_Lmax)); cruise C_L = 2W/(ρV²S) and L/D; V_md = √(2W/(ρ S C_L*)) (best glide/range), V_mp = V_md/3^¼ (best endurance); power required P(V) = ½ρV³S C_D0 + 2kW²/(ρVS). §7 uses the cruise L/D from this polar instead of the user estimate whenever a wing model exists.

**Static longitudinal stability.** Neutral point h_n = h_ac + η_t V_H (a_t/a_w)(1 − dε/dα) + Δh_f with h_ac at the MAC quarter chord (§5), a_t from Helmbold on the tail aspect ratio, dε/dα ≈ 2 C_Lα/(π AR) (≤ 0.6), and the fuselage term Δh_f = −(K_f d_f² L_f/(c̄ S))/C_Lα,deg with K_f = 0.004 + 0.07 p² (p = wing-root quarter-chord position / fuselage length) — an approximate fit to the trend in Raymer Fig. 16.14. Static margin SM = (x_np − x_cg)/c̄; with no CG entered the suggested CG gives SM = 10 %. Tailless layouts use V_H = 0 and need a reflexed aerofoil.

**Checks.** AE-SM-001 (CG behind NP, error), AE-SM-002 (SM < 5 %), AE-SM-003 (SM > 30 %, info), AE-FW-001 (tailless with c_m0 < −0.02), AE-RE-001 (Re < 10⁵, info), AE-STALL-001 (cruise < 1.05 V_s, error), AE-STALL-002 (cruise < 1.3 V_s), AE-SPD-001 (cruise > 2 V_md, info).

**Tests.** `tests/engineering/aerodynamics.test.mjs`.

## 10. Preliminary structures — `js/engineering/structures.js` (Build 5)

Hand-calculation level: straight round tubes, Euler–Bernoulli beams, typical material values. Not FEA, joint design or a structural substantiation.

**Materials** (illustrative, rounded room-temperature values): roll-wrapped CFRP tube E = 70 GPa, σ_allow = 500 MPa, ρ = 1550 kg/m³; Al 6061-T6 69 GPa / 276 MPa (yield) / 2700; GFRP 25 GPa / 300 MPa / 1900; Sitka spruce 10 GPa / 38 MPa / 450; printed PLA 3 GPa / 40 MPa / 1240.

**Loads.** Limit load factor n (default 3.8; the balloon-release pull-out load factor from §8 is used when higher); ultimate = limit × safety factor (default 1.5).

**Wing spar** (one round tube carries the bending): M_root = n W b/(3π) (elliptical lift); σ = SF M (D/2)/I, I = π(D⁴ − d⁴)/64; MS = σ_allow/σ − 1; tip deflection at limit load from a uniform load on each half, δ = w L⁴/(8EI), w = nW/b, L = b/2 (conservative for elliptical loading); the tube must fit within 0.9 (t/c) c_root.

**Arms and VTOL booms** (cantilever, full-throttle thrust T_max from §7 at the tip): σ = SF T_max L (D/2)/I; δ = T L³/(3EI); first bending frequency (Rayleigh, tip mass = motor + propeller) f₁ = (1/2π)√(3EI/(L³(m_tip + 0.24 m_arm))). Excitations: 1P = hover rotor speed (rev/s), 2P = blade passing (two blades). Resonance = within ±15 %. Arm length: multirotor, rotor radius minus half the body diameter; VTOL, distance from the rotor to the wing aerodynamic centre.

**Auto-sizing.** When no tube is entered, the smallest of the common tube sizes (3 × 2 mm to 50 × 46 mm) is chosen that gives MS ≥ 0 and δ ≤ 10 % of the semi-span (spar, fitting in the wing) or MS ≥ 0, δ ≤ 2 % L, f₁ ≥ 1.15 × 1P and no 2P resonance (arms).

**Checks.** ST-SPAR-001 (overstressed / no tube fits), ST-SPAR-002 (deflection > 10 %), ST-SPAR-003 (tube deeper than the wing), ST-ARM-001 (overstressed), ST-ARM-002 (1P/2P resonance), ST-ARM-003 (f₁ < 1P, info), ST-MASS-001 (tubes heavier than the structure-mass estimate in §7).

**Tests.** `tests/engineering/structures.test.mjs`.

## 11. Formula engine and Formula Library — `js/engineering/expression.js`, `formulas.js`, `custom-formulas.js` (Build 5)

**Safe expression engine.** User formulas are tokenised and parsed by a small recursive-descent parser into a syntax tree and evaluated by walking it; nothing is passed to `eval` or `Function` (the Content-Security-Policy forbids both). Grammar: numbers (optionally with a unit, `1.225[kg/m³]`), identifiers, `+ − * / ^` (right-associative power), parentheses, unary minus, functions `sqrt abs exp ln log10 sin cos tan asin acos atan atan2 min max`, constants `pi`, `g0`. Expressions are limited to 500 characters and 60 nesting levels.

**Dimensional analysis.** Every value carries an exponent vector over (m, kg, s, A, K). Addition, subtraction, min/max require equal dimensions; ×, ÷ add/subtract exponents; powers need a dimensionless, constant exponent for dimensioned bases; transcendental functions need dimensionless arguments (angles in radians); √ halves the exponents. The result must match the declared SI unit (`UNIT_DIMENSIONS`), otherwise the engine reports the dimensions it found and the units that would fit.

**Built-in registry** (`BUILTIN_FORMULAS`): each equation the models use, with its variables and SI units, the same equation in engine syntax (`calc`), the model file and function, the test, this document's section and a reference. `tests/engineering/formulas.test.mjs` fails if any `calc` does not parse, its units do not match, its inputs differ from its variables, its function is missing from the named file, or the named test/doc section does not exist; it also checks some calculators against the model code.

**Your formulas** (`modules.formulas.items`): name, symbol, expression, result unit, description, optional limit (≤ or ≥, severity). Variables: mission targets (requirement keys), layout parameters, every numeric design result (derived id with `-` → `_`, for example `ae_cd0`, `pr_mass`), and other formulas by symbol. Formulas are evaluated in dependency order; cycles are reported. Results appear in the design review (id `cf-<symbol>`) and the summary; broken limits are review checks `CF-<symbol>`. The procedure for adding, changing or deleting built-in formulas is in [formulas.md](formulas.md).

## 12. Mass properties — `js/engineering/mass-properties.js` (Build 6)

**Frame.** Body axes as in §5: x forward, y to the side, z up, metres. Fixed wings have the nose at x ≈ 0 and the fuselage along −x; multirotors are centred on the origin.

**What is placed.** The same masses as the mass budget in §7:
- motors and propellers at each rotor (the cruise set for a VTOL cruise rotor);
- the structure estimate, split over simple shapes:
  - multirotor: centre disc 40 %, arms 60 % as rods from the centre to each rotor;
  - winged: wing 45 % as a rod along the 40 %-chord line of each half (with a chordwise term m c̄²/12), fuselage 30 % as a thin-walled tube, tail 15 %, booms 10 %; missing parts' shares are redistributed;
- every avionics part at its placement (`modules.massProperties.placements`, keyed by component id) or at a default by type (battery on top of a multirotor, along the fuselage of a fixed wing; multirotor ESCs spread over the arms);
- the payload target at `modules.massProperties.payload` or under the CG area.

**CG and inertia.** m = Σmᵢ, r_cg = Σ mᵢ rᵢ / m; I = Σ [Iᵢ + mᵢ(|rᵢ − r_cg|² E − (rᵢ − r_cg)(rᵢ − r_cg)ᵀ)] with Iᵢ for a thin rod (mL²/12)(E − uuᵀ), a thin-walled tube (rod + m r² about its axis, m r²/2 across) and a solid disc (Ixx = Iyy = m(3R² + h²)/12, Izz = mR²/2); everything else is a point mass. I_xz is reported with the usual sign (−I[0][2]).

**Automatic balance (winged).** A battery without a placement slides along the fuselage (between 3 % and 90 % of its length) so the CG gives a 10 % static margin: x_b = (x_target m − Σ_others mᵢ xᵢ)/m_b. The "Balance with the battery" button writes that position; for multirotors it puts the battery where the CG lands over the rotor centre.

**Hover thrust split.** Minimum-norm thrusts with ΣT = W, Σ T(x − x_cg) = 0 and Σ T(y − y_cg) = 0: T = Aᵀ(AAᵀ)⁻¹b.

**Checks.** MP-CG-001 (CG outside the rotors: a negative thrust is needed; error), MP-CG-002 (a rotor needs > 80 % of full thrust to hover level), MP-CG-003 (CG more than 3 % of the arm radius from the thrust centre), MP-CG-004 (side offset > 1 % span, winged), MP-BAL-001 (battery cannot reach the balance target).

The Aerodynamics static margin (§9) uses, in order: your measured CG, this computed CG, or the suggested CG.

**Tests.** `tests/engineering/mass-properties.test.mjs`.

## 13. Flight dynamics — `js/engineering/dynamics.js`, `linalg.js` (Build 6)

Simulation only: never connected to a real aircraft or flight controller.

**Winged aircraft: linear modes.** Small disturbances about steady level flight at the cruise-speed target (ISA density at the operating altitude), stability axes, Nelson ch. 4–5.
- Derivatives (per rad):
  - C_Lα = a_w + η a_t (S_h/S)(1 − dε/dα); C_mα = −C_Lα · SM; C_mq = −2.2 η a_t V_H l_t/c̄ (×1.1 for the fuselage); C_mα̇ = −2 η a_t V_H (l_t/c̄) dε/dα; C_Dα = 2k C_L C_Lα; elevator C_Lδe = η a_t (S_h/S) τ, C_mδe = −η a_t V_H τ, τ = 0.45; tailless C_mq ≈ −0.15 a_w, C_mδe ≈ −0.3 τ;
  - C_yβ = −η a_v S_v/S (− fuselage side area term); C_nβ = η a_v V_V − 1.3 Vol_f/(S b) (Raymer); C_lβ = −(a_w Γ/6)(1+2λ)/(1+λ) − C_L tan Λ_c/4 /4 − η a_v (S_v/S)(z_v/b); C_lp = −(a_w/12)(1+3λ)/(1+λ); C_np = −C_L/8; C_lr = C_L/4 + fin term; C_nr = −2 η a_v V_V l_t/b − C_D0/4; rudder C_yδr, C_nδr with τ = 0.45;
  - tail slopes a_t, a_v from Helmbold (fin aspect ratio with a 1.55 end-plate factor), V-tail areas projected (S_h = S cos²Γ_v, S_v = S sin²Γ_v).
- Longitudinal A (state u, w, q, θ) and lateral A (β, p, r, φ) are Nelson's, using the inertias from §12 (I_xz neglected). Eigenvalues: characteristic polynomial by Faddeev–LeVerrier, roots by Durand–Kerner. Verified against Nelson's Navion example (short period −2.51 ± 2.59i, phugoid −0.017 ± 0.213i).
- Mode assignment: longitudinal pairs by frequency (short period faster); a real pair is reported as an overdamped mode. Lateral: complex pair = Dutch roll, fastest real root = roll, slowest = spiral.
- Responses (RK4, 0.01 s): elevator step at 1 s, 1 − cos vertical gust (2 s) applied as relative w, 1 s 5° rudder pulse.
- Checks: DY-SP-001 (short period unstable, error), DY-SP-002 (ζ_sp < 0.3), DY-DR-001 (Dutch roll unstable), DY-DR-002 (ζ_DR < 0.08, info), DY-SPI-001 (spiral doubles in < 8 s), DY-PH-001 (phugoid doubles in < 20 s, info).

**Hovering aircraft: 6-DoF simulation.**
- State: position, velocity (world), ZYX Euler angles, body rates, altitude-error integral, and each rotor's thrust.
- Rigid body: m v̇ = R·[0, 0, ΣT] − m g ẑ − ½ ρ (C_D A) |v_rel| v_rel; I ω̇ = τ − ω × Iω (principal axes).
- Rotor moments about the CG: τ_x = Σ y T, τ_y = −Σ x T, τ_z = Σ ∓k_Q T, with k_Q = C_P D/(2π C_T).
- Motors: first-order lag Ṫ = (T_cmd − T)/τ_m, with T_cmd in [0, T_max]; T_max is the full-throttle thrust of §7. τ_m is your value or 0.015 s + 0.15 s/m × D.
- Control (cascaded, pole placement, ζ = 0.8):
  - attitude bandwidth ω_att = your value or min(12, 1/(3τ_m));
  - yaw ω_ψ = min(ω_att/2, 4, √(τ_z,max/(I_zz π/4))), with yaw torque limited to 0.25 k_Q W so roll and pitch keep priority;
  - height ω_z = ω_att/3, with a small integral term;
  - position ω_p = ω_att/5, tilt limit 25°;
  - minimum-norm allocation of [ΣT, τ_x, τ_y, τ_z] to the rotors.
- Drag area: body frontal area + 3 % of each disc area (+ 2 % of the wing area).
- Scenario (fixed, repeatable): 1 m climb at 1 s, 2 m forward at 5 s, 1 − cos side gust (your speed) at 10–12 s, 45° yaw at 14 s; 20 s total; RK4 with step min(5 ms, τ_m/5).
- Metrics: settling time to 5 %, overshoot, gust drift, maximum tilt, time with a motor at a limit, peak thrust ratio.
- Checks: DY-H-001 (lost control, error), DY-H-002 (motor at a limit > 5 % of the time), DY-H-003 (attitude bandwidth > 1/(2τ_m)).

**Tests.** `tests/engineering/dynamics.test.mjs`.

## 14. OpenVSP bridge — `js/engineering/openvsp.js` (Build 6)

Writes an OpenVSP AngelScript (`.vspscript`) that rebuilds the conceptual geometry. It creates:
- WING geometries (wing, tail surfaces), with `Span` per side, `Root_Chord`, `Tip_Chord`, leading-edge `Sweep` and `Dihedral` in group `XSec_1`;
- POD geometries (fuselage, booms) with `Length` and `FineRatio`;
- PROP geometries (rotor discs).

Positions are set in `XForm`, with X_vsp = −x (OpenVSP X points aft). Sections are flat plates; set aerofoils and details in OpenVSP. Tests: `tests/engineering/openvsp.test.mjs`.

## 15. Payload: imaging-camera geometry — `js/engineering/payload.js` (Build 7)

Pinhole camera, nadir, flat ground, sensor long side across the track.
- GSD = s_w H / (f N_w); footprint W = s_w H/f across, L = s_h H/f along.
- Photo spacing d_p = L(1 − o_f); line spacing d_l = W(1 − o_s).
- Trigger interval t_p = d_p/V_g; motion blur b = V_g t_e / GSD_along (pixels).
- Field of view = 2 atan(s/(2f)); coverage rate = d_l V_g.
- Height for a target GSD: H = GSD* f N_w / s_w.

Camera presets are illustrative typical values (1-inch 20 MP, APS-C 24 MP, 1/2.3-inch 12 MP, 640 × 512 thermal with 12 µm pixels, 5-band multispectral).

**Mass and power.** "Add to the parts list" creates a `payload` component (mass, current = P/U, supply range ±15 %), powers it from a rail whose voltage fits, and gives it a PWM trigger from the flight controller. It links the part so later changes can be synced. The mass budget (§7) counts the payload target only for the mass not yet listed as `payload` parts, so nothing is counted twice.

**Checks.**
- PL-INT-001: the camera cannot keep up (error).
- PL-BLUR-001: blur above 1 px. PL-BLUR-002: blur above 0.5 px (info).
- PL-GSD-001: coarser than the target GSD.
- PL-OVL-001: low overlap (info).

**Tests.** `tests/engineering/payload.test.mjs`.

## 16. Mission planning and energy — `js/engineering/mission.js` (Build 7)

**Area.** Either a rotated rectangle (centre, width, length, rotation clockwise from north) or a polygon of 3–200 lat/lon points, entered as text or pasted from KML. It is mapped to a local east–north plane: x = Δλ R cos φ₀, y = Δφ R with R = 6 371 008.8 m (equirectangular; error < 0.1 % for areas of a few km). The area comes from the shoelace formula.

**Pattern.**
- Lawn-mower lines run along the chosen heading, or along the longest polygon edge.
- Line spacing comes from the camera (§15), or is your value when there is no camera.
- Lines are centred across the area and clipped to the polygon (outermost intersections), flown in alternating directions.
- Home is set back from the first line by the take-off offset.

**Wind triangle.** Wind w blows from ψ_w. A track of heading χ has components w_∥ (along) and w_⊥ (across).
- Fixed wing and VTOL in wing-borne flight hold airspeed V_a: V_g = √(V_a² − w_⊥²) + w_∥. The track is impossible when |w_⊥| ≥ V_a or V_g ≤ 0.
- Multirotors hold ground speed V_g: V_a = |V_g t̂ − w|.

**Electrical power at airspeed V.**
- Fixed wing: P = P_req(V)/η + P_av. P_req comes from the drag polar (§9), η = T V / P_propulsive at the cruise operating point (§7), and V ≥ 1.2 V_s. Climb adds W ẇ/η. VTOL climbs and descends in hover: P_hover + W ẇ/0.5 and 0.8 P_hover.
- Multirotor: P = (T v_i + D V)/η_h + P_av, with:
  - D = ½ρ C_D A V² (frontal area estimate as in §13);
  - T = √(W² + D²);
  - v_i from Glauert's v_i = T/(2ρA√(V² + v_i²)) (fixed-point iteration);
  - η_h = P_ideal,hover / P_hover,electrical;
  - descent 0.8 × hover rotor power.

**Phases.**
- Climb and descent: 3 m/s for fixed wings; climb 2 m/s and descent 1.5 m/s for multirotors and VTOL.
- Transit, survey lines and turns. Fixed-wing turns cover max(chord, π max(R, d_l/2)) with R = V²/(g tan 30°). Multirotors stop and turn: chord/V_g + V + 2 s.
- E = Σ P t. Flights needed n = ⌈E / (E_usable(1 − r))⌉. Photos = survey distance / d_p + one per line.
- Best-range and best-endurance airspeeds come from scanning P(V) and P(V)/V.

**Checks.**
- MS-WIND-001: a track cannot be flown (error).
- MS-ENERGY-001: one battery is not enough (error for a single flight, warning when more flights are needed).
- MS-WIND-002: wind above the design target.
- MS-SPD-001: survey speed below 1.2 V_s.
- MS-TILT-001: multirotor tilt above 35°.
- MS-ALT-001: above 120 m AGL (info; check local rules, e.g. India's Drone Rules 2021 and Digital Sky).
- MS-CAM-001: downwind ground speed too fast for the camera.

**Weather.** "Get the forecast wind" reads the Open-Meteo forecast API (`api.open-meteo.com`, no key) for the area centre, at 10, 80 or 120 m nearest the flight height, for the current hour. It is model data: check a local forecast before flying.

**Exports.**
- QGroundControl `.plan`: plan version 1, mission version 2, with `firmwareType` 3 (ArduPilot) or 12 (PX4) and `vehicleType` 1, 2 or 22 (VTOL). Items: NAV_TAKEOFF 22 (NAV_VTOL_TAKEOFF 84), NAV_WAYPOINT 16 at the start and end of each line, DO_SET_CAM_TRIGG_DIST 206 on/off around each line, and NAV_RETURN_TO_LAUNCH 20. Heights are relative to home (frame 3). The geofence is the area polygon.
- KML: the area polygon, the flight path (heights relative to the ground) and the take-off point.

Always check the exported plan in the ground station.

**Tests.** `tests/engineering/mission.test.mjs`.

## 17. Radio link budget — `js/engineering/link.js` (Build 8)

**Purpose.** Will the telemetry, control or video link reach the furthest point of the mission with margin to spare?

**Radio.** Frequency and transmit power come from the project's telemetry radio, if it has one (Avionics parts), or from an illustrative radio class or your own values. Bandwidth, noise figure and the SNR needed to decode describe the receiver.

**Path loss.** λ = c/f. The slant range is R = √(d² + (h_a − h_g)²).
- Free space: FSPL = 20 log10(4πR/λ).
- Two-ray over flat ground (reflection coefficient Γ = −1): L = FSPL − 20 log10|1 − e^(−j2πΔ/λ)|, with Δ = √(d² + (h_a + h_g)²) − R. It gives +6 dB peaks, deep nulls, and falls by 40 dB per decade beyond the last peak. The factor is limited to −60 dB.

**Budget.**
- P_rx = P_tx + G_a + G_g − L_c − L_path.
- Noise floor N = −174 dBm/Hz + 10 log10 B + NF (thermal noise at 290 K).
- Sensitivity S = N + SNR_req; margin M = P_rx − S; SNR = P_rx − N.
- Shannon capacity C = B log2(1 + SNR) is the upper limit on the data rate.
- Free-space range with a wanted fade margin M*: R_max = (λ/4π) 10^((P_tx + G − L_c − S − M*)/20), then limited by the radio horizon.

**Geometry.**
- Radio horizon (effective earth, k = 4/3): d_h = √(2kR_E h_g) + √(2kR_E h_a).
- First Fresnel zone at mid-path: r₁ = √(λR/4). Clearance = (mean antenna height − earth bulge d²/(8kR_E)) / r₁, with 60 % wanted.

**Distance checked.** The furthest line end-point of the mission plan from home, unless you enter a distance. The height is the mission height unless you enter one.

**Educational SDR view.** Random BPSK, QPSK or 16-QAM symbols pass through additive white Gaussian noise at a chosen Es/N0 (seeded) and are decided by the nearest point. The page shows the constellation and the simulated symbol-error rate. Theory: Pb = Q(√(2Eb/N0)) for BPSK and QPSK, and ≈ 0.75 Q(√(0.8 Eb/N0)) for Gray-coded 16-QAM. erfc uses the Numerical Recipes Chebyshev fit (fractional error < 1.2 × 10⁻⁷).

**Checks.**
- LK-HOR-001: beyond the radio horizon (error).
- LK-MARGIN-001: negative margin (error). LK-MARGIN-002: margin below the wanted fade margin.
- LK-FRES-001: less than 60 % Fresnel clearance.
- LK-EIRP-001: EIRP above 36 dBm (info: check permitted limits, e.g. WPC delicensing rules in India).

**Limitations.** Flat ground; no terrain, buildings, foliage, airframe shadowing, antenna patterns, polarisation or interference. Real links are shorter; prove range on the ground and in flight.

**Tests.** `tests/engineering/link.test.mjs`. They cover FSPL against the 32.44 dB form, the two-ray +6 dB peak and 40 dB/decade, the noise floor, the 4.12√h km horizon rule, erfc and Q reference values, the QPSK bit-error rate of 10⁻⁵ at 9.6 dB, Monte-Carlo agreement, and budget consistency.

## 18. Micro drones and flapping wings — `js/engineering/micro.js` (Build 8)

**Scaling of geometrically similar quadrotors.** Teaching model, with illustrative empirical fits.
- Disc loading DL and battery share f_b are held fixed. Then A = W/DL and R = √(A/(4π)).
- Tip speed: V_tip = √(DL/(ρ σ C_T/σ)), with σ = 0.1 and C_T/σ = 0.1. Chord c = σπR/2 (two blades). Re = ρ (0.75 V_tip) c / μ.
- Figure of merit FM(Re) = 0.78 − 0.36/(1 + (Re/2·10⁴)^1.2). Motor efficiency η_m(P) = 0.88 − 0.33/√(1 + P/1.5 W) per motor. ESC efficiency 0.95.
- Cell specific energy e_b = 180 Wh/kg · m_b/(m_b + 0.02 kg). Avionics power 0.3 W + 2 W/kg × m.
- P = W^1.5/(√(2ρA) FM η_m η_esc) + P_av; t = f_b m e_b × 0.8 / P.

**Your design.** The design is placed by its own mass and endurance (Propulsion & Energy). Its rotor Reynolds number comes from the hover rotor speed and the propeller diameter, with c ≈ 0.1 D.

**Flapping wings.** Quasi-steady, after Ellington (1984). Stroke φ(t) = (Φ/2) sin 2πft, two rectangular wings, horizontal stroke plane.
- ω = πfΦ; mean tip speed Ū = 2ΦfR; Re = Ū c/ν.
- Mean lift needed: C_L = 6W/(ρ c ω² R³).
- Induced power: P_ind = k W^1.5/√(2ρΦR²), k = 1.2 (actuator disc over the swept area).
- Profile power: P_pro = ρ C_D,pro c ω³ R⁴/(3π), with C_D,pro = 7/√Re.
- Inertial power is assumed to be returned by elastic storage.

**Checks.**
- MC-FLAP-001: C_L above 2.5 (error).
- MC-FLAP-002: C_L above 1.2, so unsteady lift is needed (info).
- MC-RE-001: rotor Re below 2·10⁴ (info).

Only MC-RE checks and the design's rotor results enter the design review; the flapping study is a separate exercise.

**Limitations.** Simplified models cannot validate insect-scale flight hardware. Leading-edge vortex, rotational lift, wake capture, wing flexibility and the inertial power of the actuator are not modelled.

**Tests.** `tests/engineering/micro.test.mjs`.

## 19. Sensor fusion — `js/engineering/fusion.js` (Build 8, simulation only)

All sensor data come from a seeded generator (mulberry32 with Box–Muller, `random.js`), so the same settings always give the same result.

**Attitude, one axis, 60 s at 100 Hz.**
- Truth: θ = 0.3 sin 0.5t + 0.15 sin 1.7t, plus a 0.2 rad ramp at 40 s.
- Gyro: g = θ̇ + b + n_g. Accelerometer: θ_a = θ + n_a, plus a half-sine disturbance of amplitude d between 20 and 25 s (linear acceleration).
- Complementary filter: θ̂ = α(θ̂ + gΔt) + (1 − α)θ_a, with α = τ/(τ + Δt).
- Kalman filter: state [θ, b], F = [[1, −Δt], [0, 1]], Q = diag(σ_g²Δt², 10⁻⁸Δt), R = σ_a² + (d/3)²/4.

**Navigation, horizontal plane, 120 s at 50 Hz.**
- Truth: 12 m/s with three turns. IMU: forward and lateral acceleration with noise and an uncorrected forward bias b_a; yaw rate with bias b_g, plus an optional step at 70 s. GNSS position (σ_p) and velocity (0.2 m/s) at f_GNSS, with an optional outage.
- EKF state [p_x, p_y, v_x, v_y, ψ, b_g]. Accelerations are rotated by ψ. The Jacobian is ∂v/∂ψ = [−sinψ a_x − cosψ a_y, cosψ a_x − sinψ a_y]Δt and ∂ψ/∂b_g = −Δt. Updates use K = PHᵀ(HPHᵀ + R)⁻¹ and P = (I − KH)P, symmetrised.
- The EKF starts from the first fix with a 10° heading error.
- It is compared with GNSS only (hold the last fix) and dead reckoning (IMU only, perfect start).

**Checks.**
- FU-ATT-001: the complementary filter is as good as the Kalman filter (info).
- FU-NAV-001: EKF drift above 20 m in the outage.

**Limitations.** One axis for attitude, and 2-D navigation. No magnetometer, barometer or vertical channel. Gaussian white noise. The filters are teaching implementations, not flight software, and nothing here drives a physical control.

**Tests.** `tests/engineering/fusion.test.mjs`.

## 20. Perception: counting trees — `js/engineering/perception.js` (Build 8, simulation only)

**Scene.**
- Young tree crowns, diameter d_min…d_max, on a jittered grid with spacing s and about 8 % gaps.
- Weeds (0.06–0.28 m) as distractors, n_w per tree.
- Textured soil.
- Values are a vegetation index from 0 to 1.
- The plot side is clamp(400 × GSD, 12 m, 40 m).

**Imaging.** Each pixel averages 3 × 3 sub-samples. Motion blur is a box filter of b pixels along track (from the Payload Laboratory), then Gaussian noise σ_n is added.

**Detector** (classical and explainable):
- threshold θ;
- 4-connected components;
- keep blobs with area between max(4, 0.6 A_min) and 2.5 A_max pixels, where A = πd²/(4 GSD²);
- report the centroid.

**Scoring.** Greedy matching within max(d/2, 1.5 GSD). Precision = TP/(TP + FP), recall = TP/(TP + FN), F1 = 2PR/(P + R). Pixels on target N = π d̄²/(4 GSD²).

The GSD sweep (1–30 cm) shows recall falling below about 10 pixels per crown, and false detections where blurred weeds reach tree size. Detector time is measured with `performance.now()` in the browser and labelled *measured on this device*.

**Checks.**
- AI-GSD-001: fewer than 25 pixels on target.
- AI-BLUR-001: blur above 1 px (info).

**Limitations.** Synthetic imagery and a classical baseline, not a trained neural network. There are no shadows, perspective, overlapping crowns or real sensor colour. A neural-network inference demonstration follows in Build 9. Civilian use only.

**Tests.** `tests/engineering/perception.test.mjs`.

## 21. Neural network and learned detector — `js/engineering/nn.js`, `perception-nn.js` (Build 9, simulation only)

**Network.** A multilayer perceptron written out in full, with no libraries and no downloaded weights.
- Initialisation: seeded Xavier, N(0, 2/(n_in + n_out)).
- Layers: tanh hidden layers and a sigmoid output.
- Loss: binary cross-entropy.
- Back-propagation: δ_L = ŷ − y; δ_l = (W_{l+1}ᵀ δ_{l+1}) ⊙ (1 − a_l²).
- Optimiser: mini-batch (32) Adam (β₁ = 0.9, β₂ = 0.999, ε = 10⁻⁸), seeded shuffling.
- Features are standardised with the training mean and standard deviation.

**Learned detector.**
- *Proposals:* 4-connected regions at 0.8θ, at least 2 px.
- *Features (7):* log10 area in m², mean, maximum and spread of the index, bounding-box fill, aspect ratio, equivalent diameter. Because area is in m², the network works across GSD.
- *Labels:* greedy matching to trees within max(d/2, 1.5 GSD).
- *Training data:* N_s photos (default 8) plus 2 validation photos, with other seeds than the test photo. GSD runs from 2 to 30 cm and blur from 0 to 2 px. Every tree is kept, plus at most three background regions per tree.
- *Network:* 7–8–8–1 by default (145 weights).
- *Decision:* p ≥ 0.5.

**Comparison.** Both detectors run on the same unseen test photo at the camera's GSD and blur, and on a GSD sweep. With the defaults, the learned detector keeps F1 ≈ 0.93 at 30 cm against 0.66 for the classical one. Training time is measured in the browser.

**Limitations.** This is a feature-based network, not a convolutional network on raw pixels. The data are synthetic. A real detector needs real, labelled imagery and an independent test set.

**Tests.** `tests/engineering/nn.test.mjs`. They cover a gradient check by finite differences, learning a two-class ring problem to more than 93 % validation accuracy, the parameter and MAC counts, and the learned detector against the classical one.

## 22. Path planning — `js/engineering/planning.js` (Build 9, simulation only)

**Map.**
- A W × H rectangle with circular no-fly zones of radius 0.6–1.4 r_z (seeded), each enlarged by a buffer b.
- Start (0.06W, 0.08H), goal (0.94W, 0.92H).
- A zone is kept only if a route still exists on an 80 × 80 check grid.

**Grid planners.**
- 8-connected grid of cell Δ; a cell is blocked when its centre is inside an enlarged zone; no corner cutting.
- A*: f = g + h with the octile heuristic h = max(Δx, Δy) + (√2 − 1) min(Δx, Δy), which is admissible and consistent. Dijkstra: h = 0.
- Both use a binary heap. Line-of-sight smoothing (string pulling) shortens the A* path.

**RRT.**
- Sample uniformly, or the goal with probability 0.1. Extend the nearest node by at most ε. Keep the edge if the segment misses every enlarged zone (closest-point distance > r + b).
- Stop on reaching the goal (RRT).

**RRT\*.** It keeps sampling for the whole budget.
- For each new node, choose the cheapest parent within r = min(γ√(ln n/n), 3ε), with γ = 2√(WH/π).
- Rewire neighbours through the new node, propagating the cost reduction to their descendants.

**Outputs.** Length, extra length over the straight line, work (cells expanded or tree nodes) and computation time. When a mission exists, the time and energy of the shortest route are given at the survey speed and that speed's power (§16).

**Checks.**
- PP-NOPATH-001: no grid route.
- PP-OPT-001: A* and Dijkstra costs differ, which would indicate a fault.

**Limitations.** 2-D, static circular zones, no wind or aircraft turn radius. Real no-fly zones come from the official airspace map (Digital Sky in India).

**Tests.** `tests/engineering/planning.test.mjs`.

## 23. Safe reinforcement learning — `js/engineering/rl.js` (Build 9, simulation only)

**Gridworld.** 10 × 7 cells with no-fly cells, a take-off cell S and a charging pad G.
- Actions: N, E, S, W. Wind moves the drone one more cell east with probability p_w.
- Rewards: −1 per step, +20 at G, −20 on entering a no-fly cell (terminal, counted as a violation). At most 60 steps.

**Value iteration** on the known model gives the optimal policy V*(s) = max_a Σ p (r + γV*(s′)).

**Q-learning.** Q ← Q + α(r + γ max Q′ − Q), ε-greedy with ε falling linearly from ε₀ to 0.02.
- The **shielded** agent may only choose actions whose every outcome, including the wind drift, avoids no-fly cells (a shield computed from the known map and wind model).
- The unshielded agent explores freely.

**Outputs.** Violations during training, learning curves, the learned policy, and the success rate of each policy over 400 test flights.

**Checks.**
- RL-SAFE-001: violations during training (info).
- RL-TRAIN-001: undertrained (info).

**Limitations.** A teaching gridworld. No learned policy is ever connected to an aircraft.

**Tests.** `tests/engineering/rl.test.mjs`: probabilities, shield soundness, value iteration success, and zero shielded violations.

## 24. Health monitoring — `js/engineering/health.js` (Build 9, simulation only)

**Log (seeded), one record per flight.**
- Hover current 9.5 A, vibration 0.35 g RMS and temperature rise 22 K, each with relative scatter σ.
- From the wear flight F_w on: vibration × e^{k(f − F_w)}, temperature + 0.15 K per flight, current + 0.1 % per flight.
- Battery: capacity 1 − c₁f − |N(0, 0.004)|; internal resistance grows by 0.25 % per cycle.

**Detectors.** Both use the first N_t flights as healthy training data.
1. Vibration limit at 1.5 × 0.35 g.
2. Mahalanobis distance D² = (x − μ)ᵀ Σ⁻¹ (x − μ) on [current, vibration, temperature], with an alarm when it exceeds χ²₃(0.999) = 16.27 on two consecutive flights.

The page reports the alarm flight, the delay after wear onset and the false alarms before onset.

**Remaining useful life.** A least-squares line through the last 30 capacities gives the end of life where C = 80 %. The uncertainty is ±2 × (prediction standard error at the end of life)/|slope|.

**Checks.**
- HM-EARLY-001: the multivariate alarm comes earlier (info).
- HM-MISS-001: wear not detected.
- HM-BAT-001: fewer than 50 cycles left.

**Limitations.** Synthetic, independent Gaussian scatter and linear capacity fade. Real batteries fade non-linearly and depend on temperature and depth of discharge. Follow the manufacturer's maintenance instructions.

**Tests.** `tests/engineering/health.test.mjs`. They include checking that healthy D² follows χ²₃ with a mean of about 3.

## 25. Edge-deployment estimates — `js/engineering/edge.js` (Build 9)

**Operations per frame.**
- Classical detector: about 15 operations per pixel on the CPU.
- Learned detector: about 20 operations per pixel plus 2 × MACs × proposals, on the CPU.
- Your model: 2 × GMAC × 10⁹ on the accelerator if there is one. The default is 0.3 GMAC, for example a MobileNet-class classifier at 224 × 224 (Sandler et al., 2018).

**Compute classes.** Illustrative sustained throughputs:

| Class | Neural-network throughput (GOPS) | CPU throughput (GOPS) | Power (W) |
|---|---|---|---|
| Microcontroller | 0.4 | 0.4 | 0.3 |
| Single-board CPU | 10 | 10 | 5 |
| Single-board with NPU | 600 | 10 | 6 |
| Embedded GPU | 3000 | 20 | 15 |

**Results.**
- Time t = ops_CPU/R_CPU + ops_NN/R_NN; energy per frame Pt.
- "Keeps up" when the duty cycle f_req t ≤ 0.7.
- The image size is the camera's (Payload Laboratory) or the value entered.

**Checks.** EDGE-RATE-001: no class keeps up.

**Limitations.** Order-of-magnitude estimates; not benchmarks of any product. Memory bandwidth, quantisation and pre-processing are not modelled. Measure on the real board.

**Tests.** `tests/engineering/edge.test.mjs`.

## 26. Digital twin — `js/engineering/twin.js` (Build 10, simulation only)

**What it connects.**
- The Mission Planner route (§16) and its power model P(V), climb and descent power.
- The battery's usable energy (§7).
- The Radio Link Laboratory budget (§17).
- The camera's photo spacing and GSD (§15).
- The navigation EKF (§19), with a scenario of weather, faults and failsafes.

**Route.** Home, then each survey line (start, end) in order, then home.

**Aircraft.**
- A point mass in the horizontal plane plus height. Climb 3 m/s (fixed wing) or 2 m/s; descent 3 or 1.5 m/s.
- Speed changes are limited to 3 m/s². Turn rate is limited to g tan 30°/V for winged aircraft and 45°/s for multirotors.
- Winged aircraft hold airspeed V (wind triangle). Multirotors, and VTOL aircraft in hover or transition, hold ground speed.
- Wind: the mission wind plus Gauss–Markov gusts, w_{k+1} = e^{−Δt/τ} w_k + √(1 − e^{−2Δt/τ}) σ n, with τ = 5 s.
- Δt = 0.2 s; one record per second.

**Guidance.** A carrot point at look-ahead max(2V, 20 m) along the current leg, computed from the **EKF estimate**, so navigation errors change the flown path. A waypoint is reached when passed along-track or within max(5 m, V/2).

**Energy.**
- Power: P = P(V_air) level, climbPower, or descentPower; × (1 + ΔP/P) after a motor fault.
- Energy: E −= P Δt.

**Virtual sensors.**
- GNSS at 5 Hz: position σ 1.5 m, velocity σ 0.2 m/s.
- Course over ground, when moving faster than 3 m/s, used as a heading measurement with σ 0.2/V rad.
- IMU in the track frame: forward and lateral acceleration σ 0.15 m/s², turn rate with bias 0.004 rad/s and σ 0.003 rad/s.
- Barometer: σ 0.5 m, first-order lag 0.5 s.
- Power monitor: σ 2 %.
- Camera trigger every photo spacing on survey legs, recording the GSD (∝ height) and the motion blur.

**EKF.** The §19 filter, with accelerations rotated at the mid-step heading (exact to O(Δψ³) in turns) and the heading update above.

**Health monitor.** r = (P_meas − P_model)/P_model; S = max(0, S + r − 0.05); alarm at S > 3.

**Link.** Margin = P_tx + G − L_c − L_path(d, h) − S (§17). Lost when the margin is below zero or during an injected outage.

**Failsafes.**
- Return to launch:
  - when energy falls below the energy to fly home at 0.7 V plus the descent and the mission reserve;
  - when the link is lost for more than 5 s (or continue, as chosen);
  - on a health alarm (or land, or continue, as chosen).
- Loiter on the estimate after 10 s without GNSS (or continue), and resume when GNSS returns.
- Landing at home ends the run; exhausted energy ends it as "battery exhausted".

**Records.** Saved runs (up to 20) keep the settings, seed, app version, outcome and key numbers. JSON and CSV exports carry the app version and the label "simulated".

**Checks.**
- DT-BAT-001: battery exhausted (error).
- DT-RTL-001: mission not completed.
- DT-NAV-001: navigation error above 10 m with GNSS.
- DT-CAM-001: fewer photos than planned.

**Limitations.**
- No attitude dynamics: those are in Flight Dynamics (§12–13). Point-mass turns, no terrain or obstacles, an idealised track-frame IMU, and flat-earth geometry.
- Not a substitute for software-in-the-loop testing with real autopilot software, or for flight testing.

**Tests.** `tests/engineering/twin.test.mjs`. They cover repeatability, energy and photos against the plan, motor-alarm return, GNSS-loss loiter and resume, the link failsafe, low-battery return, and airspeed hold.

## 27. Design evaluator, sensitivity and comparison — `js/engineering/evaluate.js` (Build 11)

**Evaluator.** `evaluateDesign(doc)` runs, as one pure function, the same chain as the application's derived nodes (`js/app.js`):
- requirements → geometry → electrical → aerodynamic model → propulsion → mass properties → aerodynamics → structures → payload → mission → link.

It returns each part, the key metrics, every derived value and every check. Unit tests compare it with the individual models.

**Sensitivity.** One factor at a time.
- Each input x moves to x(1 ± δ), with δ = 5, 10 or 20 %. When x = 0, a fixed step is used instead: payload 0.1 kg, wind 2 m/s, site 500 m.
- Elasticity S = (y₊ − y₋)/y₀/(2δ). Rows are ordered by |y₊ − y₋| (tornado chart).
- Inputs: battery size (capacity and mass scaled together), payload mass, cruise speed, propeller diameter (with the rotor geometry), motor K_v, wing span, mission height, wind speed, operating altitude.
- The study works on copies, so the project is never changed.

**Comparison.** The same metrics for two designs: the current one against a saved version, another project or an example. Each row shows which design is better: lower mass, stall speed, GSD, mission time, energy and flights; higher endurance, range, T/W, L/D, margins and link margin. Static margin is judged against its target.

**Limitations.** One-factor-at-a-time studies miss interactions between inputs. Elasticities are local, at ±δ.

**Tests.** `tests/engineering/reports.test.mjs`.

## 28. FMEA, risk matrix and the engineering report — `js/engineering/safety.js`, `report.js` (Build 11)

**FMEA.**
- Scales: severity, occurrence and detection from 1 to 10 (AIAG/VDA-style descriptions adapted to small UAS). RPN = S × O × D.
- High priority when RPN ≥ 200, or S ≥ 9 with O ≥ 3. Medium when RPN ≥ 100.
- Seeding: one row per parts-list item, plus motors and propellers (quantity = lift rotors), airframe structure, and wiring and connectors.
  - Each has a typical failure mode, effect, cause, starting scores and controls.
  - Occurrence is raised by 2 when one of the design's warning or error checks matches the item (for example LK-* for radios, ST-* for structure). The check ids are recorded as evidence.
  - With six or more lift rotors, the severity of a single motor, ESC or propeller failure is reduced to 7.
- Every row can be edited, added, closed or deleted. Refreshing replaces only the generated rows.

**Risk matrix.** Scores are banded into 5 × 5 cells (band = ⌈score/2⌉), and each cell shows how many modes it holds.

**Report.** A self-contained HTML file (inline stylesheet, no scripts or external resources, all text escaped) and a Markdown version. It contains:
- a version stamp: app version, build, schema version, project id and revision, generation time;
- key results and check counts;
- requirements;
- checks with their basis;
- every derived value with its equation, inputs, provenance and assumptions;
- sensitivity (optional);
- the FMEA;
- saved twin runs;
- limitations and the provenance legend.

A JSON export carries the same data for other tools.

**Limitations.** Starting scores are generic, not data for a specific aircraft. FMEA needs review by people who know the system.

**Tests.** `tests/engineering/reports.test.mjs`.

## 29. Radiosonde sensors, WMO-style profiles and balloon validation — `js/engineering/radiosonde.js` (Build 13)

**Balloon validation.** Reference data are the published specifications of Totex latex sounding balloons (350–4000 g), as listed by Kaymont's reseller ("High altitude weather balloons (HAB)", the-rocketman.com, accessed 2026-12-02). Each entry gives the balloon mass, payload range, ascent rate (350 m/min; 320 m/min for 4000 g), burst diameter and burst-altitude range.
- For each balloon, the free lift giving the published ascent rate at sea level is found by bisection, at the middle of the payload range, with C_D = 0.25, no flight train, and helium.
- The model (§8) then predicts the burst altitude.
- **Tolerance:** the prediction must lie within 1 km of the published range.
- **Result:** 9 of 9 pass; 5 lie inside the range and 4 lie 0.7–0.9 km outside it. The 350 g and 600 g predictions are slightly high; the 1500–3000 g predictions are slightly low.
- The application's default balloon C_D stays 0.3 (a conservative, lower burst); 0.25 reproduces the published data.

**Truth along the ascent.**
- Temperature: ISA + ΔT.
- Pressure: ISA.
- Humidity: RH = max(2 %, RH₀ e^{−z/4 km}) below 11 km, 2 % above.
- Westerly wind rising linearly from u₀ to u_jet at 11 km, decaying above.
- The track z(t) at 1 s comes from the balloon model.

**Sensors.** Typical behaviour after the WMO CIMO Guide (WMO-No. 8, Vol. I, Ch. 12).
- **Temperature:** first-order lag with τ_T = τ_T0 √(ρ₀/ρ); noise σ 0.1 K; daytime solar heating 0.1 K √(ρ₀/ρ), at most 1.5 K.
- **Humidity:** first-order lag with τ_U = τ_U20 e^{−0.06(T − 20 °C)} (about a minute at −60 °C); noise σ 1 % RH; limited to 0–100 %.
- **Pressure:** noise σ 0.3 hPa.
- **Wind (GNSS):** a 2 s sonde lag and σ 0.3 m/s.

**Lag correction.** x̂ = x_s + τ dx/dt, where the smoothed value x_s and the slope come from a least-squares line over ±k s, with k = clamp(τ, 5, 120). Smoothing first stops the correction amplifying noise. With the defaults at night, the temperature RMS error falls from 0.10 K to 0.04 K and the humidity error from 1.0 % to 0.3 %. Solar heating is a bias the correction cannot remove.

**Standard levels.** Values are interpolated linearly in ln p at 1000, 925, 850, 700, 500, 400, 300, 250, 200, 150, 100, 70, 50, 30, 20 and 10 hPa:
- height;
- temperature;
- dew point, from the Magnus formula (a = 17.625, b = 243.04 °C);
- RH;
- wind direction and speed.

**Tropopause (WMO 1957).** The lowest level above 500 hPa where the lapse rate is 2 K/km or less, and the average lapse rate to every level within the next 2 km does not exceed 2 K/km.

**Export and import.** A plain-text profile in the spirit of WMO standard-level reports. It is *not* a coded TEMP or BUFR message. It contains:
- the header line `# AEROLAB-SOUNDING 1`;
- a "SIMULATED DATA" line;
- station, position, launch time, generator and tropopause;
- `[STANDARD LEVELS]` (pressure, height, temperature, dew point, RH, wind direction, wind speed in knots);
- `[PROFILE]` (1 s samples).

`parseProfile` reads it back, and the round trip is tested.

**Limitations.** The truth profile is idealised. The sensor models are generic, not those of a particular radiosonde type. There is no radiation correction model and no icing or wet-bulb effects.

**Tests.** `tests/engineering/radiosonde.test.mjs`.

## 30. Qualification planning, traceability, baselines and research checklists — `js/engineering/assurance.js` (Build 14)

**Scope.** Planning aids for civilian and non-weapon roles. The application cites standards by number, revision and clause so that they can be consulted; it does not reproduce their text. It does not qualify, certify or approve anything. Weapon-related methods are deliberately not offered: MIL-STD-810H Method 519 (gunfire shock) and Method 522 (ballistic shock).

**Standards and revisions** (checked on 2026-12-02):

| Standard | Revision cited | Checked against |
|---|---|---|
| MIL-STD-810H | with Change Notice 1 (18 May 2022) | revision history (Wikipedia, MIL-STD-810) |
| MIL-STD-461H | 17 April 2026, superseding MIL-STD-461G (11 December 2015); no new requirements, same designations | Javor, "MIL-STD-461H: A Review", *In Compliance*, June 2026 |
| RTCA DO-160G | 8 December 2010, Change 1 (16 December 2014); DO-160H in preparation | FAA AC 21-16G; RTCA document list |

Method numbers are those of MIL-STD-810H; check Change 1 and the contract before use.

**Applicability.** Each test has a rule over the *design facts*:
- the operating-environment profile the user enters: lowest and highest temperature, rain, salt fog, sand and dust, icing, solar exposure, lightning;
- the ceiling: the sounding burst altitude (at least 30 km) when the balloon mission is on, otherwise the operating altitude plus the mission height;
- whether the design carries a transmitter (the Link Lab is set up, or a radio is in the parts list);
- whether a stratospheric ascent is planned. It forces the lowest temperature to −70 °C or below, and makes temperature shock, icing and combined environments applicable.

Each rule returns **yes**, **consider** (the standard or procurement decides) or **no**, with a one-line reason. The user records a status (planned, in progress, passed, failed, not needed) and a note for each test. The plan downloads as CSV.

**Traceability.** Each design requirement is linked to the design value that answers it, through the same evaluator as §27:

| Requirement | Design value | Condition for "met" |
|---|---|---|
| Maximum take-off mass | take-off mass | ≤ |
| Endurance | predicted endurance | ≥ |
| Range | predicted range | ≥ |
| Cruise speed | stall speed | V_c ≥ 1.3 V_s |

Each row also carries a verification method (analysis, simulation, test, inspection, demonstration) and an evidence note. The status is one of:
- *met / not met by analysis* (a prediction);
- *verified* (set by the user when evidence exists);
- *simulation evidence* (maximum wind, when digital-twin runs are saved);
- *open*.

Every design-check error is counted as an open derived requirement.

**Baselines.** A baseline is a saved version marked by the user. Comparing the current design with a baseline lists:
- the results that changed;
- parts added, removed or changed (matched by type and name);
- requirement values that changed.

**Application profiles (non-weapon).** Each profile is a preset of an operating environment plus an operating altitude:

| Profile | Altitude | Temperature range |
|---|---|---|
| High-altitude cold operations | 4500 m | −30 to 25 °C |
| Logistics resupply | 1500 m | −5 to 48 °C |
| Coastal search and rescue | 50 m | 0 to 40 °C |
| Disaster relief | 300 m | 5 to 45 °C |
| Meteorological support | 250 m | −20 to 45 °C |

Applying one writes the environment and `requirements.operatingAltitude`. The whole chain (density, power, endurance, test matrix) is then recomputed, and the change can be undone.

**Research checklists.** Every item names its source:
- **Link security:**
  - MAVLink 2 message signing, which authenticates but does not encrypt;
  - key provisioning;
  - confidentiality where needed;
  - lost-link behaviour tested in the twin;
  - spectrum licensing;
  - Remote ID (ASTM F3411);
  - a security risk assessment (RTCA DO-326A).
- **GNSS-denied navigation:**
  - jamming and spoofing detection (EASA SIB 2022-02R4, 3 July 2026);
  - resilience behaviours (DHS S&T / CISA Resilient PNT Conformance Framework v2.0, May 2022);
  - an EKF dead-reckoning fallback;
  - twin simulation of GNSS loss;
  - multi-constellation receivers.

**Tests.** `tests/engineering/assurance.test.mjs`.

## 31. Reliability prediction and FMECA — `js/engineering/safety.js` `criticality`, `assurance.js` `reliabilitySummary` (Build 14)

**Failure rates.** Part failure rates λ_p (per 10⁶ h) come from the FMEA rows (§28). They are illustrative unless the user replaces them. Each rate is multiplied by an environment factor π_E, after the MIL-HDBK-217F use environments:

| Environment | π_E |
|---|---|
| Ground benign | 0.5 |
| Ground fixed | 1 |
| Airborne uninhabited | 4 |
| Harsh | 8 |

**Modal criticality** (MIL-STD-1629A, Task 102): C_m = β α λ_p π_E t, where:
- β is the probability that the effect follows;
- α is the failure-mode ratio;
- t is the flight time.

C_m is reported in failures per 10⁶ flights.

**Severity categories.** FMEA severity maps to the categories as follows:

| Severity | Category |
|---|---|
| 9–10 | I (catastrophic) |
| 7–8 | II (critical) |
| 4–6 | III (marginal) |
| 1–3 | IV (minor) |

**System reliability.**
- Parts are in series: R_s = exp(−Σ λ_i t).
- With six or more lift rotors, the motors form a k-out-of-n group with k = n − 1: R_m = Σ_{j=k}^{n} C(n, j) r^j (1 − r)^{n−j}, with r = exp(−λ_motor t).
- R = R_s R_m.
- MTBF = t / (−ln R).

**Loss of aircraft per flight.** P_loss = 1 − exp(−Σ C_m(category I, single-point) / 10⁶) · (1 − P_motors).
- The category I modes are treated as independent.
- With six or more lift rotors (k = n − 1), catastrophic motor modes are not counted as single points. They enter through P_motors, the probability that more than n − k motors fail in one flight. P_motors uses the binomial formula above, with the per-motor probability q = 1 − exp(−Σ C_m(motor) / (10⁶ n)).
- P_loss is compared with a target the user chooses (1 in 10² to 1 in 10⁵ flights).

**Fault tree.** The fault tree is exported as indented text:
- the top event "loss of aircraft" is an OR of the single-point category I modes;
- a k-out-of-n gate covers the motor group;
- each basic event shows its probability per flight.

**Flight time.** In order of preference:
1. the value the user sets;
2. the mission-plan time;
3. the predicted endurance;
4. 0.5 h.

**Limitations.**
- Constant failure rates (no wear-out).
- Independence of modes.
- Illustrative default rates.
- No common-cause failures (the motor gate assumes independent motors).
- No software reliability.

**Tests.** `tests/engineering/assurance.test.mjs`, `tests/engineering/reports.test.mjs`.

## 32. Further work (beyond the fifteen builds)

Six-degree-of-freedom attitude in the twin; software-in-the-loop with open-source autopilot software (simulation only); terrain and obstacle data; unscented and particle filters; convolutional networks on raw pixels.
