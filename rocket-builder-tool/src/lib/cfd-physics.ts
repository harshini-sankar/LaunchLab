// ─── CFD Physics Engine ─────────────────────────────────────────────────────
// Simplified aerodynamic pressure calculations for model rocket CFD visualization.
// Uses Modified Newtonian Theory, thin airfoil theory, and ISA atmospheric model.

// ─── Types ──────────────────────────────────────────────────────────────────

export interface FlowConditions {
  velocity: number; // m/s
  altitude: number; // m (for air density/temperature)
  angleOfAttack: number; // degrees
  temperatureOffset: number; // °C offset from ISA
}

export interface AtmosphericState {
  temperature: number; // K
  pressure: number; // Pa
  density: number; // kg/m³
  speedOfSound: number; // m/s
  machNumber: number;
  dynamicPressure: number; // Pa (q = 0.5 * ρ * v²)
  reynoldsPerMeter: number; // Re/m
}

export interface CpResult {
  cp: number; // Pressure coefficient
  pressure: number; // Absolute pressure in Pa
}

// ─── Constants ──────────────────────────────────────────────────────────────

const GAMMA = 1.4; // Ratio of specific heats for air
const R_AIR = 287.058; // J/(kg·K) — specific gas constant for dry air
const ISA_T0 = 288.15; // K — sea level standard temperature
const ISA_P0 = 101325; // Pa — sea level standard pressure
const ISA_LAPSE = 0.0065; // K/m — temperature lapse rate (troposphere)
const MU_REF = 1.716e-5; // Pa·s — Sutherland reference viscosity
const T_REF = 273.15; // K — Sutherland reference temperature
const SUTHERLAND_S = 110.4; // K — Sutherland constant

// ─── Atmospheric Model (ISA) ────────────────────────────────────────────────

export function computeAtmosphere(velocity: number, altitude: number, tempOffset: number): AtmosphericState {
  const h = Math.max(0, Math.min(altitude, 47000));

  let T: number;
  let p: number;

  if (h <= 11000) {
    // Troposphere
    T = ISA_T0 - ISA_LAPSE * h + tempOffset;
    p = ISA_P0 * Math.pow(T / (ISA_T0 + tempOffset), 5.2561);
  } else if (h <= 20000) {
    // Tropopause (isothermal)
    const T11 = ISA_T0 - ISA_LAPSE * 11000 + tempOffset;
    const p11 = ISA_P0 * Math.pow(T11 / (ISA_T0 + tempOffset), 5.2561);
    T = T11;
    p = p11 * Math.exp((-9.80665 * (h - 11000)) / (R_AIR * T11));
  } else {
    // Lower stratosphere
    const T11 = ISA_T0 - ISA_LAPSE * 11000 + tempOffset;
    const p11 = ISA_P0 * Math.pow(T11 / (ISA_T0 + tempOffset), 5.2561);
    const p20 = p11 * Math.exp((-9.80665 * (20000 - 11000)) / (R_AIR * T11));
    const lapseRate2 = -0.001; // K/m in lower stratosphere
    T = T11 + lapseRate2 * (h - 20000);
    p = p20 * Math.pow(T / T11, -9.80665 / (lapseRate2 * R_AIR));
  }

  T = Math.max(T, 100); // Safety clamp

  const density = p / (R_AIR * T);
  const speedOfSound = Math.sqrt(GAMMA * R_AIR * T);
  const machNumber = velocity / speedOfSound;
  const dynamicPressure = 0.5 * density * velocity * velocity;

  // Sutherland's law for dynamic viscosity
  const mu = MU_REF * Math.pow(T / T_REF, 1.5) * ((T_REF + SUTHERLAND_S) / (T + SUTHERLAND_S));
  const reynoldsPerMeter = density > 0 && mu > 0 ? (density * velocity) / mu : 0;

  return {
    temperature: T,
    pressure: p,
    density,
    speedOfSound,
    machNumber,
    dynamicPressure,
    reynoldsPerMeter,
  };
}

// ─── Cp_max Calculation ─────────────────────────────────────────────────────

