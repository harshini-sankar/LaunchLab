// ─── Simulation Motor Data ─────────────────────────────────────────────────
// Embedded motor specifications for flight simulation (no ontology needed).
// CSV is imported at build time via Vite's ?raw import — always available.
import motorsCsvRaw from "../../public/motors.csv?raw";

export interface Motor {
  name: string;
  manufacturer: string;
  designation: string;
  diameter: number; // mm (18, 24, 29, 38, 54)
  length: number; // mm
  totalImpulse: number; // N·s
  avgThrust: number; // N
  peakThrust: number; // N
  burnTime: number; // seconds
  propMass: number; // grams
  totalMass: number; // grams
  delay: number; // seconds (-1 for plugged)
  impulseClass: string; // "1/2A", "A", "B", "C", etc.
  buyUrl: string;
}

const APOGEE_BASE = "https://www.apogeerockets.com/search?q=";
function buyUrl(q: string): string {
  return `${APOGEE_BASE}${encodeURIComponent(q)}`;
}

// ─── Raw Motor Type & Expansion ─────────────────────────────────────────────
// Raw motors use multi-delay designations like "C6-0 3 5 7" or "E9-0 4 6 8 P".
// The expand function parses these into individual Motor entries.

interface RawMotor {
  manufacturer: string;
  designation: string; // e.g. "C6-0 3 5 7", "D2.3-P", "E20W-4 10"
  diameter: number;
  length: number;
  totalImpulse: number;
  avgThrust: number;
  peakThrust: number;
  burnTime: number;
  propMass: number;
  totalMass: number;
  impulseClass: string;
  /** Optional version suffix for motors with multiple data sources (v1, v2, etc.) */
  version?: string;
}

/**
 * Expand a raw motor catalog with multi-delay designations into individual Motor entries.
 *
 * Designation format: "BaseDesignation-delayTokens"
 *   e.g. "C6-0 3 5 7" → base="C6", tokens=["0","3","5","7"]
 *   e.g. "D2.3-P"      → base="D2.3", tokens=["P"]
 *   e.g. "E9-0 4 6 8 P"→ base="E9", tokens=["0","4","6","8","P"]
 *   e.g. "F50T-4 6"    → base="F50T", tokens=["4","6"]
 *
 * Special tokens:
 *   "P"  = plugged (delay = -1)
 *   "RC" = radio control (delay = -1)
 *   "NE" = no ejection (delay = -1)
 *   Numeric tokens → parsed as delay in seconds
 */
function expandMotorDelays(raw: RawMotor[]): Motor[] {
  const result: Motor[] = [];
  for (const m of raw) {
    // Match "base-delayPart" where base can include fractional numbers, letters like T/J/W/FJ/SK/NT
    const match = m.designation.match(/^(.+?)-(.+)$/);
    if (!match) {
      // No delay separator found — treat as-is with delay 0
      const versionSuffix = m.version ? ` (${m.version})` : "";
      result.push({
        name: `${m.manufacturer} ${m.designation}${versionSuffix}`,
        manufacturer: m.manufacturer,
        designation: m.designation,
        diameter: m.diameter,
        length: m.length,
        totalImpulse: m.totalImpulse,
        avgThrust: m.avgThrust,
        peakThrust: m.peakThrust,
        burnTime: m.burnTime,
        propMass: m.propMass,
        totalMass: m.totalMass,
        delay: 0,
        impulseClass: m.impulseClass,
        buyUrl: buyUrl(m.designation),
      });
      continue;
    }

    const base = match[1];
    const delayPart = match[2];
    const delayTokens = delayPart.split(/\s+/);
    const versionSuffix = m.version ? ` (${m.version})` : "";

    for (const token of delayTokens) {
      if (token === "P" || token === "RC" || token === "NE") {
        result.push({
          name: `${m.manufacturer} ${base}-${token}${versionSuffix}`,
          manufacturer: m.manufacturer,
          designation: `${base}-${token}`,
          diameter: m.diameter,
          length: m.length,
          totalImpulse: m.totalImpulse,
          avgThrust: m.avgThrust,
          peakThrust: m.peakThrust,
          burnTime: m.burnTime,
          propMass: m.propMass,
          totalMass: m.totalMass,
          delay: -1,
          impulseClass: m.impulseClass,
          buyUrl: buyUrl(`${base}-${token}`),
        });
      } else {
        const d = parseFloat(token);
        if (!isNaN(d)) {
          result.push({
            name: `${m.manufacturer} ${base}-${d}${versionSuffix}`,
            manufacturer: m.manufacturer,
            designation: `${base}-${d}`,
            diameter: m.diameter,
            length: m.length,
            totalImpulse: m.totalImpulse,
            avgThrust: m.avgThrust,
            peakThrust: m.peakThrust,
            burnTime: m.burnTime,
            propMass: m.propMass,
            totalMass: m.totalMass,
            delay: d,
            impulseClass: m.impulseClass,
            buyUrl: buyUrl(`${base}-${d}`),
          });
        }
      }
    }
  }
  return result;
}

/**
 * Raw motor catalog with multi-delay designations.
 * Each entry can specify multiple delays separated by spaces after the dash.
 * Data sourced from manufacturer spec sheets, thrustcurve.org, and NAR records.
 */
