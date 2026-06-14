// ─── Motor Database & Physics Engine ─────────────────────────────────────────

import { MOTOR_CATALOG, type Motor, type SimplifiedDragParams, runSimulation, type SimMotor } from "./motors";

/**
 * Represents a model rocket motor with full specifications.
 */
export interface RocketMotor {
  id: string;
  name: string;
  manufacturer: string;
  designation: string;
  motorClass: string;
  diameterMm: number;
  casingLengthMm: number;
  totalImpulseNs: number;
  averageThrustN: number;
  peakThrustN: number;
  thrustDurationS: number;
  delayTimeS: number;
  propellantWeightG: number;
  motorWeightG: number;
  url: string;
}

function motorFromCatalog(m: Motor, idx: number): RocketMotor {
  return {
    id: `cat-${idx}-${m.designation}`,
    name: m.name,
    manufacturer: m.manufacturer,
    designation: m.designation,
    motorClass: m.impulseClass,
    diameterMm: m.diameter,
    casingLengthMm: m.length,
    totalImpulseNs: m.totalImpulse,
    averageThrustN: m.avgThrust,
    peakThrustN: m.peakThrust,
    thrustDurationS: m.burnTime,
    delayTimeS: m.delay,
    propellantWeightG: m.propMass,
    motorWeightG: m.totalMass,
    url: m.buyUrl,
  };
}

// Helper for legacy motor URLs
function motorUrl(designation: string): string {
  return `https://www.apogeerockets.com/search?q=${encodeURIComponent(designation)}`;
}

/**
 * Motor database built from the full MOTOR_CATALOG (motors.ts).
 * Re-computes each access so it picks up CSV-loaded motors.
 */
export function getMotorDatabase(): RocketMotor[] {
  return MOTOR_CATALOG.map((m, i) => motorFromCatalog(m, i));
}