function computeCpMax(mach: number): number {
  if (mach < 0.01) return 1.0; // Incompressible stagnation

  if (mach < 1.0) {
    // Subsonic: Prandtl-Glauert corrected stagnation
    // Cp_max increases approaching Mach 1
    const beta = Math.sqrt(1 - mach * mach);
    return 1.0 / beta;
  }

  if (mach < 1.2) {
    // Transonic interpolation
    return 1.5 + (mach - 1.0) * 2.5;
  }

  // Supersonic/Hypersonic: Rayleigh Pitot formula simplified
  // Cp_max = (2/(γM²)) × [((γ+1)²M²/(4γM²-2(γ-1)))^(γ/(γ-1)) × ((1-γ+2γM²)/(γ+1)) - 1]
  const g = GAMMA;
  const M2 = mach * mach;

  const term1 = ((g + 1) * (g + 1) * M2) / (4 * g * M2 - 2 * (g - 1));
  const term2 = Math.pow(term1, g / (g - 1));
  const term3 = (1 - g + 2 * g * M2) / (g + 1);

  const cpMax = (2 / (g * M2)) * (term2 * term3 - 1);
  return Math.max(cpMax, 1.0);
}

// ─── Pressure Coefficient Calculations ──────────────────────────────────────

/**
 * Modified Newtonian Theory for nose cone / leading edge surfaces.
 * theta = angle between surface tangent and freestream direction
 */
export function cpNewtonianNose(
  surfaceNormal: [number, number, number],
  freestream: [number, number, number],
  mach: number,
): number {
  // dot product of normal and freestream gives cos(angle between them)
  const dotVal = surfaceNormal[0] * freestream[0] + surfaceNormal[1] * freestream[1] + surfaceNormal[2] * freestream[2];

  // sinTheta = component of normal facing into the flow
  const sinTheta = Math.max(0, -dotVal); // negative because flow hits front face

  const cpMax = computeCpMax(mach);
  return cpMax * sinTheta * sinTheta;
}

/**
 * Cylinder body pressure coefficient.
 * At zero AoA, Cp ≈ 0 (only friction drag).
 * At non-zero AoA, cross-flow generates pressure variation.
 */
export function cpCylinder(
  surfaceNormal: [number, number, number],
  freestream: [number, number, number],
  mach: number,
): number {
  const dotVal = surfaceNormal[0] * freestream[0] + surfaceNormal[1] * freestream[1] + surfaceNormal[2] * freestream[2];

  // For cylinder, very small Cp due to boundary layer effects
  const sinTheta = Math.max(0, -dotVal);

  // Cross-flow contribution at angle of attack
  const cpCrossflow = 0.3 * sinTheta * sinTheta;

  // Friction drag on surface
  const frictionCp = -0.02;

  // Small adverse pressure gradient on lee side
  if (dotVal > 0) {
    // Lee side — low pressure
    return frictionCp - 0.05 * dotVal * (mach > 1 ? 1.5 : 1.0);
  }

  return cpCrossflow + frictionCp;
}

/**
 * Fin pressure coefficient using thin airfoil / supersonic panel method.
 */
export function cpFin(
  surfaceNormal: [number, number, number],
  freestream: [number, number, number],
  mach: number,
  aoaDeg: number,
): number {
  const aoaRad = (aoaDeg * Math.PI) / 180;

  const dotVal = surfaceNormal[0] * freestream[0] + surfaceNormal[1] * freestream[1] + surfaceNormal[2] * freestream[2];

  if (mach > 1.01) {
    // Supersonic: Ackeret theory — ΔCp = 4α/√(M²-1)
    const beta = Math.sqrt(mach * mach - 1);
    const dCp = (4 * Math.abs(aoaRad)) / beta;

    // Windward side (facing flow) gets positive Cp
    if (dotVal < 0) return dCp * 0.5;
    // Leeward side gets negative Cp (suction)
    return -dCp * 0.5;
  }

  // Subsonic: thin airfoil lift coefficient Cl = 2πα
  const dCp = 2 * Math.PI * Math.abs(aoaRad);
  const prandtlCorrection = mach < 0.99 ? 1 / Math.sqrt(1 - mach * mach) : 3.0;

  if (dotVal < 0) return dCp * 0.5 * prandtlCorrection;
  return -dCp * 0.5 * prandtlCorrection;
}

/**
 * Base pressure coefficient (wake region behind rocket).
 */
