import { useState, useMemo } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import {
  Rocket,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Target,
  Zap,
  Weight,
  Wind,
  AlertTriangle,
  Info,
  BarChart3,
} from "lucide-react";
import {
  calculateRocketPhysics,
  findMatchingMotors,
  type MotorRecommendation,
  type MotorFit,
} from "@/lib/motor-database";

// ─── Styling constants (match existing design system) ───────────────────────

const labelCls = "text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary";
const inputCls =
  "rounded-lg border-border-subtle bg-obsidian text-sm text-text-primary placeholder:text-text-secondary/50 focus-visible:ring-cyan h-8";

// ─── Part interface (subset of rocketPart OSDK properties) ──────────────────

interface PartLike {
  partType?: string | null;
  massGrams?: number | null;
  diameterMm?: number | null;
  noseShape?: string | null;
}

// ─── Altitude unit type ─────────────────────────────────────────────────────

type AltitudeUnit = "m" | "ft";

const M_TO_FT = 3.28084;

function metersToFeet(m: number): number {
  return m * M_TO_FT;
}

function feetToMeters(ft: number): number {
  return ft / M_TO_FT;
}

/** Format an altitude value in the selected unit */
function fmtAlt(meters: number, unit: AltitudeUnit): string {
  if (unit === "ft") return `${Math.round(metersToFeet(meters))} ft`;
  return `${Math.round(meters)} m`;
}

// ─── Fit badge colors ───────────────────────────────────────────────────────

const FIT_COLORS: Record<MotorFit, { bg: string; text: string; label: string }> = {
  good: { bg: "rgba(0, 212, 255, 0.12)", text: "#00D4FF", label: "Good fit" },
  underpowered: { bg: "rgba(255, 200, 50, 0.12)", text: "#FFC832", label: "Underpowered" },
  overpowered: { bg: "rgba(255, 77, 106, 0.12)", text: "#FF4D6A", label: "Overpowered" },
};

// ─── Thrust curve chart colors ──────────────────────────────────────────────

const CURVE_COLORS = ["#00D4FF", "#FF6B6B", "#4ADE80", "#FFB020", "#A78BFA"];

// ─── Format helpers ─────────────────────────────────────────────────────────

function fmtN(n: number, digits = 1): string {
  return n.toFixed(digits);
}

function fmtImpulse(ns: number): string {
  if (ns < 1) return `${(ns * 1000).toFixed(0)} mNs`;
  return `${ns.toFixed(1)} Ns`;
}

function fmtTime(seconds: number): string {
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const min = Math.floor(seconds / 60);
  const sec = seconds % 60;
  return `${min}m ${sec.toFixed(0)}s`;
}

// ─── Altitude Unit Toggle (pill style) ──────────────────────────────────────

function AltitudeUnitToggle({ unit, onChange }: { unit: AltitudeUnit; onChange: (u: AltitudeUnit) => void }) {
  return (
    <div
      className="flex items-center rounded-lg p-0.5"
      style={{
        background: "rgba(255,255,255,0.04)",
        border: "1px solid rgba(255,255,255,0.06)",
      }}
    >
      {(["m", "ft"] as const).map(opt => (
        <button
          key={opt}
          onClick={() => onChange(opt)}
          className="rounded-md px-2 py-1 text-[10px] font-medium transition-colors"
          style={{
            fontFamily: "'DM Sans', sans-serif",
            background: unit === opt ? "rgba(0,212,255,0.15)" : "transparent",
            color: unit === opt ? "#00D4FF" : "#8B8FA3",
          }}
        >
          {opt}
        </button>
      ))}
    </div>
  );
}

// ─── Motor Card ─────────────────────────────────────────────────────────────