const RAW_MOTORS: RawMotor[] = [
  // ── 1/8A Class ──────────────────────────────────────────────────────────
  {
    manufacturer: "Quest",
    designation: "1/8A0.2-1",
    diameter: 6,
    length: 26,
    totalImpulse: 0.135,
    avgThrust: 0.2,
    peakThrust: 0.5,
    burnTime: 0.68,
    propMass: 0.4,
    totalMass: 1.0,
    impulseClass: "1/8A",
  },
  {
    manufacturer: "Quest",
    designation: "1/8A0.5-1",
    diameter: 6,
    length: 26,
    totalImpulse: 0.3,
    avgThrust: 0.5,
    peakThrust: 1.25,
    burnTime: 0.6,
    propMass: 0.5,
    totalMass: 1.25,
    impulseClass: "1/8A",
  },

  // ── 1/4A Class ──────────────────────────────────────────────────────────
  {
    manufacturer: "Estes",
    designation: "1/4A3T-3",
    diameter: 13,
    length: 45,
    totalImpulse: 0.59,
    avgThrust: 3,
    peakThrust: 7.5,
    burnTime: 0.2,
    propMass: 0.8,
    totalMass: 2.0,
    impulseClass: "1/4A",
  },

  // ── 1/2A Class ──────────────────────────────────────────────────────────
  {
    manufacturer: "Estes",
    designation: "1/2A3T-2 4",
    diameter: 13,
    length: 45,
    totalImpulse: 1.07,
    avgThrust: 3,
    peakThrust: 7.5,
    burnTime: 0.36,
    propMass: 1.9,
    totalMass: 4.75,
    impulseClass: "1/2A",
  },
  {
    manufacturer: "Estes",
    designation: "1/2A6-2",
    diameter: 18,
    length: 70,
    totalImpulse: 1.02,
    avgThrust: 6,
    peakThrust: 15,
    burnTime: 0.17,
    propMass: 2.7,
    totalMass: 6.75,
    impulseClass: "1/2A",
  },

  // ── A Class ─────────────────────────────────────────────────────────────
  {
    manufacturer: "Quest",
    designation: "A3T-2 4",
    diameter: 13,
    length: 55,
    totalImpulse: 1.71,
    avgThrust: 3,
    peakThrust: 7.5,
    burnTime: 0.57,
    propMass: 3.6,
    totalMass: 9.0,
    impulseClass: "A",
  },
  {
    manufacturer: "Estes",
    designation: "A3T-2 4",
    diameter: 13,
    length: 45,
    totalImpulse: 2.22,
    avgThrust: 3,
    peakThrust: 7.5,
    burnTime: 0.74,
    propMass: 3.3,
    totalMass: 8.25,
    impulseClass: "A",
  },
  {
    manufacturer: "Quest",
    designation: "A6-4",
    diameter: 18,
    length: 70,
    totalImpulse: 2.12,
    avgThrust: 6,
    peakThrust: 15,
    burnTime: 0.35,
    propMass: 3.5,
    totalMass: 8.75,
    impulseClass: "A",
    version: "v1",
  },
  {
    manufacturer: "Quest",
    designation: "A6-4",
    diameter: 18,
    length: 70,
    totalImpulse: 2.3,
    avgThrust: 6,
    peakThrust: 15,
    burnTime: 0.38,
    propMass: 3.5,
    totalMass: 8.75,
    impulseClass: "A",
    version: "v2",
  },
  {
    manufacturer: "Estes",
    designation: "A8-0 3 5",
    diameter: 18,
    length: 70,
    totalImpulse: 1.89,
    avgThrust: 8,
    peakThrust: 20,
    burnTime: 0.24,
    propMass: 4.1,
    totalMass: 16.2,
    impulseClass: "A",
  },
  {
    manufacturer: "Quest",
    designation: "A8-3 5",
    diameter: 18,
    length: 70,
    totalImpulse: 1.86,
    avgThrust: 8,
    peakThrust: 20,
    burnTime: 0.23,
    propMass: 3.6,
    totalMass: 9.0,
    impulseClass: "A",
  },
  {
    manufacturer: "Estes",
    designation: "A10T-0 3",
    diameter: 13,
    length: 45,
    totalImpulse: 1.7,
    avgThrust: 10,
    peakThrust: 25,
    burnTime: 0.17,
    propMass: 3.5,
    totalMass: 8.75,
    impulseClass: "A",
  },

  // ── B Class ─────────────────────────────────────────────────────────────
  {
    manufacturer: "Estes",
    designation: "B4-2 4",
    diameter: 18,
    length: 70,
    totalImpulse: 3.65,
    avgThrust: 4,
    peakThrust: 10,
    burnTime: 0.91,
    propMass: 7.6,
    totalMass: 19.8,
    impulseClass: "B",
  },
  {
    manufacturer: "Quest",
    designation: "B4-4 6",
    diameter: 18,
    length: 70,
    totalImpulse: 4.69,
    avgThrust: 4,
    peakThrust: 10,
    burnTime: 1.17,
    propMass: 10.4,
    totalMass: 26.0,
    impulseClass: "B",
  },
  {
    manufacturer: "Estes",
    designation: "B6-0 2 4 6",
    diameter: 18,
    length: 70,
    totalImpulse: 4.16,
    avgThrust: 6,
    peakThrust: 15,
    burnTime: 0.69,
    propMass: 6.5,
    totalMass: 19.8,
    impulseClass: "B",
  },
  {
    manufacturer: "Quest",
    designation: "B6-0 2 4",
    diameter: 18,
    length: 70,
    totalImpulse: 4.63,
    avgThrust: 6,
    peakThrust: 15,
    burnTime: 0.77,
    propMass: 6.5,
    totalMass: 16.25,
    impulseClass: "B",
  },

  // ── C Class ─────────────────────────────────────────────────────────────
  {
    manufacturer: "AeroTech",
    designation: "C3.4-6 P",
    diameter: 18,
    length: 55,
    totalImpulse: 8.96,
    avgThrust: 3.4,
    peakThrust: 8.5,
    burnTime: 2.64,
    propMass: 5.2,
    totalMass: 13.0,
    impulseClass: "C",
  },
  {
    manufacturer: "Estes",
    designation: "C5-3",
    diameter: 18,
    length: 70,
    totalImpulse: 7.79,
    avgThrust: 5,
    peakThrust: 12.5,
    burnTime: 1.56,
    propMass: 11,
    totalMass: 24.0,
    impulseClass: "C",
  },
  {
    manufacturer: "Quest",
    designation: "C6-0 3 5 7",
    diameter: 18,
    length: 70,
    totalImpulse: 8.62,
    avgThrust: 6,
    peakThrust: 15,
    burnTime: 1.44,
    propMass: 11,
    totalMass: 27.5,
    impulseClass: "C",
  },
  {
    manufacturer: "Estes",
    designation: "C6-0 3 5 7",
    diameter: 18,
    length: 70,
    totalImpulse: 6.93,
    avgThrust: 6,
    peakThrust: 15,
    burnTime: 1.16,
    propMass: 12.2,
    totalMass: 24.0,
    impulseClass: "C",
  },
  {
    manufacturer: "Quest",
    designation: "C6-3 5 7",
    diameter: 18,
    length: 70,
    totalImpulse: 8.76,
    avgThrust: 6,
    peakThrust: 15,
    burnTime: 1.46,
    propMass: 12,
    totalMass: 30.0,
    impulseClass: "C",
    version: "v2",
  },
  {
    manufacturer: "Estes",
    designation: "C11-0 3 5 7",
    diameter: 24,
    length: 70,
    totalImpulse: 8.8,
    avgThrust: 11,
    peakThrust: 27.5,
    burnTime: 0.8,
    propMass: 12,
    totalMass: 28.0,
    impulseClass: "C",
  },

  // ── D Class ─────────────────────────────────────────────────────────────
  {
    manufacturer: "AeroTech",
    designation: "D2.3-P",
    diameter: 18,
    length: 72,
    totalImpulse: 17.21,
    avgThrust: 2.3,
    peakThrust: 5.75,
    burnTime: 7.48,
    propMass: 10.7,
    totalMass: 26.75,
    impulseClass: "D",
  },
  {
    manufacturer: "Quest",
    designation: "D5-4 P",
    diameter: 20,
    length: 96,
    totalImpulse: 17.61,
    avgThrust: 5,
    peakThrust: 12.5,
    burnTime: 3.52,
    propMass: 24,
    totalMass: 60.0,
    impulseClass: "D",
  },
  {
    manufacturer: "AeroTech",
    designation: "D7-RC",
    diameter: 24,
    length: 70,
    totalImpulse: 18.53,
    avgThrust: 7,
    peakThrust: 17.5,
    burnTime: 2.65,
    propMass: 10.5,
    totalMass: 26.25,
    impulseClass: "D",
  },
  {
    manufacturer: "Quest",
    designation: "D8-0 3",
    diameter: 24,
    length: 70,
    totalImpulse: 18.59,
    avgThrust: 8,
    peakThrust: 20,
    burnTime: 2.32,
    propMass: 22,
    totalMass: 55.0,
    impulseClass: "D",
  },
  {
    manufacturer: "AeroTech",
    designation: "D9-4 7",
    diameter: 24,
    length: 70,
    totalImpulse: 18.76,
    avgThrust: 9,
    peakThrust: 22.5,
    burnTime: 2.08,
    propMass: 10.1,
    totalMass: 25.25,
    impulseClass: "D",
  },
  {
    manufacturer: "AeroTech",
    designation: "D10-3 5",
    diameter: 18,
    length: 70,
    totalImpulse: 18.3,
    avgThrust: 10,
    peakThrust: 25,
    burnTime: 1.83,
    propMass: 9.8,
    totalMass: 24.5,
    impulseClass: "D",
  },
  {
    manufacturer: "Apogee",
    designation: "D10-3 5",
    diameter: 18,
    length: 70,
    totalImpulse: 18.3,
    avgThrust: 10,
    peakThrust: 25,
    burnTime: 1.83,
    propMass: 9.8,
    totalMass: 24.5,
    impulseClass: "D",
  },
  {
    manufacturer: "Estes",
    designation: "D11-P",
    diameter: 24,
    length: 70,
    totalImpulse: 17.49,
    avgThrust: 11,
    peakThrust: 27.5,
    burnTime: 1.59,
    propMass: 24.5,
    totalMass: 44.0,
    impulseClass: "D",
  },
  {
    manufacturer: "Estes",
    designation: "D12-0 3 5 7",
    diameter: 24,
    length: 70,
    totalImpulse: 16.84,
    avgThrust: 12,
    peakThrust: 30,
    burnTime: 1.4,
    propMass: 21.1,
    totalMass: 44.0,
    impulseClass: "D",
  },
  {
    manufacturer: "AeroTech",
    designation: "D13-4 7",
    diameter: 18,
    length: 70,
    totalImpulse: 19.26,
    avgThrust: 13,
    peakThrust: 32.5,
    burnTime: 1.48,
    propMass: 9.8,
    totalMass: 24.5,
    impulseClass: "D",
  },
  {
    manufacturer: "AeroTech",
    designation: "D15T-4 8",
    diameter: 24,
    length: 70,
    totalImpulse: 18.86,
    avgThrust: 15,
    peakThrust: 37.5,
    burnTime: 1.26,
    propMass: 8.9,
    totalMass: 22.25,
    impulseClass: "D",
  },
  {
    manufacturer: "AeroTech",
    designation: "D21-4 7",
    diameter: 18,
    length: 70,
    totalImpulse: 19.59,
    avgThrust: 21,
    peakThrust: 52.5,
    burnTime: 0.93,
    propMass: 9.6,
    totalMass: 24.0,
    impulseClass: "D",
  },
  {
    manufacturer: "AeroTech",
    designation: "D24-4 7",
    diameter: 18,
    length: 70,
    totalImpulse: 18.02,
    avgThrust: 24,
    peakThrust: 60,
    burnTime: 0.75,
    propMass: 8.8,
    totalMass: 22.0,
    impulseClass: "D",
  },

  // ── E Class ─────────────────────────────────────────────────────────────
  {
    manufacturer: "Apogee",
    designation: "E6-4 8 P",
    diameter: 24,
    length: 70,
    totalImpulse: 37.8,
    avgThrust: 6,
    peakThrust: 15,
    burnTime: 6.3,
    propMass: 22,
    totalMass: 55.0,
    impulseClass: "E",
  },
  {
    manufacturer: "AeroTech",
    designation: "E6-4 8",
    diameter: 24,
    length: 70,
    totalImpulse: 38.67,
    avgThrust: 6,
    peakThrust: 15,
    burnTime: 6.45,
    propMass: 22,
    totalMass: 55.0,
    impulseClass: "E",
  },
  {
    manufacturer: "AeroTech",
    designation: "E6T-RC",
    diameter: 24,
    length: 70,
    totalImpulse: 38.78,
    avgThrust: 6,
    peakThrust: 15,
    burnTime: 6.46,
    propMass: 21.5,
    totalMass: 53.75,
    impulseClass: "E",
  },
  {
    manufacturer: "AeroTech",
    designation: "E7T-RC",
    diameter: 24,
    length: 70,
    totalImpulse: 29.35,
    avgThrust: 7,
    peakThrust: 17.5,
    burnTime: 4.19,
    propMass: 17.1,
    totalMass: 42.75,
    impulseClass: "E",
  },
  {
    manufacturer: "Estes",
    designation: "E9-0 4 6 8",
    diameter: 24,
    length: 95,
    totalImpulse: 27.87,
    avgThrust: 9,
    peakThrust: 22.5,
    burnTime: 3.1,
    propMass: 35.8,
    totalMass: 57.0,
    impulseClass: "E",
  },
  {
    manufacturer: "AeroTech",
    designation: "E11J-3 5",
    diameter: 24,
    length: 70,
    totalImpulse: 31.67,
    avgThrust: 11,
    peakThrust: 27.5,
    burnTime: 2.88,
    propMass: 25,
    totalMass: 62.5,
    impulseClass: "E",
  },
  {
    manufacturer: "Estes",
    designation: "E12-0 4 6 8",
    diameter: 24,
    length: 95,
    totalImpulse: 27.24,
    avgThrust: 12,
    peakThrust: 30,
    burnTime: 2.27,
    propMass: 35.9,
    totalMass: 57.0,
    impulseClass: "E",
  },
  {
    manufacturer: "AeroTech",
    designation: "E12J-RC",
    diameter: 24,
    length: 70,
    totalImpulse: 34.22,
    avgThrust: 12,
    peakThrust: 30,
    burnTime: 2.85,
    propMass: 30.3,
    totalMass: 75.75,
    impulseClass: "E",
  },
  {
    manufacturer: "AeroTech",
    designation: "E15W-4 7",
    diameter: 24,
    length: 70,
    totalImpulse: 35,
    avgThrust: 15,
    peakThrust: 37.5,
    burnTime: 2.33,
    propMass: 16.2,
    totalMass: 40.5,
    impulseClass: "E",
  },
  {
    manufacturer: "Estes",
    designation: "E16-0 4 6",
    diameter: 29,
    length: 114,
    totalImpulse: 33.38,
    avgThrust: 16,
    peakThrust: 40,
    burnTime: 2.09,
    propMass: 40,
    totalMass: 65.0,
    impulseClass: "E",
  },
  {
    manufacturer: "AeroTech",
    designation: "E16-4 8",
    diameter: 29,
    length: 124,
    totalImpulse: 37.67,
    avgThrust: 16,
    peakThrust: 40,
    burnTime: 2.35,
    propMass: 19,
    totalMass: 47.5,
    impulseClass: "E",
  },
  {
    manufacturer: "AeroTech",
    designation: "E18-4 7",
    diameter: 24,
    length: 70,
    totalImpulse: 36.54,
    avgThrust: 18,
    peakThrust: 45,
    burnTime: 2.03,
    propMass: 20.7,
    totalMass: 51.75,
    impulseClass: "E",
  },
  {
    manufacturer: "AeroTech",
    designation: "E20W-4 7 10",
    diameter: 24,
    length: 65,
    totalImpulse: 35,
    avgThrust: 20,
    peakThrust: 50,
    burnTime: 1.75,
    propMass: 16.2,
    totalMass: 40.5,
    impulseClass: "E",
  },
  {
    manufacturer: "AeroTech",
    designation: "E23-5 8",
    diameter: 29,
    length: 124,
    totalImpulse: 35.32,
    avgThrust: 23,
    peakThrust: 57.5,
    burnTime: 1.54,
    propMass: 17.4,
    totalMass: 43.5,
    impulseClass: "E",
  },
  {
    manufacturer: "AeroTech",
    designation: "E28T-4 7",
    diameter: 24,
    length: 70,
    totalImpulse: 37.48,
    avgThrust: 28,
    peakThrust: 70,
    burnTime: 1.34,
    propMass: 18.4,
    totalMass: 46.0,
    impulseClass: "E",
  },
  {
    manufacturer: "AeroTech",
    designation: "E30-4 7",
    diameter: 24,
    length: 70,
    totalImpulse: 33.6,
    avgThrust: 30,
    peakThrust: 75,
    burnTime: 1.12,
    propMass: 17.8,
    totalMass: 44.5,
    impulseClass: "E",
  },
  {
    manufacturer: "Estes",
    designation: "E30-4 7",
    diameter: 24,
    length: 70,
    totalImpulse: 33.6,
    avgThrust: 30,
    peakThrust: 75,
    burnTime: 1.12,
    propMass: 17.8,
    totalMass: 44.5,
    impulseClass: "E",
  },

  // ── F Class ─────────────────────────────────────────────────────────────
  {
    manufacturer: "Apogee",
    designation: "F10-4 8",
    diameter: 29,
    length: 93,
    totalImpulse: 74.3,
    avgThrust: 10,
    peakThrust: 25,
    burnTime: 7.43,
    propMass: 40,
    totalMass: 100.0,
    impulseClass: "F",
  },
  {
    manufacturer: "AeroTech",
    designation: "F12J-3 5",
    diameter: 24,
    length: 70,
    totalImpulse: 38.28,
    avgThrust: 12,
    peakThrust: 30,
    burnTime: 3.19,
    propMass: 30.3,
    totalMass: 75.75,
    impulseClass: "F",
  },
  {
    manufacturer: "AeroTech",
    designation: "F13-RC",
    diameter: 32,
    length: 107,
    totalImpulse: 63,
    avgThrust: 13,
    peakThrust: 32.5,
    burnTime: 4.85,
    propMass: 32.3,
    totalMass: 80.75,
    impulseClass: "F",
  },
  {
    manufacturer: "Estes",
    designation: "F15-0 4 6",
    diameter: 29,
    length: 114,
    totalImpulse: 49.61,
    avgThrust: 15,
    peakThrust: 37.5,
    burnTime: 3.31,
    propMass: 60,
    totalMass: 65.0,
    impulseClass: "F",
  },
  {
    manufacturer: "AeroTech",
    designation: "F16-RC",
    diameter: 32,
    length: 107,
    totalImpulse: 80,
    avgThrust: 16,
    peakThrust: 40,
    burnTime: 5.0,
    propMass: 62.5,
    totalMass: 156.25,
    impulseClass: "F",
  },
  {
    manufacturer: "AeroTech",
    designation: "F20-4 7",
    diameter: 29,
    length: 83,
    totalImpulse: 51.75,
    avgThrust: 20,
    peakThrust: 50,
    burnTime: 2.59,
    propMass: 30.3,
    totalMass: 75.75,
    impulseClass: "F",
  },
  {
    manufacturer: "AeroTech",
    designation: "F22-4 7",
    diameter: 29,
    length: 124,
    totalImpulse: 65,
    avgThrust: 22,
    peakThrust: 55,
    burnTime: 2.95,
    propMass: 46.3,
    totalMass: 115.75,
    impulseClass: "F",
  },
  {
    manufacturer: "AeroTech",
    designation: "F23FJ-4 7",
    diameter: 29,
    length: 73,
    totalImpulse: 56,
    avgThrust: 23,
    peakThrust: 57.5,
    burnTime: 2.43,
    propMass: 32,
    totalMass: 80.0,
    impulseClass: "F",
    version: "v1",
  },
  {
    manufacturer: "AeroTech",
    designation: "F23FJ-4 7",
    diameter: 29,
    length: 83,
    totalImpulse: 41.2,
    avgThrust: 23,
    peakThrust: 57.5,
    burnTime: 1.79,
    propMass: 30,
    totalMass: 75.0,
    impulseClass: "F",
    version: "v2",
  },
  {
    manufacturer: "AeroTech",
    designation: "F23SK-RC",
    diameter: 32,
    length: 107,
    totalImpulse: 70,
    avgThrust: 23,
    peakThrust: 57.5,
    burnTime: 3.04,
    propMass: 37.8,
    totalMass: 94.5,
    impulseClass: "F",
  },
  {
    manufacturer: "AeroTech",
    designation: "F24-4 7",
    diameter: 24,
    length: 70,
    totalImpulse: 50,
    avgThrust: 24,
    peakThrust: 60,
    burnTime: 2.08,
    propMass: 19,
    totalMass: 47.5,
    impulseClass: "F",
  },
  {
    manufacturer: "AeroTech",
    designation: "F25W-4 7",
    diameter: 29,
    length: 98,
    totalImpulse: 80,
    avgThrust: 25,
    peakThrust: 62.5,
    burnTime: 3.2,
    propMass: 35.6,
    totalMass: 89.0,
    impulseClass: "F",
  },
  {
    manufacturer: "Estes",
    designation: "F26FJ-6 9",
    diameter: 29,
    length: 98,
    totalImpulse: 62.2,
    avgThrust: 26,
    peakThrust: 65,
    burnTime: 2.39,
    propMass: 43.1,
    totalMass: 65.0,
    impulseClass: "F",
  },
  {
    manufacturer: "AeroTech",
    designation: "F26FJ-6 9",
    diameter: 29,
    length: 98,
    totalImpulse: 62.2,
    avgThrust: 26,
    peakThrust: 65,
    burnTime: 2.39,
    propMass: 43.1,
    totalMass: 107.75,
    impulseClass: "F",
  },
  {
    manufacturer: "AeroTech",
    designation: "F27R-4 7",
    diameter: 29,
    length: 83,
    totalImpulse: 49.6,
    avgThrust: 27,
    peakThrust: 67.5,
    burnTime: 1.84,
    propMass: 28.4,
    totalMass: 71.0,
    impulseClass: "F",
  },
  {
    manufacturer: "AeroTech",
    designation: "F30FJ-4 7",
    diameter: 24,
    length: 90,
    totalImpulse: 47,
    avgThrust: 30,
    peakThrust: 75,
    burnTime: 1.57,
    propMass: 31.2,
    totalMass: 78.0,
    impulseClass: "F",
  },
  {
    manufacturer: "AeroTech",
    designation: "F32T-4 7",
    diameter: 24,
    length: 90,
    totalImpulse: 56.9,
    avgThrust: 32,
    peakThrust: 80,
    burnTime: 1.78,
    propMass: 25.8,
    totalMass: 64.5,
    impulseClass: "F",
  },
  {
    manufacturer: "AeroTech",
    designation: "F35W-5 8",
    diameter: 24,
    length: 95,
    totalImpulse: 57.1,
    avgThrust: 35,
    peakThrust: 87.5,
    burnTime: 1.63,
    propMass: 30,
    totalMass: 75.0,
    impulseClass: "F",
  },
  {
    manufacturer: "Roadrunner",
    designation: "F35-6 9",
    diameter: 29,
    length: 112,
    totalImpulse: 76.5,
    avgThrust: 35,
    peakThrust: 87.5,
    burnTime: 2.19,
    propMass: 40.1,
    totalMass: 100.25,
    impulseClass: "F",
  },
  {
    manufacturer: "AeroTech",
    designation: "F37-6 9",
    diameter: 29,
    length: 99,
    totalImpulse: 50,
    avgThrust: 37,
    peakThrust: 92.5,
    burnTime: 1.35,
    propMass: 28.2,
    totalMass: 70.5,
    impulseClass: "F",
  },
  {
    manufacturer: "AeroTech",
    designation: "F39T-6 9",
    diameter: 24,
    length: 70,
    totalImpulse: 50,
    avgThrust: 39,
    peakThrust: 97.5,
    burnTime: 1.28,
    propMass: 22.7,
    totalMass: 56.75,
    impulseClass: "F",
  },
  {
    manufacturer: "AeroTech",
    designation: "F40-4 7",
    diameter: 29,
    length: 124,
    totalImpulse: 80,
    avgThrust: 40,
    peakThrust: 100,
    burnTime: 2.0,
    propMass: 40,
    totalMass: 100.0,
    impulseClass: "F",
  },
  {
    manufacturer: "AeroTech",
    designation: "F42T-4 7",
    diameter: 29,
    length: 83,
    totalImpulse: 52.9,
    avgThrust: 42,
    peakThrust: 105,
    burnTime: 1.26,
    propMass: 27,
    totalMass: 67.5,
    impulseClass: "F",
  },
  {
    manufacturer: "AeroTech",
    designation: "F44W-4 7",
    diameter: 24,
    length: 70,
    totalImpulse: 41.46,
    avgThrust: 44,
    peakThrust: 110,
    burnTime: 0.94,
    propMass: 19.7,
    totalMass: 49.25,
    impulseClass: "F",
  },
  {
    manufacturer: "Estes",
    designation: "F50T-4 6",
    diameter: 29,
    length: 98,
    totalImpulse: 80,
    avgThrust: 50,
    peakThrust: 125,
    burnTime: 1.6,
    propMass: 37.9,
    totalMass: 65.0,
    impulseClass: "F",
  },
  {
    manufacturer: "AeroTech",
    designation: "F50-4 6",
    diameter: 29,
    length: 98,
    totalImpulse: 80,
    avgThrust: 50,
    peakThrust: 125,
    burnTime: 1.6,
    propMass: 37.9,
    totalMass: 94.75,
    impulseClass: "F",
  },
  {
    manufacturer: "PML",
    designation: "F50T-6 9",
    diameter: 29,
    length: 98,
    totalImpulse: 80,
    avgThrust: 50,
    peakThrust: 125,
    burnTime: 1.6,
    propMass: 37.9,
    totalMass: 94.75,
    impulseClass: "F",
  },
  {
    manufacturer: "AeroTech",
    designation: "F51NT-4 7 10",
    diameter: 24,
    length: 95,
    totalImpulse: 55.11,
    avgThrust: 51,
    peakThrust: 127.5,
    burnTime: 1.08,
    propMass: 26.5,
    totalMass: 66.25,
    impulseClass: "F",
  },
  {
    manufacturer: "AeroTech",
    designation: "F52-6 9",
    diameter: 29,
    length: 124,
    totalImpulse: 78,
    avgThrust: 52,
    peakThrust: 130,
    burnTime: 1.5,
    propMass: 36.6,
    totalMass: 91.5,
    impulseClass: "F",
  },
  {
    manufacturer: "Roadrunner",
    designation: "F60-4 7",
    diameter: 29,
    length: 112,
    totalImpulse: 75.9,
    avgThrust: 60,
    peakThrust: 150,
    burnTime: 1.27,
    propMass: 38.1,
    totalMass: 95.25,
    impulseClass: "F",
  },
  {
    manufacturer: "AeroTech",
    designation: "F62FJ-4 7 10",
    diameter: 24,
    length: 95,
    totalImpulse: 47.57,
    avgThrust: 62,
    peakThrust: 155,
    burnTime: 0.77,
    propMass: 32.2,
    totalMass: 80.5,
    impulseClass: "F",
  },
  {
    manufacturer: "AeroTech",
    designation: "F63R-4 7 10",
    diameter: 24,
    length: 95,
    totalImpulse: 49.5,
    avgThrust: 63,
    peakThrust: 157.5,
    burnTime: 0.79,
    propMass: 27.6,
    totalMass: 69.0,
    impulseClass: "F",
  },
  {
    manufacturer: "AeroTech",
    designation: "F67W-4 7",
    diameter: 29,
    length: 83,
    totalImpulse: 61.12,
    avgThrust: 67,
    peakThrust: 167.5,
    burnTime: 0.91,
    propMass: 30,
    totalMass: 75.0,
    impulseClass: "F",
  },

  // ── G Class ─────────────────────────────────────────────────────────────
  {
    manufacturer: "AeroTech",
    designation: "G12-P",
    diameter: 32,
    length: 107,
    totalImpulse: 93,
    avgThrust: 12,
    peakThrust: 30,
    burnTime: 7.75,
    propMass: 51.1,
    totalMass: 127.75,
    impulseClass: "G",
  },
  {
    manufacturer: "AeroTech",
    designation: "G33-5 7",
    diameter: 29,
    length: 124,
    totalImpulse: 100,
    avgThrust: 33,
    peakThrust: 82.5,
    burnTime: 3.03,
    propMass: 72.2,
    totalMass: 180.5,
    impulseClass: "G",
  },
  {
    manufacturer: "AeroTech",
    designation: "G38FJ-4 7",
    diameter: 29,
    length: 98,
    totalImpulse: 94,
    avgThrust: 38,
    peakThrust: 95,
    burnTime: 2.47,
    propMass: 55,
    totalMass: 137.5,
    impulseClass: "G",
  },
  {
    manufacturer: "Estes",
    designation: "G40-4 7",
    diameter: 29,
    length: 124,
    totalImpulse: 97.1,
    avgThrust: 40,
    peakThrust: 100,
    burnTime: 2.43,
    propMass: 55.1,
    totalMass: 65.0,
    impulseClass: "G",
  },
  {
    manufacturer: "PML",
    designation: "G40W-4 7 10",
    diameter: 29,
    length: 124,
    totalImpulse: 120,
    avgThrust: 40,
    peakThrust: 100,
    burnTime: 3.0,
    propMass: 55.1,
    totalMass: 137.75,
    impulseClass: "G",
  },
  {
    manufacturer: "AeroTech",
    designation: "G40W-4 7 10",
    diameter: 29,
    length: 124,
    totalImpulse: 97.1,
    avgThrust: 40,
    peakThrust: 100,
    burnTime: 2.43,
    propMass: 55.1,
    totalMass: 137.75,
    impulseClass: "G",
  },
  {
    manufacturer: "AeroTech",
    designation: "G53FJ-5 7 10",
    diameter: 29,
    length: 124,
    totalImpulse: 90.9,
    avgThrust: 53,
    peakThrust: 132.5,
    burnTime: 1.72,
    propMass: 60,
    totalMass: 150.0,
    impulseClass: "G",
  },
];