export function cpBase(mach: number): number {
  if (mach < 0.8) return -0.2;
  if (mach < 1.2) return -0.3 - 0.2 * (mach - 0.8);
  // Supersonic base drag
  return -0.5 + 0.1 * Math.min(mach - 1.2, 2.0);
}

// ─── Surface Classification ─────────────────────────────────────────────────

export type SurfaceType = "nosecone" | "cylinder" | "fin" | "base" | "disk";

/**
 * Compute Cp for a face based on its surface type, normal, and flow conditions.
 */
export function computeFaceCp(
  surfaceType: SurfaceType,
  faceNormal: [number, number, number],
  faceCenter: [number, number, number],
  atmo: AtmosphericState,
  aoaDeg: number,
  rocketLength: number,
): number {
  // Freestream direction: along positive Z axis (nose-first)
  // With angle of attack: rotate freestream slightly
  const aoaRad = (aoaDeg * Math.PI) / 180;
  const freestream: [number, number, number] = [0, -Math.sin(aoaRad), Math.cos(aoaRad)];

  const mach = atmo.machNumber;

  switch (surfaceType) {
    case "nosecone":
      return cpNewtonianNose(faceNormal, freestream, mach);

    case "cylinder":
      return cpCylinder(faceNormal, freestream, mach);

    case "fin":
      return cpFin(faceNormal, freestream, mach, aoaDeg);

    case "base":
      return cpBase(mach);

    case "disk": {
      // End caps / centering rings
      const dotVal = faceNormal[0] * freestream[0] + faceNormal[1] * freestream[1] + faceNormal[2] * freestream[2];

      if (dotVal < -0.5) {
        // Facing into flow — stagnation-like
        return computeCpMax(mach) * 0.3;
      }
      // Facing away — base-like
      return cpBase(mach) * 0.6;
    }
  }

  // Positional gradient: slight Cp reduction towards tail due to boundary layer growth
  const axialPosition = rocketLength > 0 ? faceCenter[2] / rocketLength : 0;
  const positionEffect = -0.02 * axialPosition;

  return positionEffect;
}

// ─── Color Mapping ──────────────────────────────────────────────────────────

/**
 * Map a Cp value to a color in the gradient:
 * Deep blue (low Cp) → Cyan → Green (neutral) → Yellow → Red (high Cp)
 */
export function cpToColor(cp: number, cpMin: number, cpMax: number): [number, number, number] {
  if (cpMax <= cpMin) return [0, 255, 136]; // green fallback

  // Normalize to 0..1
  const t = Math.max(0, Math.min(1, (cp - cpMin) / (cpMax - cpMin)));

  // 5-stop gradient: blue → cyan → green → yellow → red
  const stops: { t: number; r: number; g: number; b: number }[] = [
    { t: 0.0, r: 0, g: 68, b: 255 }, // Deep blue
    { t: 0.25, r: 0, g: 212, b: 255 }, // Cyan
    { t: 0.5, r: 0, g: 255, b: 136 }, // Green
    { t: 0.75, r: 255, g: 215, b: 0 }, // Yellow
    { t: 1.0, r: 255, g: 34, b: 0 }, // Red
  ];

  // Find the two stops we're between
  let i = 0;
  for (; i < stops.length - 1; i++) {
    if (t <= stops[i + 1].t) break;
  }

  const s0 = stops[i];
  const s1 = stops[Math.min(i + 1, stops.length - 1)];
  const localT = s1.t > s0.t ? (t - s0.t) / (s1.t - s0.t) : 0;

  return [
    Math.round(s0.r + (s1.r - s0.r) * localT),
    Math.round(s0.g + (s1.g - s0.g) * localT),
    Math.round(s0.b + (s1.b - s0.b) * localT),
  ];
}

// ─── Shell Pressure Field Computation ───────────────────────────────────────

/**
 * Compute the pressure coefficient at a point in the flow field surrounding the rocket.
 * Uses a simplified potential flow model: the farther from the surface, the closer Cp → 0.
 * Near the nose: high positive Cp (stagnation).
 * Near the base/wake: negative Cp (suction).
 * Takes angle of attack into account for windward/leeward asymmetry.
 */
