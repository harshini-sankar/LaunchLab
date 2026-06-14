export const PART_TYPES = [
  "Nose Cone",
  "Body Tube",
  "Inner Body Tube",
  "Coupler",
  "Fin Set",
  "Parachute",
  "Centering Ring",
  "Ballast Holder",
  "Miscellaneous Mass",
] as const;

export type PartType = (typeof PART_TYPES)[number];

export const MATERIALS = [
  "Cardboard",
  "Kraft Paper",
  "Fiberglass",
  "Carbon Fiber",
  "Balsa Wood",
  "Plywood",
  "Plastic",
  "PLA",
  "PETG",
  "ABS",
  "Nylon",
  "Aluminum",
  "Steel",
  "Brass",
] as const;

export type Material = (typeof MATERIALS)[number];

export const FIN_SHAPES = ["Trapezoidal", "Elliptical", "Swept", "Clipped Delta", "Rectangular"] as const;

export type FinShape = (typeof FIN_SHAPES)[number];

export const NOSE_SHAPES = [
  "Conical",
  "Ogive",
  "Elliptical",
  "Parabolic",
  "Power Series",
  "Haack Series",
  "Von Karman",
  "Bi-Conic",
] as const;

export type NoseShape = (typeof NOSE_SHAPES)[number];

export const FIN_MOUNT_TYPES = ["Sleeve", "Individual with Tabs"] as const;

export type FinMountType = (typeof FIN_MOUNT_TYPES)[number];

export const POSITION_REFERENCES = [
  "After previous part",
  "Top of rocket",
  "Bottom of rocket",
  "Absolute from nose tip",
] as const;

export type PositionReference = (typeof POSITION_REFERENCES)[number];

export interface PartTypeDefaults {
  lengthMm: number;
  diameterMm: number;
  material: Material;
  massGrams: number;
  innerDiameterMm?: number;
  thicknessMm?: number;
  finShape?: FinShape;
  finRootChordMm?: number;
  finTipChordMm?: number;
  finSpanMm?: number;
  finSweepMm?: number;
  finCount?: number;
  noseShape?: NoseShape;
  noseShapeParam?: number;
  finMountType?: FinMountType;
  finTabLengthMm?: number;
  finTabHeightMm?: number;
}

export const PART_TYPE_DEFAULTS: Record<PartType, PartTypeDefaults> = {
  "Nose Cone": { lengthMm: 80, diameterMm: 41, material: "Plastic", massGrams: 12, noseShape: "Ogive" },
  "Body Tube": {
    lengthMm: 200,
    diameterMm: 41,
    material: "Cardboard",
    massGrams: 18,
    innerDiameterMm: 39,
    thicknessMm: 1,
  },
  "Inner Body Tube": {
    lengthMm: 100,
    diameterMm: 29,
    material: "Cardboard",
    massGrams: 6,
    innerDiameterMm: 26,
    thicknessMm: 1.5,
  },
  Coupler: { lengthMm: 40, diameterMm: 38, material: "Cardboard", massGrams: 4, innerDiameterMm: 36, thicknessMm: 1 },
  "Fin Set": {
    lengthMm: 60,
    diameterMm: 41,
    material: "Balsa Wood",
    massGrams: 8,
    finShape: "Trapezoidal",
    finRootChordMm: 60,
    finTipChordMm: 25,
    finSpanMm: 50,
    finSweepMm: 15,
    finCount: 3,
    finMountType: "Sleeve",
  },
  Parachute: { lengthMm: 0, diameterMm: 0, material: "Nylon", massGrams: 10 },
  "Centering Ring": {
    lengthMm: 3,
    diameterMm: 41,
    material: "Plywood",
    massGrams: 2,
    innerDiameterMm: 24,
    thicknessMm: 3,
  },
  "Ballast Holder": { lengthMm: 20, diameterMm: 41, material: "Steel", massGrams: 15 },
  "Miscellaneous Mass": { lengthMm: 0, diameterMm: 0, material: "Plastic", massGrams: 5 },
};

// Material densities in g/cm3
export const MATERIAL_DENSITIES: Record<Material, number> = {
  Cardboard: 0.69,
  "Kraft Paper": 0.72,
  Fiberglass: 1.85,
  "Carbon Fiber": 1.55,
  "Balsa Wood": 0.16,
  Plywood: 0.55,
  Plastic: 1.05,
  PLA: 1.24,
  PETG: 1.27,
  ABS: 1.04,
  Nylon: 1.14,
  Aluminum: 2.7,
  Steel: 7.85,
  Brass: 8.55,
};