// Legacy hardcoded entries kept for reference (unused):
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const _LEGACY_MOTORS: RocketMotor[] = [
  // ── Estes A-class ─────────────────────────────────────────────────────────
  {
    id: "estes-a8-3",
    name: "Estes A8-3",
    manufacturer: "Estes",
    designation: "A8-3",
    motorClass: "A",
    diameterMm: 18,
    casingLengthMm: 70,
    totalImpulseNs: 2.5,
    averageThrustN: 4.26,
    peakThrustN: 8.0,
    thrustDurationS: 0.59,
    delayTimeS: 3,
    propellantWeightG: 3.12,
    motorWeightG: 16.2,
    url: motorUrl("A8-3"),
  },
  {
    id: "estes-a8-5",
    name: "Estes A8-5",
    manufacturer: "Estes",
    designation: "A8-5",
    motorClass: "A",
    diameterMm: 18,
    casingLengthMm: 70,
    totalImpulseNs: 2.5,
    averageThrustN: 4.26,
    peakThrustN: 8.0,
    thrustDurationS: 0.59,
    delayTimeS: 5,
    propellantWeightG: 3.12,
    motorWeightG: 16.2,
    url: motorUrl("A8-5"),
  },
  // ── Estes B-class ─────────────────────────────────────────────────────────
  {
    id: "estes-b4-2",
    name: "Estes B4-2",
    manufacturer: "Estes",
    designation: "B4-2",
    motorClass: "B",
    diameterMm: 18,
    casingLengthMm: 70,
    totalImpulseNs: 5.0,
    averageThrustN: 4.34,
    peakThrustN: 13.2,
    thrustDurationS: 1.15,
    delayTimeS: 2,
    propellantWeightG: 5.6,
    motorWeightG: 19.8,
    url: motorUrl("B4-2"),
  },
  {
    id: "estes-b4-4",
    name: "Estes B4-4",
    manufacturer: "Estes",
    designation: "B4-4",
    motorClass: "B",
    diameterMm: 18,
    casingLengthMm: 70,
    totalImpulseNs: 5.0,
    averageThrustN: 4.34,
    peakThrustN: 13.2,
    thrustDurationS: 1.15,
    delayTimeS: 4,
    propellantWeightG: 5.6,
    motorWeightG: 19.8,
    url: motorUrl("B4-4"),
  },
  {
    id: "estes-b6-4",
    name: "Estes B6-4",
    manufacturer: "Estes",
    designation: "B6-4",
    motorClass: "B",
    diameterMm: 18,
    casingLengthMm: 70,
    totalImpulseNs: 5.0,
    averageThrustN: 5.27,
    peakThrustN: 12.13,
    thrustDurationS: 0.95,
    delayTimeS: 4,
    propellantWeightG: 5.6,
    motorWeightG: 19.8,
    url: motorUrl("B6-4"),
  },
  {
    id: "estes-b6-6",
    name: "Estes B6-6",
    manufacturer: "Estes",
    designation: "B6-6",
    motorClass: "B",
    diameterMm: 18,
    casingLengthMm: 70,
    totalImpulseNs: 5.0,
    averageThrustN: 5.27,
    peakThrustN: 12.13,
    thrustDurationS: 0.95,
    delayTimeS: 6,
    propellantWeightG: 5.6,
    motorWeightG: 19.8,
    url: motorUrl("B6-6"),
  },
  // ── Estes C-class ─────────────────────────────────────────────────────────
  {
    id: "estes-c6-3",
    name: "Estes C6-3",
    manufacturer: "Estes",
    designation: "C6-3",
    motorClass: "C",
    diameterMm: 18,
    casingLengthMm: 70,
    totalImpulseNs: 10.0,
    averageThrustN: 6.0,
    peakThrustN: 14.09,
    thrustDurationS: 1.67,
    delayTimeS: 3,
    propellantWeightG: 10.8,
    motorWeightG: 24.0,
    url: motorUrl("C6-3"),
  },
  {
    id: "estes-c6-5",
    name: "Estes C6-5",
    manufacturer: "Estes",
    designation: "C6-5",
    motorClass: "C",
    diameterMm: 18,
    casingLengthMm: 70,
    totalImpulseNs: 10.0,
    averageThrustN: 6.0,
    peakThrustN: 14.09,
    thrustDurationS: 1.67,
    delayTimeS: 5,
    propellantWeightG: 10.8,
    motorWeightG: 24.0,
    url: motorUrl("C6-5"),
  },
  {
    id: "estes-c6-7",
    name: "Estes C6-7",
    manufacturer: "Estes",
    designation: "C6-7",
    motorClass: "C",
    diameterMm: 18,
    casingLengthMm: 70,
    totalImpulseNs: 10.0,
    averageThrustN: 6.0,
    peakThrustN: 14.09,
    thrustDurationS: 1.67,
    delayTimeS: 7,
    propellantWeightG: 10.8,
    motorWeightG: 24.0,
    url: motorUrl("C6-7"),
  },
  {
    id: "estes-c11-3",
    name: "Estes C11-3",
    manufacturer: "Estes",
    designation: "C11-3",
    motorClass: "C",
    diameterMm: 24,
    casingLengthMm: 70,
    totalImpulseNs: 10.0,
    averageThrustN: 11.0,
    peakThrustN: 21.6,
    thrustDurationS: 0.91,
    delayTimeS: 3,
    propellantWeightG: 12.5,
    motorWeightG: 28.0,
    url: motorUrl("C11-3"),
  },
  {
    id: "estes-c11-5",
    name: "Estes C11-5",
    manufacturer: "Estes",
    designation: "C11-5",
    motorClass: "C",
    diameterMm: 24,
    casingLengthMm: 70,
    totalImpulseNs: 10.0,
    averageThrustN: 11.0,
    peakThrustN: 21.6,
    thrustDurationS: 0.91,
    delayTimeS: 5,
    propellantWeightG: 12.5,
    motorWeightG: 28.0,
    url: motorUrl("C11-5"),
  },
  // ── Estes D-class ─────────────────────────────────────────────────────────
  {
    id: "estes-d12-3",
    name: "Estes D12-3",
    manufacturer: "Estes",
    designation: "D12-3",
    motorClass: "D",
    diameterMm: 24,
    casingLengthMm: 70,
    totalImpulseNs: 20.0,
    averageThrustN: 12.17,
    peakThrustN: 29.7,
    thrustDurationS: 1.64,
    delayTimeS: 3,
    propellantWeightG: 21.1,
    motorWeightG: 44.0,
    url: motorUrl("D12-3"),
  },
  {
    id: "estes-d12-5",
    name: "Estes D12-5",
    manufacturer: "Estes",
    designation: "D12-5",
    motorClass: "D",
    diameterMm: 24,
    casingLengthMm: 70,
    totalImpulseNs: 20.0,
    averageThrustN: 12.17,
    peakThrustN: 29.7,
    thrustDurationS: 1.64,
    delayTimeS: 5,
    propellantWeightG: 21.1,
    motorWeightG: 44.0,
    url: motorUrl("D12-5"),
  },
  {
    id: "estes-d12-7",
    name: "Estes D12-7",
    manufacturer: "Estes",
    designation: "D12-7",
    motorClass: "D",
    diameterMm: 24,
    casingLengthMm: 70,
    totalImpulseNs: 20.0,
    averageThrustN: 12.17,
    peakThrustN: 29.7,
    thrustDurationS: 1.64,
    delayTimeS: 7,
    propellantWeightG: 21.1,
    motorWeightG: 44.0,
    url: motorUrl("D12-7"),
  },
  // ── Estes E-class ─────────────────────────────────────────────────────────
  {
    id: "estes-e12-4",
    name: "Estes E12-4",
    manufacturer: "Estes",
    designation: "E12-4",
    motorClass: "E",
    diameterMm: 24,
    casingLengthMm: 95,
    totalImpulseNs: 28.45,
    averageThrustN: 12.0,
    peakThrustN: 22.0,
    thrustDurationS: 2.37,
    delayTimeS: 4,
    propellantWeightG: 28.0,
    motorWeightG: 57.0,
    url: motorUrl("E12-4"),
  },
  {
    id: "estes-e12-6",
    name: "Estes E12-6",
    manufacturer: "Estes",
    designation: "E12-6",
    motorClass: "E",
    diameterMm: 24,
    casingLengthMm: 95,
    totalImpulseNs: 28.45,
    averageThrustN: 12.0,
    peakThrustN: 22.0,
    thrustDurationS: 2.37,
    delayTimeS: 6,
    propellantWeightG: 28.0,
    motorWeightG: 57.0,
    url: motorUrl("E12-6"),
  },
  {
    id: "estes-e12-8",
    name: "Estes E12-8",
    manufacturer: "Estes",
    designation: "E12-8",
    motorClass: "E",
    diameterMm: 24,
    casingLengthMm: 95,
    totalImpulseNs: 28.45,
    averageThrustN: 12.0,
    peakThrustN: 22.0,
    thrustDurationS: 2.37,
    delayTimeS: 8,
    propellantWeightG: 28.0,
    motorWeightG: 57.0,
    url: motorUrl("E12-8"),
  },
  // ── Aerotech D-class ──────────────────────────────────────────────────────
  {
    id: "aerotech-d15-4",
    name: "Aerotech D15-4",
    manufacturer: "Aerotech",
    designation: "D15-4",
    motorClass: "D",
    diameterMm: 24,
    casingLengthMm: 70,
    totalImpulseNs: 16.85,
    averageThrustN: 15.4,
    peakThrustN: 22.0,
    thrustDurationS: 1.09,
    delayTimeS: 4,
    propellantWeightG: 13.1,
    motorWeightG: 31.0,
    url: motorUrl("Aerotech D15-4"),
  },
  {
    id: "aerotech-d15-8",
    name: "Aerotech D15-8",
    manufacturer: "Aerotech",
    designation: "D15-8",
    motorClass: "D",
    diameterMm: 24,
    casingLengthMm: 70,
    totalImpulseNs: 16.85,
    averageThrustN: 15.4,
    peakThrustN: 22.0,
    thrustDurationS: 1.09,
    delayTimeS: 8,
    propellantWeightG: 13.1,
    motorWeightG: 31.0,
    url: motorUrl("Aerotech D15-8"),
  },
  // ── Aerotech E-class ──────────────────────────────────────────────────────
  {
    id: "aerotech-e15-7",
    name: "Aerotech E15-7",
    manufacturer: "Aerotech",
    designation: "E15-7",
    motorClass: "E",
    diameterMm: 24,
    casingLengthMm: 95,
    totalImpulseNs: 28.5,
    averageThrustN: 15.0,
    peakThrustN: 24.0,
    thrustDurationS: 1.9,
    delayTimeS: 7,
    propellantWeightG: 18.0,
    motorWeightG: 41.0,
    url: motorUrl("Aerotech E15-7"),
  },
  {
    id: "aerotech-e30-4",
    name: "Aerotech E30-4",
    manufacturer: "Aerotech",
    designation: "E30-4",
    motorClass: "E",
    diameterMm: 24,
    casingLengthMm: 95,
    totalImpulseNs: 29.0,
    averageThrustN: 30.0,
    peakThrustN: 41.5,
    thrustDurationS: 0.97,
    delayTimeS: 4,
    propellantWeightG: 17.8,
    motorWeightG: 39.7,
    url: motorUrl("Aerotech E30-4"),
  },
  {
    id: "aerotech-e30-7",
    name: "Aerotech E30-7",
    manufacturer: "Aerotech",
    designation: "E30-7",
    motorClass: "E",
    diameterMm: 24,
    casingLengthMm: 95,
    totalImpulseNs: 29.0,
    averageThrustN: 30.0,
    peakThrustN: 41.5,
    thrustDurationS: 0.97,
    delayTimeS: 7,
    propellantWeightG: 17.8,
    motorWeightG: 39.7,
    url: motorUrl("Aerotech E30-7"),
  },
  // ── Aerotech F-class ──────────────────────────────────────────────────────
  {
    id: "aerotech-f15-6",
    name: "Aerotech F15-6",
    manufacturer: "Aerotech",
    designation: "F15-6",
    motorClass: "F",
    diameterMm: 29,
    casingLengthMm: 114,
    totalImpulseNs: 49.6,
    averageThrustN: 15.0,
    peakThrustN: 23.0,
    thrustDurationS: 3.31,
    delayTimeS: 6,
    propellantWeightG: 31.0,
    motorWeightG: 65.0,
    url: motorUrl("Aerotech F15-6"),
  },
  {
    id: "aerotech-f15-8",
    name: "Aerotech F15-8",
    manufacturer: "Aerotech",
    designation: "F15-8",
    motorClass: "F",
    diameterMm: 29,
    casingLengthMm: 114,
    totalImpulseNs: 49.6,
    averageThrustN: 15.0,
    peakThrustN: 23.0,
    thrustDurationS: 3.31,
    delayTimeS: 8,
    propellantWeightG: 31.0,
    motorWeightG: 65.0,
    url: motorUrl("Aerotech F15-8"),
  },
  {
    id: "aerotech-f50-6",
    name: "Aerotech F50-6",
    manufacturer: "Aerotech",
    designation: "F50-6",
    motorClass: "F",
    diameterMm: 29,
    casingLengthMm: 114,
    totalImpulseNs: 55.2,
    averageThrustN: 50.0,
    peakThrustN: 68.0,
    thrustDurationS: 1.1,
    delayTimeS: 6,
    propellantWeightG: 28.0,
    motorWeightG: 60.0,
    url: motorUrl("Aerotech F50-6"),
  },
  {
    id: "aerotech-f50-9",
    name: "Aerotech F50-9",
    manufacturer: "Aerotech",
    designation: "F50-9",
    motorClass: "F",
    diameterMm: 29,
    casingLengthMm: 114,
    totalImpulseNs: 55.2,
    averageThrustN: 50.0,
    peakThrustN: 68.0,
    thrustDurationS: 1.1,
    delayTimeS: 9,
    propellantWeightG: 28.0,
    motorWeightG: 60.0,
    url: motorUrl("Aerotech F50-9"),
  },
  // ── Cesaroni F-class ──────────────────────────────────────────────────────
  {
    id: "cesaroni-f36-5",
    name: "Cesaroni F36-5",
    manufacturer: "Cesaroni",
    designation: "F36-5",
    motorClass: "F",
    diameterMm: 29,
    casingLengthMm: 122,
    totalImpulseNs: 56.0,
    averageThrustN: 36.0,
    peakThrustN: 53.0,
    thrustDurationS: 1.56,
    delayTimeS: 5,
    propellantWeightG: 29.0,
    motorWeightG: 72.0,
    url: motorUrl("Cesaroni F36-5"),
  },
  // ── Aerotech G-class ──────────────────────────────────────────────────────
  {
    id: "aerotech-g40-4",
    name: "Aerotech G40-4",
    manufacturer: "Aerotech",
    designation: "G40-4",
    motorClass: "G",
    diameterMm: 29,
    casingLengthMm: 194,
    totalImpulseNs: 108.0,
    averageThrustN: 40.0,
    peakThrustN: 58.0,
    thrustDurationS: 2.7,
    delayTimeS: 4,
    propellantWeightG: 52.0,
    motorWeightG: 105.0,
    url: motorUrl("Aerotech G40-4"),
  },
  {
    id: "aerotech-g40-7",
    name: "Aerotech G40-7",
    manufacturer: "Aerotech",
    designation: "G40-7",
    motorClass: "G",
    diameterMm: 29,
    casingLengthMm: 194,
    totalImpulseNs: 108.0,
    averageThrustN: 40.0,
    peakThrustN: 58.0,
    thrustDurationS: 2.7,
    delayTimeS: 7,
    propellantWeightG: 52.0,
    motorWeightG: 105.0,
    url: motorUrl("Aerotech G40-7"),
  },
  {
    id: "aerotech-g80-4",
    name: "Aerotech G80-4",
    manufacturer: "Aerotech",
    designation: "G80-4",
    motorClass: "G",
    diameterMm: 29,
    casingLengthMm: 194,
    totalImpulseNs: 119.9,
    averageThrustN: 80.0,
    peakThrustN: 116.0,
    thrustDurationS: 1.5,
    delayTimeS: 4,
    propellantWeightG: 56.0,
    motorWeightG: 110.0,
    url: motorUrl("Aerotech G80-4"),
  },
  {
    id: "aerotech-g80-7",
    name: "Aerotech G80-7",
    manufacturer: "Aerotech",
    designation: "G80-7",
    motorClass: "G",
    diameterMm: 29,
    casingLengthMm: 194,
    totalImpulseNs: 119.9,
    averageThrustN: 80.0,
    peakThrustN: 116.0,
    thrustDurationS: 1.5,
    delayTimeS: 7,
    propellantWeightG: 56.0,
    motorWeightG: 110.0,
    url: motorUrl("Aerotech G80-7"),
  },
  {
    id: "aerotech-g80-10",
    name: "Aerotech G80-10",
    manufacturer: "Aerotech",
    designation: "G80-10",
    motorClass: "G",
    diameterMm: 29,
    casingLengthMm: 194,
    totalImpulseNs: 119.9,
    averageThrustN: 80.0,
    peakThrustN: 116.0,
    thrustDurationS: 1.5,
    delayTimeS: 10,
    propellantWeightG: 56.0,
    motorWeightG: 110.0,
    url: motorUrl("Aerotech G80-10"),
  },
  // ── Cesaroni G-class ──────────────────────────────────────────────────────
  {
    id: "cesaroni-g54-5",
    name: "Cesaroni G54-5",
    manufacturer: "Cesaroni",
    designation: "G54-5",
    motorClass: "G",
    diameterMm: 29,
    casingLengthMm: 187,
    totalImpulseNs: 97.0,
    averageThrustN: 54.0,
    peakThrustN: 82.0,
    thrustDurationS: 1.8,
    delayTimeS: 5,
    propellantWeightG: 50.0,
    motorWeightG: 103.0,
    url: motorUrl("Cesaroni G54-5"),
  },
  {
    id: "cesaroni-g54-8",
    name: "Cesaroni G54-8",
    manufacturer: "Cesaroni",
    designation: "G54-8",
    motorClass: "G",
    diameterMm: 29,
    casingLengthMm: 187,
    totalImpulseNs: 97.0,
    averageThrustN: 54.0,
    peakThrustN: 82.0,
    thrustDurationS: 1.8,
    delayTimeS: 8,
    propellantWeightG: 50.0,
    motorWeightG: 103.0,
    url: motorUrl("Cesaroni G54-8"),
  },
];