/**
 * Comprehensive motor catalog expanded from multi-delay designations.
 * Each raw entry with space-separated delays (e.g. "C6-0 3 5 7") is expanded
 * into individual Motor entries with unique designations and delay values.
 */
// Parse CSV at module load time (synchronous — data is already in memory via ?raw import)
function loadCsvMotors(): Motor[] {
  if (!motorsCsvRaw) return [];
  const lines = motorsCsvRaw
    .split("\n")
    .map(l => l.trim())
    .filter(l => l.length > 0);
  const dataLines = lines.slice(1); // skip header
  const motors: Motor[] = [];
  for (const line of dataLines) {
    const m = parseCsvRow(line);
    if (m) motors.push(m);
  }
  return motors;
}

const csvMotors = loadCsvMotors();
export const MOTOR_CATALOG: Motor[] = csvMotors.length > 0 ? csvMotors : expandMotorDelays(RAW_MOTORS);

/** Impulse class ordering for grouping/sorting */
export const IMPULSE_CLASS_ORDER = [
  "1/8A",
  "1/4A",
  "1/2A",
  "A",
  "B",
  "C",
  "D",
  "E",
  "F",
  "G",
  "H",
  "I",
  "J",
  "K",
  "L",
  "M",
  "N",
  "O",
];

// ─── CSV Motor Loader ──────────────────────────────────────────────────────
// Place your motor CSV at /public/motors.csv with columns:
// Type, Designation, Manufacturer, Dimensions, Impulse, PropellantMass, ContestApproved
// The app will load it at startup and use it as the motor database.

