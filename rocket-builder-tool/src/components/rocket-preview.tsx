import { useMemo, useCallback, useRef, useEffect, useState } from "react";
import { ZoomIn, ZoomOut, RotateCcw } from "lucide-react";
import type { Osdk } from "@osdk/client";
import type { rocketPart } from "../../.osdk/src";
import { MATERIAL_3D_COLORS, MATERIAL_SPECULAR } from "@/lib/constants";
import type { StabilityResult } from "@/lib/constants";
import { useUnits } from "@/lib/unit-context";
import {
  computeAtmosphere,
  computeFaceCp,
  computeTotalDragCoefficient,
  cpToColor,
  velocityToColor,
  computeColoredStreamlines,
  DEFAULT_FLOW_CONDITIONS,
  type FlowConditions,
  type SurfaceType,
  type DragResult,
  type StreamlinePoint,
} from "@/lib/cfd-physics";

// ─── Design constants ───────────────────────────────────────────────────────
const STROKE_DEFAULT = "#4A4E5C";
const DIM_COLOR = "#FFFFFF";
const STROKE_WIDTH = 2.5;
const CANVAS_PADDING = 60;
const DIM_OFFSET = 20;
const NOZZLE_PROTRUSION = 18;

// Zoom constants
const ZOOM_MIN = 0.3;
const ZOOM_MAX = 3.0;
const ZOOM_STEP = 0.2;
const ZOOM_DEFAULT = 1.0;

// Stroke colors per part type (color-coded borders, muted tones)
const PART_STROKES: Record<string, string> = {
  "Nose Cone": "#A07040",
  "Body Tube": "#6B7A96",
  Parachute: "#4A8AAE",
  Coupler: "#9A9A40",
  "Fin Set": "#4A8A4A",
  "Inner Body Tube": "#7A60A0",
  "Centering Ring": "#9A7A40",
  "Ballast Holder": "#7A7A7A",
  "Miscellaneous Mass": "#666666",
};

function getPartStroke(partType: string): string {
  return PART_STROKES[partType] ?? STROKE_DEFAULT;
}

// Part types that contribute to the outer body profile (drawn as stacked structural elements)
const BODY_PROFILE_TYPES = new Set(["Nose Cone", "Body Tube"]);

// Part types drawn inside the body (coupler sits inside overlapping two body tubes)
const INTERNAL_TYPES = new Set(["Inner Body Tube", "Centering Ring", "Coupler", "Ballast Holder"]);

// Part types that are devices (no structural geometry)
const DEVICE_TYPES = new Set(["Parachute", "Miscellaneous Mass"]);

// Fin set is now independent — rendered at its position, not as a body tube section
const FIN_TYPE = "Fin Set";

export type ViewMode = "2d" | "3d" | "cfd";

interface RocketPreviewProps {
  parts: Osdk.Instance<rocketPart>[];
  selectedPartId: string | null;
  onSelectPart: (id: string | null) => void;
  viewMode: ViewMode;
  stability?: StabilityResult;
  flowConditions?: FlowConditions;
  showPressureValues?: boolean;
  onDragResult?: (result: DragResult) => void;
}

interface LayoutPart {
  partId: string;
  partType: string;
  partName: string;
  lengthMm: number;
  diameterMm: number;
  x: number;
  w: number;
  finShape: string | undefined;
  finRootChordMm: number;
  finTipChordMm: number;
  finSpanMm: number;
  finSweepMm: number;
  finCount: number;
  innerDiameterScaled: number;
  thicknessScaled: number;
  originalDiameterMm: number;
  noseShape: string | undefined;
  noseShapeParam: number | undefined;
  material: string | undefined;
  finMountType: string | undefined;
  finTabLengthMm: number;
  finTabHeightMm: number;
}

// ─── 3D Renderer Types & Math ─────────────────────────────────────────────

type Vec3 = [number, number, number];

interface Face3D {
  vertices: Vec3[];
  color: [number, number, number]; // RGB 0-255
  normal?: Vec3;
  specular?: number; // 0 = matte, 1 = mirror
  alpha?: number; // 0-1, undefined = opaque
}

// Fallback edge/wireframe colors per part type (3D view) — used when no material set
const PART_COLORS_3D: Record<string, [number, number, number]> = {
  "Nose Cone": [232, 160, 80],
  "Body Tube": [139, 157, 195],
  Parachute: [91, 184, 232],
  Coupler: [212, 212, 85],
  "Fin Set": [92, 192, 92],

  "Inner Body Tube": [160, 128, 208],
  "Centering Ring": [208, 160, 80],
  "Ballast Holder": [120, 120, 130],
};

function get3DColor(partType: string, material?: string | null): [number, number, number] {
  if (material && MATERIAL_3D_COLORS[material]) return MATERIAL_3D_COLORS[material];
  return PART_COLORS_3D[partType] ?? [136, 136, 136];
}

function getSpecular(material?: string | null): number {
  if (material && MATERIAL_SPECULAR[material] != null) return MATERIAL_SPECULAR[material];
  return 0.2; // default moderate
}

const SEGMENTS = 28; // circumferential segments for cylinders

function rotatePoint(p: Vec3, ax: number, ay: number): Vec3 {
  const cosX = Math.cos(ax);
  const sinX = Math.sin(ax);
  const cosY = Math.cos(ay);
  const sinY = Math.sin(ay);

  // Rotate around X axis
  const y1 = p[1] * cosX - p[2] * sinX;
  const z1 = p[1] * sinX + p[2] * cosX;
  // Rotate around Y axis
  const x2 = p[0] * cosY + z1 * sinY;
  const z2 = -p[0] * sinY + z1 * cosY;

  return [x2, y1, z2];
}

function projectPoint(
  p: Vec3,
  ax: number,
  ay: number,
  zoom: number,
  cx: number,
  cy: number,
  fov: number,
): [number, number, number] {
  const rotated = rotatePoint(p, ax, ay);
  const z = rotated[2] + fov;
  const scale = (fov * zoom) / Math.max(z, 1);
  return [rotated[0] * scale + cx, rotated[1] * scale + cy, rotated[2]];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function normalize(v: Vec3): Vec3 {
  const len = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  if (len < 1e-10) return [0, 0, 1];
  return [v[0] / len, v[1] / len, v[2] / len];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function faceCentroidZ(verts: Vec3[], ax: number, ay: number): number {
  let sum = 0;
  for (const v of verts) {
    const r = rotatePoint(v, ax, ay);
    sum += r[2];
  }
  return sum / verts.length;
}

// Generate cylinder faces (open-ended — no end caps)
function generateCylinderFaces(
  startZ: number,
  length: number,
  radius: number,
  color: [number, number, number],
  rings: number,
  specular?: number,
): Face3D[] {
  const faces: Face3D[] = [];
  const ringCount = Math.max(rings, 2);

  for (let i = 0; i < ringCount; i++) {
    const z0 = startZ + (length * i) / ringCount;
    const z1 = startZ + (length * (i + 1)) / ringCount;

    for (let j = 0; j < SEGMENTS; j++) {
      const a0 = (j / SEGMENTS) * Math.PI * 2;
      const a1 = ((j + 1) / SEGMENTS) * Math.PI * 2;

      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);

      const v0: Vec3 = [radius * c0, radius * s0, z0];
      const v1: Vec3 = [radius * c1, radius * s1, z0];
      const v2: Vec3 = [radius * c1, radius * s1, z1];
      const v3: Vec3 = [radius * c0, radius * s0, z1];

      faces.push({
        vertices: [v0, v1, v2, v3],
        color,
        normal: normalize([(c0 + c1) / 2, (s0 + s1) / 2, 0]),
        specular,
      });
    }
  }
  return faces;
}

// Compute the nose cone radius at parameter t (0 = base, 1 = tip) for a given shape
function noseRadius(t: number, baseRadius: number, shape: string, shapeParam: number | undefined): number {
  if (t >= 1) return 0;
  if (t <= 0) return baseRadius;

  switch (shape) {
    case "Conical":
      return baseRadius * (1 - t);
    case "Elliptical":
      return baseRadius * Math.sqrt(1 - t * t);
    case "Parabolic":
      return baseRadius * (1 - t * t);
    case "Power Series": {
      const n = shapeParam ?? 0.75;
      return baseRadius * Math.pow(1 - t, n);
    }
    case "Haack Series": {
      const C = shapeParam ?? 0.33;
      const theta = Math.acos(1 - 2 * t);
      const val = (theta - Math.sin(2 * theta) / 2 + C * Math.pow(Math.sin(theta), 3)) / Math.PI;
      return baseRadius * Math.sqrt(Math.max(val, 0));
    }
    case "Von Karman": {
      const theta = Math.acos(1 - 2 * t);
      const val = (theta - Math.sin(2 * theta) / 2) / Math.PI;
      return baseRadius * Math.sqrt(Math.max(val, 0));
    }
    case "Bi-Conic": {
      if (t < 0.5) {
        return baseRadius * (1 - t * 1.2);
      }
      return baseRadius * 0.4 * (1 - (t - 0.5) / 0.5);
    }
    default:
      // Ogive
      return baseRadius * Math.sqrt(1 - t * t);
  }
}

// Generate nose cone faces for any shape
function generateNoseConeFaces(
  baseZ: number,
  length: number,
  baseRadius: number,
  color: [number, number, number],
  shape?: string,
  shapeParam?: number,
  specular?: number,
): Face3D[] {
  const faces: Face3D[] = [];
  const noseRings = 16;
  const noseShape = shape ?? "Ogive";

  for (let i = 0; i < noseRings; i++) {
    const t0 = i / noseRings;
    const t1 = (i + 1) / noseRings;
    const z0 = baseZ + length * t0;
    const z1 = baseZ + length * t1;

    const r0 = noseRadius(t0, baseRadius, noseShape, shapeParam);
    const r1 = i + 1 === noseRings ? 0 : noseRadius(t1, baseRadius, noseShape, shapeParam);

    for (let j = 0; j < SEGMENTS; j++) {
      const a0 = (j / SEGMENTS) * Math.PI * 2;
      const a1 = ((j + 1) / SEGMENTS) * Math.PI * 2;

      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);

      if (r1 < 0.01) {
        const v0: Vec3 = [r0 * c0, r0 * s0, z0];
        const v1: Vec3 = [r0 * c1, r0 * s1, z0];
        const tip: Vec3 = [0, 0, z1];
        faces.push({ vertices: [v0, v1, tip], color, specular });
      } else {
        const v0: Vec3 = [r0 * c0, r0 * s0, z0];
        const v1: Vec3 = [r0 * c1, r0 * s1, z0];
        const v2: Vec3 = [r1 * c1, r1 * s1, z1];
        const v3: Vec3 = [r1 * c0, r1 * s0, z1];
        faces.push({
          vertices: [v0, v1, v2, v3],
          color,
          normal: normalize([(c0 + c1) / 2, (s0 + s1) / 2, 0]),
          specular,
        });
      }
    }
  }
  return faces;
}

// Generate disk (cap) faces
function generateDiskFaces(
  z: number,
  outerR: number,
  innerR: number,
  color: [number, number, number],
  normalDir: number,
  specular?: number,
): Face3D[] {
  const faces: Face3D[] = [];

  for (let j = 0; j < SEGMENTS; j++) {
    const a0 = (j / SEGMENTS) * Math.PI * 2;
    const a1 = ((j + 1) / SEGMENTS) * Math.PI * 2;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);

    const v0: Vec3 = [innerR * c0, innerR * s0, z];
    const v1: Vec3 = [outerR * c0, outerR * s0, z];
    const v2: Vec3 = [outerR * c1, outerR * s1, z];
    const v3: Vec3 = [innerR * c1, innerR * s1, z];

    faces.push({
      vertices: [v0, v1, v2, v3],
      color,
      normal: [0, 0, normalDir],
      specular,
    });
  }
  return faces;
}