export function computeFieldCp(
  position: [number, number, number],
  rocketLength: number,
  bodyRadius: number,
  atmo: AtmosphericState,
  aoaDeg: number,
): number {
  const noseZ = rocketLength / 2;
  const baseZ = -rocketLength / 2;

  // Axial position normalized: 0 = base, 1 = nose
  const zNorm = rocketLength > 0 ? Math.max(0, Math.min(1, (position[2] - baseZ) / (noseZ - baseZ))) : 0.5;

  // Radial distance from axis
  const radial = Math.sqrt(position[0] * position[0] + position[1] * position[1]);
  const radialRatio = bodyRadius > 0 ? radial / bodyRadius : 1;

  // Distance decay: pressure effects decay with distance from the surface
  const surfaceDist = Math.max(0, radialRatio - 1.0); // 0 at surface, increases outward
  const decayFactor = Math.exp(-surfaceDist * 3.0); // exponential decay

  const mach = atmo.machNumber;

  // Base axial Cp profile
  let baseCp: number;

  if (zNorm > 0.85) {
    // Near nose tip — stagnation zone
    const tipProximity = (zNorm - 0.85) / 0.15;
    const cpMax = computeCpMax(mach);
    baseCp = cpMax * tipProximity * tipProximity;
  } else if (zNorm > 0.6) {
    // Nose cone shoulder — transitioning
    const t = (zNorm - 0.6) / 0.25;
    baseCp = 0.15 * t;
  } else if (zNorm > 0.2) {
    // Body tube — near zero Cp
    baseCp = -0.02;
  } else if (zNorm > 0.0) {
    // Approaching base — increasingly negative
    const t = 1.0 - zNorm / 0.2;
    baseCp = -0.02 - 0.3 * t;
  } else {
    // At base
    baseCp = cpBase(mach);
  }

  // Wake extension: behind the rocket (zNorm < 0 not possible in normalized, but
  // we handle positions behind the base separately)
  if (position[2] < baseZ) {
    const wakeDist = (baseZ - position[2]) / rocketLength;
    baseCp = cpBase(mach) * Math.exp(-wakeDist * 2.0);
  }

  // Ahead of nose (upstream)
  if (position[2] > noseZ) {
    const upDist = (position[2] - noseZ) / rocketLength;
    const cpMax = computeCpMax(mach);
    baseCp = cpMax * Math.exp(-upDist * 4.0) * decayFactor;
    return baseCp;
  }

  // Angle of attack: windward side gets higher pressure, leeward gets lower
  let aoaEffect = 0;
  if (Math.abs(aoaDeg) > 0.1 && radial > 0.01) {
    const aoaRad = (aoaDeg * Math.PI) / 180;
    // Y-component determines windward/leeward
    const windwardFactor = -position[1] / radial; // negative Y = windward
    aoaEffect = 0.3 * Math.sin(aoaRad) * windwardFactor * decayFactor;
  }

  return baseCp * decayFactor + aoaEffect;
}

// ─── Drag Coefficient Calculation ───────────────────────────────────────────

export interface DragResult {
  /** Total drag coefficient */
  cd: number;
  /** Pressure drag component */
  cdPressure: number;
  /** Skin friction drag component */
  cdFriction: number;
  /** Base drag component */
  cdBase: number;
}

/**
 * Compute total drag coefficient by integrating pressure over all surfaces
 * and adding skin friction and base drag contributions.
 *
 * Cd = (1/A_ref) * integral( Cp * cos(theta) * dA ) + Cf_skin + Cd_base
 *
 * @param faces Array of faces with Cp values, normals, vertices, and surface types.
 *              Face vertex coordinates may be in screen-pixel space.
 * @param bodyRadius The rocket body radius in real-world meters (used for
 *                   Reynolds number, skin friction, and as a fallback for
 *                   pressure normalisation when scaledBodyRadius is omitted).
 * @param rocketLength The total rocket length in real-world meters (used for
 *                     Reynolds number and skin friction).
 * @param atmo Atmospheric state for Reynolds number and Mach.
 * @param scaledBodyRadius Optional body radius in the same coordinate system as
 *                         the face vertices (e.g. screen-pixel space). When
 *                         provided, pressure drag is normalised against
 *                         pi * scaledBodyRadius^2 so that the face-area /
 *                         reference-area ratio stays consistent. Skin friction
 *                         and Reynolds number always use the real-world params.
 */