function parseDesignation(designation: string): { impulseClass: string; avgThrust: number } {
  // Extract impulse class and average thrust from designation like "C6-3" or "1/2A3T-2"
  // Match class letters A-O, with optional fractional prefix (1/2, 1/4, 1/8)
  // Also handle (HP) prefix like "(HP) G138T"
  const cleaned = designation.replace(/^\(HP\)\s*/, "");
  const m = cleaned.match(/^(1\/[248])?([A-O])(\d+\.?\d*)/);
  if (m) {
    const prefix = m[1] ?? "";
    return { impulseClass: prefix + m[2], avgThrust: parseFloat(m[3]) };
  }
  return { impulseClass: "?", avgThrust: 5 };
}

function parseCsvRow(row: string): Motor | null {
  const cols = row.split(",").map(c => c.trim());
  if (cols.length < 7) return null;

  const [, designation, manufacturer, dimensions, impulseStr, propMassStr, delayStr] = cols;
  if (!designation || !manufacturer) return null;

  const totalImpulse = parseFloat(impulseStr) || 0;
  const propMass = parseFloat(propMassStr) || 0;
  if (totalImpulse <= 0) return null;

  // Parse delay: numeric = seconds, P/RC/NE/PS = -1
  let delay = -1;
  if (delayStr && /^\d+$/.test(delayStr)) {
    delay = parseInt(delayStr);
  }

  // Parse dimensions "18 x 70"
  const dimMatch = dimensions?.match(/(\d+)\s*x\s*(\d+)/);
  const diameter = dimMatch ? parseInt(dimMatch[1]) : 18;
  const length = dimMatch ? parseInt(dimMatch[2]) : 70;

  const { impulseClass, avgThrust } = parseDesignation(designation);
  const burnTime = avgThrust > 0 ? totalImpulse / avgThrust : 1;
  const peakThrust = avgThrust * 2.5;
  const totalMass = propMass * 2.5;

  const delayLabel = delay >= 0 ? `-${delay}` : delayStr === "RC" ? "-RC" : delayStr === "NE" ? "-NE" : "-P";

  return {
    name: `${manufacturer} ${designation}${delayLabel}`,
    manufacturer,
    designation: `${designation}${delayLabel}`,
    diameter,
    length,
    totalImpulse,
    avgThrust,
    peakThrust,
    burnTime,
    propMass,
    totalMass,
    delay,
    impulseClass,
    buyUrl: buyUrl(designation),
  };
}

