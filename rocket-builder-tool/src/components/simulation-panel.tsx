import { useState, useMemo, useCallback, useRef, useEffect } from "react";
import { useOsdkObjects } from "@osdk/react/experimental";
import { rocket, rocketPart } from "../../.osdk/src";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from "@/components/ui/accordion";
import {
  Play,
  Rocket,
  Wind,
  Crosshair,
  Search,
  ExternalLink,
  Info,
  X,
  Save,
  Trash2,
  Clock,
  LineChart,
  Lock,
  Unlock,
  Flame,
} from "lucide-react";
import { toast } from "sonner";
import {
  MOTOR_CATALOG,
  IMPULSE_CLASS_ORDER,
  toSimMotor,
  runSimulation,
  computeReferenceCd,
  onMotorsLoaded,
  type Motor,
  type SimResult,
  type SimEvent,
} from "@/lib/motors";
import { MotorRecommendationPanel } from "./motor-recommendation-panel";
import { useUnits, type UnitSystem } from "@/lib/unit-context";
import { RocketPreview } from "./rocket-preview";
import { DEFAULT_FLOW_CONDITIONS, type FlowConditions, type DragResult } from "@/lib/cfd-physics";
import type { Osdk } from "@osdk/client";

// ─── Saved Simulation Type ──────────────────────────────────────────────────

export interface SavedSimulation {
  id: string;
  name: string;
  rocketName: string;
  motorName: string;
  rocketMassG: number;
  motorMassG: number;
  apogee: number;
  maxVelocity: number;
  timeToApogee: number;
  ejectionTime: number;
  totalFlightTime: number;
  windDrift: number;
  windSpeed: number;
  launchAngle: number;
  timestamp: number;
  simResult: SimResult;
}

// ─── Types ──────────────────────────────────────────────────────────────────

// ─── Helper: Load parts for a selected rocket ──────────────────────────────

function useRocketParts(rocketId: string | null) {
  const { data: parts } = useOsdkObjects(
    rocketPart,
    rocketId
      ? {
          where: { rocketId: { $eq: rocketId } },
          pageSize: 100,
        }
      : undefined,
  );
  return parts ?? [];
}

// ─── Unit Toggle Pill ───────────────────────────────────────────────────────

const UNIT_OPTIONS: { value: UnitSystem; label: string }[] = [
  { value: "mm", label: "mm" },
  { value: "cm", label: "cm" },
  { value: "in", label: "in" },
  { value: "ft", label: "ft" },
];