// ─── Physics Constants ──────────────────────────────────────────────────────

const G = 9.81; // m/s² gravitational acceleration
const RHO = 1.225; // kg/m³ air density at sea level
const DEFAULT_CD = 0.5; // drag coefficient for typical model rocket

// ─── Physics Calculation Types ──────────────────────────────────────────────

export interface RocketPhysics {
  totalMassG: number;
  totalMassKg: number;
  frontalAreaM2: number;
  dragCoefficient: number;
  dragFactor: number;
  requiredImpulseNs: number;
  minimumThrustN: number;
  maxBodyDiameterMm: number;
  innerTubeDiameterMm: number | null;
  hasInnerTubePart: boolean;
  parachuteDiameterM: number;
  hasParachute: boolean;
  /** Barrowman geometry data extracted from parts for drag estimation */
  barrowmanGeom: SimplifiedDragParams;
  /** Total rocket length in mm (sum of main body parts) */
  totalLengthMm: number;
}

export type MotorFit = "good" | "underpowered" | "overpowered";

export interface FlightProfile {
  altitudeM: number; // Max altitude (apogee)
  burnTimeS: number; // Motor burn phase duration
  coastTimeS: number; // Coast to apogee after burnout
  descentTimeS: number; // Parachute descent from apogee to ground
  totalFlightTimeS: number; // Total time from liftoff to landing
  timeToApogeeS: number; // Burn + coast = time to apogee
  descentRateMps: number; // Steady-state descent velocity under parachute
}