let _csvLoaded = false;
let _csvListeners: Array<() => void> = [];
let _motorVersion = 0;
export function getMotorVersion(): number {
  return _motorVersion;
}

export function onMotorsLoaded(cb: () => void) {
  if (_csvLoaded) {
    cb();
    return;
  }
  _csvListeners.push(cb);
}

export function isCsvLoaded(): boolean {
  return _csvLoaded;
}

/** Load motors from the embedded CSV — call this once at app startup */
export async function loadMotorsFromCsv(): Promise<void> {
  if (_csvLoaded) return;
  try {
    const text = motorsCsvRaw;
    if (!text) {
      console.warn("No motors CSV data, using built-in motors");
      return;
    }
    const lines = text
      .split("\n")
      .map(l => l.trim())
      .filter(l => l.length > 0);

    // Skip header row — each row is already one motor with its specific delay
    const dataLines = lines.slice(1);
    const motors: Motor[] = [];
    for (const line of dataLines) {
      const motor = parseCsvRow(line);
      if (motor) motors.push(motor);
    }

    if (motors.length > 0) {
      // Mutate in place so existing references (imports) see the new data
      MOTOR_CATALOG.length = 0;
      MOTOR_CATALOG.push(...motors);
      _motorVersion++;
      console.log(`Loaded ${motors.length} motors from CSV`);
    }
  } catch (e) {
    console.warn("Failed to load motors.csv, using built-in motors:", e);
  } finally {
    _csvLoaded = true;
    for (const cb of _csvListeners) cb();
    _csvListeners = [];
  }
}

