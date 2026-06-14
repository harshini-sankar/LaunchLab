# OpenRocket PINN Data Generator — Setup Guide

## What This Does
Runs **3,000 randomised flight simulations** through OpenRocket headlessly,
randomising all key parameters and exporting results to a CSV file for
Physics-Informed Neural Network (PINN) training.

---

## Prerequisites

### 1. Java 11+
```bash
# Ubuntu/Debian
sudo apt install default-jdk

# macOS (Homebrew)
brew install openjdk@17

# Windows — download from https://adoptium.net
```
Verify: `java -version`

### 2. OpenRocket JAR
Download the latest `.jar` from: https://openrocket.info/downloads.html

Place it in the same folder as `openrocket_pinn_simulator.py`, **or** set:
```bash
export OR_JAR=/full/path/to/OpenRocket-23.09.jar
```

### 3. Python dependencies
```bash
pip install jpype1 orhelper numpy pandas
```

- **jpype1** — Python ↔ JVM bridge
- **orhelper** — OpenRocket Python wrapper (uses JPype under the hood)
- **numpy** — array utilities
- **pandas** — optional; useful for post-processing the CSV

---

## Running

```bash
# Basic run (3000 sims, output: pinn_flight_data.csv)
python openrocket_pinn_simulator.py

# Custom JAR path
OR_JAR=/path/to/OpenRocket.jar python openrocket_pinn_simulator.py

# Fewer sims (for testing)
OR_NUM_SIMS=10 python openrocket_pinn_simulator.py

# Different output file
OR_OUTPUT=my_data.csv python openrocket_pinn_simulator.py

# Change random seed (reproducibility)
OR_SEED=1234 python openrocket_pinn_simulator.py

# Debug logging
OR_LOG=DEBUG python openrocket_pinn_simulator.py
```

---

## What Is Randomised Per Flight

| Parameter | Range |
|---|---|
| Body diameter | 24 mm – 102 mm (9 standard sizes) |
| Body length | 10–60 calibers |
| Nose cone shape | Ogive, Conical, Ellipsoid, Power, Parabolic, Haack |
| Nose cone length | 2–6 calibers |
| Number of fins | 3 or 4 |
| Fin geometry | Trapezoidal or Elliptical |
| Fin root chord | 0.8–2.5 × diameter |
| Fin span | 0.5–2.0 × diameter |
| Transition (boat-tail) | present 50% of the time |
| Parachute diameter | 0.2–1.5 m |
| Payload mass | 0.01–0.5 kg |
| Motor | 45 commercial motors (A–L class) |
| Wind speed | 0–20 m/s |
| Wind direction | 0–360° |
| Launch angle | 0–30° from vertical |
| Launch direction | 0–360° |
| Target stability | 1.0–3.0 calibers |
| Temperature | −10°C to +40°C |
| Pressure | 95,000–101,325 Pa |

---

## CSV Output Columns

### Design inputs
`body_diameter_m`, `body_length_m`, `body_calibers`, `nose_shape`, `nose_length_m`,
`num_fins`, `fin_type`, `fin_root_m`, `fin_tip_m`, `fin_span_m`, `fin_sweep_m`,
`fin_thickness_m`, `has_transition`, `trans_length_m`, `trans_fore_diam_m`,
`trans_aft_diam_m`, `has_launch_lug`, `chute_diameter_m`, `payload_mass_kg`, `motor_code`

### Environmental / launch inputs
`wind_speed_ms`, `wind_dir_deg`, `launch_angle_deg`, `launch_dir_deg`,
`target_stability`, `launch_lat_deg`, `launch_lon_deg`, `temperature_k`, `pressure_pa`

### Simulation outputs (targets for PINN)
`apogee_m`, `max_velocity_ms`, `max_acceleration_ms2`, `max_mach`,
`max_drag_n`, `max_thrust_n`, `flight_time_s`, `landing_range_m`,
`burnout_altitude_m`, `burnout_velocity_ms`, `max_stability_cal`, `min_stability_cal`

---

## Live Console Output
Every completed flight prints a line like:
```
  ✓  Flight   42/3000  |  Motor: AeroTech/G76-10G         |  Apogee:   487.3 m  |  Mach: 0.412  |  ETA: 01:23:45
```

A log file `openrocket_sim.log` is also written for full detail.

---

## Troubleshooting

### `OpenRocket JAR not found`
Set the `OR_JAR` environment variable to your JAR's full path.

### `JVM not starting` / `JPype errors`
- Ensure `java` is on your system PATH
- Try: `export JAVA_HOME=$(java -XshowSettings:property -version 2>&1 | grep java.home | awk '{print $3}')`

### `Motor not found` warnings
These are non-fatal. The simulator will try fallback motors and retry.
If too many fail, verify your OpenRocket JAR version has a populated motor DB.

### Simulation keeps failing
Run with `OR_NUM_SIMS=5 OR_LOG=DEBUG` to see detailed Java-side errors.

---

## Notes for PINN Training
- Failed simulations are automatically retried (up to 3× attempt budget)
- NaN values in output columns indicate that particular metric wasn't computed
  (e.g., no burnout detected) — filter these before training
- The dataset spans A–L class motors giving a wide dynamic range in thrust/apogee
- Stability is approximately controlled via CG adjustment; actual simulated
  stability (min/max columns) reflects the true physics