export function computeTotalDragCoefficient(
  faces: {
    cp: number;
    normal: [number, number, number];
    vertices: [number, number, number][];
    surfaceType: SurfaceType;
  }[],
  bodyRadius: number,
  rocketLength: number,
  atmo: AtmosphericState,
  scaledBodyRadius?: number,
): DragResult {
  // Reference area in real-world units (for skin friction ratio — scale-independent)
  const aRefReal = Math.PI * bodyRadius * bodyRadius;
  // Reference area in face-vertex units (for pressure normalisation)
  const rPressure = scaledBodyRadius ?? bodyRadius;
  const aRefPressure = Math.PI * rPressure * rPressure;
  if (aRefReal < 1e-10 || aRefPressure < 1e-10 || faces.length === 0) {
    return { cd: 0, cdPressure: 0, cdFriction: 0, cdBase: 0 };
  }

  // Freestream direction: along positive Z axis
  const freestream: [number, number, number] = [0, 0, 1];

  let pressureDragForce = 0;

  for (const face of faces) {
    // Compute face area using cross product of edges
    let faceArea = 0;
    const verts = face.vertices;
    if (verts.length >= 3) {
      // Triangulate: fan from first vertex
      for (let i = 1; i < verts.length - 1; i++) {
        const e1: Vec3 = [verts[i][0] - verts[0][0], verts[i][1] - verts[0][1], verts[i][2] - verts[0][2]];
        const e2: Vec3 = [verts[i + 1][0] - verts[0][0], verts[i + 1][1] - verts[0][1], verts[i + 1][2] - verts[0][2]];
        const cx = e1[1] * e2[2] - e1[2] * e2[1];
        const cy = e1[2] * e2[0] - e1[0] * e2[2];
        const cz = e1[0] * e2[1] - e1[1] * e2[0];
        faceArea += 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);
      }
    }

    // cos(theta) = dot(normal, freestream)
    const cosTheta = face.normal[0] * freestream[0] + face.normal[1] * freestream[1] + face.normal[2] * freestream[2];

    // Pressure force contribution in freestream direction
    pressureDragForce += face.cp * cosTheta * faceArea;
  }

  // Normalise pressure drag against the face-vertex-space reference area
  const cdPressure = Math.abs(pressureDragForce / aRefPressure);

  // Skin friction drag: Schlichting turbulent flat plate formula
  // Cf = 0.455 / (log10(Re_L))^2.58
  // Reynolds number and wetted-area ratio use real-world metres
  const reL = atmo.reynoldsPerMeter * rocketLength;
  let cdFriction = 0;
  if (reL > 100) {
    const log10Re = Math.log10(reL);
    const cf = 0.455 / Math.pow(log10Re, 2.58);
    // Wetted area / reference area ≈ 2*L*1.1 / R  (scale-independent ratio)
    const wettedOverRef = (2 * rocketLength * 1.1) / bodyRadius;
    cdFriction = cf * wettedOverRef;
  }

  // Base drag: Cd_base ≈ 0.12 + 0.13 * M² (for M < 1)
  const mach = atmo.machNumber;
  let cdBase: number;
  if (mach < 1.0) {
    cdBase = 0.12 + 0.13 * mach * mach;
  } else {
    // Supersonic base drag decreases
    cdBase = 0.25 / mach;
  }

  const cd = cdPressure + cdFriction + cdBase;

  return { cd, cdPressure, cdFriction, cdBase };
}

type Vec3 = [number, number, number];

// ─── Velocity-to-Color Mapping ──────────────────────────────────────────────

/**
 * Map a velocity ratio (localVelocity / freestreamVelocity) to a rainbow color.
 * - ~0 (stagnation): RED
 * - ~0.5: YELLOW/ORANGE
 * - ~1.0 (freestream): GREEN
 * - ~1.2 (accelerated): CYAN
 * - ~1.5+ (highly accelerated): BLUE
 */