function MotorCard({
  rec,
  altUnit,
  onUseMotor,
}: {
  rec: MotorRecommendation;
  altUnit: AltitudeUnit;
  onUseMotor?: (motorName: string) => void;
}) {
  const { motor, fit, estimatedAltitudeM, flightProfile } = rec;
  const fitStyle = FIT_COLORS[fit];
  const [expanded, setExpanded] = useState(false);

  // Check if delay matches coast time well
  const delayDiff = Math.abs(motor.delayTimeS - flightProfile.coastTimeS);
  const delayMatch = delayDiff <= 1.5 ? "good" : delayDiff <= 3 ? "ok" : "poor";
  const delayColor = delayMatch === "good" ? "#00D4FF" : delayMatch === "ok" ? "#FFC832" : "#FF4D6A";

  return (
    <div
      className="rounded-xl transition-all duration-200"
      style={{
        background: "#1A1D27",
        border: "1px solid rgba(255,255,255,0.06)",
      }}
    >
      {/* Header row */}
      <button onClick={() => setExpanded(!expanded)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {/* Motor class badge */}
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-bold"
            style={{ background: "rgba(0,212,255,0.1)", color: "#00D4FF" }}
          >
            {motor.motorClass}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span
                className="truncate text-sm font-semibold text-text-primary"
                style={{ fontFamily: "'Outfit', sans-serif" }}
              >
                {motor.name}
              </span>
              <span
                className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-medium"
                style={{ background: fitStyle.bg, color: fitStyle.text }}
              >
                {fitStyle.label}
              </span>
            </div>
            <div
              className="mt-0.5 flex items-center gap-3 text-[11px] text-text-secondary"
              style={{ fontVariantNumeric: "tabular-nums" }}
            >
              <span>~{fmtAlt(estimatedAltitudeM, altUnit)}</span>
              <span className="text-text-secondary/30">|</span>
              <span>{fmtTime(flightProfile.totalFlightTimeS)} total</span>
              <span className="text-text-secondary/30">|</span>
              <span>{fmtN(motor.averageThrustN)} N</span>
            </div>
          </div>
        </div>

        {expanded ? (
          <ChevronUp className="h-3.5 w-3.5 shrink-0 text-text-secondary" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-text-secondary" />
        )}
      </button>

      {/* Expanded details */}
      {expanded && (
        <div className="px-3 pb-3" style={{ borderTop: "1px solid rgba(255,255,255,0.04)" }}>
          {/* Flight timeline */}
          <div
            className="mt-2.5 rounded-lg px-3 py-2"
            style={{ background: "rgba(0,212,255,0.04)", border: "1px solid rgba(0,212,255,0.08)" }}
          >
            <div className="mb-1.5 text-[9px] font-medium uppercase tracking-wide text-cyan/70">Flight timeline</div>
            <div className="flex items-center gap-1 text-[11px]" style={{ fontVariantNumeric: "tabular-nums" }}>
              {/* Burn */}
              <span className="text-text-primary font-medium">{fmtN(flightProfile.burnTimeS)}s</span>
              <span className="text-text-secondary/50 text-[9px]">burn</span>
              <span className="text-text-secondary/30 mx-0.5">&rarr;</span>
              {/* Coast */}
              <span className="text-text-primary font-medium">{fmtN(flightProfile.coastTimeS)}s</span>
              <span className="text-text-secondary/50 text-[9px]">coast</span>
              <span className="text-text-secondary/30 mx-0.5">&rarr;</span>
              {/* Apogee */}
              <span className="text-cyan font-semibold">{fmtAlt(flightProfile.altitudeM, altUnit)}</span>
              <span className="text-text-secondary/30 mx-0.5">&rarr;</span>
              {/* Descent */}
              <span className="text-text-primary font-medium">{fmtTime(flightProfile.descentTimeS)}</span>
              <span className="text-text-secondary/50 text-[9px]">descent</span>
            </div>
            <div className="mt-1 flex items-center gap-3 text-[10px]" style={{ fontVariantNumeric: "tabular-nums" }}>
              <span className="text-text-secondary/60">
                Total flight:{" "}
                <span className="text-text-primary font-medium">{fmtTime(flightProfile.totalFlightTimeS)}</span>
              </span>
              <span className="text-text-secondary/60">
                Descent rate:{" "}
                <span className="text-text-primary font-medium">
                  {altUnit === "ft"
                    ? `${fmtN(metersToFeet(flightProfile.descentRateMps))} ft/s`
                    : `${fmtN(flightProfile.descentRateMps)} m/s`}
                </span>
              </span>
            </div>
          </div>

          {/* Delay match indicator */}
          <div className="mt-2 flex items-center gap-2 text-[10px]" style={{ fontVariantNumeric: "tabular-nums" }}>
            <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: delayColor }} />
            <span className="text-text-secondary/70">
              Delay {motor.delayTimeS}s vs ideal {fmtN(flightProfile.coastTimeS)}s
              <span style={{ color: delayColor, marginLeft: 4 }}>
                ({delayDiff <= 1.5 ? "excellent" : delayDiff <= 3 ? "acceptable" : "poor match"})
              </span>
            </span>
          </div>

          {/* Motor specs grid */}
          <div className="mt-2.5 grid grid-cols-3 gap-x-4 gap-y-2">
            <Spec label="Total impulse" value={`${fmtImpulse(motor.totalImpulseNs)}`} />
            <Spec label="Avg thrust" value={`${fmtN(motor.averageThrustN)} N`} />
            <Spec label="Peak thrust" value={`${fmtN(motor.peakThrustN)} N`} />
            <Spec label="Duration" value={`${fmtN(motor.thrustDurationS)} s`} />
            <Spec label="Delay" value={`${motor.delayTimeS} s`} />
            <Spec label="Diameter" value={`${motor.diameterMm} mm`} />
            <Spec label="Casing length" value={`${motor.casingLengthMm} mm`} />
            <Spec label="Prop. weight" value={`${fmtN(motor.propellantWeightG)} g`} />
            <Spec label="Motor weight" value={`${fmtN(motor.motorWeightG)} g`} />
          </div>

          <div className="mt-3 flex items-center gap-2">
            {onUseMotor && (
              <button
                onClick={() => onUseMotor(motor.name)}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors"
                style={{
                  background: "#00D4FF",
                  color: "#0F1117",
                }}
              >
                <Rocket className="h-3 w-3" />
                Use motor
              </button>
            )}
            <a
              href={motor.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors"
              style={{
                background: "rgba(0,212,255,0.1)",
                color: "#00D4FF",
              }}
            >
              <ExternalLink className="h-3 w-3" />
              Details
            </a>
            <span className="text-[10px] text-text-secondary/50">{motor.manufacturer}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function Spec({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[9px] font-medium uppercase tracking-wide text-text-secondary/60">{label}</div>
      <div className="text-xs font-medium text-text-primary" style={{ fontVariantNumeric: "tabular-nums" }}>
        {value}
      </div>
    </div>
  );
}

// ─── Physics Summary ────────────────────────────────────────────────────────

function PhysicsStat({
  icon: Icon,
  label,
  value,
  tooltip,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  tooltip: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div
          className="flex items-center gap-2 rounded-lg px-2.5 py-2"
          style={{ background: "rgba(255,255,255,0.02)" }}
        >
          <Icon className="h-3.5 w-3.5 shrink-0 text-cyan" />
          <div className="min-w-0">
            <div className="text-[9px] font-medium uppercase tracking-wide text-text-secondary/60">{label}</div>
            <div className="text-xs font-semibold text-text-primary" style={{ fontVariantNumeric: "tabular-nums" }}>
              {value}
            </div>
          </div>
        </div>
      </TooltipTrigger>
      <TooltipContent
        side="bottom"
        className="max-w-[200px] rounded-lg bg-slate-card text-xs text-text-primary"
        style={{ border: "1px solid rgba(255,255,255,0.08)" }}
      >
        {tooltip}
      </TooltipContent>
    </Tooltip>
  );
}

// ─── Thrust Curve Chart (SVG) ───────────────────────────────────────────────

interface ThrustCurvePoint {
  time: number;
  thrust: number;
}

function generateThrustCurve(peakThrust: number, avgThrust: number, burnTime: number): ThrustCurvePoint[] {
  const points: ThrustCurvePoint[] = [];

  // 1. Ramp up: 0 → 0.05s from 0 to peakThrust
  points.push({ time: 0, thrust: 0 });
  points.push({ time: 0.05, thrust: peakThrust });

  // 2. Initial transient: 0.05s → 0.15s, drop from peakThrust to avgThrust × 1.1
  points.push({ time: 0.15, thrust: avgThrust * 1.1 });

  // 3. Sustain phase: 0.15s → burnTime × 0.85, hold at avgThrust
  const sustainEnd = burnTime * 0.85;
  if (sustainEnd > 0.15) {
    points.push({ time: sustainEnd, thrust: avgThrust });
  }

  // 4. Tail-off: burnTime × 0.85 → burnTime, taper from avgThrust to 0
  points.push({ time: burnTime, thrust: 0 });

  return points;
}

function ThrustCurveChart({ recommendations }: { recommendations: MotorRecommendation[] }) {
  const top5 = recommendations.slice(0, 5);

  // Chart dimensions
  const width = 360;
  const height = 200;
  const padding = { top: 20, right: 16, bottom: 32, left: 44 };
  const plotW = width - padding.left - padding.right;
  const plotH = height - padding.top - padding.bottom;

  // Generate all curves and compute axis bounds
  const curves = useMemo(() => {
    return top5.map(rec => ({
      motor: rec.motor,
      points: generateThrustCurve(rec.motor.peakThrustN, rec.motor.averageThrustN, rec.motor.thrustDurationS),
    }));
  }, [top5]);

  const maxTime = useMemo(() => {
    let mt = 0;
    for (const c of curves) {
      for (const p of c.points) {
        if (p.time > mt) mt = p.time;
      }
    }
    return mt * 1.1; // 10% padding
  }, [curves]);

  const maxThrust = useMemo(() => {
    let mx = 0;
    for (const c of curves) {
      for (const p of c.points) {
        if (p.thrust > mx) mx = p.thrust;
      }
    }
    return mx * 1.15; // 15% padding
  }, [curves]);

  // Scale functions
  const sx = (t: number) => padding.left + (t / maxTime) * plotW;
  const sy = (n: number) => padding.top + plotH - (n / maxThrust) * plotH;

  // Grid lines
  const yTicks = 5;
  const xTicks = 5;
  const yStep = maxThrust / yTicks;
  const xStep = maxTime / xTicks;

  return (
    <div className="mt-3 space-y-2">
      <div
        className="text-[10px] font-semibold uppercase tracking-wider text-text-secondary"
        style={{ fontFamily: "'Outfit', sans-serif" }}
      >
        Time vs Thrust — Top 5 Motors
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        width={width}
        height={height}
        className="w-full"
        style={{ maxWidth: width }}
        aria-hidden="true"
      >
        {/* Background */}
        <rect x={padding.left} y={padding.top} width={plotW} height={plotH} fill="rgba(255,255,255,0.015)" rx={4} />

        {/* Horizontal grid lines + Y axis labels */}
        {Array.from({ length: yTicks + 1 }, (_, i) => {
          const val = i * yStep;
          const yPos = sy(val);
          return (
            <g key={`y-${i}`}>
              <line
                x1={padding.left}
                x2={padding.left + plotW}
                y1={yPos}
                y2={yPos}
                stroke="rgba(255,255,255,0.06)"
                strokeWidth={0.5}
              />
              <text
                x={padding.left - 6}
                y={yPos + 3}
                textAnchor="end"
                fill="#8B8FA3"
                fontSize={8}
                fontFamily="'DM Sans', sans-serif"
              >
                {Math.round(val)}
              </text>
            </g>
          );
        })}

        {/* Vertical grid lines + X axis labels */}
        {Array.from({ length: xTicks + 1 }, (_, i) => {
          const val = i * xStep;
          const xPos = sx(val);
          return (
            <g key={`x-${i}`}>
              <line
                x1={xPos}
                x2={xPos}
                y1={padding.top}
                y2={padding.top + plotH}
                stroke="rgba(255,255,255,0.04)"
                strokeWidth={0.5}
              />
              <text
                x={xPos}
                y={padding.top + plotH + 14}
                textAnchor="middle"
                fill="#8B8FA3"
                fontSize={8}
                fontFamily="'DM Sans', sans-serif"
              >
                {val.toFixed(1)}s
              </text>
            </g>
          );
        })}

        {/* Axis labels */}
        <text
          x={padding.left + plotW / 2}
          y={height - 2}
          textAnchor="middle"
          fill="#8B8FA3"
          fontSize={8}
          fontFamily="'DM Sans', sans-serif"
        >
          Time (s)
        </text>
        <text
          x={8}
          y={padding.top + plotH / 2}
          textAnchor="middle"
          fill="#8B8FA3"
          fontSize={8}
          fontFamily="'DM Sans', sans-serif"
          transform={`rotate(-90, 8, ${padding.top + plotH / 2})`}
        >
          Thrust (N)
        </text>

        {/* Thrust curves */}
        {curves.map((curve, idx) => {
          const color = CURVE_COLORS[idx % CURVE_COLORS.length];
          const pointsStr = curve.points.map(p => `${sx(p.time).toFixed(2)},${sy(p.thrust).toFixed(2)}`).join(" ");
          return (
            <polyline
              key={curve.motor.id}
              points={pointsStr}
              fill="none"
              stroke={color}
              strokeWidth={1.5}
              strokeLinejoin="round"
              strokeLinecap="round"
              opacity={0.9}
            />
          );
        })}
      </svg>

      {/* Legend */}
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {curves.map((curve, idx) => {
          const color = CURVE_COLORS[idx % CURVE_COLORS.length];
          return (
            <div key={curve.motor.id} className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: color }} />
              <span className="text-[10px] text-text-secondary" style={{ fontVariantNumeric: "tabular-nums" }}>
                {curve.motor.name}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Main Panel Component ───────────────────────────────────────────────────

interface MotorRecommendationPanelProps {
  parts: PartLike[];
  onUseMotor?: (motorName: string) => void;
}

export function MotorRecommendationPanel({ parts, onUseMotor }: MotorRecommendationPanelProps) {
  const [targetAltitude, setTargetAltitude] = useState<string>("");
  const [targetFlightTime, setTargetFlightTime] = useState<string>("");
  const [isOpen, setIsOpen] = useState(false);
  const [altUnit, setAltUnit] = useState<AltitudeUnit>("ft");
  const [showThrustCurves, setShowThrustCurves] = useState(false);

  // Convert input to meters for calculations
  const altitudeM = useMemo(() => {
    const raw = parseFloat(targetAltitude) || 0;
    return altUnit === "ft" ? feetToMeters(raw) : raw;
  }, [targetAltitude, altUnit]);
  const flightTimeS = parseFloat(targetFlightTime) || 0;

  const physics = useMemo(() => calculateRocketPhysics(parts, altitudeM), [parts, altitudeM]);

  const recommendations = useMemo(() => {
    if (altitudeM <= 0 && flightTimeS <= 0) return [];
    const recs = findMatchingMotors(physics, altitudeM > 0 ? altitudeM : 200);

    // Sort by closeness to target height (primary), then target time (secondary)
    const targetAlt = altitudeM > 0 ? altitudeM : 0;
    const targetTime = flightTimeS > 0 ? flightTimeS : 0;

    recs.sort((a, b) => {
      // Sort purely by how close the motor gets to the target altitude and time
      const altA = a.flightProfile.altitudeM;
      const altB = b.flightProfile.altitudeM;
      const altDiffA = targetAlt > 0 ? Math.abs(altA - targetAlt) / targetAlt : 0;
      const altDiffB = targetAlt > 0 ? Math.abs(altB - targetAlt) / targetAlt : 0;

      const timeDiffA = targetTime > 0 ? Math.abs(a.flightProfile.totalFlightTimeS - targetTime) / targetTime : 0;
      const timeDiffB = targetTime > 0 ? Math.abs(b.flightProfile.totalFlightTimeS - targetTime) / targetTime : 0;

      // Weight altitude closeness 3x more than time closeness
      const scoreA = altDiffA * 3 + timeDiffA;
      const scoreB = altDiffB * 3 + timeDiffB;
      return scoreA - scoreB;
    });
    // Re-label fit based on how close to targets (override impulse-based fit)
    // Label fit based on whether the motor overshoots or undershoots the target altitude
    for (const rec of recs) {
      const altPct = targetAlt > 0 ? (rec.flightProfile.altitudeM - targetAlt) / targetAlt : 0;
      // Within 10% of target = good fit, >10% above = overpowered, >10% below = underpowered
      if (Math.abs(altPct) <= 0.1) rec.fit = "good";
      else if (altPct > 0.1) rec.fit = "overpowered";
      else rec.fit = "underpowered";
    }

    // Take the top 15 closest matches for display
    return recs.slice(0, 15);
  }, [physics, altitudeM, flightTimeS]);

  const hasParts = parts.length > 0;
  const hasInnerTube = physics.hasInnerTubePart;

  return (
    <div
      className="overflow-hidden rounded-xl"
      style={{
        background: "#1A1D27",
        border: "1px solid rgba(255,255,255,0.06)",
      }}
    >
      {/* Toggle header */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex w-full items-center justify-between px-3 py-2.5 transition-colors hover:bg-white/[0.02]"
      >
        <div className="flex items-center gap-2">
          <Rocket className="h-4 w-4 text-cyan" />
          <span className="text-xs font-semibold text-text-primary" style={{ fontFamily: "'Outfit', sans-serif" }}>
            Motor finder
          </span>
          {recommendations.length > 0 && (
            <span
              className="rounded-md px-1.5 py-0.5 text-[10px] font-bold"
              style={{ background: "rgba(0,212,255,0.12)", color: "#00D4FF" }}
            >
              {recommendations.length}
            </span>
          )}
        </div>
        {isOpen ? (
          <ChevronUp className="h-3.5 w-3.5 text-text-secondary" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 text-text-secondary" />
        )}
      </button>

      {isOpen && (
        <div style={{ borderTop: "1px solid rgba(255,255,255,0.04)" }}>
          {/* Target parameters */}
          <div className="px-3 pt-3 pb-2 space-y-2.5">
            <div>
              <div className="flex items-center justify-between">
                <Label className={labelCls} htmlFor="target-altitude">
                  Target altitude ({altUnit})
                </Label>
                <AltitudeUnitToggle unit={altUnit} onChange={setAltUnit} />
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <Target className="h-4 w-4 shrink-0 text-text-secondary/60" />
                <Input
                  id="target-altitude"
                  type="number"
                  min={0}
                  step={altUnit === "ft" ? 50 : 10}
                  placeholder={altUnit === "ft" ? "e.g. 500" : "e.g. 150"}
                  value={targetAltitude}
                  onChange={e => setTargetAltitude(e.target.value)}
                  className={inputCls + " flex-1"}
                />
                <span className="shrink-0 text-[11px] text-text-secondary">{altUnit === "ft" ? "feet" : "meters"}</span>
              </div>
            </div>
            <div>
              <Label className={labelCls} htmlFor="target-flight-time">
                Target flight time (s)
              </Label>
              <div className="mt-1.5 flex items-center gap-2">
                <Wind className="h-4 w-4 shrink-0 text-text-secondary/60" />
                <Input
                  id="target-flight-time"
                  type="number"
                  min={0}
                  step={5}
                  placeholder="e.g. 30"
                  value={targetFlightTime}
                  onChange={e => setTargetFlightTime(e.target.value)}
                  className={inputCls + " flex-1"}
                />
                <span className="shrink-0 text-[11px] text-text-secondary">seconds</span>
              </div>
            </div>
          </div>

          {/* Warnings */}
          {!hasParts && (
            <div
              className="mx-3 mb-2 flex items-start gap-2 rounded-lg px-2.5 py-2"
              style={{ background: "rgba(255,200,50,0.06)" }}
            >
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-[#FFC832]" />
              <span className="text-[11px] text-[#FFC832]/80">Add parts to your rocket first</span>
            </div>
          )}
          {hasParts && !hasInnerTube && (
            <div
              className="mx-3 mb-2 flex items-start gap-2 rounded-lg px-2.5 py-2"
              style={{ background: "rgba(255,200,50,0.06)" }}
            >
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-[#FFC832]" />
              <span className="text-[11px] text-[#FFC832]/80">
                Add an Inner Body Tube part to constrain motor diameter
              </span>
            </div>
          )}

          {/* Physics summary */}
          {hasParts && altitudeM > 0 && (
            <div className="px-3 pb-2">
              <div className="grid grid-cols-2 gap-1.5">
                <PhysicsStat
                  icon={Weight}
                  label="Rocket mass"
                  value={`${fmtN(physics.totalMassG)} g`}
                  tooltip={`Total mass of all ${parts.length} parts before motor`}
                />
                <PhysicsStat
                  icon={Zap}
                  label="Required impulse"
                  value={fmtImpulse(physics.requiredImpulseNs)}
                  tooltip="Total impulse needed to reach target altitude accounting for gravity and drag"
                />
                <PhysicsStat
                  icon={Rocket}
                  label="Min thrust"
                  value={`${fmtN(physics.minimumThrustN)} N`}
                  tooltip="Minimum average thrust for a safe 5:1 thrust-to-weight ratio at launch"
                />
                <PhysicsStat
                  icon={Wind}
                  label="Drag factor"
                  value={fmtN(physics.dragFactor, 3)}
                  tooltip={`Cd=${fmtN(physics.dragCoefficient, 2)}, frontal area=${fmtN(physics.frontalAreaM2 * 10000, 1)} cm\u00B2`}
                />
              </div>
              {physics.innerTubeDiameterMm !== null && (
                <div className="mt-1.5 flex items-center gap-1.5 text-[10px] text-text-secondary/60">
                  <Info className="h-2.5 w-2.5" />
                  Inner tube: {physics.innerTubeDiameterMm} mm diameter
                </div>
              )}
            </div>
          )}

          {/* Motor recommendations */}
          {hasParts && altitudeM > 0 && (
            <div className="px-3 pb-3">
              <div className="mb-2 flex items-center justify-between">
                <span
                  className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary"
                  style={{ fontFamily: "'Outfit', sans-serif" }}
                >
                  Recommended motors
                </span>
                {recommendations.length > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 px-2 text-[10px] text-cyan hover:bg-cyan/10 hover:text-cyan"
                    asChild
                  >
                    <a href="https://rocket.supplies/products.php?cat=Motors" target="_blank" rel="noopener noreferrer">
                      Browse all motors
                      <ExternalLink className="ml-1 h-2.5 w-2.5" />
                    </a>
                  </Button>
                )}
              </div>

              {recommendations.length > 0 ? (
                <>
                  <ScrollArea className="max-h-[320px]">
                    <div className="space-y-1.5 pr-1">
                      {recommendations.map(rec => (
                        <MotorCard key={rec.motor.id} rec={rec} altUnit={altUnit} onUseMotor={onUseMotor} />
                      ))}
                    </div>
                  </ScrollArea>

                  {/* Thrust curves toggle button */}
                  <button
                    onClick={() => setShowThrustCurves(prev => !prev)}
                    className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg py-2 text-[11px] font-medium transition-colors"
                    style={{
                      background: showThrustCurves ? "rgba(0,212,255,0.08)" : "rgba(255,255,255,0.03)",
                      color: showThrustCurves ? "#00D4FF" : "#8B8FA3",
                      border: `1px solid ${showThrustCurves ? "rgba(0,212,255,0.15)" : "rgba(255,255,255,0.06)"}`,
                    }}
                  >
                    <BarChart3 className="h-3 w-3" />
                    {showThrustCurves ? "Hide thrust curves" : "Show thrust curves"}
                  </button>

                  {/* Thrust curve chart */}
                  {showThrustCurves && <ThrustCurveChart recommendations={recommendations} />}
                </>
              ) : (
                <div
                  className="flex flex-col items-center gap-2 rounded-lg py-6"
                  style={{ background: "rgba(255,255,255,0.02)" }}
                >
                  <Rocket className="h-6 w-6 text-text-secondary/30" />
                  <p className="text-center text-xs text-text-secondary/60">
                    No motors match your requirements.
                    <br />
                    Try adjusting the target altitude, flight time, or rocket mass.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Empty state when no altitude entered */}
          {hasParts && altitudeM <= 0 && (
            <div className="px-3 pb-3">
              <div
                className="flex flex-col items-center gap-2 rounded-lg py-5"
                style={{ background: "rgba(255,255,255,0.02)" }}
              >
                <Target className="h-5 w-5 text-text-secondary/30" />
                <p className="text-center text-xs text-text-secondary/60">
                  Enter a target altitude or flight time to find matching motors
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