// Canonical part ordering from tail (low sortOrder) to nose (high sortOrder)
// Miscellaneous Mass = 99 means it can go anywhere (not drawn)
// Parachute = 50 — it's a non-drawn device placed inside a body tube
// Canonical ordering: nose-to-tail (Nose Cone first)
// When adding parts, this determines where they get inserted by default.
export const PART_TYPE_ORDER: Record<PartType, number> = {
  "Nose Cone": 0,
  Parachute: 1,
  "Body Tube": 2,
  Coupler: 3,
  "Inner Body Tube": 4,
  "Centering Ring": 5,
  "Fin Set": 6,
  "Ballast Holder": 1.5,
  "Miscellaneous Mass": 99,
};

// 3D Material colors — base RGB values for realistic rendering
export const MATERIAL_3D_COLORS: Record<string, [number, number, number]> = {
  Cardboard: [139, 105, 20],
  "Kraft Paper": [155, 125, 47],
  Fiberglass: [232, 224, 208],
  "Carbon Fiber": [26, 26, 26],
  "Balsa Wood": [212, 188, 138],
  Plywood: [184, 146, 74],
  Plastic: [208, 208, 216],
  PLA: [200, 200, 208],
  PETG: [216, 216, 224],
  ABS: [184, 184, 192],
  Nylon: [224, 224, 224],
  Aluminum: [192, 200, 208],
  Steel: [128, 136, 144],
  Brass: [200, 168, 64],
};

// Specular intensity per material (0 = matte, 1 = mirror)
export const MATERIAL_SPECULAR: Record<string, number> = {
  Cardboard: 0.05,
  "Kraft Paper": 0.08,
  Fiberglass: 0.3,
  "Carbon Fiber": 0.6,
  "Balsa Wood": 0.08,
  Plywood: 0.1,
  Plastic: 0.35,
  PLA: 0.3,
  PETG: 0.4,
  ABS: 0.25,
  Nylon: 0.15,
  Aluminum: 0.7,
  Steel: 0.65,
  Brass: 0.55,
};

/**
 * Calculate the volume of a part in cm3 based on its type and dimensions (all inputs in mm).
 * Returns volume in cm3.
 */
export function calculatePartVolumeCm3(
  partType: string,
  dims: {
    lengthMm: number;
    diameterMm: number;
    innerDiameterMm?: number;
    thicknessMm?: number;
    finRootChordMm?: number;
    finSpanMm?: number;
    finCount?: number;
  },
): number {
  // Convert mm to cm
  const len = dims.lengthMm / 10;
  const od = dims.diameterMm / 10;
  const id = (dims.innerDiameterMm ?? 0) / 10;
  const wallThickness = (dims.thicknessMm ?? 1) / 10; // default 1mm wall if unset

  switch (partType) {
    case "Body Tube":
    case "Coupler":
    case "Parachute": {
      // Hollow cylinder
      const outerR = od / 2;
      const innerR = outerR - wallThickness;
      if (innerR <= 0) return Math.PI * outerR * outerR * len;
      return Math.PI * (outerR * outerR - innerR * innerR) * len;
    }

    case "Inner Body Tube": {
      const outerR = od / 2;
      const innerR = outerR - wallThickness;
      if (innerR <= 0) return Math.PI * outerR * outerR * len;
      return Math.PI * (outerR * outerR - innerR * innerR) * len;
    }

    case "Nose Cone": {
      // Solid cone approximation: (1/3) x pi x (D/2)^2 x length
      const r = od / 2;
      return (1 / 3) * Math.PI * r * r * len;
    }

    case "Fin Set": {
      // Triangle approximation per fin: rootChord x span x thickness x 0.5, x finCount
      const rootChord = (dims.finRootChordMm ?? 60) / 10;
      const span = (dims.finSpanMm ?? 50) / 10;
      const thickness = wallThickness;
      const count = dims.finCount ?? 3;
      return rootChord * span * thickness * 0.5 * count;
    }

    case "Centering Ring": {
      // Annular disk
      const outerR = od / 2;
      const innerR = id / 2;
      const thick = (dims.thicknessMm ?? dims.lengthMm) / 10;
      return Math.PI * (outerR * outerR - innerR * innerR) * thick;
    }

    case "Ballast Holder": {
      // Solid cylinder (fully filled)
      const r = od / 2;
      return Math.PI * r * r * len;
    }

    default:
      return 0;
  }
}