/** Get motors grouped by impulse class */
export function getMotorsByClass(): Map<string, Motor[]> {
  const map = new Map<string, Motor[]>();
  for (const cls of IMPULSE_CLASS_ORDER) {
    map.set(cls, []);
  }
  for (const m of MOTOR_CATALOG) {
    const arr = map.get(m.impulseClass);
    if (arr) arr.push(m);
    else map.set(m.impulseClass, [m]);
  }
  // Remove empty classes
  for (const [cls, arr] of map) {
    if (arr.length === 0) map.delete(cls);
  }
  return map;
}

// ─── Legacy adapter: Build the old SIMULATION_MOTORS record from the new catalog
// This keeps the simulation engine working unchanged.

export interface SimMotor {
  /** Total impulse in Newton-seconds */
  totalImpulse: number;
  /** Average thrust in Newtons */
  avgThrust: number;
  /** Peak thrust in Newtons */
  peakThrust: number;
  /** Burn time in seconds */
  burnTime: number;
  /** Propellant mass in grams */
  propMass: number;
  /** Ejection delay in seconds */
  delay: number;
  /** Total motor weight (casing + propellant) in grams */
  weight: number;
}

/** Convert a Motor to a SimMotor for the simulation engine */
export function toSimMotor(m: Motor): SimMotor {
  return {
    totalImpulse: m.totalImpulse,
    avgThrust: m.avgThrust,
    peakThrust: m.peakThrust,
    burnTime: m.burnTime,
    propMass: m.propMass,
    delay: m.delay,
    weight: m.totalMass,
  };
}

/** Legacy keyed record for backwards compatibility */
export const SIMULATION_MOTORS: Record<string, SimMotor> = Object.fromEntries(
  MOTOR_CATALOG.map(m => [m.name, toSimMotor(m)]),
);

// ─── Simulation Physics Engine ─────────────────────────────────────────────
// RK4-integrated 3DOF flight simulation with extended Barrowman drag model.
// Modeled after OpenRocket's approach to amateur rocket flight prediction.

const G = 9.81; // m/s²
const RHO_0 = 1.225; // kg/m³ air density at sea level
const RHO = RHO_0; // alias for ground-level calculations
const SCALE_HEIGHT = 8500; // meters — atmospheric scale height
const MU = 1.81e-5; // Pa·s dynamic viscosity of air
const SPEED_OF_SOUND = 343; // m/s at sea level
const DT = 0.01; // RK4 step in seconds

/** Air density at altitude h (meters) using exponential atmosphere model */
function airDensity(h: number): number {
  return RHO_0 * Math.exp(-Math.max(0, h) / SCALE_HEIGHT);
}

export interface SimDataPoint {
  time: number;
  altitude: number;
  velocity: number;
  horizontalDistance: number;
}

export interface SimEvent {
  type: "burnout" | "apogee" | "ejection" | "landing";
  time: number;
  altitude: number;
  label: string;
}

export interface SimResult {
  dataPoints: SimDataPoint[];
  events: SimEvent[];
  apogee: number;
  maxVelocity: number;
  timeToApogee: number;
  ejectionTime: number;
  totalFlightTime: number;
  windDrift: number;
}

export interface SimParams {
  /** Rocket dry mass in grams (total of all parts, no motor) */
  rocketMassG: number;
  /** Max body diameter in mm */
  rocketDiameterMm: number;
  /** Selected motor */
  motor: SimMotor;
  /** Wind speed in m/s */
  windSpeed: number;
  /** Launch angle from vertical in degrees */
  launchAngle: number;
  /** Launch rail length in mm */
  railLengthMm: number;
  /** Parachute diameter in mm */
  parachuteDiameterMm: number;
  /** Total rocket length in mm (for skin friction calculation) */
  rocketLengthMm?: number;
  /** Nose cone shape for pressure drag estimation */
  noseShape?: string;
  /** Number of fins */
  finCount?: number;
  /** Fin root chord in mm */
  finRootChordMm?: number;
  /** Fin tip chord in mm */
  finTipChordMm?: number;
  /** Fin span in mm */
  finSpanMm?: number;
  /** Fin thickness in mm (default 2mm) */
  finThicknessMm?: number;
  /** Override Barrowman Cd with a fixed value (if undefined, use Barrowman calculation) */
  cdOverride?: number;
}

// ─── Extended Barrowman Drag Coefficient Estimation ─────────────────────────

interface BarrowmanGeometry {
  /** Rocket body diameter in meters */
  diameterM: number;
  /** Reference (frontal) area in m² */
  referenceAreaM2: number;
  /** Total rocket length in meters */
  lengthM: number;
  /** Wetted surface area of the body in m² (cylinder approximation) */
  wetAreaM2: number;
  /** Nose cone pressure drag coefficient */
  cdPressure: number;
  /** Number of fins */
  finCount: number;
  /** Fin root chord in meters */
  finRootChordM: number;
  /** Fin tip chord in meters */
  finTipChordM: number;
  /** Fin span in meters */
  finSpanM: number;
  /** Fin thickness in meters */
  finThicknessM: number;
  /** Total fin wetted area in m² */
  finWetAreaM2: number;
}

function buildBarrowmanGeometry(params: SimParams): BarrowmanGeometry {
  const diameterM = params.rocketDiameterMm / 1000;
  const radiusM = diameterM / 2;
  const referenceAreaM2 = Math.PI * radiusM * radiusM;

  // Total length: use provided or estimate from diameter
  const lengthM = (params.rocketLengthMm ?? params.rocketDiameterMm * 15) / 1000;

  // Wetted body area ≈ π * d * L (cylinder surface)
  const wetAreaM2 = Math.PI * diameterM * lengthM;

  // Nose cone pressure drag based on shape
  let cdPressure: number;
  switch (params.noseShape) {
    case "Ogive":
    case "Parabolic":
      cdPressure = 0.15;
      break;
    case "Conical":
      cdPressure = 0.5;
      break;
    case "Elliptical":
    case "Power Series":
      cdPressure = 0.12;
      break;
    case "Von Karman":
    case "Haack Series":
      cdPressure = 0.1;
      break;
    case "Bi-Conic":
      cdPressure = 0.4;
      break;
    default:
      // Default: moderate ogive-like
      cdPressure = 0.15;
      break;
  }

  // Fin geometry (defaults for a typical 3-fin configuration)
  const finCount = params.finCount ?? 3;
  const finRootChordM = (params.finRootChordMm ?? params.rocketDiameterMm * 1.5) / 1000;
  const finTipChordM = (params.finTipChordMm ?? finRootChordM * 1000 * 0.4) / 1000;
  const finSpanM = (params.finSpanMm ?? params.rocketDiameterMm * 1.2) / 1000;
  const finThicknessM = (params.finThicknessMm ?? 2) / 1000;

  // Fin wetted area: 2 sides * nFins * average chord * span
  const finWetAreaM2 = 2 * finCount * ((finRootChordM + finTipChordM) / 2) * finSpanM;

  return {
    diameterM,
    referenceAreaM2,
    lengthM,
    wetAreaM2,
    cdPressure,
    finCount,
    finRootChordM,
    finTipChordM,
    finSpanM,
    finThicknessM,
    finWetAreaM2,
  };
}

/**
 * Compute the total drag coefficient using the extended Barrowman method.
 * Cd = Cd_friction + Cd_base + Cd_pressure + Cd_fin
 *
 * @param speed  Current airspeed in m/s
 * @param geom   Pre-computed rocket geometry
 * @param motorBurning  Whether the motor is still firing (affects base drag)
 */