export function velocityToColor(velocityRatio: number): [number, number, number] {
  // Clamp to 0..2 range
  const vr = Math.max(0, Math.min(2.0, velocityRatio));

  // Normalize to 0..1 for the gradient
  // 0 (stagnation) → t=0, 1.0 (freestream) → t=0.5, 2.0 (max accel) → t=1.0
  const t = vr / 2.0;

  // 5-stop gradient: red → orange/yellow → green → cyan → blue
  const stops: { t: number; r: number; g: number; b: number }[] = [
    { t: 0.0, r: 255, g: 34, b: 0 }, // Red (stagnation)
    { t: 0.2, r: 255, g: 165, b: 0 }, // Orange
    { t: 0.4, r: 255, g: 230, b: 0 }, // Yellow
    { t: 0.5, r: 0, g: 230, b: 100 }, // Green (freestream)
    { t: 0.65, r: 0, g: 212, b: 255 }, // Cyan (accelerated)
    { t: 1.0, r: 0, g: 68, b: 255 }, // Blue (highly accelerated)
  ];

  let i = 0;
  for (; i < stops.length - 1; i++) {
    if (t <= stops[i + 1].t) break;
  }

  const s0 = stops[i];
  const s1 = stops[Math.min(i + 1, stops.length - 1)];
  const localT = s1.t > s0.t ? (t - s0.t) / (s1.t - s0.t) : 0;

  return [
    Math.round(s0.r + (s1.r - s0.r) * localT),
    Math.round(s0.g + (s1.g - s0.g) * localT),
    Math.round(s0.b + (s1.b - s0.b) * localT),
  ];
}

// ─── Streamline Point ───────────────────────────────────────────────────────

export interface StreamlinePoint {
  x: number;
  y: number;
  z: number;
  velocityRatio: number;
}

// ─── Rankine Body Potential Flow Velocity Field ─────────────────────────────

/**
 * Compute the velocity field at a point (x, y, z) due to a source-sink Rankine body
 * in uniform flow at angle of attack.
 *
 * The rocket is modeled as a source at the nose tip and a sink at the base,
 * superimposed on a uniform freestream. This creates streamlines that naturally
 * deflect around the body shape.
 */
function rankineVelocityField(
  x: number,
  y: number,
  z: number,
  noseZ: number,
  baseZ: number,
  bodyRadius: number,
  U: number,
  aoaDeg: number,
): { ux: number; uy: number; uz: number; magnitude: number } {
  const aoaRad = (aoaDeg * Math.PI) / 180;

  // Source strength chosen to match body radius for a Rankine body
  // Q = 2π × U × R²
  const Q = 2 * Math.PI * U * bodyRadius * bodyRadius;
  const sourceStrength = Q / (4 * Math.PI);

  // Distance from source (at nose tip)
  const dx1 = x;
  const dy1 = y;
  const dz1 = z - noseZ;
  const r1 = Math.sqrt(dx1 * dx1 + dy1 * dy1 + dz1 * dz1);

  // Distance from sink (at base)
  const dx2 = x;
  const dy2 = y;
  const dz2 = z - baseZ;
  const r2 = Math.sqrt(dx2 * dx2 + dy2 * dy2 + dz2 * dz2);

  // Source contribution (outward from nose)
  const minDist = bodyRadius * 0.15;
  let ux_s = 0,
    uy_s = 0,
    uz_s = 0;
  if (r1 > minDist) {
    const r1_3 = r1 * r1 * r1;
    ux_s = (sourceStrength * dx1) / r1_3;
    uy_s = (sourceStrength * dy1) / r1_3;
    uz_s = (sourceStrength * dz1) / r1_3;
  }

  // Sink contribution (inward toward base)
  let ux_k = 0,
    uy_k = 0,
    uz_k = 0;
  if (r2 > minDist) {
    const r2_3 = r2 * r2 * r2;
    ux_k = (-sourceStrength * dx2) / r2_3;
    uy_k = (-sourceStrength * dy2) / r2_3;
    uz_k = (-sourceStrength * dz2) / r2_3;
  }

  // Total velocity = freestream + source + sink
  const ux = ux_s + ux_k;
  const uy = U * Math.sin(aoaRad) + uy_s + uy_k;
  const uz = U * Math.cos(aoaRad) + uz_s + uz_k;

  return {
    ux,
    uy,
    uz,
    magnitude: Math.sqrt(ux * ux + uy * uy + uz * uz),
  };
}

/**
 * Compute the body radius at a given Z position along the rocket.
 * Returns 0 if outside the rocket bounds.
 * The rocket is modeled as a nose cone tapering from bodyRadius to 0 at the tip,
 * and a constant-radius cylinder for the body tube.
 */