/**
 * Calculate mass in grams from part type, dimensions, and material.
 * Returns mass in grams, or 0 for Miscellaneous Mass / Parachute (user enters manually).
 */
export function calculateAutoMass(
  partType: string,
  material: string,
  dims: {
    lengthMm: number;
    diameterMm: number;
    innerDiameterMm?: number;
    thicknessMm?: number;
    finRootChordMm?: number;
    finSpanMm?: number;
    finCount?: number;
  },
): number {
  if (partType === "Miscellaneous Mass" || partType === "Parachute") return 0;
  const density = MATERIAL_DENSITIES[material as Material];
  if (!density) return 0;
  const volumeCm3 = calculatePartVolumeCm3(partType, dims);
  return Math.round(volumeCm3 * density * 100) / 100; // round to 2 decimals
}

export const PART_TYPE_ICONS: Record<PartType, string> = {
  "Nose Cone": "▲",
  "Body Tube": "▮",
  "Inner Body Tube": "▯",
  Coupler: "⊟",
  "Fin Set": "◆",

  Parachute: "☂",
  "Centering Ring": "◎",
  "Ballast Holder": "▣",
  "Miscellaneous Mass": "⚖",
};

// ─── CG / CP / Stability Calculations ──────────────────────────────────

/** Minimal part shape for CG/CP calculation */
interface StabilityPart {
  partType: string | undefined;
  lengthMm: number | undefined;
  diameterMm: number | undefined;
  massGrams: number | undefined;
  ballastMassGrams?: number | undefined;
  sortOrder: number | undefined;
  noseShape: string | undefined;
  finCount: number | undefined;
  finSpanMm: number | undefined;
  finRootChordMm: number | undefined;
  finTipChordMm: number | undefined;
  finSweepMm: number | undefined;
}

export interface StabilityResult {
  /** Center of gravity in mm from nose tip */
  cgMm: number;
  /** Center of pressure in mm from nose tip */
  cpMm: number;
  /** Stability margin in calibers (CP - CG) / bodyDiameter */
  stabilityCal: number;
  /** Body diameter used for caliber calculation */
  bodyDiameterMm: number;
  /** Total rocket length in mm */
  totalLengthMm: number;
  /** Whether there are enough parts to compute a meaningful result */
  valid: boolean;
}

/**
 * Compute CG, CP, and stability margin for a sorted array of rocket parts.
 * Parts should be sorted nose-to-tail (ascending sortOrder).
 */