function computeBarrowmanCd(speed: number, geom: BarrowmanGeometry, motorBurning: boolean): number {
  // Avoid division by zero at very low speeds — use a minimum speed for Re calculation
  const vEff = Math.max(speed, 0.1);

  // ── Skin friction drag ──────────────────────────────────────────────
  // Reynolds number: Re = ρ * v * L / μ
  const Re = (RHO * vEff * geom.lengthM) / MU;
  // Turbulent flat plate skin friction: Cf = 0.074 / Re^0.2
  const Cf = 0.074 / Math.pow(Re, 0.2);
  // Cd_friction = Cf * (wetted_area / reference_area)
  const cdFriction = Cf * (geom.wetAreaM2 / geom.referenceAreaM2);

  // ── Base drag ───────────────────────────────────────────────────────
  let cdBase: number;
  if (motorBurning) {
    // During motor burn, exhaust reduces base drag
    cdBase = cdFriction > 0 ? 0.029 / Math.sqrt(cdFriction) : 0.15;
    // Clamp to reasonable range
    cdBase = Math.min(cdBase, 0.3);
  } else {
    // After burnout: Cd_base = 0.12 + 0.13 * M²
    const mach = vEff / SPEED_OF_SOUND;
    cdBase = 0.12 + 0.13 * mach * mach;
  }

  // ── Nose pressure drag ──────────────────────────────────────────────
  const cdPressureVal = geom.cdPressure;

  // ── Fin drag ────────────────────────────────────────────────────────
  // Cd_fin = 2 * Cf * (fin_wet_area / reference_area) * (1 + 2*t/c)
  const avgChord = (geom.finRootChordM + geom.finTipChordM) / 2;
  const thicknessRatio = avgChord > 0 ? geom.finThicknessM / avgChord : 0;
  const cdFin = 2 * Cf * (geom.finWetAreaM2 / geom.referenceAreaM2) * (1 + 2 * thicknessRatio);

  return cdFriction + cdBase + cdPressureVal + cdFin;
}

// ─── RK4 State Vector & Integrator ──────────────────────────────────────────

/** State vector: [x, y, vx, vy] */
type State = [number, number, number, number];
/** Derivative vector: [dx/dt, dy/dt, dvx/dt, dvy/dt] */
type Derivative = [number, number, number, number];

function addStates(a: State, b: Derivative, scale: number): State {
  return [a[0] + b[0] * scale, a[1] + b[1] * scale, a[2] + b[2] * scale, a[3] + b[3] * scale];
}

function weightedSum(k1: Derivative, k2: Derivative, k3: Derivative, k4: Derivative): Derivative {
  return [
    (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]) / 6,
    (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]) / 6,
    (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]) / 6,
    (k1[3] + 2 * k2[3] + 2 * k3[3] + k4[3]) / 6,
  ];
}

// ─── Flight Phase Enum ──────────────────────────────────────────────────────

const enum FlightPhase {
  LaunchRail = 0,
  PoweredAscent = 1,
  Coast = 2,
  Descent = 3,
}

// ─── Main Simulation Function (RK4 + Barrowman) ────────────────────────────