export interface MotorRecommendation {
  motor: RocketMotor;
  fit: MotorFit;
  impulseRatio: number; // motor impulse / required impulse (1.0 = perfect match)
  estimatedAltitudeM: number;
  flightProfile: FlightProfile;
}

// ─── Part interface (subset of rocketPart properties needed for physics) ────

interface PartLike {
  partType?: string | null;
  massGrams?: number | null;
  diameterMm?: number | null;
  innerDiameterMm?: number | null;
  lengthMm?: number | null;
  noseShape?: string | null;
  finCount?: number | null;
  finRootChordMm?: number | null;
  finTipChordMm?: number | null;
  finSpanMm?: number | null;
  finThicknessMm?: number | null;
}

// Default parachute drag coefficient
const PARACHUTE_CD = 1.5;
// Default parachute diameter if none specified (in meters) — ~300mm typical small chute
const DEFAULT_CHUTE_DIAMETER_M = 0.3;

// ─── Drag coefficient estimation based on nose cone shape ───────────────────

function estimateCd(noseShape?: string | null): number {
  switch (noseShape) {
    case "Von Karman":
    case "Haack Series":
      return 0.4;
    case "Ogive":
    case "Parabolic":
      return 0.45;
    case "Elliptical":
    case "Power Series":
      return 0.42;
    case "Conical":
      return 0.5;
    case "Bi-Conic":
      return 0.48;
    default:
      return DEFAULT_CD;
  }
}