// Generate nozzle (truncated cone) — reserved for future use
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function generateNozzleFaces(
  startZ: number,
  length: number,
  startR: number,
  endR: number,
  color: [number, number, number],
): Face3D[] {
  const faces: Face3D[] = [];
  const rings = 4;

  for (let i = 0; i < rings; i++) {
    const t0 = i / rings;
    const t1 = (i + 1) / rings;
    const z0 = startZ - length * t0;
    const z1 = startZ - length * t1;
    const r0 = startR + (endR - startR) * t0;
    const r1 = startR + (endR - startR) * t1;

    for (let j = 0; j < SEGMENTS; j++) {
      const a0 = (j / SEGMENTS) * Math.PI * 2;
      const a1 = ((j + 1) / SEGMENTS) * Math.PI * 2;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);

      faces.push({
        vertices: [
          [r0 * c0, r0 * s0, z0],
          [r0 * c1, r0 * s1, z0],
          [r1 * c1, r1 * s1, z1],
          [r1 * c0, r1 * s0, z1],
        ],
        color,
        normal: normalize([(c0 + c1) / 2, (s0 + s1) / 2, 0]),
        specular: 0.3,
      });
    }
  }
  return faces;
}

// Generate fin faces (including optional tab)
function generateFinFaces(
  bodyZ: number,
  bodyRadius: number,
  rootChord: number,
  tipChord: number,
  span: number,
  sweep: number,
  finShape: string,
  angleRad: number,
  color: [number, number, number],
  tabLength?: number,
  tabHeight?: number,
  specular?: number,
): Face3D[] {
  const faces: Face3D[] = [];
  const thickness = 1.5; // thin plate

  const rootRight = bodyZ;
  const rootLeft = bodyZ + rootChord;
  const tipRight = bodyZ + sweep;
  const tipLeft = tipRight + tipChord;

  // Generate 2D outline based on shape
  let profilePoints: [number, number][] = []; // [z, radialDist]

  switch (finShape) {
    case "Elliptical": {
      const n = 12;
      profilePoints.push([rootRight, 0]);
      for (let i = 1; i < n; i++) {
        const t = i / n;
        const angle = t * Math.PI;
        const z = rootRight + (rootChord * (1 - Math.cos(angle))) / 2;
        const r = span * Math.sin(angle);
        profilePoints.push([z, r]);
      }
      profilePoints.push([rootLeft, 0]);
      break;
    }
    case "Swept":
      profilePoints = [
        [rootRight, 0],
        [tipRight, span],
        [rootLeft, 0],
      ];
      break;
    case "Rectangular":
      profilePoints = [
        [rootRight, 0],
        [rootRight, span],
        [rootLeft, span],
        [rootLeft, 0],
      ];
      break;
    default:
      // Trapezoidal / Clipped Delta
      profilePoints = [
        [rootRight, 0],
        [tipRight, span],
        [tipLeft, span],
        [rootLeft, 0],
      ];
      break;
  }

  const cosA = Math.cos(angleRad);
  const sinA = Math.sin(angleRad);

  // Create two faces (front and back of fin plate)
  for (const side of [-1, 1]) {
    const offset = thickness * side * 0.5;
    const faceVerts: Vec3[] = profilePoints.map(([z, r]) => {
      const radial = bodyRadius + r;
      return [radial * cosA + offset * -sinA, radial * sinA + offset * cosA, z];
    });

    if (side === 1) faceVerts.reverse();

    faces.push({
      vertices: faceVerts,
      color,
      specular,
    });
  }

  // Edge strip connecting front and back
  for (let i = 0; i < profilePoints.length; i++) {
    const ni = (i + 1) % profilePoints.length;
    const [z0, r0] = profilePoints[i];
    const [z1, r1] = profilePoints[ni];
    const rad0 = bodyRadius + r0;
    const rad1 = bodyRadius + r1;

    const off = thickness * 0.5;
    const v0: Vec3 = [rad0 * cosA + off * -sinA, rad0 * sinA + off * cosA, z0];
    const v1: Vec3 = [rad1 * cosA + off * -sinA, rad1 * sinA + off * cosA, z1];
    const v2: Vec3 = [rad1 * cosA + -off * -sinA, rad1 * sinA + -off * cosA, z1];
    const v3: Vec3 = [rad0 * cosA + -off * -sinA, rad0 * sinA + -off * cosA, z0];

    faces.push({ vertices: [v0, v1, v2, v3], color, specular });
  }

  // Fin tab (extends inward from root chord into the body tube)
  if (tabLength && tabLength > 0 && tabHeight && tabHeight > 0) {
    // Tab starts centered on root chord
    const tabStart = rootRight + (rootChord - tabLength) / 2;
    const tabEnd = tabStart + tabLength;

    const tabProfile: [number, number][] = [
      [tabStart, 0],
      [tabStart, -tabHeight],
      [tabEnd, -tabHeight],
      [tabEnd, 0],
    ];

    for (const side of [-1, 1]) {
      const offset = thickness * side * 0.5;
      const faceVerts: Vec3[] = tabProfile.map(([z, r]) => {
        const radial = bodyRadius + r;
        return [radial * cosA + offset * -sinA, radial * sinA + offset * cosA, z];
      });
      if (side === 1) faceVerts.reverse();
      faces.push({ vertices: faceVerts, color, specular });
    }

    // Tab edge strip
    for (let i = 0; i < tabProfile.length; i++) {
      const ni = (i + 1) % tabProfile.length;
      const [z0, r0] = tabProfile[i];
      const [z1, r1] = tabProfile[ni];
      const rad0 = bodyRadius + r0;
      const rad1 = bodyRadius + r1;
      const off = thickness * 0.5;
      const v0: Vec3 = [rad0 * cosA + off * -sinA, rad0 * sinA + off * cosA, z0];
      const v1: Vec3 = [rad1 * cosA + off * -sinA, rad1 * sinA + off * cosA, z1];
      const v2: Vec3 = [rad1 * cosA + -off * -sinA, rad1 * sinA + -off * cosA, z1];
      const v3: Vec3 = [rad0 * cosA + -off * -sinA, rad0 * sinA + -off * cosA, z0];
      faces.push({ vertices: [v0, v1, v2, v3], color, specular });
    }
  }

  return faces;
}

// ─── 3D Canvas Renderer Component ─────────────────────────────────────────

interface Rocket3DProps {
  parts: Osdk.Instance<rocketPart>[];
  containerWidth: number;
  containerHeight: number;
  zoom3d: number;
}