export function runSimulation(params: SimParams): SimResult {
  const { rocketMassG, motor, windSpeed, launchAngle, railLengthMm, parachuteDiameterMm } = params;

  // ── Unit conversions ────────────────────────────────────────────────
  const rocketMassKg = rocketMassG / 1000;
  const motorWeightKg = motor.weight / 1000;
  const propMassKg = motor.propMass / 1000;
  const railLengthM = railLengthMm / 1000;
  const parachuteRadiusM = parachuteDiameterMm / 1000 / 2;
  const parachuteAreaM2 = Math.PI * parachuteRadiusM * parachuteRadiusM;
  const CD_PARACHUTE = 1.5;

  // Pre-compute Barrowman geometry
  const geom = buildBarrowmanGeometry(params);

  // Mass model
  const initialMass = rocketMassKg + motorWeightKg;
  const burnoutMass = initialMass - propMassKg;
  const burnTime = motor.burnTime;
  const ejectionTime = burnTime + (motor.delay >= 0 ? motor.delay : 0);

  function getMass(t: number): number {
    if (t < burnTime) {
      return initialMass - propMassKg * (t / burnTime);
    }
    return burnoutMass;
  }

  function getThrust(t: number): number {
    return t < burnTime ? motor.avgThrust : 0;
  }

  // Launch rail angle (from vertical, in radians)
  const railAngleRad = (launchAngle * Math.PI) / 180;

  // ── State bookkeeping ───────────────────────────────────────────────
  const dataPoints: SimDataPoint[] = [];
  const events: SimEvent[] = [];
  let maxVelocity = 0;
  let apogeeAlt = 0;
  let apogeeTime = 0;
  let apogeeReached = false;
  let ejectionFired = false;
  let burnoutFired = false;
  let phase: FlightPhase = FlightPhase.LaunchRail;

  // Initial state: [x, y, vx, vy] = [0, 0, 0, 0]
  let state: State = [0, 0, 0, 0];
  let t = 0;

  const SUBSAMPLE = 5;
  let stepCount = 0;

  // ── Derivatives function (the heart of the physics) ─────────────────
  function derivatives(time: number, s: State): Derivative {
    const [, sy, svx, svy] = s;
    const mass = getMass(time);
    const thrust = getThrust(time);
    const isMotorBurning = time < burnTime;

    // Air density at current altitude (exponential atmosphere)
    const rho = airDensity(sy);

    // Velocity relative to air (wind is horizontal)
    const vxRel = svx - windSpeed;
    const vyRel = svy;
    const airspeed = Math.sqrt(vxRel * vxRel + vyRel * vyRel);

    // ── Force accumulation ──────────────────────────────────────────
    let fx = 0;
    let fy = 0;

    // Gravity (always downward)
    fy -= mass * G;

    if (phase === FlightPhase.Descent) {
      // ── Parachute descent: high-drag model ──────────────────────
      if (airspeed > 0.001) {
        const dragMag = 0.5 * rho * CD_PARACHUTE * parachuteAreaM2 * airspeed * airspeed;
        fx -= (vxRel / airspeed) * dragMag;
        fy -= (vyRel / airspeed) * dragMag;
      }
    } else {
      // ── Ascent / coast: Barrowman drag (or user override) ──────
      const cd = params.cdOverride != null ? params.cdOverride : computeBarrowmanCd(airspeed, geom, isMotorBurning);
      if (airspeed > 0.001) {
        const dragMag = 0.5 * rho * cd * geom.referenceAreaM2 * airspeed * airspeed;
        // Drag opposes velocity relative to air
        fx -= (vxRel / airspeed) * dragMag;
        fy -= (vyRel / airspeed) * dragMag;
      }

      // ── Thrust ──────────────────────────────────────────────────
      if (thrust > 0) {
        if (phase === FlightPhase.LaunchRail) {
          // On the rail: thrust along rail direction (angle from vertical)
          fx += thrust * Math.sin(railAngleRad);
          fy += thrust * Math.cos(railAngleRad);
        } else {
          // After rail departure: thrust along body axis.
          // A stable rocket weathercocks — its body axis aligns with
          // the velocity RELATIVE TO AIR (not ground velocity).
          // v_rel = (vx - wind, vy). Thrust acts along v_rel direction.
          // This is the standard 3DOF "zero angle of attack" assumption:
          // the rocket always points where it's moving through the air.
          //
          // Effect of wind: v_rel tilts from vertical, so thrust tilts too.
          // Vertical thrust component < total thrust → lower altitude.
          // Also: airspeed > ground speed → drag ∝ v² increases.
          if (airspeed > 0.5) {
            fx += (vxRel / airspeed) * thrust;
            fy += (vyRel / airspeed) * thrust;
          } else {
            fx += thrust * Math.sin(railAngleRad);
            fy += thrust * Math.cos(railAngleRad);
          }
        }
      }
    }

    // ── Launch rail constraint ──────────────────────────────────────
    if (phase === FlightPhase.LaunchRail) {
      // Project forces along rail direction only
      const railDirX = Math.sin(railAngleRad);
      const railDirY = Math.cos(railAngleRad);
      const fAlongRail = fx * railDirX + fy * railDirY;
      // Only allow positive (upward along rail) net force
      const fRail = Math.max(fAlongRail, 0);
      fx = fRail * railDirX;
      fy = fRail * railDirY;
    }

    const ax = fx / mass;
    const ay = fy / mass;

    return [svx, svy, ax, ay];
  }

  // ── Main simulation loop ────────────────────────────────────────────
  const MAX_SIM_TIME = 300;

  while (t < MAX_SIM_TIME) {
    const [x, y, vx, vy] = state;
    const speed = Math.sqrt(vx * vx + vy * vy);

    // Record max velocity
    if (speed > maxVelocity) {
      maxVelocity = speed;
    }

    // ── Phase transitions ───────────────────────────────────────────
    // Launch rail → Powered ascent
    if (phase === FlightPhase.LaunchRail && y >= railLengthM) {
      phase = FlightPhase.PoweredAscent;
    }

    // Powered ascent → Coast (burnout)
    if ((phase === FlightPhase.LaunchRail || phase === FlightPhase.PoweredAscent) && t >= burnTime && !burnoutFired) {
      burnoutFired = true;
      if (phase === FlightPhase.LaunchRail) {
        phase = FlightPhase.Coast;
      } else {
        phase = FlightPhase.Coast;
      }
      events.push({
        type: "burnout",
        time: Math.round(t * 100) / 100,
        altitude: Math.round(y * 10) / 10,
        label: "Motor burnout",
      });
    }

    // Detect apogee (vertical velocity crosses zero downward)
    if (!apogeeReached && vy <= 0 && y > 0 && t > 0.05) {
      apogeeReached = true;
      apogeeAlt = y;
      apogeeTime = t;
      events.push({
        type: "apogee",
        time: Math.round(t * 100) / 100,
        altitude: Math.round(y * 10) / 10,
        label: `Apogee: ${Math.round(y)}m`,
      });
    }

    // Ejection charge fires — switch to descent phase
    if (!ejectionFired && t >= ejectionTime && motor.delay >= 0) {
      ejectionFired = true;
      events.push({
        type: "ejection",
        time: Math.round(t * 100) / 100,
        altitude: Math.round(y * 10) / 10,
        label: "Ejection charge",
      });
      phase = FlightPhase.Descent;

      // If rocket is descending (vy <= 0) and near terminal conditions,
      // switch to fast linear descent model for efficiency and clean graph
      if (vy <= 0) {
        const descentMass = getMass(t);
        const rhoAtAlt = airDensity(y);
        const terminalVelocity =
          parachuteAreaM2 > 0
            ? Math.sqrt((2 * descentMass * G) / (rhoAtAlt * CD_PARACHUTE * parachuteAreaM2))
            : Math.sqrt((2 * descentMass * G) / (rhoAtAlt * 0.75 * geom.referenceAreaM2));

        const descentTime = y / terminalVelocity;
        const descentSteps = Math.max(20, Math.ceil(descentTime / 0.5));
        const dtDescent = descentTime / descentSteps;
        const driftPerSec = windSpeed;

        for (let i = 1; i <= descentSteps; i++) {
          const tStep = t + i * dtDescent;
          const altStep = Math.max(0, y - terminalVelocity * i * dtDescent);
          const xStep = x + driftPerSec * i * dtDescent;
          dataPoints.push({
            time: Math.round(tStep * 1000) / 1000,
            altitude: Math.round(altStep * 100) / 100,
            velocity: Math.round(terminalVelocity * 100) / 100,
            horizontalDistance: Math.round(xStep * 10) / 10,
          });
        }

        const totalTime = t + descentTime;
        const totalDrift = x + driftPerSec * descentTime;
        events.push({ type: "landing", time: Math.round(totalTime * 100) / 100, altitude: 0, label: "Landing" });
        dataPoints.push({
          time: Math.round(totalTime * 1000) / 1000,
          altitude: 0,
          velocity: Math.round(terminalVelocity * 100) / 100,
          horizontalDistance: Math.round(totalDrift * 10) / 10,
        });

        return {
          dataPoints,
          events,
          apogee: Math.round(apogeeAlt * 10) / 10,
          maxVelocity: Math.round(maxVelocity * 10) / 10,
          timeToApogee: Math.round(apogeeTime * 100) / 100,
          ejectionTime: Math.round(t * 100) / 100,
          totalFlightTime: Math.round(totalTime * 100) / 100,
          windDrift: Math.round(totalDrift * 10) / 10,
        };
      }
      // If rocket is still going UP at ejection (early ejection),
      // continue RK4 with parachute drag — the high drag will quickly
      // kill upward velocity, then ground impact check handles landing
    }

    // Ground impact check (after initial launch)
    if (y <= 0 && t > 0.1) {
      state = [x, 0, vx, 0];
      if (!ejectionFired) {
        events.push({
          type: "landing",
          time: Math.round(t * 100) / 100,
          altitude: 0,
          label: "Impact (no chute)",
        });
      } else {
        events.push({
          type: "landing",
          time: Math.round(t * 100) / 100,
          altitude: 0,
          label: "Landing",
        });
      }
      // Record final data point
      dataPoints.push({
        time: Math.round(t * 1000) / 1000,
        altitude: 0,
        velocity: Math.round(speed * 100) / 100,
        horizontalDistance: Math.round(x * 10) / 10,
      });
      break;
    }

    // ── Record data point ───────────────────────────────────────────
    if (stepCount % SUBSAMPLE === 0) {
      dataPoints.push({
        time: Math.round(t * 1000) / 1000,
        altitude: Math.max(0, Math.round(y * 100) / 100),
        velocity: Math.round(speed * 100) / 100,
        horizontalDistance: Math.round(x * 10) / 10,
      });
    }

    // ── RK4 integration step ────────────────────────────────────────
    const k1 = derivatives(t, state);
    const k2 = derivatives(t + DT / 2, addStates(state, k1, DT / 2));
    const k3 = derivatives(t + DT / 2, addStates(state, k2, DT / 2));
    const k4 = derivatives(t + DT, addStates(state, k3, DT));
    const avg = weightedSum(k1, k2, k3, k4);

    state = addStates(state, avg, DT);

    // Clamp altitude to non-negative
    if (state[1] < 0 && t > 0.1) {
      state[1] = 0;
    }

    t += DT;
    stepCount++;
  }

  const totalFlightTime = Math.round(t * 100) / 100;

  // Wind drift: final horizontal displacement
  const finalX = state[0];
  const windDrift = Math.abs(finalX);

  return {
    dataPoints,
    events,
    apogee: Math.round(apogeeAlt * 10) / 10,
    maxVelocity: Math.round(maxVelocity * 10) / 10,
    timeToApogee: Math.round(apogeeTime * 100) / 100,
    ejectionTime: Math.round(ejectionTime * 100) / 100,
    totalFlightTime,
    windDrift: Math.round(windDrift * 10) / 10,
  };
}

// ─── Simplified Barrowman Cd for motor recommendation engine ────────────────
// Exported so motor-database.ts can use improved drag estimation without
// needing the full SimParams interface.

export interface SimplifiedDragParams {
  diameterMm: number;
  lengthMm: number;
  noseShape?: string | null;
  finCount?: number;
  finRootChordMm?: number;
  finTipChordMm?: number;
  finSpanMm?: number;
}

/**
 * Estimate Cd at a given speed using the Barrowman method with simplified geometry.
 * Used by the motor recommendation engine for quick altitude estimates.
 */
/** Compute a reference Cd at a given speed for display purposes */
export function computeReferenceCd(params: SimParams, speedMs: number = 50): number {
  const geom = buildBarrowmanGeometry(params);
  return computeBarrowmanCd(speedMs, geom, false);
}

export function estimateBarrowmanCd(speed: number, geomParams: SimplifiedDragParams, motorBurning: boolean): number {
  const simParams: SimParams = {
    rocketMassG: 0, // unused for Cd calc
    rocketDiameterMm: geomParams.diameterMm,
    motor: { totalImpulse: 0, avgThrust: 0, peakThrust: 0, burnTime: 0, propMass: 0, delay: 0, weight: 0 },
    windSpeed: 0,
    launchAngle: 0,
    railLengthMm: 1000,
    parachuteDiameterMm: 300,
    rocketLengthMm: geomParams.lengthMm,
    noseShape: geomParams.noseShape ?? undefined,
    finCount: geomParams.finCount,
    finRootChordMm: geomParams.finRootChordMm,
    finTipChordMm: geomParams.finTipChordMm,
    finSpanMm: geomParams.finSpanMm,
  };
  const geom = buildBarrowmanGeometry(simParams);
  return computeBarrowmanCd(speed, geom, motorBurning);
}