function UnitToggle() {
  const { unit, setUnit } = useUnits();
  return (
    <div
      className="flex items-center rounded-lg p-0.5"
      style={{
        background: "#1A1D27",
        border: "1px solid rgba(255,255,255,0.06)",
      }}
    >
      {UNIT_OPTIONS.map(opt => (
        <button
          key={opt.value}
          onClick={() => setUnit(opt.value)}
          className="rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors"
          style={{
            fontFamily: "'DM Sans', sans-serif",
            background: unit === opt.value ? "rgba(255,255,255,0.08)" : "transparent",
            color: unit === opt.value ? "#E8EAED" : "#8B8FA3",
          }}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

// ─── Meters to mm helper (sim results are in meters) ───────────────────────

function metersToMm(m: number): number {
  return m * 1000;
}

// ─── SVG Flight Profile Chart ──────────────────────────────────────────────

interface ChartProps {
  result: SimResult;
}

const EVENT_COLORS: Record<string, string> = {
  burnout: "#FFB020",
  apogee: "#00D4FF",
  ejection: "#FF4D6A",
  landing: "#8B8FA3",
};

function FlightChart({ result }: ChartProps) {
  const { dataPoints, events } = result;
  const { len, lenLabel } = useUnits();

  if (dataPoints.length === 0) return null;

  // Chart dimensions
  const W = 700;
  const H = 380;
  const PAD = { top: 30, right: 30, bottom: 50, left: 60 };
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;

  // Convert altitude (m) to display unit via mm → display
  const toDisplayAlt = (altM: number) => len(altM * 1000);

  const maxTime = dataPoints[dataPoints.length - 1].time;
  const maxAlt = Math.max(...dataPoints.map(p => toDisplayAlt(p.altitude)), 1);

  // Rounded nice max values for axes
  // Pick a nice rounding factor based on magnitude
  const altStep = maxAlt > 1000 ? 500 : maxAlt > 200 ? 50 : maxAlt > 50 ? 10 : 5;
  const niceMaxAlt = Math.ceil(maxAlt / altStep) * altStep || altStep;
  const niceMaxTime = Math.ceil(maxTime / 5) * 5 || 5;

  const xScale = (t: number) => PAD.left + (t / niceMaxTime) * plotW;
  const yScale = (a: number) => PAD.top + plotH - (a / niceMaxAlt) * plotH;

  // Build SVG path
  const pathD = dataPoints
    .map((p, i) => {
      const x = xScale(p.time);
      const y = yScale(toDisplayAlt(p.altitude));
      return `${i === 0 ? "M" : "L"}${x},${y}`;
    })
    .join(" ");

  // Grid lines
  const yTicks = 5;
  const xTicks = 5;
  const yGridLines = Array.from({ length: yTicks + 1 }, (_, i) => {
    const val = (niceMaxAlt / yTicks) * i;
    return { val, y: yScale(val) };
  });
  const xGridLines = Array.from({ length: xTicks + 1 }, (_, i) => {
    const val = (niceMaxTime / xTicks) * i;
    return { val, x: xScale(val) };
  });

  // Event markers on the curve
  const eventMarkers = events.map(evt => {
    const closestPoint = dataPoints.reduce((best, p) =>
      Math.abs(p.time - evt.time) < Math.abs(best.time - evt.time) ? p : best,
    );
    return {
      ...evt,
      cx: xScale(closestPoint.time),
      cy: yScale(toDisplayAlt(closestPoint.altitude)),
      displayAlt: toDisplayAlt(closestPoint.altitude),
    };
  });

  const altUnitLabel = lenLabel;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" aria-hidden="true">
      {/* Background */}
      <rect x={PAD.left} y={PAD.top} width={plotW} height={plotH} fill="#151821" rx={4} />

      {/* Grid lines */}
      {yGridLines.map(g => (
        <line
          key={`y-${g.val}`}
          x1={PAD.left}
          y1={g.y}
          x2={PAD.left + plotW}
          y2={g.y}
          stroke="rgba(255,255,255,0.06)"
          strokeWidth={1}
        />
      ))}
      {xGridLines.map(g => (
        <line
          key={`x-${g.val}`}
          x1={g.x}
          y1={PAD.top}
          x2={g.x}
          y2={PAD.top + plotH}
          stroke="rgba(255,255,255,0.06)"
          strokeWidth={1}
        />
      ))}

      {/* Axes */}
      <line
        x1={PAD.left}
        y1={PAD.top + plotH}
        x2={PAD.left + plotW}
        y2={PAD.top + plotH}
        stroke="#8B8FA3"
        strokeWidth={1}
      />
      <line x1={PAD.left} y1={PAD.top} x2={PAD.left} y2={PAD.top + plotH} stroke="#8B8FA3" strokeWidth={1} />

      {/* Y-axis labels */}
      {yGridLines.map(g => (
        <text
          key={`yl-${g.val}`}
          x={PAD.left - 8}
          y={g.y + 4}
          textAnchor="end"
          fill="#8B8FA3"
          fontSize={11}
          fontFamily="DM Sans, sans-serif"
        >
          {Math.round(g.val)}
        </text>
      ))}

      {/* X-axis labels */}
      {xGridLines.map(g => (
        <text
          key={`xl-${g.val}`}
          x={g.x}
          y={PAD.top + plotH + 20}
          textAnchor="middle"
          fill="#8B8FA3"
          fontSize={11}
          fontFamily="DM Sans, sans-serif"
        >
          {g.val.toFixed(1)}
        </text>
      ))}

      {/* Axis titles */}
      <text
        x={PAD.left + plotW / 2}
        y={H - 4}
        textAnchor="middle"
        fill="#8B8FA3"
        fontSize={12}
        fontFamily="DM Sans, sans-serif"
      >
        Time (s)
      </text>
      <text
        x={14}
        y={PAD.top + plotH / 2}
        textAnchor="middle"
        fill="#8B8FA3"
        fontSize={12}
        fontFamily="DM Sans, sans-serif"
        transform={`rotate(-90, 14, ${PAD.top + plotH / 2})`}
      >
        Altitude ({altUnitLabel})
      </text>

      {/* Trajectory line */}
      <path d={pathD} fill="none" stroke="#00D4FF" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />

      {/* Event markers */}
      {eventMarkers.map((evt, i) => (
        <g key={i}>
          <circle
            cx={evt.cx}
            cy={evt.cy}
            r={evt.type === "apogee" ? 6 : 4}
            fill={EVENT_COLORS[evt.type] ?? "#8B8FA3"}
            stroke="#0F1117"
            strokeWidth={1.5}
          />
          {evt.type === "apogee" && (
            <text
              x={evt.cx}
              y={evt.cy - 12}
              textAnchor="middle"
              fill="#00D4FF"
              fontSize={11}
              fontWeight={600}
              fontFamily="DM Sans, sans-serif"
            >
              {Math.round(evt.displayAlt)} {altUnitLabel}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

// ─── SVG Trajectory Chart (Altitude vs Horizontal Distance) ────────────────

// eslint-disable-next-line @typescript-eslint/no-unused-vars
function TrajectoryChart({ result }: ChartProps) {
  const { dataPoints, events } = result;
  const { len, lenLabel } = useUnits();

  if (dataPoints.length === 0) return null;

  // Chart dimensions
  const W = 700;
  const H = 380;
  const PAD = { top: 30, right: 30, bottom: 50, left: 60 };
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;

  // Convert meters to display unit via mm → display
  const toDisplay = (m: number) => len(m * 1000);

  const maxHDist = Math.max(...dataPoints.map(p => toDisplay(p.horizontalDistance)), 1);
  const maxAlt = Math.max(...dataPoints.map(p => toDisplay(p.altitude)), 1);

  // Rounded nice max values for axes
  const altStep = maxAlt > 1000 ? 500 : maxAlt > 200 ? 50 : maxAlt > 50 ? 10 : 5;
  const niceMaxAlt = Math.ceil(maxAlt / altStep) * altStep || altStep;
  const distStep = maxHDist > 1000 ? 500 : maxHDist > 200 ? 50 : maxHDist > 50 ? 10 : maxHDist > 5 ? 2 : 1;
  const niceMaxDist = Math.ceil(maxHDist / distStep) * distStep || distStep;

  const xScale = (d: number) => PAD.left + (d / niceMaxDist) * plotW;
  const yScale = (a: number) => PAD.top + plotH - (a / niceMaxAlt) * plotH;

  // Build SVG path
  const pathD = dataPoints
    .map((p, i) => {
      const x = xScale(toDisplay(p.horizontalDistance));
      const y = yScale(toDisplay(p.altitude));
      return `${i === 0 ? "M" : "L"}${x},${y}`;
    })
    .join(" ");

  // Grid lines
  const yTicks = 5;
  const xTicks = 5;
  const yGridLines = Array.from({ length: yTicks + 1 }, (_, i) => {
    const val = (niceMaxAlt / yTicks) * i;
    return { val, y: yScale(val) };
  });
  const xGridLines = Array.from({ length: xTicks + 1 }, (_, i) => {
    const val = (niceMaxDist / xTicks) * i;
    return { val, x: xScale(val) };
  });

  // Event markers on the curve
  const eventMarkers = events.map(evt => {
    const closestPoint = dataPoints.reduce((best, p) =>
      Math.abs(p.time - evt.time) < Math.abs(best.time - evt.time) ? p : best,
    );
    return {
      ...evt,
      cx: xScale(toDisplay(closestPoint.horizontalDistance)),
      cy: yScale(toDisplay(closestPoint.altitude)),
      displayAlt: toDisplay(closestPoint.altitude),
    };
  });

  const unitLabel = lenLabel;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" aria-hidden="true">
      {/* Background */}
      <rect x={PAD.left} y={PAD.top} width={plotW} height={plotH} fill="#151821" rx={4} />

      {/* Grid lines */}
      {yGridLines.map(g => (
        <line
          key={`y-${g.val}`}
          x1={PAD.left}
          y1={g.y}
          x2={PAD.left + plotW}
          y2={g.y}
          stroke="rgba(255,255,255,0.06)"
          strokeWidth={1}
        />
      ))}
      {xGridLines.map(g => (
        <line
          key={`x-${g.val}`}
          x1={g.x}
          y1={PAD.top}
          x2={g.x}
          y2={PAD.top + plotH}
          stroke="rgba(255,255,255,0.06)"
          strokeWidth={1}
        />
      ))}

      {/* Axes */}
      <line
        x1={PAD.left}
        y1={PAD.top + plotH}
        x2={PAD.left + plotW}
        y2={PAD.top + plotH}
        stroke="#8B8FA3"
        strokeWidth={1}
      />
      <line x1={PAD.left} y1={PAD.top} x2={PAD.left} y2={PAD.top + plotH} stroke="#8B8FA3" strokeWidth={1} />

      {/* Y-axis labels */}
      {yGridLines.map(g => (
        <text
          key={`yl-${g.val}`}
          x={PAD.left - 8}
          y={g.y + 4}
          textAnchor="end"
          fill="#8B8FA3"
          fontSize={11}
          fontFamily="DM Sans, sans-serif"
        >
          {Math.round(g.val)}
        </text>
      ))}

      {/* X-axis labels */}
      {xGridLines.map(g => (
        <text
          key={`xl-${g.val}`}
          x={g.x}
          y={PAD.top + plotH + 20}
          textAnchor="middle"
          fill="#8B8FA3"
          fontSize={11}
          fontFamily="DM Sans, sans-serif"
        >
          {Math.round(g.val)}
        </text>
      ))}

      {/* Axis titles */}
      <text
        x={PAD.left + plotW / 2}
        y={H - 4}
        textAnchor="middle"
        fill="#8B8FA3"
        fontSize={12}
        fontFamily="DM Sans, sans-serif"
      >
        Horizontal Distance ({unitLabel})
      </text>
      <text
        x={14}
        y={PAD.top + plotH / 2}
        textAnchor="middle"
        fill="#8B8FA3"
        fontSize={12}
        fontFamily="DM Sans, sans-serif"
        transform={`rotate(-90, 14, ${PAD.top + plotH / 2})`}
      >
        Altitude ({unitLabel})
      </text>

      {/* Trajectory line */}
      <path d={pathD} fill="none" stroke="#00D4FF" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />

      {/* Event markers */}
      {eventMarkers.map((evt, i) => (
        <g key={i}>
          <circle
            cx={evt.cx}
            cy={evt.cy}
            r={evt.type === "apogee" ? 6 : 4}
            fill={EVENT_COLORS[evt.type] ?? "#8B8FA3"}
            stroke="#0F1117"
            strokeWidth={1.5}
          />
          {evt.type === "apogee" && (
            <text
              x={evt.cx}
              y={evt.cy - 12}
              textAnchor="middle"
              fill="#00D4FF"
              fontSize={11}
              fontWeight={600}
              fontFamily="DM Sans, sans-serif"
            >
              {Math.round(evt.displayAlt)} {unitLabel}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

// ─── Chart View Toggle ──────────────────────────────────────────────────────

type ChartView = "time" | "trajectory";

const CHART_VIEW_OPTIONS: { value: ChartView; label: string }[] = [
  { value: "time", label: "Altitude vs Time" },
  { value: "trajectory", label: "Trajectory" },
];

// eslint-disable-next-line @typescript-eslint/no-unused-vars
function ChartViewToggle({ view, onChange }: { view: ChartView; onChange: (v: ChartView) => void }) {
  return (
    <div
      className="inline-flex items-center rounded-lg p-0.5"
      style={{
        background: "#1A1D27",
        border: "1px solid rgba(255,255,255,0.06)",
      }}
    >
      {CHART_VIEW_OPTIONS.map(opt => (
        <button
          key={opt.value}
          onClick={() => onChange(opt.value)}
          className="rounded-md px-3 py-1.5 text-xs font-medium transition-colors"
          style={{
            fontFamily: "'DM Sans', sans-serif",
            background: view === opt.value ? "rgba(0,212,255,0.1)" : "transparent",
            color: view === opt.value ? "#00D4FF" : "#8B8FA3",
          }}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

// ─── Chart Legend ────────────────────────────────────────────────────────────

function ChartLegend() {
  const items: { label: string; color: string }[] = [
    { label: "Motor burnout", color: EVENT_COLORS.burnout },
    { label: "Apogee", color: EVENT_COLORS.apogee },
    { label: "Ejection", color: EVENT_COLORS.ejection },
    { label: "Landing", color: EVENT_COLORS.landing },
  ];
  return (
    <div className="flex flex-wrap gap-4 mt-3">
      {items.map(item => (
        <div key={item.label} className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
          <span className="text-[11px] text-text-secondary">{item.label}</span>
        </div>
      ))}
    </div>
  );
}

// ─── Key Metrics Display ────────────────────────────────────────────────────

function KeyMetrics({ result }: { result: SimResult }) {
  const { fmtLen } = useUnits();

  const metrics = [
    { label: "Apogee", value: fmtLen(metersToMm(result.apogee)) },
    { label: "Max velocity", value: `${result.maxVelocity} m/s` },
    { label: "Time to apogee", value: `${result.timeToApogee} s` },
    { label: "Ejection time", value: `${result.ejectionTime} s` },
    { label: "Total flight", value: `${result.totalFlightTime} s` },
    { label: "Wind drift", value: fmtLen(metersToMm(result.windDrift)) },
  ];

  return (
    <div className="space-y-2">
      <h4 className="text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary">Flight metrics</h4>
      <div className="space-y-1.5">
        {metrics.map(m => (
          <div
            key={m.label}
            className="flex items-center justify-between rounded-lg px-3 py-2"
            style={{ background: "rgba(255,255,255,0.03)" }}
          >
            <span className="text-xs text-text-secondary">{m.label}</span>
            <span className="text-sm font-semibold text-text-primary" style={{ fontVariantNumeric: "tabular-nums" }}>
              {m.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Event Timeline ─────────────────────────────────────────────────────────

function EventTimeline({ events }: { events: SimEvent[] }) {
  if (events.length === 0) return null;
  return (
    <div className="space-y-2 mt-4">
      <h4 className="text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary">Flight events</h4>
      <div className="space-y-1">
        {events.map((evt, i) => (
          <div key={i} className="flex items-center gap-2 text-xs">
            <span
              className="inline-block h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: EVENT_COLORS[evt.type] ?? "#8B8FA3" }}
            />
            <span className="text-text-secondary" style={{ fontVariantNumeric: "tabular-nums" }}>
              {evt.time.toFixed(2)}s
            </span>
            <span className="text-text-primary">{evt.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Motor Search Input ─────────────────────────────────────────────────────

interface MotorSearchProps {
  selectedMotor: Motor | null;
  onSelect: (motor: Motor) => void;
  onClear: () => void;
  onShowDetail: (motor: Motor) => void;
}

function MotorSearch({ selectedMotor, onSelect, onClear, onShowDetail }: MotorSearchProps) {
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Close on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  // Re-render when CSV motors finish loading
  const [catalogVersion, setCatalogVersion] = useState(0);
  useEffect(() => {
    onMotorsLoaded(() => setCatalogVersion(v => v + 1));
  }, []);

  // Filter and group motors — recompute on every render to avoid stale data
  const q = query.toLowerCase().trim();
  const currentCatalog = MOTOR_CATALOG; // read fresh each render
  void catalogVersion; // ensure re-render dependency when CSV loads

  // When searching: flat sorted list by relevance. No query: grouped by class.
  const isSearching = q.length > 0;

  const searchResults: Motor[] = useMemo(() => {
    if (!isSearching) return [];
    const matched = currentCatalog.filter(
      m =>
        m.name.toLowerCase().includes(q) ||
        m.designation.toLowerCase().includes(q) ||
        m.manufacturer.toLowerCase().includes(q) ||
        m.impulseClass.toLowerCase().includes(q),
    );
    // Sort by relevance: designation startsWith query first, then alphabetical
    matched.sort((a, b) => {
      const aStarts = a.designation.toLowerCase().startsWith(q) ? 0 : 1;
      const bStarts = b.designation.toLowerCase().startsWith(q) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      // Secondary: name startsWith query
      const aName = a.name.toLowerCase().startsWith(q) ? 0 : 1;
      const bName = b.name.toLowerCase().startsWith(q) ? 0 : 1;
      if (aName !== bName) return aName - bName;
      // Tertiary: alphabetical by designation
      return a.designation.localeCompare(b.designation);
    });
    return matched;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- catalogVersion triggers recompute when CSV reloads
  }, [q, isSearching, currentCatalog, catalogVersion]);

  // Grouped map only used when NOT searching
  const groupedMotors = useMemo(() => {
    if (isSearching) return new Map<string, Motor[]>();
    const map = new Map<string, Motor[]>();
    for (const cls of IMPULSE_CLASS_ORDER) {
      const motors = currentCatalog.filter(m => m.impulseClass === cls);
      if (motors.length > 0) map.set(cls, motors);
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- catalogVersion triggers recompute when CSV reloads
  }, [isSearching, currentCatalog, catalogVersion]);

  const totalResults = isSearching
    ? searchResults.length
    : Array.from(groupedMotors.values()).reduce((sum, arr) => sum + arr.length, 0);

  const handleSelect = (m: Motor) => {
    onSelect(m);
    setIsOpen(false);
    setQuery("");
  };

  return (
    <div ref={containerRef} className="relative space-y-1.5">
      <Label className="text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary">Motor</Label>

      {/* Search input */}
      <div className="relative">
        <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-secondary/50" />
        <Input
          ref={inputRef}
          value={query}
          onChange={e => {
            setQuery(e.target.value);
            setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
          placeholder="Search motors..."
          className="rounded-lg border-border-subtle bg-obsidian pl-8 text-sm text-text-primary placeholder:text-text-secondary/50"
        />
        {query && (
          <button
            onClick={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-secondary/50 hover:text-text-primary"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>

      {/* Dropdown results */}
      {isOpen && (
        <div
          className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-lg"
          style={{
            background: "#1A1D27",
            border: "1px solid rgba(255,255,255,0.08)",
            boxShadow: "0 8px 32px rgba(0,0,0,0.5)",
          }}
        >
          <div style={{ maxHeight: 300, overflowY: "auto" }}>
            {totalResults === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-text-secondary/60">No motors found</div>
            ) : isSearching ? (
              /* ── Search results: flat sorted list, no class grouping ── */
              <div className="py-1">
                {searchResults.map((m, idx) => (
                  <button
                    key={`${m.name}-${idx}`}
                    onClick={() => handleSelect(m)}
                    className="flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-white/[0.04]"
                  >
                    <span
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-[10px] font-bold"
                      style={{ background: "rgba(0,212,255,0.1)", color: "#00D4FF" }}
                    >
                      {m.impulseClass}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium text-text-primary">{m.name}</div>
                      <div
                        className="flex items-center gap-2 text-[10px] text-text-secondary/70"
                        style={{ fontVariantNumeric: "tabular-nums" }}
                      >
                        <span>{m.avgThrust}N avg</span>
                        <span className="text-text-secondary/30">|</span>
                        <span>{m.totalImpulse}Ns</span>
                        <span className="text-text-secondary/30">|</span>
                        <span>{m.burnTime}s burn</span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              /* ── No query: grouped by impulse class ── */
              <div className="py-1">
                {Array.from(groupedMotors.entries()).map(([cls, motors]) => (
                  <div key={cls}>
                    {/* Group header */}
                    <div
                      className="sticky top-0 z-10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider"
                      style={{ background: "#1A1D27", color: "#00D4FF" }}
                    >
                      Class {cls}
                    </div>
                    {motors.map((m, idx) => (
                      <button
                        key={`${m.name}-${idx}`}
                        onClick={() => handleSelect(m)}
                        className="flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-white/[0.04]"
                      >
                        <span
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-[10px] font-bold"
                          style={{ background: "rgba(0,212,255,0.1)", color: "#00D4FF" }}
                        >
                          {cls}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-medium text-text-primary">{m.name}</div>
                          <div
                            className="flex items-center gap-2 text-[10px] text-text-secondary/70"
                            style={{ fontVariantNumeric: "tabular-nums" }}
                          >
                            <span>{m.avgThrust}N avg</span>
                            <span className="text-text-secondary/30">|</span>
                            <span>{m.totalImpulse}Ns</span>
                            <span className="text-text-secondary/30">|</span>
                            <span>{m.burnTime}s burn</span>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Selected motor summary */}
      {selectedMotor && (
        <div
          className="flex items-center gap-2 rounded-lg px-3 py-2"
          style={{ background: "rgba(0,212,255,0.04)", border: "1px solid rgba(0,212,255,0.1)" }}
        >
          <span
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-[10px] font-bold"
            style={{ background: "rgba(0,212,255,0.12)", color: "#00D4FF" }}
          >
            {selectedMotor.impulseClass}
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold text-text-primary">{selectedMotor.name}</div>
            <div
              className="flex flex-wrap gap-x-2 gap-y-0 text-[10px] text-text-secondary"
              style={{ fontVariantNumeric: "tabular-nums" }}
            >
              <span>{selectedMotor.totalImpulse}Ns</span>
              <span>{selectedMotor.avgThrust}N</span>
              <span>{selectedMotor.burnTime}s</span>
              <span>delay {selectedMotor.delay}s</span>
            </div>
          </div>
          <button
            onClick={() => onShowDetail(selectedMotor)}
            className="shrink-0 rounded-md p-1.5 text-text-secondary/60 transition-colors hover:bg-white/[0.06] hover:text-cyan"
            aria-label="Motor details"
          >
            <Info className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={onClear}
            className="shrink-0 rounded-md p-1 text-text-secondary/40 transition-colors hover:bg-white/[0.06] hover:text-red-400"
            aria-label="Clear motor selection"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Motor Detail Dialog ────────────────────────────────────────────────────

// ─── Thrust Curve for Motor Detail ──────────────────────────────────────────

function MotorThrustCurve({ motor }: { motor: Motor }) {
  const W = 400;
  const H = 180;
  const PAD = { top: 24, right: 16, bottom: 32, left: 44 };
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;

  const { peakThrust, avgThrust, burnTime } = motor;

  // Generate 4-phase thrust curve points
  const points: { time: number; thrust: number }[] = [];
  // Phase 1: 0 → 0.05s — ramp 0 → peakThrust
  points.push({ time: 0, thrust: 0 });
  points.push({ time: 0.05, thrust: peakThrust });
  // Phase 2: 0.05 → 0.15s — drop peakThrust → avgThrust × 1.1
  points.push({ time: 0.15, thrust: avgThrust * 1.1 });
  // Phase 3: 0.15 → burnTime × 0.85 — hold at avgThrust
  const sustainEnd = burnTime * 0.85;
  if (sustainEnd > 0.15) {
    points.push({ time: sustainEnd, thrust: avgThrust });
  }
  // Phase 4: burnTime × 0.85 → burnTime — taper avgThrust → 0
  points.push({ time: burnTime, thrust: 0 });

  const maxTime = burnTime * 1.1;
  const maxThrust = peakThrust * 1.15;

  const sx = (t: number) => PAD.left + (t / maxTime) * plotW;
  const sy = (n: number) => PAD.top + plotH - (n / maxThrust) * plotH;

  const yTicks = 4;
  const xTicks = 5;
  const yStep = maxThrust / yTicks;
  const xStep = maxTime / xTicks;

  const pathStr = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${sx(p.time).toFixed(2)},${sy(p.thrust).toFixed(2)}`)
    .join(" ");

  return (
    <div className="mt-3">
      <div
        className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-text-secondary"
        style={{ fontFamily: "'Outfit', sans-serif" }}
      >
        Thrust curve
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ maxWidth: W, height: 180 }} aria-hidden="true">
        {/* Background */}
        <rect x={PAD.left} y={PAD.top} width={plotW} height={plotH} fill="rgba(255,255,255,0.015)" rx={4} />

        {/* Horizontal grid + Y labels */}
        {Array.from({ length: yTicks + 1 }, (_, i) => {
          const val = i * yStep;
          const yPos = sy(val);
          return (
            <g key={`y-${i}`}>
              <line
                x1={PAD.left}
                x2={PAD.left + plotW}
                y1={yPos}
                y2={yPos}
                stroke="rgba(255,255,255,0.06)"
                strokeWidth={0.5}
              />
              <text
                x={PAD.left - 6}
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

        {/* Vertical grid + X labels */}
        {Array.from({ length: xTicks + 1 }, (_, i) => {
          const val = i * xStep;
          const xPos = sx(val);
          return (
            <g key={`x-${i}`}>
              <line
                x1={xPos}
                x2={xPos}
                y1={PAD.top}
                y2={PAD.top + plotH}
                stroke="rgba(255,255,255,0.04)"
                strokeWidth={0.5}
              />
              <text
                x={xPos}
                y={PAD.top + plotH + 14}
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
          x={PAD.left + plotW / 2}
          y={H - 2}
          textAnchor="middle"
          fill="#8B8FA3"
          fontSize={8}
          fontFamily="'DM Sans', sans-serif"
        >
          Time (s)
        </text>
        <text
          x={8}
          y={PAD.top + plotH / 2}
          textAnchor="middle"
          fill="#8B8FA3"
          fontSize={8}
          fontFamily="'DM Sans', sans-serif"
          transform={`rotate(-90, 8, ${PAD.top + plotH / 2})`}
        >
          Thrust (N)
        </text>

        {/* Thrust curve line */}
        <path d={pathStr} fill="none" stroke="#00D4FF" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

function MotorDetailDialog({ motor, open, onClose }: { motor: Motor | null; open: boolean; onClose: () => void }) {
  const { fmtLen } = useUnits();
  if (!motor) return null;

  const specs: { label: string; value: string }[] = [
    { label: "Manufacturer", value: motor.manufacturer },
    { label: "Designation", value: motor.designation },
    { label: "Impulse class", value: motor.impulseClass },
    { label: "Dimensions", value: `${fmtLen(motor.diameter)} x ${fmtLen(motor.length)}` },
    { label: "Total impulse", value: `${motor.totalImpulse} Ns` },
    { label: "Average thrust", value: `${motor.avgThrust} N` },
    { label: "Peak thrust", value: `${motor.peakThrust} N` },
    { label: "Burn time", value: `${motor.burnTime} s` },
    { label: "Delay", value: motor.delay === -1 ? "Plugged" : `${motor.delay} s` },
    { label: "Propellant mass", value: `${motor.propMass} g` },
    { label: "Total mass", value: `${motor.totalMass} g` },
  ];

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent
        className="sm:max-w-md"
        style={{
          background: "#1A1D27",
          border: "1px solid rgba(255,255,255,0.06)",
        }}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3">
            <span
              className="flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold"
              style={{ background: "rgba(0,212,255,0.12)", color: "#00D4FF" }}
            >
              {motor.impulseClass}
            </span>
            <span className="text-lg font-semibold text-text-primary" style={{ fontFamily: "Outfit, sans-serif" }}>
              {motor.name}
            </span>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-1.5 mt-2">
          {specs.map(s => (
            <div
              key={s.label}
              className="flex items-center justify-between rounded-lg px-3 py-2"
              style={{ background: "rgba(255,255,255,0.03)" }}
            >
              <span className="text-xs text-text-secondary">{s.label}</span>
              <span className="text-sm font-medium text-text-primary" style={{ fontVariantNumeric: "tabular-nums" }}>
                {s.value}
              </span>
            </div>
          ))}
        </div>

        {/* Thrust curve chart */}
        <MotorThrustCurve motor={motor} />

        <a
          href={motor.buyUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors"
          style={{ background: "rgba(0,212,255,0.12)", color: "#00D4FF" }}
        >
          <ExternalLink className="h-3.5 w-3.5" />
          Buy this motor
        </a>
      </DialogContent>
    </Dialog>
  );
}

// ─── Saved Simulations Panel ────────────────────────────────────────────────

function SavedSimsPanel({
  simulations,
  onDelete,
  onRename,
  onView,
}: {
  simulations: SavedSimulation[];
  onDelete: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onView: (sim: SavedSimulation) => void;
}) {
  const { fmtLen } = useUnits();

  if (simulations.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
        <Clock className="mb-3 h-8 w-8 text-text-secondary/20" strokeWidth={1.5} />
        <p className="text-sm text-text-secondary">No saved simulations yet</p>
        <p className="mt-1 text-xs text-text-secondary/50">Run a simulation and click Save to store results</p>
      </div>
    );
  }

  return (
    <ScrollArea className="h-full">
      <div className="p-4">
        <p className="mb-3 text-[10px] text-text-secondary/50 text-center">
          Double-click a simulation to view its graph
        </p>
        <Accordion type="single" collapsible className="space-y-1.5">
          {simulations.map(sim => (
            <AccordionItem
              key={sim.id}
              value={sim.id}
              className="rounded-lg border-0 cursor-pointer"
              style={{
                background: "rgba(255,255,255,0.02)",
                border: "1px solid rgba(255,255,255,0.06)",
              }}
              onDoubleClick={() => onView(sim)}
            >
              <div className="flex items-center gap-2 px-3">
                <AccordionTrigger className="flex-1 py-3 hover:no-underline">
                  <div className="flex flex-col items-start gap-0.5">
                    <input
                      type="text"
                      value={sim.name}
                      onChange={e => {
                        e.stopPropagation();
                        onRename(sim.id, e.target.value);
                      }}
                      onClick={e => e.stopPropagation()}
                      className="bg-transparent text-sm font-semibold text-text-primary outline-none border-b border-transparent focus:border-cyan/40 w-fit max-w-[160px]"
                      style={{ fontFamily: "Outfit, sans-serif" }}
                    />
                    <span className="text-[10px] text-text-secondary/60">
                      {new Date(sim.timestamp).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                </AccordionTrigger>
                <button
                  onClick={e => {
                    e.stopPropagation();
                    onView(sim);
                  }}
                  className="shrink-0 rounded-md p-1.5 text-text-secondary/40 transition-colors hover:bg-cyan/10 hover:text-cyan"
                  aria-label={`View graph for ${sim.name}`}
                  title="View graph"
                >
                  <LineChart className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => onDelete(sim.id)}
                  className="shrink-0 rounded-md p-1.5 text-text-secondary/40 transition-colors hover:bg-white/[0.06] hover:text-red-400"
                  aria-label={`Delete ${sim.name}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <AccordionContent className="px-3 pb-3 pt-0">
                <div className="space-y-1">
                  {[
                    { label: "Rocket", value: sim.rocketName },
                    { label: "Motor", value: sim.motorName },
                    { label: "Rocket mass", value: `${sim.rocketMassG}g` },
                    { label: "Motor mass", value: `${sim.motorMassG}g` },
                    { label: "Apogee", value: fmtLen(metersToMm(sim.apogee)) },
                    { label: "Max velocity", value: `${sim.maxVelocity} m/s` },
                    { label: "Time to apogee", value: `${sim.timeToApogee}s` },
                    { label: "Ejection time", value: `${sim.ejectionTime}s` },
                    { label: "Total flight", value: `${sim.totalFlightTime}s` },
                    { label: "Wind drift", value: fmtLen(metersToMm(sim.windDrift)) },
                    { label: "Wind speed", value: `${sim.windSpeed} m/s` },
                    { label: "Launch angle", value: `${sim.launchAngle}\u00B0` },
                  ].map(row => (
                    <div
                      key={row.label}
                      className="flex items-center justify-between rounded-md px-2.5 py-1.5"
                      style={{ background: "rgba(255,255,255,0.03)" }}
                    >
                      <span className="text-[11px] text-text-secondary">{row.label}</span>
                      <span
                        className="text-xs font-medium text-text-primary"
                        style={{ fontVariantNumeric: "tabular-nums" }}
                      >
                        {row.value}
                      </span>
                    </div>
                  ))}
                </div>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </ScrollArea>
  );
}

// ─── CFD Slider Field ───────────────────────────────────────────────────────

function CfdSliderField({
  label,
  unit,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="text-xs" style={{ color: "#8B8FA3" }}>
          {label}
        </span>
        <span className="text-xs font-medium" style={{ color: "#E8EAED", fontVariantNumeric: "tabular-nums" }}>
          {value} {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={e => onChange(Number(e.target.value))}
        className="cfd-slider h-1 w-full cursor-pointer appearance-none rounded-full"
        style={{
          background: `linear-gradient(to right, #00D4FF ${((value - min) / (max - min)) * 100}%, rgba(255,255,255,0.1) ${((value - min) / (max - min)) * 100}%)`,
        }}
      />
    </div>
  );
}

// ─── CFD Visualization Tab Panel ────────────────────────────────────────────

function CfdTabPanel({
  parts,
  savedSimulations,
  rocketStats,
  simResult: activeSimResult,
}: {
  parts: ReturnType<typeof useRocketParts>;
  savedSimulations: SavedSimulation[];
  rocketStats: {
    massG: number;
    diameterMm: number;
    totalLengthMm: number;
    noseShape?: string;
    finCount?: number;
    finRootChordMm?: number;
    finTipChordMm?: number;
    finSpanMm?: number;
    finThicknessMm?: number;
  };
  simResult?: SimResult | null;
}) {
  const [flowConditions, setFlowConditions] = useState<FlowConditions>(DEFAULT_FLOW_CONDITIONS);
  const prevSimRef = useRef<SimResult | null>(null);

  // Auto-set flow conditions whenever a new simulation result arrives
  useEffect(() => {
    if (activeSimResult && activeSimResult !== prevSimRef.current) {
      prevSimRef.current = activeSimResult;
      setFlowConditions(prev => ({
        ...prev,
        velocity: Math.round(activeSimResult.maxVelocity / 5) * 5 || prev.velocity,
        altitude: Math.round(activeSimResult.apogee / 2),
      }));
    }
  }, [activeSimResult]);
  const [shellOpacity, setShellOpacity] = useState(0.4);
  const [dragResult, setDragResult] = useState<DragResult | null>(null);
  const [selectedSimId, setSelectedSimId] = useState<string>("");

  const selectedSim = useMemo(
    () => savedSimulations.find(s => s.id === selectedSimId) ?? null,
    [savedSimulations, selectedSimId],
  );

  // Compute Barrowman Cd at the current CFD flow velocity for comparison
  const barrowmanCd = useMemo(() => {
    if (!rocketStats.totalLengthMm) return null;
    return computeReferenceCd(
      {
        rocketMassG: rocketStats.massG || 100,
        rocketDiameterMm: rocketStats.diameterMm || 41,
        motor: { totalImpulse: 0, avgThrust: 0, peakThrust: 0, burnTime: 0, propMass: 0, delay: 0, weight: 0 },
        windSpeed: 0,
        launchAngle: 0,
        railLengthMm: 1000,
        parachuteDiameterMm: 300,
        rocketLengthMm: rocketStats.totalLengthMm,
        noseShape: rocketStats.noseShape,
        finCount: rocketStats.finCount,
        finRootChordMm: rocketStats.finRootChordMm,
        finTipChordMm: rocketStats.finTipChordMm,
        finSpanMm: rocketStats.finSpanMm,
        finThicknessMm: rocketStats.finThicknessMm,
      },
      flowConditions.velocity,
    );
  }, [rocketStats, flowConditions.velocity]);

  const cfdCd = dragResult?.cd ?? null;

  // Comparison metrics
  const comparison = useMemo(() => {
    if (barrowmanCd === null || cfdCd === null) return null;
    const absDiff = cfdCd - barrowmanCd;
    const pctDiff = barrowmanCd !== 0 ? (absDiff / barrowmanCd) * 100 : 0;
    return { absDiff, pctDiff };
  }, [barrowmanCd, cfdCd]);

  const handleFlowChange = useCallback(
    (key: keyof FlowConditions, value: number) => {
      if (key === "altitude" && activeSimResult && activeSimResult.dataPoints.length > 0) {
        // Interpolate velocity from the simulation trajectory at this altitude
        const pts = activeSimResult.dataPoints;
        // Find the ascending portion up to apogee (where velocity is positive)
        const ascending = pts.filter(p => p.velocity > 0 && p.altitude > 0);
        if (ascending.length > 1) {
          // Find the two points that bracket this altitude
          let vel = ascending[0].velocity;
          for (let i = 0; i < ascending.length - 1; i++) {
            const p0 = ascending[i];
            const p1 = ascending[i + 1];
            if ((p0.altitude <= value && p1.altitude >= value) || (p0.altitude >= value && p1.altitude <= value)) {
              const range = p1.altitude - p0.altitude;
              const t = range !== 0 ? (value - p0.altitude) / range : 0;
              vel = p0.velocity + t * (p1.velocity - p0.velocity);
              break;
            }
            // If altitude is beyond all points, use closest
            if (i === ascending.length - 2) {
              vel = ascending[ascending.length - 1].velocity;
            }
          }
          const roundedVel = Math.max(5, Math.round(Math.abs(vel) / 5) * 5);
          setFlowConditions(prev => ({ ...prev, altitude: value, velocity: roundedVel }));
          return;
        }
      }
      setFlowConditions(prev => ({ ...prev, [key]: value }));
    },
    [activeSimResult],
  );

  // When a saved sim is selected, auto-set CFD velocity to match sim's max velocity
  const handleSimSelect = useCallback(
    (simId: string) => {
      setSelectedSimId(simId);
      if (simId) {
        const sim = savedSimulations.find(s => s.id === simId);
        if (sim) {
          setFlowConditions(prev => ({
            ...prev,
            velocity: Math.round(sim.maxVelocity / 5) * 5 || prev.velocity,
          }));
        }
      }
    },
    [savedSimulations],
  );

  if (!parts || parts.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
        <Flame className="mb-3 h-8 w-8 text-text-secondary/20" strokeWidth={1.5} />
        <p className="text-sm text-text-secondary">No parts to visualize</p>
        <p className="mt-1 text-xs text-text-secondary/50">Select a rocket with parts to see CFD analysis</p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      {/* CFD 3D Preview */}
      <div className="relative flex-1 min-h-[300px]" style={{ background: "#0F1117" }}>
        <RocketPreview
          parts={parts as unknown as Osdk.Instance<rocketPart>[]}
          selectedPartId={null}
          onSelectPart={() => {}}
          viewMode="cfd"
          flowConditions={flowConditions}
          shellOpacity={shellOpacity}
          showPressureValues={false}
          onDragResult={setDragResult}
        />
      </div>

      {/* Flow controls + Cd readout */}
      <div
        className="shrink-0 space-y-3 px-4 py-4 overflow-y-auto"
        style={{
          background: "#1A1D27",
          borderTop: "1px solid rgba(255,255,255,0.06)",
          fontFamily: "'DM Sans', sans-serif",
          maxHeight: "55%",
        }}
      >
        {/* Saved sim selector */}
        {savedSimulations.length > 0 && (
          <div className="space-y-1.5">
            <span
              className="text-[10px] font-semibold uppercase tracking-wider block"
              style={{ color: "#8B8FA3", letterSpacing: "0.08em" }}
            >
              Compare with saved sim
            </span>
            <Select value={selectedSimId} onValueChange={handleSimSelect}>
              <SelectTrigger
                className="w-full rounded-lg text-xs"
                style={{
                  background: "#0F1117",
                  border: selectedSimId ? "1px solid rgba(0,212,255,0.25)" : "1px solid rgba(255,255,255,0.08)",
                  color: "#E8EAED",
                }}
              >
                <SelectValue placeholder="Select a saved simulation" />
              </SelectTrigger>
              <SelectContent>
                {savedSimulations.map(sim => (
                  <SelectItem key={sim.id} value={sim.id}>
                    <div className="flex items-center gap-2">
                      <Clock className="h-3 w-3 text-cyan shrink-0" />
                      <span className="truncate">
                        {sim.name} — {sim.motorName} ({sim.maxVelocity} m/s)
                      </span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {selectedSim && (
              <button
                onClick={() => setSelectedSimId("")}
                className="text-[10px] font-medium text-text-secondary/50 transition-colors hover:text-text-secondary"
              >
                Clear selection
              </button>
            )}
          </div>
        )}

        {/* Cd comparison panel — always shown with both methods side by side */}
        <div
          className="rounded-lg p-3 space-y-2.5"
          style={{
            background: "rgba(0,212,255,0.03)",
            border: "1px solid rgba(0,212,255,0.1)",
          }}
        >
          <div className="flex items-center gap-1.5 mb-1">
            <Info className="h-3 w-3 text-cyan shrink-0" />
            <span className="text-[10px] font-semibold uppercase tracking-wider text-cyan">Cd comparison</span>
          </div>

          {/* Side-by-side Cd values */}
          <div className="grid grid-cols-2 gap-2">
            {/* Barrowman Cd */}
            <div className="rounded-lg px-3 py-2.5 text-center" style={{ background: "rgba(255,255,255,0.03)" }}>
              <div className="text-[10px] font-medium text-text-secondary mb-1">Barrowman Cd</div>
              <div
                className="text-lg font-bold"
                style={{
                  color: "#FFB020",
                  fontFamily: "Outfit, sans-serif",
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {barrowmanCd !== null ? barrowmanCd.toFixed(3) : "\u2014"}
              </div>
              <div className="text-[9px] text-text-secondary/50 mt-0.5">Analytical</div>
            </div>

            {/* CFD Cd */}
            <div className="rounded-lg px-3 py-2.5 text-center" style={{ background: "rgba(255,255,255,0.03)" }}>
              <div className="text-[10px] font-medium text-text-secondary mb-1">CFD Cd</div>
              <div
                className="text-lg font-bold"
                style={{
                  color: "#00D4FF",
                  fontFamily: "Outfit, sans-serif",
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {cfdCd !== null ? cfdCd.toFixed(3) : "\u2014"}
              </div>
              <div className="text-[9px] text-text-secondary/50 mt-0.5">Pressure integration</div>
            </div>
          </div>

          {/* Difference display */}
          {comparison && (
            <div
              className="flex items-center justify-between rounded-lg px-3 py-2"
              style={{ background: "rgba(255,255,255,0.03)" }}
            >
              <span className="text-[10px] text-text-secondary">Difference</span>
              <div className="flex items-center gap-2">
                <span
                  className="text-xs font-semibold"
                  style={{
                    fontVariantNumeric: "tabular-nums",
                    color: Math.abs(comparison.pctDiff) < 10 ? "#00D4FF" : "#FFB020",
                  }}
                >
                  {comparison.absDiff >= 0 ? "+" : ""}
                  {comparison.absDiff.toFixed(3)}
                </span>
                <span
                  className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                  style={{
                    fontVariantNumeric: "tabular-nums",
                    background: Math.abs(comparison.pctDiff) < 10 ? "rgba(0,212,255,0.1)" : "rgba(255,176,32,0.1)",
                    color: Math.abs(comparison.pctDiff) < 10 ? "#00D4FF" : "#FFB020",
                  }}
                >
                  {comparison.pctDiff >= 0 ? "+" : ""}
                  {comparison.pctDiff.toFixed(1)}%
                </span>
              </div>
            </div>
          )}

          <div className="text-[9px] text-text-secondary/40 leading-relaxed">
            Both computed at {flowConditions.velocity} m/s{selectedSim ? ` \u2014 ${selectedSim.name}` : ""}
          </div>
        </div>

        <div className="h-px w-full" style={{ background: "rgba(255,255,255,0.06)" }} />

        {/* Velocity */}
        <CfdSliderField
          label="Velocity"
          unit="m/s"
          value={flowConditions.velocity}
          min={10}
          max={500}
          step={5}
          onChange={v => handleFlowChange("velocity", v)}
        />

        {/* Altitude */}
        <CfdSliderField
          label="Altitude"
          unit="m"
          value={flowConditions.altitude}
          min={0}
          max={activeSimResult ? Math.ceil(activeSimResult.apogee / 10) * 10 : 10000}
          step={activeSimResult ? Math.max(1, Math.round(activeSimResult.apogee / 50)) : 100}
          onChange={v => handleFlowChange("altitude", v)}
        />

        {/* Angle of Attack */}
        <CfdSliderField
          label="Angle of attack"
          unit="deg"
          value={flowConditions.angleOfAttack}
          min={-10}
          max={15}
          step={0.5}
          onChange={v => handleFlowChange("angleOfAttack", v)}
        />

        {/* Temperature offset */}
        <CfdSliderField
          label="Temp offset (ISA)"
          unit={"\u00B0C"}
          value={flowConditions.temperatureOffset}
          min={-30}
          max={30}
          step={1}
          onChange={v => handleFlowChange("temperatureOffset", v)}
        />

        <div className="h-px w-full" style={{ background: "rgba(255,255,255,0.06)" }} />

        {/* Shell opacity */}
        <CfdSliderField
          label="Shell opacity"
          unit="%"
          value={Math.round(shellOpacity * 100)}
          min={10}
          max={80}
          step={5}
          onChange={v => setShellOpacity(v / 100)}
        />
      </div>
    </div>
  );
}

// ─── Main Simulation Panel ─────────────────────────────────────────────────

interface SimulationPanelProps {
  savedSimulations: SavedSimulation[];
  setSavedSimulations: React.Dispatch<React.SetStateAction<SavedSimulation[]>>;
}

export function SimulationPanel({ savedSimulations, setSavedSimulations }: SimulationPanelProps) {
  const { fmtLen, lenLabel } = useUnits();

  // Re-render when CSV motors finish loading
  const [, setMotorTick] = useState(0);
  useEffect(() => {
    onMotorsLoaded(() => setMotorTick(t => t + 1));
  }, []);

  // Load all rockets for dropdown
  const { data: rockets, isLoading: rocketsLoading } = useOsdkObjects(rocket, {
    orderBy: { rocketName: "asc" },
    pageSize: 100,
  });

  const [selectedRocketId, setSelectedRocketId] = useState<string>("");
  const [selectedMotor, setSelectedMotor] = useState<Motor | null>(MOTOR_CATALOG[2]); // Default Estes A8-3
  const [windSpeed, setWindSpeed] = useState(0);
  const [launchAngle, setLaunchAngle] = useState(0);
  const [railLengthMm, setRailLengthMm] = useState(1000);
  const [parachuteDiameterMm, setParachuteDiameterMm] = useState(300);
  const [simResult, setSimResult] = useState<SimResult | null>(null);
  const [cdLocked, setCdLocked] = useState(true); // true = use Barrowman calc
  const [cdOverrideValue, setCdOverrideValue] = useState("");
  const [detailMotor, setDetailMotor] = useState<Motor | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [chartView, setChartView] = useState<ChartView>("time");
  const [viewingSavedSim, setViewingSavedSim] = useState<SavedSimulation | null>(null);
  const simCounterRef = useRef(0);

  const selectedRocket = useMemo(
    () => rockets?.find(r => r.rocketId === selectedRocketId) ?? null,
    [rockets, selectedRocketId],
  );

  const parts = useRocketParts(selectedRocketId ?? null);

  // Ballast mass override for simulation
  const [ballastMassOverride, setBallastMassOverride] = useState<number | null>(null);

  // Compute rocket mass, diameter, and Barrowman geometry from parts
  const rocketStats = useMemo(() => {
    if (!parts || parts.length === 0) {
      return {
        massG: 100,
        ballastMassG: 0,
        diameterMm: 41,
        parachuteDiamMm: 0,
        totalLengthMm: 0,
        noseShape: undefined as string | undefined,
        finCount: undefined as number | undefined,
        finRootChordMm: undefined as number | undefined,
        finTipChordMm: undefined as number | undefined,
        finSpanMm: undefined as number | undefined,
        finThicknessMm: undefined as number | undefined,
      };
    }
    const massG = parts.reduce((s, p) => s + (p.massGrams ?? 0), 0);
    const ballastMassG = parts.reduce((s, p) => s + (p.ballastMassGrams ?? 0), 0);
    const hasBallastHolder = parts.some(p => p.partType === "Ballast Holder");
    const bodyDiams = parts
      .filter(p => p.partType === "Body Tube" || p.partType === "Nose Cone" || p.partType === "Coupler")
      .map(p => p.diameterMm ?? 0);
    const diameterMm = bodyDiams.length > 0 ? Math.max(...bodyDiams) : 41;

    // Auto-detect parachute
    const parachute = parts.find(p => p.partType === "Parachute");
    const parachuteDiamMm = parachute?.diameterMm ?? 0;

    // Total rocket length (sum of body tubes, nose cone, couplers, recovery bays)
    const totalLengthMm = parts
      .filter(
        p =>
          p.partType === "Body Tube" ||
          p.partType === "Nose Cone" ||
          p.partType === "Coupler" ||
          p.partType === "Recovery Bay",
      )
      .reduce((sum, p) => sum + (p.lengthMm ?? 0), 0);

    // Nose cone shape
    const noseCone = parts.find(p => p.partType === "Nose Cone");
    const noseShape = noseCone?.noseShape ?? undefined;

    // Fin set geometry
    const finSet = parts.find(p => p.partType === "Fin Set");
    const finCount = finSet?.finCount ?? undefined;
    const finRootChordMm = finSet?.finRootChordMm ?? undefined;
    const finTipChordMm = finSet?.finTipChordMm ?? undefined;
    const finSpanMm = finSet?.finSpanMm ?? undefined;
    const finThicknessMm = finSet?.thicknessMm ?? undefined;

    return {
      massG,
      ballastMassG,
      hasBallastHolder,
      diameterMm,
      parachuteDiamMm,
      totalLengthMm,
      noseShape,
      finCount,
      finRootChordMm,
      finTipChordMm,
      finSpanMm,
      finThicknessMm,
    };
  }, [parts]);

  // Compute reference Cd from Barrowman method (at ~50 m/s coast speed, no motor burn)
  const calculatedCd = useMemo(() => {
    if (!rocketStats.totalLengthMm) return 0.75;
    return computeReferenceCd(
      {
        rocketMassG: rocketStats.massG || 100,
        rocketDiameterMm: rocketStats.diameterMm || 41,
        motor: { totalImpulse: 0, avgThrust: 0, peakThrust: 0, burnTime: 0, propMass: 0, delay: 0, weight: 0 },
        windSpeed: 0,
        launchAngle: 0,
        railLengthMm: 1000,
        parachuteDiameterMm: 300,
        rocketLengthMm: rocketStats.totalLengthMm,
        noseShape: rocketStats.noseShape,
        finCount: rocketStats.finCount,
        finRootChordMm: rocketStats.finRootChordMm,
        finTipChordMm: rocketStats.finTipChordMm,
        finSpanMm: rocketStats.finSpanMm,
        cdOverride: !cdLocked ? parseFloat(cdOverrideValue) || undefined : undefined,
        finThicknessMm: rocketStats.finThicknessMm,
      },
      50,
    );
  }, [rocketStats, cdLocked, cdOverrideValue]);

  // Effective ballast mass (override or from parts)
  const effectiveBallastMassG = ballastMassOverride ?? rocketStats.ballastMassG;

  // Sync override when parts change
  useMemo(() => {
    if (rocketStats.ballastMassG > 0) {
      setBallastMassOverride(null); // Reset to use parts value
    }
  }, [rocketStats.ballastMassG]);

  // When rocket changes, auto-detect parachute diameter
  const handleRocketChange = useCallback((rocketId: string) => {
    setSelectedRocketId(rocketId);
    setSimResult(null);
    setBallastMassOverride(null);
  }, []);

  // Update parachute when parts load
  useMemo(() => {
    if (rocketStats.parachuteDiamMm > 0) {
      setParachuteDiameterMm(rocketStats.parachuteDiamMm);
    }
  }, [rocketStats.parachuteDiamMm]);

  const handleSimulate = useCallback(() => {
    if (!selectedMotor) return;
    const simMotor = toSimMotor(selectedMotor);

    // Pass rocket mass WITHOUT motor — the simulation adds motor mass internally
    // Include ballast mass in the total dry mass
    const result = runSimulation({
      rocketMassG: (rocketStats.massG || 100) + effectiveBallastMassG,
      rocketDiameterMm: rocketStats.diameterMm || 41,
      motor: simMotor,
      windSpeed,
      launchAngle,
      railLengthMm,
      parachuteDiameterMm,
      // Barrowman geometry data from rocket parts
      rocketLengthMm: rocketStats.totalLengthMm || undefined,
      noseShape: rocketStats.noseShape,
      finCount: rocketStats.finCount,
      finRootChordMm: rocketStats.finRootChordMm,
      finTipChordMm: rocketStats.finTipChordMm,
      finSpanMm: rocketStats.finSpanMm,
      finThicknessMm: rocketStats.finThicknessMm,
    });
    setSimResult(result);
  }, [selectedMotor, rocketStats, windSpeed, launchAngle, railLengthMm, parachuteDiameterMm, effectiveBallastMassG]);

  const handleSaveSimulation = useCallback(() => {
    if (!simResult || !selectedMotor) return;
    simCounterRef.current += 1;
    const newSim: SavedSimulation = {
      id: crypto.randomUUID(),
      name: `Sim ${simCounterRef.current}`,
      rocketName: selectedRocket?.rocketName ?? "No rocket selected",
      motorName: selectedMotor.name,
      rocketMassG: Math.round(rocketStats.massG),
      motorMassG: Math.round(selectedMotor.totalMass),
      apogee: simResult.apogee,
      maxVelocity: simResult.maxVelocity,
      timeToApogee: simResult.timeToApogee,
      ejectionTime: simResult.ejectionTime,
      totalFlightTime: simResult.totalFlightTime,
      windDrift: simResult.windDrift,
      windSpeed,
      launchAngle,
      timestamp: Date.now(),
      simResult,
    };
    setSavedSimulations(prev => [...prev, newSim]);
    toast.success("Simulation saved");
  }, [simResult, selectedMotor, selectedRocket, rocketStats.massG, windSpeed, launchAngle, setSavedSimulations]);

  const handleDeleteSimulation = useCallback(
    (id: string) => {
      setSavedSimulations(prev => prev.filter(s => s.id !== id));
      toast("Simulation deleted");
    },
    [setSavedSimulations],
  );

  const handleRenameSimulation = useCallback(
    (id: string, newName: string) => {
      setSavedSimulations(prev => prev.map(s => (s.id === id ? { ...s, name: newName } : s)));
    },
    [setSavedSimulations],
  );

  return (
    <div className="flex h-full min-h-[600px]">
      {/* ── Left Panel: Inputs ── */}
      <div
        className="w-[300px] shrink-0 overflow-y-auto p-5 space-y-5"
        style={{
          borderRight: "1px solid rgba(255,255,255,0.06)",
        }}
      >
        {/* Header with unit toggle */}
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-text-primary" style={{ fontFamily: "Outfit, sans-serif" }}>
            Simulation
          </h3>
          <UnitToggle />
        </div>

        <Separator className="bg-border-subtle" />

        {/* Rocket selector */}
        <div className="space-y-1.5">
          <Label className="text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary">Rocket</Label>
          {rocketsLoading ? (
            <p className="text-xs text-text-secondary">Loading rockets...</p>
          ) : (
            <Select value={selectedRocketId} onValueChange={handleRocketChange}>
              <SelectTrigger className="w-full rounded-lg border-border-subtle bg-obsidian text-sm text-text-primary">
                <SelectValue placeholder="Select a rocket" />
              </SelectTrigger>
              <SelectContent>
                {rockets?.map(r => (
                  <SelectItem key={r.rocketId} value={r.rocketId}>
                    <div className="flex items-center gap-2">
                      <Rocket className="h-3.5 w-3.5 text-cyan" />
                      <span>{r.rocketName}</span>
                    </div>
                  </SelectItem>
                ))}
                {(!rockets || rockets.length === 0) && (
                  <div className="px-2 py-3 text-center text-xs text-text-secondary">No rockets found</div>
                )}
              </SelectContent>
            </Select>
          )}
          {selectedRocket && (
            <div className="flex items-center gap-3 text-[11px] text-text-secondary">
              <span>
                Mass: {Math.round(rocketStats.massG + effectiveBallastMassG)}g
                {effectiveBallastMassG > 0 ? ` (incl. ${Math.round(effectiveBallastMassG)}g ballast)` : ""}
                {selectedMotor
                  ? ` + ${Math.round(selectedMotor.totalMass)}g motor = ${Math.round(rocketStats.massG + effectiveBallastMassG + selectedMotor.totalMass)}g`
                  : ""}
              </span>
              <span>Dia: {fmtLen(rocketStats.diameterMm)}</span>
            </div>
          )}
        </div>

        <Separator className="bg-border-subtle" />

        {/* Searchable Motor selector */}
        <MotorSearch
          selectedMotor={selectedMotor}
          onSelect={setSelectedMotor}
          onClear={() => setSelectedMotor(null)}
          onShowDetail={setDetailMotor}
        />

        <Separator className="bg-border-subtle" />

        {/* Wind speed */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label className="text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary flex items-center gap-1.5">
              <Wind className="h-3 w-3" />
              Wind speed
            </Label>
            <span className="text-xs font-semibold text-text-primary" style={{ fontVariantNumeric: "tabular-nums" }}>
              {windSpeed} m/s
            </span>
          </div>
          <Slider min={0} max={20} step={0.5} value={[windSpeed]} onValueChange={([v]) => setWindSpeed(v)} />
        </div>

        {/* Ballast Mass (g) — separate adjustable parameter */}
        {rocketStats.hasBallastHolder && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary flex items-center gap-1.5">
                <span className="text-[10px]">▣</span>
                Ballast mass
              </Label>
              <span className="text-xs font-semibold text-text-primary" style={{ fontVariantNumeric: "tabular-nums" }}>
                {Math.round(effectiveBallastMassG)}g
              </span>
            </div>
            <Slider
              min={0}
              max={Math.max(200, Math.round(effectiveBallastMassG * 2) || 200)}
              step={1}
              value={[effectiveBallastMassG]}
              onValueChange={([v]) => setBallastMassOverride(v)}
            />
            {rocketStats.ballastMassG > 0 &&
              ballastMassOverride !== null &&
              ballastMassOverride !== rocketStats.ballastMassG && (
                <button
                  onClick={() => setBallastMassOverride(null)}
                  className="text-[10px] font-medium text-cyan transition-colors hover:text-cyan/80"
                >
                  Reset to parts value ({Math.round(rocketStats.ballastMassG)}g)
                </button>
              )}
            <p className="text-[10px] text-text-secondary/60">
              Adjust to see how ballast affects altitude in real time
            </p>
          </div>
        )}

        {/* Coefficient of Drag */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label className="text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary">
              Cd (drag coefficient)
            </Label>
            <button
              onClick={() => {
                if (cdLocked) {
                  setCdOverrideValue(calculatedCd.toFixed(3));
                }
                setCdLocked(!cdLocked);
              }}
              className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors"
              style={{
                color: cdLocked ? "#8B8FA3" : "#00D4FF",
                background: cdLocked ? "transparent" : "rgba(0,212,255,0.08)",
                border: cdLocked ? "1px solid rgba(255,255,255,0.06)" : "1px solid rgba(0,212,255,0.2)",
              }}
            >
              {cdLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
              {cdLocked ? "Auto" : "Override"}
            </button>
          </div>
          {cdLocked ? (
            <div
              className="flex items-center justify-between rounded-lg px-3 py-2"
              style={{ background: "rgba(255,255,255,0.03)" }}
            >
              <span className="text-xs text-text-secondary">Barrowman (calculated)</span>
              <span className="text-sm font-semibold text-text-primary" style={{ fontVariantNumeric: "tabular-nums" }}>
                {calculatedCd.toFixed(3)}
              </span>
            </div>
          ) : (
            <Input
              type="number"
              step={0.01}
              min={0.1}
              max={3.0}
              value={cdOverrideValue}
              onChange={e => setCdOverrideValue(e.target.value)}
              className="rounded-lg border-cyan/30 bg-obsidian text-sm text-text-primary h-8"
              placeholder="e.g. 0.75"
            />
          )}
        </div>

        {/* Launch angle */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label className="text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary flex items-center gap-1.5">
              <Crosshair className="h-3 w-3" />
              Launch angle
            </Label>
            <span className="text-xs font-semibold text-text-primary" style={{ fontVariantNumeric: "tabular-nums" }}>
              {launchAngle}&deg;
            </span>
          </div>
          <Slider min={0} max={15} step={1} value={[launchAngle]} onValueChange={([v]) => setLaunchAngle(v)} />
        </div>

        <Separator className="bg-border-subtle" />

        {/* Launch rail length */}
        <div className="space-y-1.5">
          <Label className="text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary">
            Launch rail length ({lenLabel})
          </Label>
          <Input
            type="number"
            min={100}
            max={3000}
            value={railLengthMm}
            onChange={e => setRailLengthMm(Math.max(100, Number(e.target.value) || 100))}
            className="rounded-lg border-border-subtle bg-obsidian text-sm text-text-primary"
          />
        </div>

        {/* Parachute diameter */}
        <div className="space-y-1.5">
          <Label className="text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary">
            Parachute diameter ({lenLabel})
          </Label>
          <Input
            type="number"
            min={50}
            max={2000}
            value={parachuteDiameterMm}
            onChange={e => setParachuteDiameterMm(Math.max(50, Number(e.target.value) || 300))}
            className="rounded-lg border-border-subtle bg-obsidian text-sm text-text-primary"
          />
          {rocketStats.parachuteDiamMm > 0 && (
            <p className="text-[10px] text-cyan/60">Auto-detected from rocket parachute part</p>
          )}
        </div>

        {/* Simulate button */}
        <Button
          onClick={handleSimulate}
          disabled={!selectedMotor}
          className="w-full rounded-lg bg-cyan py-2.5 text-sm font-semibold text-obsidian hover:bg-cyan/90 disabled:opacity-50"
        >
          <Play className="mr-1.5 h-4 w-4" />
          Simulate flight
        </Button>

        {/* Key metrics (below button when results exist) */}
        {simResult && (
          <>
            <Separator className="bg-border-subtle" />
            <KeyMetrics result={simResult} />
            <EventTimeline events={simResult.events} />
          </>
        )}
      </div>

      {/* ── Center Panel: Graph ── */}
      <div className="flex-1 flex flex-col items-center justify-center p-6 overflow-auto">
        {(() => {
          const displayResult = viewingSavedSim ? viewingSavedSim.simResult : simResult;

          if (!displayResult) {
            return (
              <div className="flex flex-col items-center text-center">
                <Rocket className="mb-3 h-10 w-10 text-text-secondary/20" strokeWidth={1} />
                <p className="text-sm text-text-secondary">
                  Configure parameters and click &quot;Simulate flight&quot;
                </p>
                <p className="mt-1 text-xs text-text-secondary/50">The altitude vs time graph will appear here</p>
              </div>
            );
          }

          return (
            <div className="w-full max-w-[780px]">
              {/* Saved sim viewing banner */}
              {viewingSavedSim && (
                <div
                  className="mb-3 flex items-center justify-between rounded-lg px-4 py-2.5"
                  style={{
                    background: "rgba(0,212,255,0.06)",
                    border: "1px solid rgba(0,212,255,0.15)",
                  }}
                >
                  <div className="flex items-center gap-2">
                    <Info className="h-3.5 w-3.5 text-cyan shrink-0" />
                    <span className="text-xs text-text-primary">
                      Viewing: <span className="font-semibold text-cyan">{viewingSavedSim.name}</span>
                      <span className="text-text-secondary">
                        {" "}
                        — {viewingSavedSim.motorName} on {viewingSavedSim.rocketName}
                      </span>
                    </span>
                  </div>
                  <button
                    onClick={() => setViewingSavedSim(null)}
                    className="flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium text-cyan transition-colors hover:bg-cyan/10"
                  >
                    <X className="h-3 w-3" />
                    Back to live
                  </button>
                </div>
              )}

              {/* Chart header with title, toggle, and save button */}
              <div className="mb-4 flex items-center justify-between gap-3">
                <h3
                  className="text-base font-semibold text-text-primary shrink-0"
                  style={{ fontFamily: "Outfit, sans-serif" }}
                >
                  Altitude vs Time
                </h3>
                <div className="flex items-center gap-2">
                  {simResult && !viewingSavedSim && (
                    <Button
                      onClick={handleSaveSimulation}
                      variant="outline"
                      className="shrink-0 rounded-lg bg-transparent text-xs font-semibold text-cyan hover:bg-cyan/10"
                      style={{
                        border: "1px solid rgba(0,212,255,0.35)",
                      }}
                    >
                      <Save className="mr-1.5 h-3.5 w-3.5" />
                      Save simulation
                    </Button>
                  )}
                </div>
              </div>
              <div
                className="rounded-xl p-4"
                style={{
                  background: "#1A1D27",
                  border: "1px solid rgba(255,255,255,0.06)",
                }}
              >
                <FlightChart result={displayResult} />
                <ChartLegend />
                {/* Key stats summary below chart */}
                <div
                  className="mt-3 flex flex-wrap justify-center gap-x-6 gap-y-1 border-t pt-3"
                  style={{ borderColor: "rgba(255,255,255,0.06)", fontVariantNumeric: "tabular-nums" }}
                >
                  <span className="text-xs text-text-secondary">
                    Apogee <span className="font-semibold text-cyan">{fmtLen(metersToMm(displayResult.apogee))}</span>
                  </span>
                  <span className="text-xs text-text-secondary">
                    Max vel <span className="font-semibold text-text-primary">{displayResult.maxVelocity} m/s</span>
                  </span>
                  <span className="text-xs text-text-secondary">
                    Ejection <span className="font-semibold text-text-primary">{displayResult.ejectionTime}s</span>
                  </span>
                  <span className="text-xs text-text-secondary">
                    Total flight{" "}
                    <span className="font-semibold text-text-primary">{displayResult.totalFlightTime}s</span>
                  </span>
                  <span className="text-xs text-text-secondary">
                    Drift{" "}
                    <span className="font-semibold text-text-primary">
                      {fmtLen(metersToMm(displayResult.windDrift))}
                    </span>
                  </span>
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* ── Right Panel: Tabbed Motor Finder / CFD / Saved Sims ── */}
      {selectedRocket && parts && parts.length > 0 && (
        <div className="w-[380px] shrink-0 flex flex-col" style={{ borderLeft: "1px solid rgba(255,255,255,0.06)" }}>
          <Tabs defaultValue="motor-finder" className="flex flex-col h-full gap-0">
            <div className="shrink-0 px-4 pt-4 pb-2">
              <TabsList
                className="w-full rounded-lg p-0.5"
                style={{
                  background: "#1A1D27",
                  border: "1px solid rgba(255,255,255,0.06)",
                }}
              >
                <TabsTrigger
                  value="motor-finder"
                  className="flex-1 rounded-md px-3 py-1.5 text-xs font-medium data-[state=active]:bg-[rgba(0,212,255,0.1)] data-[state=active]:text-cyan data-[state=active]:shadow-none data-[state=inactive]:text-text-secondary data-[state=inactive]:bg-transparent border-0 data-[state=active]:border-0"
                >
                  Motor Finder
                </TabsTrigger>
                <TabsTrigger
                  value="cfd"
                  className="flex-1 rounded-md px-3 py-1.5 text-xs font-medium data-[state=active]:bg-[rgba(0,212,255,0.1)] data-[state=active]:text-cyan data-[state=active]:shadow-none data-[state=inactive]:text-text-secondary data-[state=inactive]:bg-transparent border-0 data-[state=active]:border-0"
                >
                  CFD
                </TabsTrigger>
                <TabsTrigger
                  value="saved-sims"
                  className="flex-1 rounded-md px-3 py-1.5 text-xs font-medium data-[state=active]:bg-[rgba(0,212,255,0.1)] data-[state=active]:text-cyan data-[state=active]:shadow-none data-[state=inactive]:text-text-secondary data-[state=inactive]:bg-transparent border-0 data-[state=active]:border-0"
                >
                  Saved
                  {savedSimulations.length > 0 && (
                    <span
                      className="ml-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold"
                      style={{ background: "rgba(0,212,255,0.15)", color: "#00D4FF" }}
                    >
                      {savedSimulations.length}
                    </span>
                  )}
                </TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="motor-finder" className="flex-1 overflow-y-auto min-h-0">
              <MotorRecommendationPanel
                parts={parts}
                onUseMotor={motorName => {
                  const found = MOTOR_CATALOG.find(m => m.name === motorName);
                  if (found) setSelectedMotor(found);
                }}
              />
            </TabsContent>
            <TabsContent value="cfd" className="flex-1 overflow-hidden min-h-0">
              <CfdTabPanel
                parts={parts}
                savedSimulations={savedSimulations}
                rocketStats={rocketStats}
                simResult={simResult}
              />
            </TabsContent>
            <TabsContent value="saved-sims" className="flex-1 overflow-y-auto min-h-0">
              <SavedSimsPanel
                simulations={savedSimulations}
                onDelete={handleDeleteSimulation}
                onRename={handleRenameSimulation}
                onView={setViewingSavedSim}
              />
            </TabsContent>
          </Tabs>
        </div>
      )}

      {/* Motor detail dialog */}
      <MotorDetailDialog motor={detailMotor} open={detailMotor !== null} onClose={() => setDetailMotor(null)} />
    </div>
  );
}