function Rocket3DCanvas({ parts, containerWidth, containerHeight, zoom3d }: Rocket3DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [rotX, setRotX] = useState(-0.35);
  const [rotY, setRotY] = useState(0.52);
  const isDragging3d = useRef(false);
  const [dragging, setDragging] = useState(false);
  const lastMouse = useRef({ x: 0, y: 0 });

  // Filter to drawable parts (exclude devices like Parachute and Misc Mass)
  const drawableParts = useMemo(() => parts.filter(p => !DEVICE_TYPES.has(p.partType ?? "")), [parts]);

  // Generate all 3D faces from rocket parts
  const allFaces = useMemo<Face3D[]>(() => {
    if (drawableParts.length === 0) return [];

    const reversed = [...drawableParts].reverse();

    const bodyDiam = Math.max(
      ...drawableParts.map(p => (BODY_PROFILE_TYPES.has(p.partType ?? "") ? (p.diameterMm ?? 0) : 0)),
      1,
    );
    const bodyRadius = bodyDiam / 2;

    const bodyProfileReversed = reversed.filter(p => BODY_PROFILE_TYPES.has(p.partType ?? ""));
    const internalReversed = reversed.filter(p => INTERNAL_TYPES.has(p.partType ?? ""));
    const finParts = reversed.filter(p => p.partType === FIN_TYPE);

    // Compute scale so rocket fits nicely
    const totalBodyLengthMm = bodyProfileReversed.reduce((sum, p) => sum + (p.lengthMm ?? 0), 0);
    const finMax = Math.max(...drawableParts.map(p => (p.partType === FIN_TYPE ? (p.finSpanMm ?? 50) : 0)), 0);
    const maxExtent = Math.max(totalBodyLengthMm, (bodyDiam + finMax * 2) * 2, 1);
    const fitSize = Math.min(containerWidth, containerHeight) * 0.7;
    const scale = fitSize / maxExtent;

    const faces: Face3D[] = [];

    // Layout body parts along Z axis, centered
    const halfLen = (totalBodyLengthMm * scale) / 2;
    let currentZ = -halfLen;

    for (const part of bodyProfileReversed) {
      const len = (part.lengthMm ?? 0) * scale;
      const partMat = part.material as string | undefined;
      const color = get3DColor(part.partType ?? "Body Tube", partMat);
      const spec = getSpecular(partMat);

      if (part.partType === "Nose Cone") {
        faces.push(
          ...generateNoseConeFaces(
            currentZ,
            len,
            bodyRadius * scale,
            color,
            part.noseShape ?? undefined,
            part.noseShapeParam ?? undefined,
            spec,
          ),
        );
        // Base cap of nose cone
        faces.push(...generateDiskFaces(currentZ, bodyRadius * scale, 0, color, -1, spec));
      } else if (part.partType === "Coupler") {
        // Couplers are slightly narrower
        const couplerR = bodyRadius * scale * 0.93;
        faces.push(...generateCylinderFaces(currentZ, len, couplerR, color, 3, spec));
      } else {
        // Body tube — open-ended cylinder (no end caps)
        faces.push(...generateCylinderFaces(currentZ, len, bodyRadius * scale, color, 3, spec));
      }

      currentZ += len;
    }

    // Fin sets — positioned independently
    for (const part of finParts) {
      const finCount = part.finCount ?? 3;
      const rootChord = (part.finRootChordMm ?? 60) * scale;
      const tipChord = (part.finTipChordMm ?? 25) * scale;
      const finSpan = (part.finSpanMm ?? 50) * scale;
      const finSweep = (part.finSweepMm ?? 15) * scale;
      const finShape = part.finShape ?? "Trapezoidal";
      const partMat = part.material as string | undefined;
      const finColor = get3DColor(FIN_TYPE, partMat);
      const spec = getSpecular(partMat);
      const mountType = part.finMountType ?? "Sleeve";

      // Default: place fins at the tail end
      const finBaseZ = -halfLen;

      if (mountType === "Sleeve") {
        // Draw sleeve cylinder
        const sleeveLen = rootChord;
        const sleeveR = bodyRadius * scale;
        const sleeveColor = get3DColor("Body Tube", partMat);
        faces.push(...generateCylinderFaces(finBaseZ, sleeveLen, sleeveR, sleeveColor, 2, spec));
      }

      const tabLen = mountType === "Individual with Tabs" ? (part.finTabLengthMm ?? 0) * scale : 0;
      const tabH = mountType === "Individual with Tabs" ? (part.finTabHeightMm ?? 0) * scale : 0;

      for (let f = 0; f < finCount; f++) {
        const angle = (f / finCount) * Math.PI * 2;
        faces.push(
          ...generateFinFaces(
            finBaseZ,
            bodyRadius * scale,
            rootChord,
            tipChord,
            finSpan,
            finSweep,
            finShape,
            angle,
            finColor,
            tabLen,
            tabH,
            spec,
          ),
        );
      }
    }

    // Tail cap only if no nozzle visible — but we always draw a nozzle if engine mount exists
    // No tail cap for body tubes (open-ended)

    // Internal parts (engine mount, inner body tube, centering ring, ballast holder)
    let internalZ = -halfLen;
    for (const part of internalReversed) {
      const len = (part.lengthMm ?? 0) * scale;
      const r = ((part.diameterMm ?? 0) * scale) / 2;
      const partMat = part.material as string | undefined;
      const color = get3DColor(part.partType ?? "Inner Body Tube", partMat);
      const spec = getSpecular(partMat);

      if (part.partType === "Centering Ring") {
        const innerR = part.innerDiameterMm ? (part.innerDiameterMm * scale) / 2 : r * 0.5;
        const ringLen = Math.max(len, 1 * scale);
        faces.push(...generateDiskFaces(internalZ, bodyRadius * scale, innerR, color, -1, spec));
        faces.push(...generateDiskFaces(internalZ + ringLen, bodyRadius * scale, innerR, color, 1, spec));
      } else if (part.partType === "Ballast Holder") {
        // Solid cylinder with end caps
        faces.push(...generateCylinderFaces(internalZ, len, r, color, 2, spec));
        faces.push(...generateDiskFaces(internalZ, r, 0, color, -1, spec));
        faces.push(...generateDiskFaces(internalZ + len, r, 0, color, 1, spec));
      } else {
        faces.push(...generateCylinderFaces(internalZ, len, r, color, 2, spec));
      }

      internalZ += len;
    }

    return faces;
  }, [drawableParts, containerWidth, containerHeight]);

  // Render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = containerWidth * dpr;
    canvas.height = containerHeight * dpr;
    canvas.style.width = `${containerWidth}px`;
    canvas.style.height = `${containerHeight}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Clear
    ctx.fillStyle = "#0F1117";
    ctx.fillRect(0, 0, containerWidth, containerHeight);

    if (allFaces.length === 0) return;

    const cx = containerWidth / 2;
    const cy = containerHeight / 2;
    const fov = 600;

    const lightDir = normalize([0.3, -0.5, -0.8]);

    // Sort faces by depth (painter's algorithm — far first)
    const sortedFaces = allFaces
      .map((face, idx) => ({
        face,
        idx,
        depth: faceCentroidZ(face.vertices, rotX, rotY),
      }))
      .sort((a, b) => a.depth - b.depth);

    for (const { face } of sortedFaces) {
      const projected = face.vertices.map(v => projectPoint(v, rotX, rotY, zoom3d, cx, cy, fov));

      const rotatedVerts = face.vertices.map(v => rotatePoint(v, rotX, rotY));
      let normal: Vec3;
      if (face.normal) {
        normal = rotatePoint(face.normal, rotX, rotY);
      } else {
        if (rotatedVerts.length >= 3) {
          const a: Vec3 = [
            rotatedVerts[1][0] - rotatedVerts[0][0],
            rotatedVerts[1][1] - rotatedVerts[0][1],
            rotatedVerts[1][2] - rotatedVerts[0][2],
          ];
          const b: Vec3 = [
            rotatedVerts[2][0] - rotatedVerts[0][0],
            rotatedVerts[2][1] - rotatedVerts[0][1],
            rotatedVerts[2][2] - rotatedVerts[0][2],
          ];
          normal = normalize(cross(a, b));
        } else {
          normal = [0, 0, 1];
        }
      }

      // Backface culling
      if (normal[2] > 0.05) continue;

      // Material-based Phong-style lighting
      const baseColor = face.color;
      const spec = face.specular ?? 0.2;
      const rawDot = -dot(normal, lightDir);
      const diffuse = Math.max(rawDot, 0);
      const ambient = 0.25;

      // Specular — half-vector approximation (camera at 0,0,-1)
      const halfVec = normalize([lightDir[0] + 0, lightDir[1] + 0, lightDir[2] + -1]);
      const specDot = Math.max(-dot(normal, halfVec), 0);
      const specular = Math.pow(specDot, 32) * spec;

      const r = Math.min(255, Math.round(baseColor[0] * (ambient + diffuse * 0.7) + 255 * specular));
      const g = Math.min(255, Math.round(baseColor[1] * (ambient + diffuse * 0.7) + 255 * specular));
      const bVal = Math.min(255, Math.round(baseColor[2] * (ambient + diffuse * 0.7) + 255 * specular));

      ctx.fillStyle = `rgb(${r},${g},${bVal})`;

      ctx.beginPath();
      ctx.moveTo(projected[0][0], projected[0][1]);
      for (let i = 1; i < projected.length; i++) {
        ctx.lineTo(projected[i][0], projected[i][1]);
      }
      ctx.closePath();
      ctx.fill();

      // Subtle edge line (darker version of material color)
      ctx.strokeStyle = `rgba(${Math.round(r * 0.4)},${Math.round(g * 0.4)},${Math.round(bVal * 0.4)},0.3)`;
      ctx.lineWidth = 0.5;
      ctx.stroke();
    }
  }, [allFaces, rotX, rotY, zoom3d, containerWidth, containerHeight]);

  // Mouse handlers for orbit
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    isDragging3d.current = true;
    setDragging(true);
    lastMouse.current = { x: e.clientX, y: e.clientY };
  }, []);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!isDragging3d.current) return;
    const dx = e.clientX - lastMouse.current.x;
    const dy = e.clientY - lastMouse.current.y;
    lastMouse.current = { x: e.clientX, y: e.clientY };

    setRotY(prev => prev + dx * 0.008);
    setRotX(prev => {
      const next = prev - dy * 0.008;
      return Math.max(-Math.PI / 2, Math.min(Math.PI / 2, next));
    });
  }, []);

  const handleMouseUp = useCallback(() => {
    isDragging3d.current = false;
    setDragging(false);
  }, []);

  const handleMouseLeave = useCallback(() => {
    if (isDragging3d.current) {
      isDragging3d.current = false;
      setDragging(false);
    }
  }, []);

  return (
    <canvas
      ref={canvasRef}
      style={{
        width: containerWidth,
        height: containerHeight,
        cursor: dragging ? "grabbing" : "grab",
        display: "block",
      }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseLeave}
    />
  );
}

// ─── CFD 3D Canvas Renderer Component ─────────────────────────────────────

interface CfdCanvasProps {
  parts: Osdk.Instance<rocketPart>[];
  containerWidth: number;
  containerHeight: number;
  zoom3d: number;
  flowConditions: FlowConditions;
  onDragResult?: (result: DragResult) => void;
}

function CfdCanvas({ parts, containerWidth, containerHeight, zoom3d, flowConditions, onDragResult }: CfdCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [rotX, setRotX] = useState(-0.35);
  const [rotY, setRotY] = useState(0.52);
  const isDragging3d = useRef(false);
  const [dragging, setDragging] = useState(false);
  const lastMouse = useRef({ x: 0, y: 0 });

  const drawableParts = useMemo(() => parts.filter(p => !DEVICE_TYPES.has(p.partType ?? "")), [parts]);

  // Compute atmospheric conditions
  const atmo = useMemo(
    () => computeAtmosphere(flowConditions.velocity, flowConditions.altitude, flowConditions.temperatureOffset),
    [flowConditions.velocity, flowConditions.altitude, flowConditions.temperatureOffset],
  );

  // Generate all 3D faces with surface type classification
  const cfdData = useMemo(() => {
    if (drawableParts.length === 0)
      return {
        faces: [] as (Face3D & { surfaceType: SurfaceType })[],
        scale: 1,
        halfLen: 0,
        bodyRadius: 0,
        realBodyRadiusM: 0,
        realLengthM: 0,
      };

    const reversed = [...drawableParts].reverse();

    const bodyDiam = Math.max(
      ...drawableParts.map(p => (BODY_PROFILE_TYPES.has(p.partType ?? "") ? (p.diameterMm ?? 0) : 0)),
      1,
    );
    const bodyRadius = bodyDiam / 2;

    const bodyProfileReversed = reversed.filter(p => BODY_PROFILE_TYPES.has(p.partType ?? ""));
    const internalReversed = reversed.filter(p => INTERNAL_TYPES.has(p.partType ?? ""));
    const finPartsArr = reversed.filter(p => p.partType === FIN_TYPE);

    const totalBodyLengthMm = bodyProfileReversed.reduce((sum, p) => sum + (p.lengthMm ?? 0), 0);
    const finMax = Math.max(...drawableParts.map(p => (p.partType === FIN_TYPE ? (p.finSpanMm ?? 50) : 0)), 0);
    const maxExtent = Math.max(totalBodyLengthMm, (bodyDiam + finMax * 2) * 2, 1);
    const fitSize = Math.min(containerWidth, containerHeight) * 0.7;
    const scale = fitSize / maxExtent;

    const faces: (Face3D & { surfaceType: SurfaceType })[] = [];

    const halfLen = (totalBodyLengthMm * scale) / 2;
    let currentZ = -halfLen;

    for (const part of bodyProfileReversed) {
      const len = (part.lengthMm ?? 0) * scale;
      const dummyColor: [number, number, number] = [128, 128, 128];

      if (part.partType === "Nose Cone") {
        const noseFaces = generateNoseConeFaces(
          currentZ,
          len,
          bodyRadius * scale,
          dummyColor,
          part.noseShape ?? undefined,
          part.noseShapeParam ?? undefined,
          0.5,
        );
        for (const f of noseFaces) {
          faces.push({ ...f, surfaceType: "nosecone" });
        }
        const diskFaces = generateDiskFaces(currentZ, bodyRadius * scale, 0, dummyColor, -1, 0.3);
        for (const f of diskFaces) {
          faces.push({ ...f, surfaceType: "base" });
        }
      } else {
        const cylFaces = generateCylinderFaces(currentZ, len, bodyRadius * scale, dummyColor, 3, 0.3);
        for (const f of cylFaces) {
          faces.push({ ...f, surfaceType: "cylinder" });
        }
      }

      currentZ += len;
    }

    // Fin sets
    for (const part of finPartsArr) {
      const finCount = part.finCount ?? 3;
      const rootChord = (part.finRootChordMm ?? 60) * scale;
      const tipChord = (part.finTipChordMm ?? 25) * scale;
      const finSpan = (part.finSpanMm ?? 50) * scale;
      const finSweep = (part.finSweepMm ?? 15) * scale;
      const finShape = part.finShape ?? "Trapezoidal";
      const dummyColor: [number, number, number] = [128, 128, 128];
      const mountType = part.finMountType ?? "Sleeve";
      const finBaseZ = -halfLen;

      if (mountType === "Sleeve") {
        const sleeveLen = rootChord;
        const sleeveR = bodyRadius * scale;
        const sleeveFaces = generateCylinderFaces(finBaseZ, sleeveLen, sleeveR, dummyColor, 2, 0.3);
        for (const f of sleeveFaces) {
          faces.push({ ...f, surfaceType: "cylinder" });
        }
      }

      const tabLen = mountType === "Individual with Tabs" ? (part.finTabLengthMm ?? 0) * scale : 0;
      const tabH = mountType === "Individual with Tabs" ? (part.finTabHeightMm ?? 0) * scale : 0;

      for (let f = 0; f < finCount; f++) {
        const angle = (f / finCount) * Math.PI * 2;
        const finFaces = generateFinFaces(
          finBaseZ,
          bodyRadius * scale,
          rootChord,
          tipChord,
          finSpan,
          finSweep,
          finShape,
          angle,
          dummyColor,
          tabLen,
          tabH,
          0.3,
        );
        for (const ff of finFaces) {
          faces.push({ ...ff, surfaceType: "fin" });
        }
      }
    }

    // Internal parts
    let internalZ = -halfLen;
    for (const part of internalReversed) {
      const len = (part.lengthMm ?? 0) * scale;
      const r = ((part.diameterMm ?? 0) * scale) / 2;
      const dummyColor: [number, number, number] = [128, 128, 128];

      if (part.partType === "Centering Ring") {
        const innerR = part.innerDiameterMm ? (part.innerDiameterMm * scale) / 2 : r * 0.5;
        const ringLen = Math.max(len, 1 * scale);
        const df1 = generateDiskFaces(internalZ, bodyRadius * scale, innerR, dummyColor, -1, 0.3);
        const df2 = generateDiskFaces(internalZ + ringLen, bodyRadius * scale, innerR, dummyColor, 1, 0.3);
        for (const f of df1) faces.push({ ...f, surfaceType: "disk" });
        for (const f of df2) faces.push({ ...f, surfaceType: "disk" });
      } else {
        const cf = generateCylinderFaces(internalZ, len, r, dummyColor, 2, 0.3);
        for (const f of cf) faces.push({ ...f, surfaceType: "cylinder" });
      }

      internalZ += len;
    }

    return {
      faces,
      scale,
      halfLen,
      bodyRadius: bodyRadius * scale,
      realBodyRadiusM: bodyDiam / 2 / 1000, // mm → meters
      realLengthM: totalBodyLengthMm / 1000, // mm → meters
    };
  }, [drawableParts, containerWidth, containerHeight]);

  // Compute pressure coefficients and smooth Z-position-based color mapping
  const pressureMappedFaces = useMemo(() => {
    if (cfdData.faces.length === 0)
      return {
        faces: [] as (Face3D & { cp: number; surfaceType: SurfaceType })[],
        cpMin: 0,
        cpMax: 1,
        dragResult: { cd: 0, cdPressure: 0, cdFriction: 0, cdBase: 0 } as DragResult,
      };

    const rocketLength = cfdData.halfLen * 2;
    const noseZ = cfdData.halfLen; // nose tip (positive Z end)
    const baseZ = -cfdData.halfLen; // base (negative Z end)

    const facesWithCp = cfdData.faces.map(face => {
      // Compute face center
      const center: [number, number, number] = [0, 0, 0];
      for (const v of face.vertices) {
        center[0] += v[0] / face.vertices.length;
        center[1] += v[1] / face.vertices.length;
        center[2] += v[2] / face.vertices.length;
      }

      // Compute face normal if not provided
      let normal: [number, number, number] = face.normal ?? [0, 0, 1];
      if (!face.normal && face.vertices.length >= 3) {
        const a: Vec3 = [
          face.vertices[1][0] - face.vertices[0][0],
          face.vertices[1][1] - face.vertices[0][1],
          face.vertices[1][2] - face.vertices[0][2],
        ];
        const b: Vec3 = [
          face.vertices[2][0] - face.vertices[0][0],
          face.vertices[2][1] - face.vertices[0][1],
          face.vertices[2][2] - face.vertices[0][2],
        ];
        normal = normalize(cross(a, b));
      }

      const cp = computeFaceCp(face.surfaceType, normal, center, atmo, flowConditions.angleOfAttack, rocketLength);

      return { ...face, cp, normal, center };
    });

    // Get Cp range for color mapping
    let cpMin = Infinity;
    let cpMax = -Infinity;
    for (const f of facesWithCp) {
      if (f.cp < cpMin) cpMin = f.cp;
      if (f.cp > cpMax) cpMax = f.cp;
    }

    // Ensure some range
    if (cpMax - cpMin < 0.01) {
      cpMin -= 0.5;
      cpMax += 0.5;
    }

    // Apply smooth Z-position-based gradient for the rocket body
    // Nose tip (max Z) = RED/warm, base (min Z) = BLUE/cool
    // This creates a smooth continuous gradient instead of patchy face-by-face colors
    const coloredFaces = facesWithCp.map(face => {
      // Use Z-position as the primary gradient driver, blended with actual Cp
      const zNorm = rocketLength > 0 ? Math.max(0, Math.min(1, (face.center[2] - baseZ) / (noseZ - baseZ))) : 0.5;

      // Blend: 60% Z-based gradient + 40% actual Cp for physical accuracy
      const cpNorm = (face.cp - cpMin) / (cpMax - cpMin);
      const blended = zNorm * 0.6 + cpNorm * 0.4;

      // For fins, use a leading-edge to trailing-edge gradient
      let finalT = blended;
      if (face.surfaceType === "fin") {
        // Fin Z position relative to the fin's range
        finalT = zNorm * 0.5 + cpNorm * 0.5;
      } else if (face.surfaceType === "base") {
        // Base always cool/blue
        finalT = 0.05;
      }

      const color = cpToColor(finalT * (cpMax - cpMin) + cpMin, cpMin, cpMax);
      return { ...face, color };
    });

    // Compute drag coefficient
    const dragFaces = facesWithCp.map(f => ({
      cp: f.cp,
      normal: f.normal as [number, number, number],
      vertices: f.vertices as [number, number, number][],
      surfaceType: f.surfaceType,
    }));
    const dragResult = computeTotalDragCoefficient(
      dragFaces,
      cfdData.realBodyRadiusM,
      cfdData.realLengthM,
      atmo,
      cfdData.bodyRadius, // scaled body radius for pressure normalisation (same coordinate space as face vertices)
    );

    return { faces: coloredFaces, cpMin, cpMax, dragResult };
  }, [cfdData, atmo, flowConditions.angleOfAttack]);

  // Report drag result to parent
  useEffect(() => {
    if (onDragResult && pressureMappedFaces.dragResult) {
      onDragResult(pressureMappedFaces.dragResult);
    }
  }, [pressureMappedFaces.dragResult, onDragResult]);

  // Compute nose cone fraction for streamline body collision
  const noseFraction = useMemo(() => {
    const reversed = [...drawableParts].reverse();
    const bodyProfileReversed = reversed.filter(p => BODY_PROFILE_TYPES.has(p.partType ?? ""));
    const totalBodyLengthMm = bodyProfileReversed.reduce((sum, p) => sum + (p.lengthMm ?? 0), 0);
    const nosePart = bodyProfileReversed.find(p => p.partType === "Nose Cone");
    if (!nosePart || totalBodyLengthMm <= 0) return 0.3;
    return (nosePart.lengthMm ?? 0) / totalBodyLengthMm;
  }, [drawableParts]);

  // Compute colored streamlines using Rankine body potential flow
  const streamlines = useMemo(() => {
    if (cfdData.bodyRadius <= 0 || cfdData.halfLen <= 0) return [] as StreamlinePoint[][];
    const rocketLength = cfdData.halfLen * 2;
    return computeColoredStreamlines(rocketLength, cfdData.bodyRadius, flowConditions.angleOfAttack, noseFraction);
  }, [cfdData.bodyRadius, cfdData.halfLen, flowConditions.angleOfAttack, noseFraction]);

  // Render loop — rocket body faces + colored streamlines
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = containerWidth * dpr;
    canvas.height = containerHeight * dpr;
    canvas.style.width = `${containerWidth}px`;
    canvas.style.height = `${containerHeight}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Clear
    ctx.fillStyle = "#0F1117";
    ctx.fillRect(0, 0, containerWidth, containerHeight);

    if (pressureMappedFaces.faces.length === 0) return;

    const cx = containerWidth / 2;
    const cy = containerHeight / 2;
    const fov = 600;
    const lightDir = normalize([0.3, -0.5, -0.8]);

    // ─── 1. Render rocket body faces (pressure-colored) ───
    const sortedFaces = pressureMappedFaces.faces
      .map((face, idx) => ({
        face,
        idx,
        depth: faceCentroidZ(face.vertices, rotX, rotY),
      }))
      .sort((a, b) => a.depth - b.depth);

    for (const { face } of sortedFaces) {
      const projected = face.vertices.map(v => projectPoint(v, rotX, rotY, zoom3d, cx, cy, fov));

      const rotatedNormal = face.normal
        ? rotatePoint(face.normal as Vec3, rotX, rotY)
        : (() => {
            const rv = face.vertices.map(v => rotatePoint(v, rotX, rotY));
            if (rv.length >= 3) {
              const a: Vec3 = [rv[1][0] - rv[0][0], rv[1][1] - rv[0][1], rv[1][2] - rv[0][2]];
              const b: Vec3 = [rv[2][0] - rv[0][0], rv[2][1] - rv[0][1], rv[2][2] - rv[0][2]];
              return normalize(cross(a, b));
            }
            return [0, 0, 1] as Vec3;
          })();

      // Backface culling
      if (rotatedNormal[2] > 0.05) continue;

      const baseColor = face.color;
      const rawDot = -dot(rotatedNormal, lightDir);
      const diffuse = Math.max(rawDot, 0);
      const ambient = 0.35;

      const halfVec = normalize([lightDir[0], lightDir[1], lightDir[2] + -1]);
      const specDot = Math.max(-dot(rotatedNormal, halfVec), 0);
      const specularVal = Math.pow(specDot, 32) * 0.15;

      const finalR = Math.min(255, Math.round(baseColor[0] * (ambient + diffuse * 0.6) + 255 * specularVal));
      const finalG = Math.min(255, Math.round(baseColor[1] * (ambient + diffuse * 0.6) + 255 * specularVal));
      const finalB = Math.min(255, Math.round(baseColor[2] * (ambient + diffuse * 0.6) + 255 * specularVal));

      ctx.fillStyle = `rgb(${finalR},${finalG},${finalB})`;
      ctx.beginPath();
      ctx.moveTo(projected[0][0], projected[0][1]);
      for (let i = 1; i < projected.length; i++) {
        ctx.lineTo(projected[i][0], projected[i][1]);
      }
      ctx.closePath();
      ctx.fill();

      // Subtle edge lines
      ctx.strokeStyle = `rgba(${Math.round(finalR * 0.3)},${Math.round(finalG * 0.3)},${Math.round(finalB * 0.3)},0.15)`;
      ctx.lineWidth = 0.3;
      ctx.stroke();
    }

    // ─── 2. Render colored streamlines ───
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 1.8;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    for (const streamline of streamlines) {
      if (streamline.length < 2) continue;

      // Project all points
      const projected = streamline.map(pt => projectPoint([pt.x, pt.y, pt.z] as Vec3, rotX, rotY, zoom3d, cx, cy, fov));

      // Draw segments with varying color based on velocity ratio
      const segLen = 3; // points per color segment
      for (let i = 0; i < streamline.length - 1; i += segLen) {
        const end = Math.min(i + segLen + 1, streamline.length);

        // Average velocity ratio for this segment
        let avgVR = 0;
        for (let j = i; j < end; j++) {
          avgVR += streamline[j].velocityRatio;
        }
        avgVR /= end - i;

        const color = velocityToColor(avgVR);
        ctx.strokeStyle = `rgb(${color[0]},${color[1]},${color[2]})`;

        ctx.beginPath();
        ctx.moveTo(projected[i][0], projected[i][1]);
        for (let j = i + 1; j < end; j++) {
          ctx.lineTo(projected[j][0], projected[j][1]);
        }
        ctx.stroke();
      }
    }

    ctx.globalAlpha = 1.0;

    // ─── 3. Color legend bar ──────────────────────────────
    const legendX = containerWidth - 50;
    const legendTop = 60;
    const legendHeight = containerHeight - 120;
    const legendWidth = 16;

    // Background
    ctx.fillStyle = "rgba(15,17,23,0.75)";
    ctx.strokeStyle = "rgba(255,255,255,0.1)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(legendX - 8, legendTop - 30, legendWidth + 16, legendHeight + 60, 8);
    ctx.fill();
    ctx.stroke();

    // Gradient bar — velocity ratio (red=stag → green=freestream → blue=accelerated)
    const gradientBar = ctx.createLinearGradient(0, legendTop, 0, legendTop + legendHeight);
    gradientBar.addColorStop(0, "rgb(0,68,255)"); // Blue (high velocity) at top
    gradientBar.addColorStop(0.35, "rgb(0,212,255)"); // Cyan
    gradientBar.addColorStop(0.5, "rgb(0,230,100)"); // Green (freestream)
    gradientBar.addColorStop(0.7, "rgb(255,230,0)"); // Yellow
    gradientBar.addColorStop(0.85, "rgb(255,165,0)"); // Orange
    gradientBar.addColorStop(1, "rgb(255,34,0)"); // Red (stagnation) at bottom

    ctx.fillStyle = gradientBar;
    ctx.beginPath();
    ctx.roundRect(legendX, legendTop, legendWidth, legendHeight, 3);
    ctx.fill();

    // Labels
    ctx.fillStyle = "#E8EAED";
    ctx.font = "bold 10px 'DM Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("V/V\u221E", legendX + legendWidth / 2, legendTop - 12);

    ctx.font = "9px 'DM Sans', sans-serif";
    ctx.fillStyle = "#8B8FA3";
    ctx.textAlign = "left";
    ctx.fillText("1.5+", legendX + legendWidth + 4, legendTop + 4);
    ctx.fillText("1.0", legendX + legendWidth + 4, legendTop + legendHeight * 0.5 + 3);
    ctx.fillText("0.0", legendX + legendWidth + 4, legendTop + legendHeight + 4);
  }, [pressureMappedFaces, streamlines, rotX, rotY, zoom3d, containerWidth, containerHeight]);

  // Mouse handlers for orbit
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    isDragging3d.current = true;
    setDragging(true);
    lastMouse.current = { x: e.clientX, y: e.clientY };
  }, []);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!isDragging3d.current) return;
    const dx = e.clientX - lastMouse.current.x;
    const dy = e.clientY - lastMouse.current.y;
    lastMouse.current = { x: e.clientX, y: e.clientY };

    setRotY(prev => prev + dx * 0.008);
    setRotX(prev => {
      const next = prev - dy * 0.008;
      return Math.max(-Math.PI / 2, Math.min(Math.PI / 2, next));
    });
  }, []);

  const handleMouseUp = useCallback(() => {
    isDragging3d.current = false;
    setDragging(false);
  }, []);

  const handleMouseLeave = useCallback(() => {
    if (isDragging3d.current) {
      isDragging3d.current = false;
      setDragging(false);
    }
  }, []);

  return (
    <canvas
      ref={canvasRef}
      style={{
        width: containerWidth,
        height: containerHeight,
        cursor: dragging ? "grabbing" : "grab",
        display: "block",
      }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseLeave}
    />
  );
}