export function computeStability(parts: StabilityPart[]): StabilityResult {
  const BODY_TYPES = new Set(["Nose Cone", "Body Tube"]);
  const empty: StabilityResult = {
    cgMm: 0,
    cpMm: 0,
    stabilityCal: 0,
    bodyDiameterMm: 0,
    totalLengthMm: 0,
    valid: false,
  };

  if (parts.length === 0) return empty;

  // Sort nose-to-tail by sortOrder (highest = nose)
  const sorted = [...parts].sort((a, b) => (b.sortOrder ?? 0) - (a.sortOrder ?? 0));

  // Compute body diameter (max diameter of body profile parts)
  const bodyDiam = Math.max(...parts.map(p => (BODY_TYPES.has(p.partType ?? "") ? (p.diameterMm ?? 0) : 0)), 1);

  // Build linear layout from nose to tail — track cumulative position
  // Only body profile parts contribute to the length layout
  const bodyParts = sorted.filter(p => BODY_TYPES.has(p.partType ?? ""));
  const totalLengthMm = bodyParts.reduce((sum, p) => sum + (p.lengthMm ?? 0), 0);

  if (totalLengthMm === 0) return empty;

  // Position map: for each part, compute center-of-mass position from nose tip
  // Body parts stack linearly; non-body parts are placed at their logical position
  let cursor = 0;
  const bodyPositions = new Map<StabilityPart, number>(); // center position from nose
  for (const p of bodyParts) {
    const len = p.lengthMm ?? 0;
    bodyPositions.set(p, cursor + len / 2);
    cursor += len;
  }

  // ── CG Calculation ──
  let massMoment = 0;
  let totalMass = 0;

  // For body parts, use their stacked position
  for (const p of bodyParts) {
    const mass = (p.massGrams ?? 0) + (p.ballastMassGrams ?? 0);
    const pos = bodyPositions.get(p) ?? 0;
    massMoment += mass * pos;
    totalMass += mass;
  }

  // For non-body parts, approximate their position
  for (const p of sorted) {
    if (BODY_TYPES.has(p.partType ?? "")) continue;
    const mass = (p.massGrams ?? 0) + (p.ballastMassGrams ?? 0);
    if (mass === 0) continue;

    let pos = totalLengthMm / 2; // default: center
    if (p.partType === "Fin Set") {
      // Fins are typically at the tail
      const rootChord = p.finRootChordMm ?? 60;
      pos = totalLengthMm - rootChord / 2;
    } else if (p.partType === "Parachute") {
      // Parachute in upper body
      pos = totalLengthMm * 0.35;
    } else if (p.partType === "Inner Body Tube" || p.partType === "Centering Ring") {
      // Internal parts near the tail
      pos = totalLengthMm * 0.85;
    } else if (p.partType === "Ballast Holder") {
      // Ballast holder in upper body (near nose)
      pos = totalLengthMm * 0.25;
    }

    massMoment += mass * pos;
    totalMass += mass;
  }

  const cgMm = totalMass > 0 ? massMoment / totalMass : 0;

  // ── CP Calculation (Barrowman simplified) ──
  const nosePart = sorted.find(p => p.partType === "Nose Cone");
  const finParts = sorted.filter(p => p.partType === "Fin Set");

  // Nose contribution
  const noseLen = nosePart?.lengthMm ?? 0;
  const noseShape = nosePart?.noseShape ?? "Ogive";
  const CN_nose = 2.0;

  // Nose CP position from nose tip depends on shape
  let noseCpFactor = 0.466; // Ogive default
  switch (noseShape) {
    case "Conical":
      noseCpFactor = 0.667;
      break;
    case "Elliptical":
      noseCpFactor = 0.333;
      break;
    case "Parabolic":
      noseCpFactor = 0.5;
      break;
    case "Power Series":
      noseCpFactor = 0.5;
      break;
    case "Von Karman":
    case "Haack Series":
      noseCpFactor = 0.466;
      break;
    case "Bi-Conic":
      noseCpFactor = 0.6;
      break;
    default:
      noseCpFactor = 0.466;
      break;
  }
  const noseCpMm = noseLen * noseCpFactor;

  // Fin contributions
  let CN_fins_total = 0;
  let finCpMoment = 0;

  for (const fin of finParts) {
    const numFins = fin.finCount ?? 3;
    const span = fin.finSpanMm ?? 50;
    const rootChord = fin.finRootChordMm ?? 60;
    const tipChord = fin.finTipChordMm ?? 25;
    const sweep = fin.finSweepMm ?? 15;
    const d = bodyDiam;

    // Barrowman CN for fins
    const semiSpanRatio = span / d;
    const denom = 1 + Math.sqrt(1 + Math.pow((2 * span) / (rootChord + tipChord), 2));
    const CN_fins = (4 * numFins * semiSpanRatio * semiSpanRatio) / denom;

    // Fin CP from fin leading edge (Barrowman)
    const chordSum = rootChord + tipChord;
    const finCpFromLE =
      chordSum > 0
        ? (sweep / 3) * ((rootChord + 2 * tipChord) / chordSum) +
          (1 / 6) * (rootChord + tipChord - (rootChord * tipChord) / chordSum)
        : 0;

    // Fin leading edge position from nose = totalLength - rootChord (fins at tail)
    const finLeFromNose = totalLengthMm - rootChord;
    const finCpFromNose = finLeFromNose + finCpFromLE;

    CN_fins_total += CN_fins;
    finCpMoment += CN_fins * finCpFromNose;
  }

  const CN_total = CN_nose + CN_fins_total;
  const cpMm = CN_total > 0 ? (CN_nose * noseCpMm + finCpMoment) / CN_total : totalLengthMm * 0.5;

  // Stability in calibers
  const stabilityCal = bodyDiam > 0 ? (cpMm - cgMm) / bodyDiam : 0;

  return {
    cgMm: Math.round(cgMm * 10) / 10,
    cpMm: Math.round(cpMm * 10) / 10,
    stabilityCal: Math.round(stabilityCal * 100) / 100,
    bodyDiameterMm: bodyDiam,
    totalLengthMm,
    valid: totalMass > 0 && totalLengthMm > 0,
  };
}