// ─── Physics Calculations ───────────────────────────────────────────────────

/**
 * Calculate all flight physics parameters from the rocket parts and target altitude.
 */
export function calculateRocketPhysics(parts: PartLike[], targetAltitudeM: number): RocketPhysics {
  // Total mass from all parts
  const totalMassG = parts.reduce((sum, p) => sum + (p.massGrams ?? 0), 0);
  const totalMassKg = totalMassG / 1000;

  // Find the largest body tube diameter for frontal area calculation
  const bodyTubeDiameters = parts
    .filter(p => p.partType === "Body Tube" || p.partType === "Nose Cone" || p.partType === "Coupler")
    .map(p => p.diameterMm ?? 0);
  const maxBodyDiameterMm = bodyTubeDiameters.length > 0 ? Math.max(...bodyTubeDiameters) : 41;
  const maxBodyDiameterM = maxBodyDiameterMm / 1000;
  const radius = maxBodyDiameterM / 2;
  const frontalAreaM2 = Math.PI * radius * radius;

  // Drag coefficient based on nose cone shape
  const noseCone = parts.find(p => p.partType === "Nose Cone");
  const dragCoefficient = estimateCd(noseCone?.noseShape);

  // Inner body tube inner diameter (constrains motor diameter)
  const innerTube = parts.find(p => p.partType === "Inner Body Tube");
  const innerTubeDiameterMm = innerTube?.innerDiameterMm ?? innerTube?.diameterMm ?? null;

  // Parachute diameter for descent calculation
  const parachute = parts.find(p => p.partType === "Parachute");
  const parachuteDiameterMm = parachute?.diameterMm ?? 0;
  const parachuteDiameterM = parachuteDiameterMm > 0 ? parachuteDiameterMm / 1000 : DEFAULT_CHUTE_DIAMETER_M;
  const hasParachute = parachute != null;

  // Drag factor: k = (rho * Cd * A * h_target) / (2 * m0)
  const dragFactor =
    totalMassKg > 0 ? (RHO * dragCoefficient * frontalAreaM2 * targetAltitudeM) / (2 * totalMassKg) : 0;

  // Required impulse: I = m0 * sqrt(2 * g * h_target * (1 + drag_factor))
  const requiredImpulseNs =
    totalMassKg > 0 && targetAltitudeM > 0 ? totalMassKg * Math.sqrt(2 * G * targetAltitudeM * (1 + dragFactor)) : 0;

  // Minimum thrust for safe launch: T_min > m0 * g * 5 (5:1 thrust-to-weight ratio)
  const minimumThrustN = totalMassKg * G * 5;

  // Extract Barrowman geometry from parts
  const totalLengthMm =
    parts
      .filter(
        p =>
          p.partType === "Body Tube" ||
          p.partType === "Nose Cone" ||
          p.partType === "Coupler" ||
          p.partType === "Recovery Bay",
      )
      .reduce((sum, p) => sum + (p.lengthMm ?? 0), 0) || maxBodyDiameterMm * 15;

  const finSet = parts.find(p => p.partType === "Fin Set");
  const barrowmanGeom: SimplifiedDragParams = {
    diameterMm: maxBodyDiameterMm,
    lengthMm: totalLengthMm,
    noseShape: noseCone?.noseShape,
    finCount: finSet?.finCount ?? undefined,
    finRootChordMm: finSet?.finRootChordMm ?? undefined,
    finTipChordMm: finSet?.finTipChordMm ?? undefined,
    finSpanMm: finSet?.finSpanMm ?? undefined,
  };

  return {
    totalMassG,
    totalMassKg,
    frontalAreaM2,
    dragCoefficient,
    dragFactor,
    requiredImpulseNs,
    minimumThrustN,
    maxBodyDiameterMm,
    innerTubeDiameterMm,
    hasInnerTubePart: innerTube != null,
    parachuteDiameterM,
    hasParachute,
    barrowmanGeom,
    totalLengthMm,
  };
}