// ─── Main Component ───────────────────────────────────────────────────────

export function RocketPreview({
  parts,
  selectedPartId,
  onSelectPart,
  viewMode,
  stability,
  flowConditions = DEFAULT_FLOW_CONDITIONS,
  onDragResult,
}: RocketPreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { fmtLen } = useUnits();
  const [containerSize, setContainerSize] = useState({
    width: 800,
    height: 500,
  });

  // Zoom state (for 2D SVG mode)
  const [zoom, setZoom] = useState(ZOOM_DEFAULT);

  // Zoom state (for 3D canvas mode)
  const [zoom3d, setZoom3d] = useState(ZOOM_DEFAULT);

  const clamp = (val: number, min: number, max: number) => Math.min(Math.max(val, min), max);

  const handleZoomIn = useCallback(() => {
    setZoom(prev => clamp(prev + ZOOM_STEP, ZOOM_MIN, ZOOM_MAX));
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoom(prev => clamp(prev - ZOOM_STEP, ZOOM_MIN, ZOOM_MAX));
  }, []);

  const handleZoomReset = useCallback(() => {
    setZoom(ZOOM_DEFAULT);
  }, []);

  const handleZoom3dIn = useCallback(() => {
    setZoom3d(prev => clamp(prev + ZOOM_STEP, ZOOM_MIN, ZOOM_MAX));
  }, []);

  const handleZoom3dOut = useCallback(() => {
    setZoom3d(prev => clamp(prev - ZOOM_STEP, ZOOM_MIN, ZOOM_MAX));
  }, []);

  const handleZoom3dReset = useCallback(() => {
    setZoom3d(ZOOM_DEFAULT);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver(entries => {
      for (const entry of entries) {
        setContainerSize({
          width: entry.contentRect.width,
          height: entry.contentRect.height,
        });
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // ─── Filter & compute layout (for 2D SVG) ─────────────────────────────
  const drawableParts = useMemo(() => parts.filter(p => !DEVICE_TYPES.has(p.partType ?? "")), [parts]);

  const layout = useMemo(() => {
    if (drawableParts.length === 0)
      return {
        parts: [] as LayoutPart[],
        bodyParts: [] as LayoutPart[],
        internalParts: [] as LayoutPart[],
        finParts: [] as LayoutPart[],
        totalLength: 0,
        bodyDiameter: 0,
        bodyDiameterScaled: 0,
        scale: 1,
        noseConePart: null as LayoutPart | null,
        engineMountPart: null as LayoutPart | null,
      };

    const reversed = [...drawableParts].reverse();

    const bodyDiam = Math.max(
      ...drawableParts.map(p => (BODY_PROFILE_TYPES.has(p.partType ?? "") ? (p.diameterMm ?? 0) : 0)),
      1,
    );

    const bodyProfileReversed = reversed.filter(p => BODY_PROFILE_TYPES.has(p.partType ?? ""));
    const internalReversed = reversed.filter(p => INTERNAL_TYPES.has(p.partType ?? ""));
    const finPartsRaw = reversed.filter(p => p.partType === FIN_TYPE);

    const totalBodyLengthMm = bodyProfileReversed.reduce((sum, p) => sum + (p.lengthMm ?? 0), 0);
    const finMax = Math.max(...drawableParts.map(p => (p.partType === FIN_TYPE ? (p.finSpanMm ?? 50) : 0)), 0);

    const availableWidth = containerSize.width - CANVAS_PADDING * 2 - 60 - NOZZLE_PROTRUSION;
    const availableHeight = containerSize.height - CANVAS_PADDING * 2 - 80;
    const scaleX = totalBodyLengthMm > 0 ? availableWidth / totalBodyLengthMm : 1;
    const totalHeightMm = bodyDiam + finMax * 2;
    const scaleY = totalHeightMm > 0 ? availableHeight / totalHeightMm : 1;
    const scale = Math.min(scaleX, scaleY, 2.5);

    let currentX = 0;
    const bodyParts: LayoutPart[] = bodyProfileReversed.map(p => {
      const w = (p.lengthMm ?? 0) * scale;
      const lp: LayoutPart = {
        partId: p.partId,
        partType: p.partType ?? "Body Tube",
        partName: p.partName ?? "",
        lengthMm: p.lengthMm ?? 0,
        diameterMm: bodyDiam,
        x: currentX,
        w,
        finShape: p.finShape ?? undefined,
        finRootChordMm: (p.finRootChordMm ?? 60) * scale,
        finTipChordMm: (p.finTipChordMm ?? 25) * scale,
        finSpanMm: (p.finSpanMm ?? 50) * scale,
        finSweepMm: (p.finSweepMm ?? 15) * scale,
        finCount: p.finCount ?? 3,
        innerDiameterScaled: (p.innerDiameterMm ?? 0) * scale,
        thicknessScaled: (p.thicknessMm ?? 0) * scale,
        originalDiameterMm: p.diameterMm ?? 0,
        noseShape: p.noseShape ?? undefined,
        noseShapeParam: p.noseShapeParam ?? undefined,
        material: p.material ?? undefined,
        finMountType: p.finMountType ?? undefined,
        finTabLengthMm: (p.finTabLengthMm ?? 0) * scale,
        finTabHeightMm: (p.finTabHeightMm ?? 0) * scale,
      };
      currentX += w;
      return lp;
    });

    const totalLength = currentX;
    const bodyDiameterScaled = bodyDiam * scale;

    // Find body tube junction positions for coupler placement
    const bodyJunctions: number[] = [];
    for (let i = 1; i < bodyParts.length; i++) {
      if (bodyParts[i].partType !== "Nose Cone") {
        bodyJunctions.push(bodyParts[i].x);
      }
    }

    let internalX = 0;
    let junctionIdx = 0;
    const internalParts: LayoutPart[] = internalReversed.map(p => {
      const w = (p.lengthMm ?? 0) * scale;
      const posRef = (p.positionReference as string) ?? "After previous part";
      const posMm = p.positionMm ?? 0;

      // Compute X position based on position reference
      let xPos = internalX;
      if (posRef === "Top of rocket" || posRef === "Absolute from nose tip") {
        // Position from nose tip (right side) — convert to left-origin X
        xPos = totalLength - posMm * scale;
      } else if (posRef === "Bottom of rocket") {
        // Position from tail (left side)
        xPos = posMm * scale;
      } else if (p.partType === "Coupler" && bodyJunctions.length > junctionIdx) {
        // Couplers default to body tube junctions
        xPos = bodyJunctions[junctionIdx] - w / 2;
        junctionIdx++;
      } else {
        // "After previous part" — stack sequentially
        xPos = internalX;
        internalX += w;
      }

      const lp: LayoutPart = {
        partId: p.partId,
        partType: p.partType ?? "Inner Body Tube",
        partName: p.partName ?? "",
        lengthMm: p.lengthMm ?? 0,
        diameterMm: p.diameterMm ?? 0,
        x: xPos,
        w,
        finShape: undefined,
        finRootChordMm: 0,
        finTipChordMm: 0,
        finSpanMm: 0,
        finSweepMm: 0,
        finCount: 0,
        innerDiameterScaled: (p.innerDiameterMm ?? 0) * scale,
        thicknessScaled: (p.thicknessMm ?? 0) * scale,
        originalDiameterMm: p.diameterMm ?? 0,
        noseShape: undefined,
        noseShapeParam: undefined,
        material: p.material ?? undefined,
        finMountType: undefined,
        finTabLengthMm: 0,
        finTabHeightMm: 0,
      };
      return lp;
    });

    // Fin parts — positioned based on positionReference or at tail by default
    const finParts: LayoutPart[] = finPartsRaw.map(p => {
      const rootChordScaled = (p.finRootChordMm ?? 60) * scale;
      const posRef = (p.positionReference as string) ?? "After previous part";
      const posMm = p.positionMm ?? 0;

      let finX = 0; // Default: tail
      if (posRef === "Top of rocket" || posRef === "Absolute from nose tip") {
        // posMm is distance from nose tip to the fin leading edge
        finX = totalLength - posMm * scale;
      } else if (posRef === "Bottom of rocket") {
        finX = posMm * scale;
      }
      // "After previous part" keeps finX = 0 (tail)

      return {
        partId: p.partId,
        partType: FIN_TYPE,
        partName: p.partName ?? "",
        lengthMm: p.lengthMm ?? 0,
        diameterMm: bodyDiam,
        x: finX,
        w: rootChordScaled,
        finShape: p.finShape ?? "Trapezoidal",
        finRootChordMm: rootChordScaled,
        finTipChordMm: (p.finTipChordMm ?? 25) * scale,
        finSpanMm: (p.finSpanMm ?? 50) * scale,
        finSweepMm: (p.finSweepMm ?? 15) * scale,
        finCount: p.finCount ?? 3,
        innerDiameterScaled: 0,
        thicknessScaled: 0,
        originalDiameterMm: bodyDiam,
        noseShape: undefined,
        noseShapeParam: undefined,
        material: p.material ?? undefined,
        finMountType: p.finMountType ?? "Sleeve",
        finTabLengthMm: (p.finTabLengthMm ?? 0) * scale,
        finTabHeightMm: (p.finTabHeightMm ?? 0) * scale,
      };
    });

    const noseConePart = bodyParts.find(p => p.partType === "Nose Cone") ?? null;
    const engineMountPart = null;

    return {
      parts: [...bodyParts, ...internalParts, ...finParts],
      bodyParts,
      internalParts,
      finParts,
      totalLength,
      bodyDiameter: bodyDiam,
      bodyDiameterScaled,
      scale,
      noseConePart,
      engineMountPart,
    };
  }, [drawableParts, containerSize]);

  const svgWidth = containerSize.width;
  const svgHeight = containerSize.height;
  const centerY = svgHeight / 2;
  const halfBody = layout.bodyDiameterScaled / 2;

  const totalRocketExtent = layout.totalLength + NOZZLE_PROTRUSION;
  const startX = Math.max(NOZZLE_PROTRUSION + 20, (svgWidth - totalRocketExtent) / 2 + NOZZLE_PROTRUSION);

  // ─── Build the outer body silhouette path (2D) ─────────────────────────
  const bodySilhouette = useMemo(() => {
    if (layout.bodyParts.length === 0) return "";

    const nose = layout.noseConePart;
    const tailX = startX;
    const topY = centerY - halfBody;
    const botY = centerY + halfBody;

    let d = "";

    if (nose) {
      const noseLeftX = startX + nose.x;
      const noseTipX = noseLeftX + nose.w;
      const shape = nose.noseShape ?? "Ogive";

      d += `M ${tailX} ${topY} `;
      d += `L ${noseLeftX} ${topY} `;

      switch (shape) {
        case "Conical":
          d += `L ${noseTipX} ${centerY} `;
          break;

        case "Elliptical":
          d += `A ${nose.w} ${halfBody} 0 0 1 ${noseTipX} ${centerY} `;
          break;

        case "Parabolic": {
          const cpPar1X = noseLeftX + nose.w * 0.65;
          const cpPar2X = noseLeftX + nose.w * 0.92;
          d += `C ${cpPar1X} ${topY}, ${cpPar2X} ${centerY - halfBody * 0.3}, ${noseTipX} ${centerY} `;
          break;
        }

        case "Power Series": {
          const n = nose.noseShapeParam ?? 0.75;
          const steps = 20;
          for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            const xPos = noseLeftX + nose.w * t;
            const r = halfBody * Math.pow(1 - t, n);
            d += `L ${xPos} ${centerY - r} `;
          }
          break;
        }

        case "Haack Series": {
          const C = nose.noseShapeParam ?? 0.33;
          const steps = 20;
          for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            const theta = Math.acos(1 - 2 * t);
            const rRatio =
              Math.sqrt(theta - Math.sin(2 * theta) / 2 + C * Math.pow(Math.sin(theta), 3)) / Math.sqrt(Math.PI);
            const r = halfBody * Math.min(rRatio, 1);
            const xPos = noseLeftX + nose.w * t;
            d += `L ${xPos} ${centerY - r} `;
          }
          break;
        }

        case "Von Karman": {
          const steps = 20;
          for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            const theta = Math.acos(1 - 2 * t);
            const rRatio = Math.sqrt((theta - Math.sin(2 * theta) / 2) / Math.PI);
            const r = halfBody * (rRatio > 1 ? 1 : rRatio);
            const xPos = noseLeftX + nose.w * t;
            d += `L ${xPos} ${centerY - r} `;
          }
          break;
        }

        case "Bi-Conic": {
          const midX = noseLeftX + nose.w * 0.5;
          const midR = halfBody * 0.4;
          d += `L ${midX} ${centerY - midR} `;
          d += `L ${noseTipX} ${centerY} `;
          break;
        }

        default: {
          const cp1X = noseLeftX + nose.w * 0.55;
          const cp2X = noseLeftX + nose.w * 0.85;
          d += `C ${cp1X} ${topY}, ${cp2X} ${centerY - halfBody * 0.15}, ${noseTipX} ${centerY} `;
          break;
        }
      }

      // Bottom half (mirror)
      switch (shape) {
        case "Conical":
          d += `L ${noseLeftX} ${botY} `;
          break;

        case "Elliptical":
          d += `A ${nose.w} ${halfBody} 0 0 1 ${noseLeftX} ${botY} `;
          break;

        case "Parabolic": {
          const cpPar1X = noseLeftX + nose.w * 0.65;
          const cpPar2X = noseLeftX + nose.w * 0.92;
          d += `C ${cpPar2X} ${centerY + halfBody * 0.3}, ${cpPar1X} ${botY}, ${noseLeftX} ${botY} `;
          break;
        }

        case "Power Series": {
          const n = nose.noseShapeParam ?? 0.75;
          const steps = 20;
          for (let i = steps - 1; i >= 0; i--) {
            const t = i / steps;
            const xPos = noseLeftX + nose.w * t;
            const r = halfBody * Math.pow(1 - t, n);
            d += `L ${xPos} ${centerY + r} `;
          }
          break;
        }

        case "Haack Series": {
          const C = nose.noseShapeParam ?? 0.33;
          const steps = 20;
          for (let i = steps - 1; i >= 0; i--) {
            const t = i / steps;
            if (t === 0) {
              d += `L ${noseLeftX} ${botY} `;
            } else {
              const theta = Math.acos(1 - 2 * t);
              const rRatio =
                Math.sqrt(theta - Math.sin(2 * theta) / 2 + C * Math.pow(Math.sin(theta), 3)) / Math.sqrt(Math.PI);
              const r = halfBody * (rRatio > 1 ? 1 : rRatio);
              const xPos = noseLeftX + nose.w * t;
              d += `L ${xPos} ${centerY + r} `;
            }
          }
          break;
        }

        case "Von Karman": {
          const steps = 20;
          for (let i = steps - 1; i >= 0; i--) {
            const t = i / steps;
            if (t === 0) {
              d += `L ${noseLeftX} ${botY} `;
            } else {
              const theta = Math.acos(1 - 2 * t);
              const rRatio = Math.sqrt((theta - Math.sin(2 * theta) / 2) / Math.PI);
              const r = halfBody * (rRatio > 1 ? 1 : rRatio);
              const xPos = noseLeftX + nose.w * t;
              d += `L ${xPos} ${centerY + r} `;
            }
          }
          break;
        }

        case "Bi-Conic": {
          const midX = noseLeftX + nose.w * 0.5;
          const midR = halfBody * 0.4;
          d += `L ${midX} ${centerY + midR} `;
          d += `L ${noseLeftX} ${botY} `;
          break;
        }

        default: {
          const cp1X = noseLeftX + nose.w * 0.55;
          const cp2X = noseLeftX + nose.w * 0.85;
          d += `C ${cp2X} ${centerY + halfBody * 0.15}, ${cp1X} ${botY}, ${noseLeftX} ${botY} `;
          break;
        }
      }

      d += `L ${tailX} ${botY} `;
    } else {
      const bodyEnd = startX + layout.totalLength;
      d += `M ${tailX} ${topY} `;
      d += `L ${bodyEnd} ${topY} `;
      d += `L ${bodyEnd} ${botY} `;
      d += `L ${tailX} ${botY} `;
    }
    d += "Z";
    return d;
  }, [layout, startX, centerY, halfBody]);

  // ─── Render fins (2D) — with optional fin tabs ────────────────────────
  const renderFin = useCallback(
    (shape: string, bodyEdgeY: number, direction: number, part: LayoutPart, stroke: string, fill: string) => {
      const leftX = startX + part.x;
      const rightX = leftX + part.w;
      const rootChord = Math.min(part.finRootChordMm, part.w || part.finRootChordMm);
      const tipChord = part.finTipChordMm;
      const span = part.finSpanMm;
      const sweep = part.finSweepMm;

      const rootRight = rightX;
      const rootLeft = rootRight - rootChord;
      const tipRight = rootRight - sweep;
      const tipLeft = tipRight - tipChord;
      const tipY = bodyEdgeY + span * direction;

      const mountType = part.finMountType ?? "Sleeve";
      const tabLen = part.finTabLengthMm;
      const tabH = part.finTabHeightMm;
      const showTabs = mountType === "Individual with Tabs" && tabLen > 0 && tabH > 0;

      let finPath: React.ReactElement;

      switch (shape) {
        case "Elliptical": {
          // Half-ellipse: use cubic Bezier to approximate an elliptical arc
          // The magic number 0.5522847 makes a cubic Bezier closely approximate a quarter circle/ellipse
          const k = 0.5522847;
          const halfChord = rootChord / 2;
          const midX = (rootLeft + rootRight) / 2;
          finPath = (
            <path
              d={`M ${rootLeft} ${bodyEdgeY}
                  C ${rootLeft} ${bodyEdgeY + span * direction * k},
                    ${midX - halfChord * k} ${tipY},
                    ${midX} ${tipY}
                  C ${midX + halfChord * k} ${tipY},
                    ${rootRight} ${bodyEdgeY + span * direction * k},
                    ${rootRight} ${bodyEdgeY}
                  Z`}
              fill={fill}
              stroke={stroke}
              strokeWidth={STROKE_WIDTH}
              strokeLinejoin="round"
            />
          );
          break;
        }
        case "Swept":
          finPath = (
            <path
              d={`M ${rootLeft} ${bodyEdgeY}
                  L ${tipRight} ${tipY}
                  L ${rootRight} ${bodyEdgeY}
                  Z`}
              fill={fill}
              stroke={stroke}
              strokeWidth={STROKE_WIDTH}
              strokeLinejoin="round"
            />
          );
          break;
        case "Rectangular":
          finPath = (
            <path
              d={`M ${rootLeft} ${bodyEdgeY}
                  L ${rootLeft} ${tipY}
                  L ${rootRight} ${tipY}
                  L ${rootRight} ${bodyEdgeY}
                  Z`}
              fill={fill}
              stroke={stroke}
              strokeWidth={STROKE_WIDTH}
              strokeLinejoin="round"
            />
          );
          break;
        default:
          finPath = (
            <path
              d={`M ${rootLeft} ${bodyEdgeY}
                  L ${tipLeft} ${tipY}
                  L ${tipRight} ${tipY}
                  L ${rootRight} ${bodyEdgeY}
                  Z`}
              fill={fill}
              stroke={stroke}
              strokeWidth={STROKE_WIDTH}
              strokeLinejoin="round"
            />
          );
          break;
      }

      // Draw fin tab — a small rectangle extending inward (opposite direction from fin)
      let tabElement: React.ReactElement | null = null;
      if (showTabs) {
        const tabCenter = (rootLeft + rootRight) / 2;
        const tabHalfLen = tabLen / 2;
        const tabInnerY = bodyEdgeY - tabH * direction; // extends inward (opposite to fin)
        tabElement = (
          <rect
            x={tabCenter - tabHalfLen}
            y={Math.min(bodyEdgeY, tabInnerY)}
            width={tabLen}
            height={Math.abs(tabH)}
            fill="none"
            stroke={stroke}
            strokeWidth={1.5}
          />
        );
      }

      return (
        <g>
          {finPath}
          {tabElement}
        </g>
      );
    },
    [startX],
  );

  // ─── Render internal parts (2D) ────────────────────────────────────────
  const renderInternalParts = useCallback(() => {
    return layout.internalParts.map(part => {
      const leftX = startX + part.x;
      const diamScaled = part.diameterMm * layout.scale;
      const halfD = diamScaled / 2;
      const partStroke = getPartStroke(part.partType);

      switch (part.partType) {
        case "Inner Body Tube":
          return (
            <g key={part.partId}>
              {/* Top line */}
              <line
                x1={leftX}
                y1={centerY - halfD}
                x2={leftX + part.w}
                y2={centerY - halfD}
                stroke={partStroke}
                strokeWidth={1.5}
              />
              {/* Bottom line */}
              <line
                x1={leftX}
                y1={centerY + halfD}
                x2={leftX + part.w}
                y2={centerY + halfD}
                stroke={partStroke}
                strokeWidth={1.5}
              />
              {/* Left vertical end line */}
              <line
                x1={leftX}
                y1={centerY - halfD}
                x2={leftX}
                y2={centerY + halfD}
                stroke={partStroke}
                strokeWidth={1.5}
              />
              {/* Right vertical end line */}
              <line
                x1={leftX + part.w}
                y1={centerY - halfD}
                x2={leftX + part.w}
                y2={centerY + halfD}
                stroke={partStroke}
                strokeWidth={1.5}
              />
            </g>
          );
        case "Coupler":
          return (
            <g key={part.partId}>
              {/* Top line */}
              <line
                x1={leftX}
                y1={centerY - halfD}
                x2={leftX + part.w}
                y2={centerY - halfD}
                stroke={partStroke}
                strokeWidth={1.5}
              />
              {/* Bottom line */}
              <line
                x1={leftX}
                y1={centerY + halfD}
                x2={leftX + part.w}
                y2={centerY + halfD}
                stroke={partStroke}
                strokeWidth={1.5}
              />
              {/* Left vertical end line */}
              <line
                x1={leftX}
                y1={centerY - halfD}
                x2={leftX}
                y2={centerY + halfD}
                stroke={partStroke}
                strokeWidth={1.5}
              />
              {/* Right vertical end line */}
              <line
                x1={leftX + part.w}
                y1={centerY - halfD}
                x2={leftX + part.w}
                y2={centerY + halfD}
                stroke={partStroke}
                strokeWidth={1.5}
              />
            </g>
          );
        case "Centering Ring": {
          const innerHalf = part.innerDiameterScaled ? part.innerDiameterScaled / 2 : halfD * 0.5;
          const ringWidth = Math.max(part.w, 4);
          const ringX = leftX + (part.w - ringWidth) / 2;
          const topHeight = halfBody - innerHalf;
          const botHeight = halfBody - innerHalf;
          return (
            <g key={part.partId}>
              {topHeight > 0 && (
                <rect
                  x={ringX}
                  y={centerY - halfBody}
                  width={ringWidth}
                  height={topHeight}
                  fill="none"
                  stroke={partStroke}
                  strokeWidth={1.5}
                />
              )}
              {botHeight > 0 && (
                <rect
                  x={ringX}
                  y={centerY + innerHalf}
                  width={ringWidth}
                  height={botHeight}
                  fill="none"
                  stroke={partStroke}
                  strokeWidth={1.5}
                />
              )}
              <line
                x1={ringX + ringWidth / 2}
                y1={centerY - innerHalf}
                x2={ringX + ringWidth / 2}
                y2={centerY + innerHalf}
                stroke={partStroke}
                strokeWidth={1.0}
                opacity={0.6}
              />
            </g>
          );
        }
        case "Ballast Holder": {
          // Solid filled rectangle — short body tube that is fully filled
          const ballastHalfD = Math.min(halfD, halfBody);
          return (
            <g key={part.partId}>
              <rect
                x={leftX}
                y={centerY - ballastHalfD}
                width={part.w}
                height={ballastHalfD * 2}
                fill="#5A5A64"
                stroke={partStroke}
                strokeWidth={1.5}
              />
              {/* Cross-hatch pattern to indicate solid mass */}
              <line
                x1={leftX}
                y1={centerY - ballastHalfD}
                x2={leftX + part.w}
                y2={centerY + ballastHalfD}
                stroke={partStroke}
                strokeWidth={0.8}
                opacity={0.4}
              />
              <line
                x1={leftX + part.w}
                y1={centerY - ballastHalfD}
                x2={leftX}
                y2={centerY + ballastHalfD}
                stroke={partStroke}
                strokeWidth={0.8}
                opacity={0.4}
              />
            </g>
          );
        }
        default:
          return null;
      }
    });
  }, [layout, startX, centerY, halfBody]);

  // ─── Part boundaries (2D) ──────────────────────────────────────────────
  const renderPartBoundaries = useCallback(() => {
    return layout.bodyParts.slice(1).map(part => {
      const bx = startX + part.x;
      if (part.partType === "Nose Cone") return null;
      return (
        <line
          key={`boundary-${part.partId}`}
          x1={bx}
          y1={centerY - halfBody + 2}
          x2={bx}
          y2={centerY + halfBody - 2}
          stroke="rgba(255,255,255,0.06)"
          strokeWidth={1.0}
          strokeDasharray="4 3"
        />
      );
    });
  }, [layout, startX, centerY, halfBody]);

  // ─── Parachute icon (2D) — draw in the body tube area ─────────────────
  const renderParachuteIcons = useCallback(() => {
    const parachuteParts = parts.filter(p => p.partType === "Parachute");
    if (parachuteParts.length === 0) return null;

    // Place the parachute icon centered in the body
    return parachuteParts.map(part => {
      // Default: center of the rocket body
      const cx2 = startX + layout.totalLength * 0.5;
      const cy2 = centerY;
      const r = Math.min(halfBody * 0.3, 15);
      return (
        <g key={`chute-${part.partId}`} opacity={0.35}>
          <path
            d={`M ${cx2 - r} ${cy2}
                A ${r} ${r} 0 0 1 ${cx2 + r} ${cy2}`}
            fill="none"
            stroke={STROKE_DEFAULT}
            strokeWidth={1.5}
          />
          <line x1={cx2 - r} y1={cy2} x2={cx2} y2={cy2 + r * 1.3} stroke={STROKE_DEFAULT} strokeWidth={1.5} />
          <line x1={cx2 + r} y1={cy2} x2={cx2} y2={cy2 + r * 1.3} stroke={STROKE_DEFAULT} strokeWidth={1.5} />
        </g>
      );
    });
  }, [parts, startX, layout.totalLength, centerY, halfBody]);

  // ─── Build nose cone fill path (reusable for overlays) ──────────────────
  const buildNoseFillPath = useCallback(
    (part: LayoutPart) => {
      const leftX = startX + part.x;
      const tipX = leftX + part.w;
      const topY = centerY - halfBody;
      const botY = centerY + halfBody;
      const shape = part.noseShape ?? "Ogive";

      let d = `M ${leftX} ${topY} `;

      // Top half
      switch (shape) {
        case "Conical":
          d += `L ${tipX} ${centerY} `;
          break;
        case "Elliptical":
          d += `A ${part.w} ${halfBody} 0 0 1 ${tipX} ${centerY} `;
          break;
        case "Parabolic":
          d += `C ${leftX + part.w * 0.65} ${topY}, ${leftX + part.w * 0.92} ${centerY - halfBody * 0.3}, ${tipX} ${centerY} `;
          break;
        case "Power Series": {
          const n = part.noseShapeParam ?? 0.75;
          const steps = 20;
          for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            d += `L ${leftX + part.w * t} ${centerY - halfBody * Math.pow(1 - t, n)} `;
          }
          break;
        }
        case "Haack Series": {
          const C = part.noseShapeParam ?? 0.33;
          const steps = 20;
          for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            const theta = Math.acos(1 - 2 * t);
            const rRatio =
              Math.sqrt(theta - Math.sin(2 * theta) / 2 + C * Math.pow(Math.sin(theta), 3)) / Math.sqrt(Math.PI);
            const r = halfBody * Math.min(rRatio, 1);
            d += `L ${leftX + part.w * t} ${centerY - r} `;
          }
          break;
        }
        case "Von Karman": {
          const steps = 20;
          for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            const theta = Math.acos(1 - 2 * t);
            const rRatio = Math.sqrt((theta - Math.sin(2 * theta) / 2) / Math.PI);
            const r = halfBody * Math.min(rRatio, 1);
            d += `L ${leftX + part.w * t} ${centerY - r} `;
          }
          break;
        }
        case "Bi-Conic":
          d += `L ${leftX + part.w * 0.5} ${centerY - halfBody * 0.4} L ${tipX} ${centerY} `;
          break;
        default: {
          const cp1X = leftX + part.w * 0.55;
          const cp2X = leftX + part.w * 0.85;
          d += `C ${cp1X} ${topY}, ${cp2X} ${centerY - halfBody * 0.15}, ${tipX} ${centerY} `;
          break;
        }
      }

      // Bottom half (mirror)
      switch (shape) {
        case "Conical":
          d += `L ${leftX} ${botY} `;
          break;
        case "Elliptical":
          d += `A ${part.w} ${halfBody} 0 0 1 ${leftX} ${botY} `;
          break;
        case "Parabolic":
          d += `C ${leftX + part.w * 0.92} ${centerY + halfBody * 0.3}, ${leftX + part.w * 0.65} ${botY}, ${leftX} ${botY} `;
          break;
        case "Power Series": {
          const n = part.noseShapeParam ?? 0.75;
          const steps = 20;
          for (let i = steps - 1; i >= 0; i--) {
            const t = i / steps;
            d += `L ${leftX + part.w * t} ${centerY + halfBody * Math.pow(1 - t, n)} `;
          }
          break;
        }
        case "Haack Series": {
          const C = part.noseShapeParam ?? 0.33;
          const steps = 20;
          for (let i = steps - 1; i >= 0; i--) {
            const t = i / steps;
            if (t === 0) {
              d += `L ${leftX} ${botY} `;
            } else {
              const theta = Math.acos(1 - 2 * t);
              const rRatio =
                Math.sqrt(theta - Math.sin(2 * theta) / 2 + C * Math.pow(Math.sin(theta), 3)) / Math.sqrt(Math.PI);
              const r = halfBody * Math.min(rRatio, 1);
              d += `L ${leftX + part.w * t} ${centerY + r} `;
            }
          }
          break;
        }
        case "Von Karman": {
          const steps = 20;
          for (let i = steps - 1; i >= 0; i--) {
            const t = i / steps;
            if (t === 0) {
              d += `L ${leftX} ${botY} `;
            } else {
              const theta = Math.acos(1 - 2 * t);
              const rRatio = Math.sqrt((theta - Math.sin(2 * theta) / 2) / Math.PI);
              const r = halfBody * Math.min(rRatio, 1);
              d += `L ${leftX + part.w * t} ${centerY + r} `;
            }
          }
          break;
        }
        case "Bi-Conic":
          d += `L ${leftX + part.w * 0.5} ${centerY + halfBody * 0.4} L ${leftX} ${botY} `;
          break;
        default: {
          const cp1X = leftX + part.w * 0.55;
          const cp2X = leftX + part.w * 0.85;
          d += `C ${cp2X} ${centerY + halfBody * 0.15}, ${cp1X} ${botY}, ${leftX} ${botY} `;
          break;
        }
      }

      d += "Z";
      return d;
    },
    [startX, centerY, halfBody],
  );

  // ─── Dimension lines (2D) ──────────────────────────────────────────────
  const renderDimensionLines = useCallback(
    (part: LayoutPart, isBody: boolean) => {
      const leftX = startX + part.x;
      const rightX = leftX + part.w;
      const displayDiam = isBody ? layout.bodyDiameter : part.originalDiameterMm;
      const halfH = isBody ? halfBody : (part.diameterMm * layout.scale) / 2;

      const dimY = centerY + halfBody + DIM_OFFSET + 20;

      return (
        <g opacity={0.8}>
          <line x1={leftX} y1={dimY} x2={rightX} y2={dimY} stroke={DIM_COLOR} strokeWidth={1.2} />
          <line x1={leftX} y1={dimY - 4} x2={leftX} y2={dimY + 4} stroke={DIM_COLOR} strokeWidth={1.2} />
          <line x1={rightX} y1={dimY - 4} x2={rightX} y2={dimY + 4} stroke={DIM_COLOR} strokeWidth={1.2} />
          <line
            x1={leftX}
            y1={centerY + halfBody + 2}
            x2={leftX}
            y2={dimY - 2}
            stroke={DIM_COLOR}
            strokeWidth={1.0}
            strokeDasharray="2 2"
            opacity={0.4}
          />
          <line
            x1={rightX}
            y1={centerY + halfBody + 2}
            x2={rightX}
            y2={dimY - 2}
            stroke={DIM_COLOR}
            strokeWidth={1.0}
            strokeDasharray="2 2"
            opacity={0.4}
          />
          <text
            x={(leftX + rightX) / 2}
            y={dimY + 14}
            fill={DIM_COLOR}
            fontSize={11}
            fontFamily="'DM Sans', sans-serif"
            textAnchor="middle"
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            {fmtLen(part.lengthMm)}
          </text>
          <line
            x1={leftX - 12}
            y1={centerY - halfH}
            x2={leftX - 12}
            y2={centerY + halfH}
            stroke={DIM_COLOR}
            strokeWidth={1.2}
          />
          <line
            x1={leftX - 16}
            y1={centerY - halfH}
            x2={leftX - 8}
            y2={centerY - halfH}
            stroke={DIM_COLOR}
            strokeWidth={1.2}
          />
          <line
            x1={leftX - 16}
            y1={centerY + halfH}
            x2={leftX - 8}
            y2={centerY + halfH}
            stroke={DIM_COLOR}
            strokeWidth={1.2}
          />
          <text
            x={leftX - 18}
            y={centerY}
            fill={DIM_COLOR}
            fontSize={10}
            fontFamily="'DM Sans', sans-serif"
            textAnchor="end"
            dominantBaseline="middle"
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            {fmtLen(displayDiam)}
          </text>
        </g>
      );
    },
    [startX, centerY, halfBody, layout, fmtLen],
  );

  // ─── Zoom controls (shared style, different handlers per mode) ────────
  const renderZoomControls = (currentZoom: number, onIn: () => void, onOut: () => void, onReset: () => void) => (
    <div
      className="absolute bottom-3 right-3 z-10 flex items-center gap-1.5 rounded-lg px-1.5 py-1"
      style={{
        background: "#1A1D27",
        border: "1px solid rgba(255,255,255,0.06)",
      }}
    >
      <button
        onClick={onOut}
        className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-white/[0.08]"
        style={{ color: "#8B8FA3" }}
        aria-label="Zoom out"
      >
        <ZoomOut className="h-3.5 w-3.5" />
      </button>
      <span
        className="min-w-[40px] select-none text-center text-xs font-medium"
        style={{ color: "#E8EAED", fontFamily: "'DM Sans', sans-serif", fontVariantNumeric: "tabular-nums" }}
      >
        {Math.round(currentZoom * 100)}%
      </span>
      <button
        onClick={onIn}
        className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-white/[0.08]"
        style={{ color: "#8B8FA3" }}
        aria-label="Zoom in"
      >
        <ZoomIn className="h-3.5 w-3.5" />
      </button>
      <div className="mx-0.5 h-4 w-px" style={{ background: "rgba(255,255,255,0.06)" }} />
      <button
        onClick={onReset}
        className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-white/[0.08]"
        style={{ color: "#8B8FA3" }}
        aria-label="Reset zoom"
      >
        <RotateCcw className="h-3.5 w-3.5" />
      </button>
    </div>
  );

  // ─── Empty state ──────────────────────────────────────────────────────
  if (drawableParts.length === 0) {
    return (
      <div ref={containerRef} className="relative flex h-full items-center justify-center bg-obsidian">
        <div className="text-center">
          <p className="text-sm font-medium text-text-secondary/40">Rocket preview</p>
          <p className="mt-1 text-xs text-text-secondary/60">Add parts to see the schematic</p>
        </div>
      </div>
    );
  }

  // ─── 3D Canvas View ───────────────────────────────────────────────────
  if (viewMode === "3d") {
    return (
      <div
        ref={containerRef}
        className="relative flex h-full items-center justify-center overflow-hidden bg-obsidian outline-none"
        aria-label="3D rocket preview — drag to orbit"
      >
        <Rocket3DCanvas
          parts={parts}
          containerWidth={containerSize.width}
          containerHeight={containerSize.height}
          zoom3d={zoom3d}
        />
        <div
          className="pointer-events-none absolute bottom-3 left-3 z-10 select-none rounded-md px-2.5 py-1.5 text-xs"
          style={{
            background: "rgba(26, 29, 39, 0.8)",
            border: "1px solid rgba(255,255,255,0.06)",
            color: "#8B8FA3",
            fontFamily: "'DM Sans', sans-serif",
          }}
        >
          Drag to orbit
        </div>
        {renderZoomControls(zoom3d, handleZoom3dIn, handleZoom3dOut, handleZoom3dReset)}
      </div>
    );
  }

  // ─── CFD Canvas View ──────────────────────────────────────────────────
  if (viewMode === "cfd") {
    return (
      <div
        ref={containerRef}
        className="relative flex h-full items-center justify-center overflow-hidden bg-obsidian outline-none"
        aria-label="CFD pressure visualization — drag to orbit"
      >
        <CfdCanvas
          parts={parts}
          containerWidth={containerSize.width}
          containerHeight={containerSize.height}
          zoom3d={zoom3d}
          flowConditions={flowConditions}
          onDragResult={onDragResult}
        />
        <div
          className="pointer-events-none absolute bottom-3 left-3 z-10 select-none rounded-md px-2.5 py-1.5 text-xs"
          style={{
            background: "rgba(26, 29, 39, 0.8)",
            border: "1px solid rgba(255,255,255,0.06)",
            color: "#8B8FA3",
            fontFamily: "'DM Sans', sans-serif",
          }}
        >
          Drag to orbit &bull; Pressure mapped
        </div>
        {renderZoomControls(zoom3d, handleZoom3dIn, handleZoom3dOut, handleZoom3dReset)}
      </div>
    );
  }

  // ─── 2D SVG View ──────────────────────────────────────────────────────
  const svgElement = (
    <svg
      width={Math.max(svgWidth, containerSize.width)}
      height={svgHeight}
      viewBox={`0 0 ${Math.max(svgWidth, containerSize.width)} ${svgHeight}`}
      className="block"
      aria-hidden="true"
    >
      <defs>
        <pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M 24 0 L 0 0 0 24" fill="none" stroke="rgba(255,255,255,0.02)" strokeWidth="0.75" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#grid)" />

      {/* Center axis line */}
      <line
        x1={startX - NOZZLE_PROTRUSION - 10}
        y1={centerY}
        x2={startX + layout.totalLength + 20}
        y2={centerY}
        stroke="rgba(255,255,255,0.06)"
        strokeWidth={1.0}
        strokeDasharray="8 4"
      />

      {/* Click regions for body-profile parts */}
      {layout.bodyParts.map(part => (
        <rect
          key={`hit-body-${part.partId}`}
          x={startX + part.x}
          y={0}
          width={part.w}
          height={svgHeight}
          fill="transparent"
          cursor="pointer"
          onClick={() => onSelectPart(part.partId)}
        />
      ))}
      {/* Click regions for internal parts */}
      {layout.internalParts.map(part => (
        <rect
          key={`hit-int-${part.partId}`}
          x={startX + part.x}
          y={centerY - (part.diameterMm * layout.scale) / 2}
          width={part.w}
          height={part.diameterMm * layout.scale}
          fill="transparent"
          cursor="pointer"
          onClick={() => onSelectPart(part.partId)}
        />
      ))}

      {/* Per-part colored border segments */}
      {layout.bodyParts.map(part => {
        const stroke = getPartStroke(part.partType);
        if (part.partType === "Nose Cone") {
          return (
            <path
              key={`border-${part.partId}`}
              d={buildNoseFillPath(part)}
              fill="none"
              stroke={stroke}
              strokeWidth={STROKE_WIDTH}
              strokeLinejoin="round"
            />
          );
        }

        const leftX = startX + part.x;
        const topY = centerY - halfBody;
        const botY = centerY + halfBody;

        if (part.partType === "Coupler") {
          // Coupler is slightly narrower to show it connects two body tubes
          const couplerInset = halfBody * 0.07;
          const cTopY = topY + couplerInset;
          const cBotY = botY - couplerInset;
          return (
            <g key={`border-${part.partId}`}>
              <line x1={leftX} y1={cTopY} x2={leftX + part.w} y2={cTopY} stroke={stroke} strokeWidth={STROKE_WIDTH} />
              <line x1={leftX} y1={cBotY} x2={leftX + part.w} y2={cBotY} stroke={stroke} strokeWidth={STROKE_WIDTH} />
              {/* Vertical end lines */}
              <line x1={leftX} y1={cTopY} x2={leftX} y2={cBotY} stroke={stroke} strokeWidth={STROKE_WIDTH} />
              <line
                x1={leftX + part.w}
                y1={cTopY}
                x2={leftX + part.w}
                y2={cBotY}
                stroke={stroke}
                strokeWidth={STROKE_WIDTH}
              />
            </g>
          );
        }

        // Body tube — with vertical end lines on both ends
        return (
          <g key={`border-${part.partId}`}>
            {/* Top edge */}
            <line x1={leftX} y1={topY} x2={leftX + part.w} y2={topY} stroke={stroke} strokeWidth={STROKE_WIDTH} />
            {/* Bottom edge */}
            <line x1={leftX} y1={botY} x2={leftX + part.w} y2={botY} stroke={stroke} strokeWidth={STROKE_WIDTH} />
            {/* Left vertical end line */}
            <line x1={leftX} y1={topY} x2={leftX} y2={botY} stroke={stroke} strokeWidth={STROKE_WIDTH} />
            {/* Right vertical end line */}
            <line
              x1={leftX + part.w}
              y1={topY}
              x2={leftX + part.w}
              y2={botY}
              stroke={stroke}
              strokeWidth={STROKE_WIDTH}
            />
          </g>
        );
      })}

      {/* Fins — rendered independently */}
      {layout.finParts.map(fp => {
        const finStroke = getPartStroke(FIN_TYPE);
        const shape = fp.finShape ?? "Trapezoidal";
        return (
          <g key={`fins-${fp.partId}`}>
            {renderFin(shape, centerY - halfBody, -1, fp, finStroke, "none")}
            {renderFin(shape, centerY + halfBody, 1, fp, finStroke, "none")}
          </g>
        );
      })}

      {/* Outer body silhouette (transparent fill, no stroke) */}
      {bodySilhouette && <path d={bodySilhouette} fill="none" stroke="none" />}

      {/* Part boundary lines */}
      {renderPartBoundaries()}

      {/* Parachute icons */}
      {renderParachuteIcons()}

      {/* Internal components */}
      {renderInternalParts()}

      {/* Dimension lines for selected part */}
      {layout.bodyParts.map(part => {
        if (selectedPartId !== part.partId) return null;
        return <g key={`dim-${part.partId}`}>{renderDimensionLines(part, true)}</g>;
      })}
      {layout.internalParts.map(part => {
        if (selectedPartId !== part.partId) return null;
        return <g key={`dim-${part.partId}`}>{renderDimensionLines(part, false)}</g>;
      })}

      {/* CG and CP markers */}
      {stability?.valid &&
        layout.totalLength > 0 &&
        (() => {
          const cgX = startX + layout.totalLength - (stability.cgMm / stability.totalLengthMm) * layout.totalLength;
          const cpX = startX + layout.totalLength - (stability.cpMm / stability.totalLengthMm) * layout.totalLength;
          const markerTopY = centerY - halfBody - 28;
          const markerBotY = centerY + halfBody + 28;

          return (
            <g>
              {/* CG marker — blue triangle + line */}
              <line
                x1={cgX}
                y1={centerY - halfBody - 2}
                x2={cgX}
                y2={centerY + halfBody + 2}
                stroke="#4488FF"
                strokeWidth={1.5}
                strokeDasharray="4 3"
                opacity={0.7}
              />
              <polygon
                points={`${cgX - 5},${markerTopY - 10} ${cgX + 5},${markerTopY - 10} ${cgX},${markerTopY}`}
                fill="#4488FF"
              />
              <text
                x={cgX}
                y={markerTopY - 14}
                fill="#4488FF"
                fontSize={10}
                fontFamily="'DM Sans', sans-serif"
                fontWeight={600}
                textAnchor="middle"
              >
                CG
              </text>

              {/* CP marker — red triangle + line */}
              <line
                x1={cpX}
                y1={centerY - halfBody - 2}
                x2={cpX}
                y2={centerY + halfBody + 2}
                stroke="#FF4444"
                strokeWidth={1.5}
                strokeDasharray="4 3"
                opacity={0.7}
              />
              <polygon
                points={`${cpX - 5},${markerBotY + 10} ${cpX + 5},${markerBotY + 10} ${cpX},${markerBotY}`}
                fill="#FF4444"
              />
              <text
                x={cpX}
                y={markerBotY + 22}
                fill="#FF4444"
                fontSize={10}
                fontFamily="'DM Sans', sans-serif"
                fontWeight={600}
                textAnchor="middle"
              >
                CP
              </text>
            </g>
          );
        })()}
    </svg>
  );

  const transform = `scale(${zoom})`;

  return (
    <div
      ref={containerRef}
      role="toolbar"
      aria-label="Rocket preview canvas"
      tabIndex={0}
      className="relative flex h-full items-center justify-center overflow-hidden bg-obsidian outline-none"
      onDoubleClick={handleZoomReset}
    >
      <div
        style={{
          transform,
          transition: "transform 0.15s ease-out",
          willChange: "transform",
        }}
      >
        {svgElement}
      </div>
      {renderZoomControls(zoom, handleZoomIn, handleZoomOut, handleZoomReset)}
    </div>
  );
}