function getBodyRadiusAtZ(z: number, noseZ: number, baseZ: number, bodyRadius: number, noseFraction: number): number {
  if (z < baseZ || z > noseZ) return 0;

  const rocketLen = noseZ - baseZ;
  const noseStartZ = noseZ - rocketLen * noseFraction;

  if (z <= noseStartZ) {
    // Body tube region — constant radius
    return bodyRadius;
  }

  // Nose cone region — ogive taper
  const t = (z - noseStartZ) / (noseZ - noseStartZ); // 0 at base of nose, 1 at tip
  return bodyRadius * Math.sqrt(Math.max(0, 1 - t * t));
}

/**
 * Compute dense colored streamlines flowing around the rocket body using
 * Rankine body potential flow theory (source + sink in uniform flow).
 *
 * Returns an array of streamlines, each being an array of StreamlinePoints
 * with position and velocity ratio for coloring.
 */
export function computeColoredStreamlines(
  rocketLength: number,
  bodyRadius: number,
  aoaDeg: number,
  noseFraction: number,
): StreamlinePoint[][] {
  if (rocketLength <= 0 || bodyRadius <= 0) return [];

  const noseZ = rocketLength / 2;
  const baseZ = -rocketLength / 2;
  const U = 1.0; // Normalized freestream velocity

  // Starting positions: rectangular grid upstream of the rocket
  const startZ = noseZ + 1.5 * rocketLength; // Well upstream
  const endZ = baseZ - 1.2 * rocketLength; // Well downstream
  const stepSize = rocketLength / 80;
  const maxSteps = Math.ceil((startZ - endZ) / stepSize) + 20;

  const streamlines: StreamlinePoint[][] = [];

  // Number of streamlines in each direction
  const nY = 17; // Vertical spread
  const nX = 5; // Depth layers

  const spreadY = bodyRadius * 2.5;
  const spreadX = bodyRadius * 2.0;

  // Safety margin: streamlines should stay outside the body
  const surfaceOffset = bodyRadius * 0.08;

  for (let iy = 0; iy < nY; iy++) {
    for (let ix = 0; ix < nX; ix++) {
      const startY = -spreadY + (2 * spreadY * iy) / (nY - 1);
      const startX = -spreadX + (2 * spreadX * ix) / (nX - 1);

      // Skip streamlines that start very close to the axis (they'd go through the body)
      const startRadial = Math.sqrt(startX * startX + startY * startY);
      if (startRadial < bodyRadius * 0.3) continue;

      const points: StreamlinePoint[] = [];
      let px = startX;
      let py = startY;
      let pz = startZ;

      for (let step = 0; step < maxSteps; step++) {
        // Compute velocity at current position
        const vel = rankineVelocityField(px, py, pz, noseZ, baseZ, bodyRadius, U, aoaDeg);

        if (vel.magnitude < 1e-6) break; // Stuck at stagnation

        const vRatio = vel.magnitude / U;

        points.push({
          x: px,
          y: py,
          z: pz,
          velocityRatio: vRatio,
        });

        // March forward (negative Z direction — from upstream toward downstream)
        // Use the velocity direction, normalized to step size
        const invMag = stepSize / vel.magnitude;
        let nx = px + vel.ux * invMag;
        let ny = py + vel.uy * invMag;
        const nz = pz + vel.uz * invMag;

        // Ensure streamline doesn't penetrate the rocket body
        const localBodyR = getBodyRadiusAtZ(nz, noseZ, baseZ, bodyRadius, noseFraction);
        if (localBodyR > 0) {
          const radial = Math.sqrt(nx * nx + ny * ny);
          const minR = localBodyR + surfaceOffset;
          if (radial < minR && radial > 1e-6) {
            // Push outward to the surface + offset
            const pushScale = minR / radial;
            nx = nx * pushScale;
            ny = ny * pushScale;
          }
        }

        px = nx;
        py = ny;
        pz = nz;

        // Stop if we've gone far enough downstream
        if (pz < endZ) break;
      }

      if (points.length > 2) {
        streamlines.push(points);
      }
    }
  }

  return streamlines;
}

// ─── Default Flow Conditions ────────────────────────────────────────────────

export const DEFAULT_FLOW_CONDITIONS: FlowConditions = {
  velocity: 100,
  altitude: 0,
  angleOfAttack: 0,
  temperatureOffset: 0,
};