/**
 * Estimate the full flight profile for a given motor and rocket configuration.
 * Uses the extended Barrowman drag model for more accurate altitude predictions.
 * Calculates ascent (burn + coast), apogee altitude, and descent under parachute.
 */
function estimateFlightProfile(
  motor: RocketMotor,
  totalMassKg: number,
  _frontalAreaM2: number,
  _cd: number,
  parachuteDiameterM: number,
  barrowmanGeom?: SimplifiedDragParams,
): FlightProfile {
  const zero: FlightProfile = {
    altitudeM: 0,
    burnTimeS: 0,
    coastTimeS: 0,
    descentTimeS: 0,
    totalFlightTimeS: 0,
    timeToApogeeS: 0,
    descentRateMps: 0,
  };

  if (totalMassKg <= 0) return zero;

  // Use the SAME simulation engine as the simulation tab (RK4 from motors.ts)
  const simMotor: SimMotor = {
    totalImpulse: motor.totalImpulseNs,
    avgThrust: motor.averageThrustN,
    peakThrust: motor.peakThrustN ?? motor.averageThrustN * 1.5,
    burnTime: motor.thrustDurationS,
    propMass: motor.propellantWeightG,
    delay: motor.delayTimeS,
    weight: motor.motorWeightG,
  };

  const result = runSimulation({
    rocketMassG: totalMassKg * 1000,
    rocketDiameterMm: barrowmanGeom?.diameterMm ?? Math.sqrt(_frontalAreaM2 / Math.PI) * 2 * 1000,
    motor: simMotor,
    windSpeed: 0,
    launchAngle: 0,
    railLengthMm: 1000,
    parachuteDiameterMm: parachuteDiameterM * 1000,
    rocketLengthMm: barrowmanGeom?.lengthMm,
    noseShape: barrowmanGeom?.noseShape ?? undefined,
    finCount: barrowmanGeom?.finCount,
    finRootChordMm: barrowmanGeom?.finRootChordMm,
    finTipChordMm: barrowmanGeom?.finTipChordMm,
    finSpanMm: barrowmanGeom?.finSpanMm,
  });

  const apogeeM = result.apogee;
  const burnTimeS = motor.thrustDurationS;
  // Extract coast time from the simulation result
  const timeToApogeeS = result.dataPoints.find(p => p.altitude >= apogeeM * 0.99)?.time ?? burnTimeS + 5;
  const coastTimeS = Math.max(0, timeToApogeeS - burnTimeS);
  const totalFlightTimeS = result.totalFlightTime;
  const descentTimeS = Math.max(0, totalFlightTimeS - timeToApogeeS);
  const descentRateMps = descentTimeS > 0 ? apogeeM / descentTimeS : 0;

  return {
    altitudeM: apogeeM,
    burnTimeS,
    coastTimeS,
    descentTimeS,
    totalFlightTimeS,
    timeToApogeeS,
    descentRateMps,
  };
}

/**
 * Find and rank motors suitable for the given rocket configuration and target altitude.
 */
export function findMatchingMotors(physics: RocketPhysics, targetAltitudeM: number): MotorRecommendation[] {
  if (physics.totalMassKg <= 0 || targetAltitudeM <= 0) return [];

  const candidates: MotorRecommendation[] = [];

  for (const motor of getMotorDatabase()) {
    // 1. Motor must fit the inner body tube
    if (physics.innerTubeDiameterMm !== null && motor.diameterMm > physics.innerTubeDiameterMm) {
      continue;
    }

    // 2. Average thrust must exceed weight (at least 1:1 thrust-to-weight for any flight)
    if (motor.averageThrustN < physics.totalMassKg * G) {
      continue;
    }

    // 3. Calculate full flight profile (including descent/landing time)
    const impulseRatio = physics.requiredImpulseNs > 0 ? motor.totalImpulseNs / physics.requiredImpulseNs : 0;

    const flightProfile = estimateFlightProfile(
      motor,
      physics.totalMassKg,
      physics.frontalAreaM2,
      physics.dragCoefficient,
      physics.parachuteDiameterM,
      physics.barrowmanGeom,
    );

    // Skip motors that produce no usable flight (burnout velocity <= 0)
    if (flightProfile.altitudeM <= 0) continue;

    // 4. Check delay time suitability
    const idealDelayS = flightProfile.coastTimeS;
    const delayDiffS = Math.abs(motor.delayTimeS - idealDelayS);
    const delayIsSuitable = delayDiffS <= 3.0;
    const delayIsAcceptable = delayDiffS <= 6.0;

    // 5. Determine fit quality — include ALL physically fitting motors,
    //    let the recommendation panel sort by altitude closeness.
    // Preliminary fit label — will be re-computed by the panel based on actual altitude vs target
    let fit: MotorFit;
    if (impulseRatio >= 0.7 && impulseRatio <= 1.5) {
      fit = "good";
    } else if (impulseRatio > 1.5) {
      fit = "overpowered";
    } else {
      fit = "underpowered";
    }

    candidates.push({
      motor,
      fit,
      impulseRatio,
      estimatedAltitudeM: flightProfile.altitudeM,
      flightProfile,
    });
  }

  // Sort by closeness to target altitude — let the caller decide final ranking
  candidates.sort((a, b) => {
    const altDiffA = Math.abs(a.estimatedAltitudeM - targetAltitudeM);
    const altDiffB = Math.abs(b.estimatedAltitudeM - targetAltitudeM);
    return altDiffA - altDiffB;
  });

  return candidates.slice(0, 50);
}
