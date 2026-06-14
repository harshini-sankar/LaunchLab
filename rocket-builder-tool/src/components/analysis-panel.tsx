import { useState, useMemo, useCallback, useRef } from "react";
import { useOsdkObjects, useOsdkAction } from "@osdk/react/experimental";
import { rocket, flightLog, RocketTrial, $Actions } from "../../.osdk/src";
import { MOTOR_CATALOG } from "@/lib/motors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  LineChart as RechartsLineChart,
  BarChart as RechartsBarChart,
  ScatterChart as RechartsScatterChart,
  PieChart as RechartsPieChart,
  Line,
  Bar,
  Scatter,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import {
  GitCompare,
  ClipboardList,
  Upload,
  FileText,
  Rocket,
  Trash2,
  ChevronDown,
  ChevronUp,
  Pencil,
  AlertTriangle,
  Plus,
  BarChart3,
  X,
  Table2,
  Settings2,
  Database,
} from "lucide-react";
import { toast } from "sonner";
import type { SavedSimulation } from "./simulation-panel";
import type { SimResult } from "@/lib/motors";

// ─── PF2 Parser ─────────────────────────────────────────────────────────────

interface AltimeterPoint {
  time: number;
  altitude: number;
}

function parsePf2(content: string): AltimeterPoint[] {
  const lines = content.split(/\r?\n/);
  const points: AltimeterPoint[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("//")) continue;
    const parts = trimmed.split(/[,\t\s]+/);
    if (parts.length < 2) continue;
    const time = parseFloat(parts[0]);
    const altitude = parseFloat(parts[1]);
    if (isFinite(time) && isFinite(altitude) && time >= 0) {
      points.push({ time, altitude });
    }
  }
  return points;
}

// ─── Interpolation Utility ──────────────────────────────────────────────────

function interpolateAt(points: { time: number; altitude: number }[], t: number): number {
  if (points.length === 0) return 0;
  if (t <= points[0].time) return points[0].altitude;
  if (t >= points[points.length - 1].time) return points[points.length - 1].altitude;
  for (let i = 0; i < points.length - 1; i++) {
    if (t >= points[i].time && t <= points[i + 1].time) {
      const frac = (t - points[i].time) / (points[i + 1].time - points[i].time);
      return points[i].altitude + frac * (points[i + 1].altitude - points[i].altitude);
    }
  }
  return points[points.length - 1].altitude;
}

// ─── Comparison Analysis ────────────────────────────────────────────────────

interface ComparisonResults {
  simApogee: number;
  actualApogee: number;
  apogeeDiff: number;
  apogeePctErr: number;
  simTimeToApogee: number;
  actualTimeToApogee: number;
  simTotalFlight: number;
  actualTotalFlight: number;
  simMaxVelocity: number;
  simEjectionTime: number;
  actualEjectionTime: number | null;
  rmsError: number;
  accuracyPct: number;
}

function computeComparison(sim: SimResult, altData: AltimeterPoint[]): ComparisonResults {
  const simApogee = sim.apogee; // meters
  const actualApogee = Math.max(...altData.map(p => p.altitude));
  const apogeeDiff = Math.abs(simApogee - actualApogee);
  const apogeePctErr = actualApogee > 0 ? (apogeeDiff / actualApogee) * 100 : 0;

  const simTimeToApogee = sim.timeToApogee;
  const actualApogeePoint = altData.reduce((best, p) => (p.altitude > best.altitude ? p : best));
  const actualTimeToApogee = actualApogeePoint.time;

  const simTotalFlight = sim.totalFlightTime;
  const lastPoint = altData[altData.length - 1];
  const actualTotalFlight = lastPoint?.time ?? 0;

  const simMaxVelocity = sim.maxVelocity;
  const simEjectionTime = sim.ejectionTime;

  // Detect ejection from altimeter — look for inflection after apogee
  let actualEjectionTime: number | null = null;
  const apogeeIdx = altData.indexOf(actualApogeePoint);
  if (apogeeIdx > 0 && apogeeIdx < altData.length - 2) {
    // Look for rate-of-descent change (parachute deployment) after apogee
    for (let i = apogeeIdx + 1; i < altData.length - 1; i++) {
      const rateBefore = altData[i].altitude - altData[i - 1].altitude;
      const rateAfter = altData[i + 1].altitude - altData[i].altitude;
      // A big change in descent rate means ejection (rate gets less negative)
      if (rateBefore < -1 && rateAfter > rateBefore * 0.3) {
        actualEjectionTime = altData[i].time;
        break;
      }
    }
  }

  // RMS error — interpolate both to common time points
  const minTime = 0;
  const maxTime = Math.min(
    sim.dataPoints[sim.dataPoints.length - 1]?.time ?? 0,
    altData[altData.length - 1]?.time ?? 0,
  );
  const numSamples = 100;
  let sumSqError = 0;
  const step = maxTime / numSamples;
  const simPoints = sim.dataPoints.map(p => ({ time: p.time, altitude: p.altitude }));
  for (let i = 0; i <= numSamples; i++) {
    const t = minTime + step * i;
    const simAlt = interpolateAt(simPoints, t);
    const actAlt = interpolateAt(altData, t);
    sumSqError += (simAlt - actAlt) ** 2;
  }
  const rmsError = Math.sqrt(sumSqError / (numSamples + 1));

  const accuracyPct = 100 - apogeePctErr;

  return {
    simApogee,
    actualApogee,
    apogeeDiff,
    apogeePctErr,
    simTimeToApogee,
    actualTimeToApogee,
    simTotalFlight,
    actualTotalFlight,
    simMaxVelocity,
    simEjectionTime,
    actualEjectionTime,
    rmsError,
    accuracyPct,
  };
}

// ─── Accuracy Color Helper ──────────────────────────────────────────────────

function accuracyColor(pctErr: number): string {
  if (pctErr < 5) return "#34D399";
  if (pctErr < 15) return "#FBBF24";
  return "#FF4D6A";
}

function accuracyLabel(pctErr: number): string {
  if (pctErr < 5) return "Excellent";
  if (pctErr < 15) return "Good";
  return "Poor";
}

// ─── Comparison Chart ───────────────────────────────────────────────────────

interface ComparisonChartProps {
  simResult: SimResult;
  altData: AltimeterPoint[];
}

function ComparisonChart({ simResult, altData }: ComparisonChartProps) {
  const W = 700;
  const H = 380;
  const PAD = { top: 30, right: 30, bottom: 50, left: 60 };
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;

  // Determine scales from both datasets
  const simMaxTime = simResult.dataPoints[simResult.dataPoints.length - 1]?.time ?? 0;
  const altMaxTime = altData[altData.length - 1]?.time ?? 0;
  const maxTime = Math.max(simMaxTime, altMaxTime);

  const simMaxAlt = Math.max(...simResult.dataPoints.map(p => p.altitude), 0);
  const altMaxAlt = Math.max(...altData.map(p => p.altitude), 0);
  const maxAlt = Math.max(simMaxAlt, altMaxAlt);

  const altStep = maxAlt > 500 ? 100 : maxAlt > 100 ? 25 : maxAlt > 50 ? 10 : 5;
  const niceMaxAlt = Math.ceil(maxAlt / altStep) * altStep || altStep;
  const niceMaxTime = Math.ceil(maxTime / 5) * 5 || 5;

  const xScale = (t: number) => PAD.left + (t / niceMaxTime) * plotW;
  const yScale = (a: number) => PAD.top + plotH - (a / niceMaxAlt) * plotH;

  // Build sim path
  const simPathD = simResult.dataPoints
    .map((p, i) => `${i === 0 ? "M" : "L"}${xScale(p.time)},${yScale(p.altitude)}`)
    .join(" ");

  // Build altimeter path
  const altPathD = altData.map((p, i) => `${i === 0 ? "M" : "L"}${xScale(p.time)},${yScale(p.altitude)}`).join(" ");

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

  // Event markers on sim line
  const eventColors: Record<string, string> = {
    burnout: "#FFB020",
    apogee: "#00D4FF",
    ejection: "#FF4D6A",
    landing: "#8B8FA3",
  };

  const eventMarkers = simResult.events.map(evt => {
    const cp = simResult.dataPoints.reduce((best, p) =>
      Math.abs(p.time - evt.time) < Math.abs(best.time - evt.time) ? p : best,
    );
    return { ...evt, cx: xScale(cp.time), cy: yScale(cp.altitude) };
  });

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" aria-hidden="true">
      <rect x={PAD.left} y={PAD.top} width={plotW} height={plotH} fill="#151821" rx={4} />

      {/* Grid */}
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
        Altitude (m)
      </text>

      {/* Simulation line (cyan) */}
      <path d={simPathD} fill="none" stroke="#00D4FF" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />

      {/* Altimeter line (orange/coral) */}
      <path
        d={altPathD}
        fill="none"
        stroke="#FF8C42"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="6 3"
      />

      {/* Event markers on sim */}
      {eventMarkers.map((evt, i) => (
        <circle
          key={i}
          cx={evt.cx}
          cy={evt.cy}
          r={evt.type === "apogee" ? 5 : 3.5}
          fill={eventColors[evt.type] ?? "#8B8FA3"}
          stroke="#0F1117"
          strokeWidth={1.5}
        />
      ))}

      {/* Legend */}
      <g transform={`translate(${PAD.left + 12}, ${PAD.top + 12})`}>
        <line x1={0} y1={0} x2={20} y2={0} stroke="#00D4FF" strokeWidth={2} />
        <text x={26} y={4} fill="#E8EAED" fontSize={10} fontFamily="DM Sans, sans-serif">
          Simulation
        </text>
        <line x1={0} y1={16} x2={20} y2={16} stroke="#FF8C42" strokeWidth={2} strokeDasharray="6 3" />
        <text x={26} y={20} fill="#E8EAED" fontSize={10} fontFamily="DM Sans, sans-serif">
          Altimeter data
        </text>
      </g>
    </svg>
  );
}

// ─── Compare Tab ────────────────────────────────────────────────────────────

interface CompareTabProps {
  savedSimulations: SavedSimulation[];
}

function CompareTab({ savedSimulations }: CompareTabProps) {
  const [selectedSimId, setSelectedSimId] = useState("");
  const [altData, setAltData] = useState<AltimeterPoint[] | null>(null);
  const [compareMode, setCompareMode] = useState<"altimeter" | "prediction">("altimeter");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedSim = useMemo(
    () => savedSimulations.find(s => s.id === selectedSimId) ?? null,
    [savedSimulations, selectedSimId],
  );

  const comparison = useMemo(() => {
    if (!selectedSim || !altData || altData.length === 0) return null;
    return computeComparison(selectedSim.simResult, altData);
  }, [selectedSim, altData]);

  const handleFileUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = reader.result as string;
      const parsed = parsePf2(text);
      if (parsed.length > 0) {
        setAltData(parsed);
        toast.success(`Loaded ${parsed.length} data points`);
      } else {
        toast.error("No valid data found in file");
      }
    };
    reader.readAsText(file);
  }, []);

  return (
    <div className="flex h-full min-h-[600px]">
      {/* Left Panel */}
      <div
        className="w-[300px] shrink-0 overflow-y-auto p-5 space-y-5"
        style={{ borderRight: "1px solid rgba(255,255,255,0.06)" }}
      >
        <h3 className="text-sm font-semibold text-text-primary" style={{ fontFamily: "Outfit, sans-serif" }}>
          Compare
        </h3>

        <Separator className="bg-border-subtle" />

        {/* Simulation selector */}
        <div className="space-y-1.5">
          <Label className="text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary">Simulation</Label>
          {savedSimulations.length === 0 ? (
            <div
              className="flex items-center gap-2 rounded-lg px-3 py-3 text-xs text-text-secondary/60"
              style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)" }}
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-yellow-500/60" />
              <span>Save a simulation in the Simulate tab first</span>
            </div>
          ) : (
            <Select value={selectedSimId} onValueChange={setSelectedSimId}>
              <SelectTrigger className="w-full rounded-lg border-border-subtle bg-obsidian text-sm text-text-primary">
                <SelectValue placeholder="Select a simulation" />
              </SelectTrigger>
              <SelectContent>
                {savedSimulations.map(s => (
                  <SelectItem key={s.id} value={s.id}>
                    <div className="flex items-center gap-2">
                      <Rocket className="h-3.5 w-3.5 text-cyan" />
                      <span>
                        {s.name} — {s.motorName}
                      </span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {selectedSim && (
            <div
              className="flex flex-wrap gap-x-2 gap-y-0.5 rounded-lg px-3 py-2 text-[10px] text-text-secondary"
              style={{ background: "rgba(255,255,255,0.02)", fontVariantNumeric: "tabular-nums" }}
            >
              <span>Apogee: {selectedSim.apogee.toFixed(1)}m</span>
              <span>Motor: {selectedSim.motorName}</span>
              <span>Rocket: {selectedSim.rocketName}</span>
            </div>
          )}
        </div>

        <Separator className="bg-border-subtle" />

        {/* Compare against toggle */}
        <div className="space-y-1.5">
          <Label className="text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary">
            Compare against
          </Label>
          <div
            className="flex rounded-lg p-0.5"
            style={{ background: "#1A1D27", border: "1px solid rgba(255,255,255,0.06)" }}
          >
            <button
              onClick={() => setCompareMode("altimeter")}
              className="flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors"
              style={{
                background: compareMode === "altimeter" ? "rgba(0,212,255,0.1)" : "transparent",
                color: compareMode === "altimeter" ? "#00D4FF" : "#8B8FA3",
              }}
            >
              Altimeter (PF2)
            </button>
            <button
              onClick={() => setCompareMode("prediction")}
              className="flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors"
              style={{
                background: compareMode === "prediction" ? "rgba(0,212,255,0.1)" : "transparent",
                color: compareMode === "prediction" ? "#00D4FF" : "#8B8FA3",
              }}
            >
              Prediction
            </button>
          </div>
        </div>

        {compareMode === "altimeter" ? (
          <div className="space-y-2">
            <Label className="text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary">
              PF2 file upload
            </Label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pf2,.csv,.txt"
              onChange={handleFileUpload}
              className="hidden"
            />
            <Button
              onClick={() => fileInputRef.current?.click()}
              variant="outline"
              className="w-full rounded-lg border-border-subtle bg-obsidian text-xs font-medium text-text-secondary hover:bg-secondary hover:text-text-primary"
            >
              <Upload className="mr-1.5 h-3.5 w-3.5" />
              Upload altimeter file
            </Button>
            {altData && (
              <div
                className="flex items-center gap-2 rounded-lg px-3 py-2"
                style={{ background: "rgba(255,140,66,0.06)", border: "1px solid rgba(255,140,66,0.15)" }}
              >
                <FileText className="h-3.5 w-3.5 text-[#FF8C42] shrink-0" />
                <span className="text-xs text-text-primary">
                  Loaded <span className="font-semibold text-[#FF8C42]">{altData.length}</span> data points
                </span>
                <button
                  onClick={() => {
                    setAltData(null);
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  }}
                  className="ml-auto text-text-secondary/40 hover:text-red-400"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center py-8 text-center">
            <div
              className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg"
              style={{ background: "rgba(255,255,255,0.03)" }}
            >
              <AlertTriangle className="h-5 w-5 text-text-secondary/30" />
            </div>
            <p className="text-sm text-text-secondary">Prediction model</p>
            <p className="mt-1 text-xs text-text-secondary/50">Coming soon</p>
          </div>
        )}
      </div>

      {/* Center Panel: Chart */}
      <div className="flex-1 flex flex-col items-center justify-center p-6 overflow-auto">
        {selectedSim && altData && altData.length > 0 ? (
          <div className="w-full max-w-[780px]">
            <h3 className="mb-4 text-base font-semibold text-text-primary" style={{ fontFamily: "Outfit, sans-serif" }}>
              Simulation vs Altimeter
            </h3>
            <div
              className="rounded-xl p-4"
              style={{ background: "#1A1D27", border: "1px solid rgba(255,255,255,0.06)" }}
            >
              <ComparisonChart simResult={selectedSim.simResult} altData={altData} />
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center text-center">
            <GitCompare className="mb-3 h-10 w-10 text-text-secondary/20" strokeWidth={1} />
            <p className="text-sm text-text-secondary">Select a simulation and upload altimeter data</p>
            <p className="mt-1 text-xs text-text-secondary/50">The comparison chart will appear here</p>
          </div>
        )}
      </div>

      {/* Right Panel: Results */}
      <div
        className="w-[250px] shrink-0 overflow-y-auto p-5 space-y-4"
        style={{ borderLeft: "1px solid rgba(255,255,255,0.06)" }}
      >
        <h4 className="text-sm font-semibold text-text-primary" style={{ fontFamily: "Outfit, sans-serif" }}>
          Analysis results
        </h4>

        {comparison ? (
          <div className="space-y-3">
            {/* Accuracy score */}
            <div
              className="flex flex-col items-center rounded-lg p-3"
              style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)" }}
            >
              <span className="text-[10px] font-medium uppercase tracking-wider text-text-secondary">Accuracy</span>
              <span
                className="mt-1 text-2xl font-bold"
                style={{
                  fontFamily: "Outfit, sans-serif",
                  color: accuracyColor(comparison.apogeePctErr),
                }}
              >
                {Math.max(0, comparison.accuracyPct).toFixed(1)}%
              </span>
              <span
                className="text-[10px] font-semibold uppercase"
                style={{ color: accuracyColor(comparison.apogeePctErr) }}
              >
                {accuracyLabel(comparison.apogeePctErr)}
              </span>
            </div>

            <Separator className="bg-border-subtle" />

            {/* Apogee */}
            <ResultRow label="Apogee (sim)" value={`${comparison.simApogee.toFixed(1)} m`} />
            <ResultRow label="Apogee (actual)" value={`${comparison.actualApogee.toFixed(1)} m`} />
            <ResultRow
              label="Apogee diff"
              value={`${comparison.apogeeDiff.toFixed(1)} m (${comparison.apogeePctErr.toFixed(1)}%)`}
              color={accuracyColor(comparison.apogeePctErr)}
            />

            <Separator className="bg-border-subtle" />

            {/* Time to apogee */}
            <ResultRow label="Time to apogee (sim)" value={`${comparison.simTimeToApogee.toFixed(2)} s`} />
            <ResultRow label="Time to apogee (actual)" value={`${comparison.actualTimeToApogee.toFixed(2)} s`} />

            <Separator className="bg-border-subtle" />

            {/* Total flight */}
            <ResultRow label="Total flight (sim)" value={`${comparison.simTotalFlight.toFixed(1)} s`} />
            <ResultRow label="Total flight (actual)" value={`${comparison.actualTotalFlight.toFixed(1)} s`} />

            <Separator className="bg-border-subtle" />

            {/* Max velocity (sim only) */}
            <ResultRow label="Max velocity (sim)" value={`${comparison.simMaxVelocity.toFixed(1)} m/s`} />

            {/* Ejection */}
            <ResultRow label="Ejection (sim)" value={`${comparison.simEjectionTime.toFixed(2)} s`} />
            <ResultRow
              label="Ejection (actual)"
              value={
                comparison.actualEjectionTime !== null
                  ? `${comparison.actualEjectionTime.toFixed(2)} s`
                  : "Not detected"
              }
            />

            <Separator className="bg-border-subtle" />

            {/* RMS Error */}
            <ResultRow label="RMS error" value={`${comparison.rmsError.toFixed(2)} m`} />
          </div>
        ) : (
          <div className="flex flex-col items-center py-12 text-center">
            <p className="text-xs text-text-secondary/50">
              Load both simulation and altimeter data to see analysis results
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function ResultRow({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-lg px-3 py-2" style={{ background: "rgba(255,255,255,0.03)" }}>
      <span className="text-[10px] text-text-secondary">{label}</span>
      <span className="text-xs font-semibold" style={{ fontVariantNumeric: "tabular-nums", color: color ?? "#E8EAED" }}>
        {value}
      </span>
    </div>
  );
}

// ─── Flight Log Tab ─────────────────────────────────────────────────────────

interface FlightLogFormData {
  flightName: string;
  rocketId: string;
  simulatedMassG: string;
  realMassG: string;
  motorType: string;
  motorWeight: string;
  motorSerialNumber: string;
  parachuteColor: string;
  parachuteSizeMm: string;
  ballastWeightG: string;
  tiltAngleDeg: string;
  launchTime: string;
  windSpeedMs: string;
  ejectionTimeSec: string;
  landingTimeSec: string;
  altimeterHeightM: string;
  altimeterNumber: string;
  comments: string;
}

const emptyForm: FlightLogFormData = {
  flightName: "",
  rocketId: "",
  simulatedMassG: "",
  realMassG: "",
  motorType: "",
  motorWeight: "",
  motorSerialNumber: "",
  parachuteColor: "",
  parachuteSizeMm: "",
  ballastWeightG: "",
  tiltAngleDeg: "",
  launchTime: "",
  windSpeedMs: "",
  ejectionTimeSec: "",
  landingTimeSec: "",
  altimeterHeightM: "",
  altimeterNumber: "",
  comments: "",
};

function MotorSearchSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          className="flex h-9 w-full items-center justify-between rounded-lg border border-border-subtle bg-obsidian px-3 text-sm text-text-primary"
          role="combobox"
          aria-expanded={open}
        >
          <span className={value ? "text-text-primary" : "text-text-secondary/50"}>{value || "Search motors..."}</span>
          <ChevronDown className="ml-2 h-3.5 w-3.5 shrink-0 text-text-secondary/40" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[var(--radix-popover-trigger-width)] p-0"
        align="start"
        style={{ background: "#1A1D27", border: "1px solid rgba(255,255,255,0.1)" }}
      >
        <Command className="bg-transparent">
          <CommandInput placeholder="Search motors..." className="h-9 text-sm text-text-primary" />
          <CommandList className="max-h-52">
            <CommandEmpty className="py-3 text-center text-xs text-text-secondary/50">No motors found</CommandEmpty>
            <CommandGroup>
              {value && (
                <CommandItem
                  value="_clear"
                  onSelect={() => {
                    onChange("");
                    setOpen(false);
                  }}
                  className="text-xs text-text-secondary/60"
                >
                  Clear selection
                </CommandItem>
              )}
              {MOTOR_CATALOG.map(m => (
                <CommandItem
                  key={m.name}
                  value={m.name}
                  onSelect={() => {
                    onChange(m.name);
                    setOpen(false);
                  }}
                  className="text-sm"
                >
                  <span className={value === m.name ? "font-semibold text-cyan" : "text-text-primary"}>{m.name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function FlightLogTab() {
  const [form, setForm] = useState<FlightLogFormData>({ ...emptyForm });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [deleteConfirm, setDeleteConfirm] = useState<any | null>(null);

  const { data: rockets, isLoading: rocketsLoading } = useOsdkObjects(rocket, {
    orderBy: { rocketName: "asc" },
    pageSize: 100,
  });

  const { data: flightLogs, isLoading: logsLoading } = useOsdkObjects(flightLog, {
    pageSize: 200,
    orderBy: {},
  });

  const { applyAction: createAction, isPending: isCreating } = useOsdkAction($Actions.createFlightLog);
  const { applyAction: editAction, isPending: isEditing } = useOsdkAction($Actions.editFlightLog);
  const { applyAction: deleteAction } = useOsdkAction($Actions.deleteFlightLog);

  const updateField = useCallback(<K extends keyof FlightLogFormData>(key: K, value: FlightLogFormData[K]) => {
    setForm(prev => ({ ...prev, [key]: value }));
  }, []);

  const handleSave = async () => {
    if (!form.flightName.trim()) {
      toast.error("Flight name is required");
      return;
    }

    const numOrUndef = (v: string) => {
      const n = parseFloat(v);
      return isFinite(n) ? n : undefined;
    };

    if (editingId) {
      // Find the existing flight log object to pass to edit action
      const existing = flightLogs?.find(l => l.flightLogId === editingId);
      if (!existing) {
        toast.error("Flight log not found");
        return;
      }
      await editAction({
        flightLog: existing,
        flightName: form.flightName.trim(),
        rocketId: form.rocketId || undefined,
        simulatedMassG: numOrUndef(form.simulatedMassG),
        realMassG: numOrUndef(form.realMassG),
        motorType: form.motorType || undefined,
        motorWeight: numOrUndef(form.motorWeight),
        motorSerialNumber: form.motorSerialNumber || undefined,
        parachuteColor: form.parachuteColor || undefined,
        parachuteSizeMm: numOrUndef(form.parachuteSizeMm),
        ballastWeightG: numOrUndef(form.ballastWeightG),
        tiltAngleDeg: numOrUndef(form.tiltAngleDeg),
        launchTime: form.launchTime || undefined,
        windSpeedMs: numOrUndef(form.windSpeedMs),
        ejectionTimeSec: numOrUndef(form.ejectionTimeSec),
        landingTimeSec: numOrUndef(form.landingTimeSec),
        altimeterHeightM: numOrUndef(form.altimeterHeightM),
        altimeterNumber: form.altimeterNumber || undefined,
        comments: form.comments || undefined,
      });
      toast.success("Flight log updated");
      setEditingId(null);
    } else {
      const id = crypto.randomUUID();
      await createAction({
        flightLogId: id,
        flightName: form.flightName.trim(),
        rocketId: form.rocketId || undefined,
        simulatedMassG: numOrUndef(form.simulatedMassG),
        realMassG: numOrUndef(form.realMassG),
        motorType: form.motorType || undefined,
        motorWeight: numOrUndef(form.motorWeight),
        motorSerialNumber: form.motorSerialNumber || undefined,
        parachuteColor: form.parachuteColor || undefined,
        parachuteSizeMm: numOrUndef(form.parachuteSizeMm),
        ballastWeightG: numOrUndef(form.ballastWeightG),
        tiltAngleDeg: numOrUndef(form.tiltAngleDeg),
        launchTime: form.launchTime || undefined,
        windSpeedMs: numOrUndef(form.windSpeedMs),
        ejectionTimeSec: numOrUndef(form.ejectionTimeSec),
        landingTimeSec: numOrUndef(form.landingTimeSec),
        altimeterHeightM: numOrUndef(form.altimeterHeightM),
        altimeterNumber: form.altimeterNumber || undefined,
        comments: form.comments || undefined,
      });
      toast.success("Flight log saved");
    }
    setForm({ ...emptyForm });
  };

  const handleEdit = useCallback((log: NonNullable<typeof flightLogs>[number]) => {
    setEditingId(log.flightLogId);
    setForm({
      flightName: log.flightName ?? "",
      rocketId: log.rocketId ?? "",
      simulatedMassG: log.simulatedMassG?.toString() ?? "",
      realMassG: log.realMassG?.toString() ?? "",
      motorType: log.motorType ?? "",
      motorWeight: log.motorWeight?.toString() ?? "",
      motorSerialNumber: log.motorSerialNumber ?? "",
      parachuteColor: log.parachuteColor ?? "",
      parachuteSizeMm: log.parachuteSizeMm?.toString() ?? "",
      ballastWeightG: log.ballastWeightG?.toString() ?? "",
      tiltAngleDeg: log.tiltAngleDeg?.toString() ?? "",
      launchTime: log.launchTime ?? "",
      windSpeedMs: log.windSpeedMs?.toString() ?? "",
      ejectionTimeSec: log.ejectionTimeSec?.toString() ?? "",
      landingTimeSec: log.landingTimeSec?.toString() ?? "",
      altimeterHeightM: log.altimeterHeightM?.toString() ?? "",
      altimeterNumber: log.altimeterNumber ?? "",
      comments: log.comments ?? "",
    });
  }, []);

  const handleDelete = (log: NonNullable<typeof flightLogs>[number]) => {
    setDeleteConfirm(log);
  };

  const confirmDelete = async () => {
    if (!deleteConfirm) return;
    // Clear expanded/editing state first to prevent accessing deleted data
    if (expandedLogId === deleteConfirm.flightLogId) setExpandedLogId(null);
    if (editingId === deleteConfirm.flightLogId) {
      setEditingId(null);
      setForm({ ...emptyForm });
    }
    await deleteAction({ flightLog: deleteConfirm });
    setDeleteConfirm(null);
    toast("Flight log deleted");
  };

  const handleCancel = () => {
    setEditingId(null);
    setForm({ ...emptyForm });
  };

  const isPending = isCreating || isEditing;

  // Get rocket name for a log
  const rocketName = useCallback(
    (rId: string | undefined | null) => {
      if (!rId) return null;
      return rockets?.find(r => r.rocketId === rId)?.rocketName ?? null;
    },
    [rockets],
  );

  return (
    <div className="flex h-full min-h-[600px]">
      {/* Left: Entry form */}
      <ScrollArea className="w-[420px] shrink-0" style={{ borderRight: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="p-5 space-y-4">
          <h3 className="text-sm font-semibold text-text-primary" style={{ fontFamily: "Outfit, sans-serif" }}>
            {editingId ? "Edit flight log" : "New flight log"}
          </h3>

          {/* Rocket selector */}
          <div className="space-y-1.5">
            <Label className="text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary">Rocket</Label>
            {rocketsLoading ? (
              <p className="text-xs text-text-secondary">Loading...</p>
            ) : (
              <Select value={form.rocketId} onValueChange={v => updateField("rocketId", v)}>
                <SelectTrigger className="w-full rounded-lg border-border-subtle bg-obsidian text-sm text-text-primary">
                  <SelectValue placeholder="Select a rocket (optional)" />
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
                </SelectContent>
              </Select>
            )}
          </div>

          {/* Flight name */}
          <div className="space-y-1.5">
            <Label className="text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary">
              Flight name
            </Label>
            <Input
              value={form.flightName}
              onChange={e => updateField("flightName", e.target.value)}
              placeholder="e.g. Launch #1"
              className="rounded-lg border-border-subtle bg-obsidian text-sm text-text-primary placeholder:text-text-secondary/50"
            />
          </div>

          <Separator className="bg-border-subtle" />

          {/* Section: Pre-Flight Data */}
          <SectionHeader title="Pre-flight data" />

          <div className="grid grid-cols-2 gap-3">
            <NumberField
              label="Simulated mass (g)"
              value={form.simulatedMassG}
              onChange={v => updateField("simulatedMassG", v)}
            />
            <NumberField label="Real mass (g)" value={form.realMassG} onChange={v => updateField("realMassG", v)} />
            <div className="col-span-2 space-y-1.5">
              <Label className="text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary">
                Motor type
              </Label>
              <MotorSearchSelect value={form.motorType} onChange={v => updateField("motorType", v)} />
            </div>
            <NumberField
              label="Motor weight (g)"
              value={form.motorWeight}
              onChange={v => updateField("motorWeight", v)}
            />
            <div className="space-y-1.5">
              <Label className="text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary">
                Motor serial number
              </Label>
              <Input
                value={form.motorSerialNumber}
                onChange={e => updateField("motorSerialNumber", e.target.value)}
                placeholder="Serial #"
                className="rounded-lg border-border-subtle bg-obsidian text-sm text-text-primary placeholder:text-text-secondary/50"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary">
                Parachute color
              </Label>
              <Input
                value={form.parachuteColor}
                onChange={e => updateField("parachuteColor", e.target.value)}
                placeholder="e.g. Orange"
                className="rounded-lg border-border-subtle bg-obsidian text-sm text-text-primary placeholder:text-text-secondary/50"
              />
            </div>
            <NumberField
              label="Parachute size (mm)"
              value={form.parachuteSizeMm}
              onChange={v => updateField("parachuteSizeMm", v)}
            />
            <NumberField
              label="Ballast weight (g)"
              value={form.ballastWeightG}
              onChange={v => updateField("ballastWeightG", v)}
            />
          </div>

          <Separator className="bg-border-subtle" />

          {/* Section: Launch Conditions */}
          <SectionHeader title="Launch conditions" />

          <div className="grid grid-cols-2 gap-3">
            <NumberField
              label="Tilt angle (deg)"
              value={form.tiltAngleDeg}
              onChange={v => updateField("tiltAngleDeg", v)}
            />
            <div className="space-y-1.5">
              <Label className="text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary">
                Time of launch
              </Label>
              <Input
                type="datetime-local"
                value={form.launchTime}
                onChange={e => updateField("launchTime", e.target.value)}
                className="rounded-lg border-border-subtle bg-obsidian text-sm text-text-primary"
              />
            </div>
            <NumberField
              label="Wind speed (m/s)"
              value={form.windSpeedMs}
              onChange={v => updateField("windSpeedMs", v)}
            />
          </div>

          <Separator className="bg-border-subtle" />

          {/* Section: Flight Results */}
          <SectionHeader title="Flight results" />

          <div className="grid grid-cols-2 gap-3">
            <NumberField
              label="Ejection time (s)"
              value={form.ejectionTimeSec}
              onChange={v => updateField("ejectionTimeSec", v)}
            />
            <NumberField
              label="Landing time (s)"
              value={form.landingTimeSec}
              onChange={v => updateField("landingTimeSec", v)}
            />
            <NumberField
              label="Altimeter height (m)"
              value={form.altimeterHeightM}
              onChange={v => updateField("altimeterHeightM", v)}
            />
            <div className="space-y-1.5">
              <Label className="text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary">
                Altimeter number
              </Label>
              <Input
                value={form.altimeterNumber}
                onChange={e => updateField("altimeterNumber", e.target.value)}
                placeholder="e.g. ALT-001"
                className="rounded-lg border-border-subtle bg-obsidian text-sm text-text-primary placeholder:text-text-secondary/50"
              />
            </div>
          </div>

          <Separator className="bg-border-subtle" />

          {/* Section: Notes */}
          <SectionHeader title="Notes" />

          <div className="space-y-1.5">
            <Label className="text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary">Comments</Label>
            <Textarea
              value={form.comments}
              onChange={e => updateField("comments", e.target.value)}
              placeholder="Any additional notes..."
              rows={3}
              className="rounded-lg border-border-subtle bg-obsidian text-sm text-text-primary placeholder:text-text-secondary/50 resize-none"
            />
          </div>

          {/* Save / Cancel */}
          <div className="flex gap-2 pt-2">
            {editingId && (
              <Button
                variant="outline"
                onClick={handleCancel}
                className="flex-1 rounded-lg border-border-subtle text-sm text-text-secondary hover:bg-secondary hover:text-text-primary"
              >
                Cancel
              </Button>
            )}
            <Button
              onClick={handleSave}
              disabled={!form.flightName.trim() || isPending}
              className="flex-1 rounded-lg bg-cyan py-2.5 text-sm font-semibold text-obsidian hover:bg-cyan/90 disabled:opacity-50"
            >
              {isPending ? "Saving..." : editingId ? "Update flight log" : "Save flight log"}
            </Button>
          </div>
        </div>
      </ScrollArea>

      {/* Right: Flight log list */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="px-5 pt-5 pb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-text-primary" style={{ fontFamily: "Outfit, sans-serif" }}>
            Flight logs
          </h3>
          {flightLogs && flightLogs.length > 0 && (
            <span className="text-[10px] text-text-secondary/60">
              {flightLogs.length} {flightLogs.length === 1 ? "entry" : "entries"}
            </span>
          )}
        </div>

        <ScrollArea className="flex-1">
          <div className="px-5 pb-5 space-y-2">
            {logsLoading ? (
              <div className="flex items-center justify-center py-16">
                <p className="text-sm text-text-secondary">Loading flight logs...</p>
              </div>
            ) : !flightLogs || flightLogs.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <ClipboardList className="mb-3 h-8 w-8 text-text-secondary/20" strokeWidth={1.5} />
                <p className="text-sm text-text-secondary">No flight logs yet</p>
                <p className="mt-1 text-xs text-text-secondary/50">Use the form on the left to log your flights</p>
              </div>
            ) : (
              flightLogs.map(log => {
                const isExpanded = expandedLogId === log.flightLogId;
                const rName = rocketName(log.rocketId);
                return (
                  <div
                    key={log.$primaryKey}
                    className="rounded-lg overflow-hidden"
                    style={{
                      background: "#1A1D27",
                      border: "1px solid rgba(255,255,255,0.06)",
                    }}
                  >
                    {/* Header row */}
                    <button
                      onClick={() => setExpandedLogId(isExpanded ? null : log.flightLogId)}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[rgba(255,255,255,0.02)]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className="truncate text-sm font-semibold text-text-primary"
                            style={{ fontFamily: "Outfit, sans-serif" }}
                          >
                            {log.flightName}
                          </span>
                          {rName && (
                            <span
                              className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium text-cyan"
                              style={{ background: "rgba(0,212,255,0.08)" }}
                            >
                              {rName}
                            </span>
                          )}
                        </div>
                        <div
                          className="mt-0.5 flex gap-3 text-[11px] text-text-secondary"
                          style={{ fontVariantNumeric: "tabular-nums" }}
                        >
                          {log.motorType && <span>{log.motorType}</span>}
                          {log.altimeterHeightM != null && <span>{log.altimeterHeightM} m</span>}
                          {log.launchTime && <span>{log.launchTime}</span>}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={e => {
                            e.stopPropagation();
                            handleEdit(log);
                          }}
                          className="rounded-md p-1.5 text-text-secondary/30 transition-colors hover:bg-cyan/10 hover:text-cyan"
                          aria-label="Edit flight log"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={e => {
                            e.stopPropagation();
                            handleDelete(log);
                          }}
                          className="rounded-md p-1.5 text-text-secondary/30 transition-colors hover:bg-danger/10 hover:text-danger"
                          aria-label="Delete flight log"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4 text-text-secondary/40" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-text-secondary/40" />
                        )}
                      </div>
                    </button>

                    {/* Expanded details */}
                    {isExpanded && (
                      <div
                        className="px-4 pb-3 pt-0 space-y-1"
                        style={{ borderTop: "1px solid rgba(255,255,255,0.04)" }}
                      >
                        {(
                          [
                            ["Rocket", rName],
                            ["Simulated mass", log.simulatedMassG != null ? `${log.simulatedMassG} g` : null],
                            ["Real mass", log.realMassG != null ? `${log.realMassG} g` : null],
                            ["Motor type", log.motorType],
                            ["Motor weight", log.motorWeight != null ? `${log.motorWeight} g` : null],
                            ["Motor serial", log.motorSerialNumber],
                            ["Parachute color", log.parachuteColor],
                            ["Parachute size", log.parachuteSizeMm != null ? `${log.parachuteSizeMm} mm` : null],
                            ["Ballast weight", log.ballastWeightG != null ? `${log.ballastWeightG} g` : null],
                            ["Tilt angle", log.tiltAngleDeg != null ? `${log.tiltAngleDeg}\u00B0` : null],
                            ["Launch time", log.launchTime],
                            ["Wind speed", log.windSpeedMs != null ? `${log.windSpeedMs} m/s` : null],
                            ["Ejection time", log.ejectionTimeSec != null ? `${log.ejectionTimeSec} s` : null],
                            ["Landing time", log.landingTimeSec != null ? `${log.landingTimeSec} s` : null],
                            ["Altimeter height", log.altimeterHeightM != null ? `${log.altimeterHeightM} m` : null],
                            ["Altimeter number", log.altimeterNumber],
                            ["Comments", log.comments],
                          ] as [string, string | undefined | null][]
                        )
                          .filter(([, v]) => v != null && v !== "")
                          .map(([label, value]) => (
                            <div
                              key={label}
                              className="flex items-center justify-between rounded-md px-2.5 py-1.5"
                              style={{ background: "rgba(255,255,255,0.03)" }}
                            >
                              <span className="text-[11px] text-text-secondary">{label}</span>
                              <span
                                className="text-xs font-medium text-text-primary text-right max-w-[60%] truncate"
                                style={{ fontVariantNumeric: "tabular-nums" }}
                              >
                                {value}
                              </span>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </ScrollArea>
      </div>

      {/* Delete confirmation dialog */}
      <AlertDialog
        open={deleteConfirm !== null}
        onOpenChange={open => {
          if (!open) setDeleteConfirm(null);
        }}
      >
        <AlertDialogContent style={{ background: "#1A1D27", border: "1px solid rgba(255,255,255,0.1)" }}>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-text-primary">Delete flight log?</AlertDialogTitle>
            <AlertDialogDescription className="text-text-secondary">
              Are you sure you want to delete{" "}
              <span className="font-semibold text-text-primary">{deleteConfirm?.flightName ?? "this flight log"}</span>?
              This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-lg border-border-subtle text-text-secondary hover:bg-secondary hover:text-text-primary">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="rounded-lg bg-danger text-white hover:bg-danger/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ─── Small Helpers ──────────────────────────────────────────────────────────

function SectionHeader({ title }: { title: string }) {
  return (
    <h4
      className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary/70"
      style={{ fontFamily: "Outfit, sans-serif" }}
    >
      {title}
    </h4>
  );
}

function NumberField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary">{label}</Label>
      <Input
        type="number"
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder ?? "0"}
        className="rounded-lg border-border-subtle bg-obsidian text-sm text-text-primary placeholder:text-text-secondary/50"
      />
    </div>
  );
}

// ─── Data Visualization Tab ─────────────────────────────────────────────────

type DataSourceType = "flightLogs" | "rocketTrials" | "simulations";
type ChartType = "line" | "bar" | "scatter" | "pie" | "table";

interface DataWidget {
  id: string;
  chartType: ChartType;
  dataSource: DataSourceType;
  xField: string;
  yField: string;
  tableColumns: string[];
  configOpen: boolean;
  title: string;
}

const CHART_COLORS = ["#00D4FF", "#FF8C42", "#34D399", "#FBBF24", "#FF4D6A", "#A78BFA", "#F472B6", "#38BDF8"];

const FLIGHT_LOG_FIELDS: { key: string; label: string; numeric: boolean }[] = [
  { key: "flightName", label: "Flight name", numeric: false },
  { key: "motorType", label: "Motor type", numeric: false },
  { key: "simulatedMassG", label: "Simulated mass (g)", numeric: true },
  { key: "realMassG", label: "Real mass (g)", numeric: true },
  { key: "motorWeight", label: "Motor weight (g)", numeric: true },
  { key: "ballastWeightG", label: "Ballast weight (g)", numeric: true },
  { key: "windSpeedMs", label: "Wind speed (m/s)", numeric: true },
  { key: "ejectionTimeSec", label: "Ejection time (s)", numeric: true },
  { key: "landingTimeSec", label: "Landing time (s)", numeric: true },
  { key: "altimeterHeightM", label: "Altimeter height (m)", numeric: true },
  { key: "tiltAngleDeg", label: "Tilt angle (deg)", numeric: true },
  { key: "parachuteSizeMm", label: "Parachute size (mm)", numeric: true },
  { key: "launchTime", label: "Launch time", numeric: false },
  { key: "altimeterNumber", label: "Altimeter number", numeric: false },
];

const TRIAL_FIELDS: { key: string; label: string; numeric: boolean }[] = [
  { key: "motor", label: "Motor", numeric: false },
  { key: "dataSplit", label: "Data split", numeric: false },
  { key: "launchLocation", label: "Launch location", numeric: false },
  { key: "altitudeFt", label: "Altitude (ft)", numeric: true },
  { key: "aveTimeS", label: "Avg time (s)", numeric: true },
  { key: "altitudeScore", label: "Altitude score", numeric: true },
  { key: "timeScore", label: "Time score", numeric: true },
  { key: "totalScore", label: "Total score", numeric: true },
  { key: "windKts", label: "Wind (kts)", numeric: true },
  { key: "topSpeedMph", label: "Top speed (mph)", numeric: true },
  { key: "temperatureC", label: "Temperature (C)", numeric: true },
  { key: "humidityPct", label: "Humidity (%)", numeric: true },
  { key: "eggWeightG", label: "Egg weight (g)", numeric: true },
  { key: "ballastWeightG", label: "Ballast weight (g)", numeric: true },
  { key: "glowG", label: "Gross liftoff weight (g)", numeric: true },
  { key: "dryWeightG", label: "Dry weight (g)", numeric: true },
  { key: "totalImpulseNs", label: "Total impulse (Ns)", numeric: true },
  { key: "avgThrustN", label: "Avg thrust (N)", numeric: true },
  { key: "thrustTimeS", label: "Thrust time (s)", numeric: true },
  { key: "maxAccelerationG", label: "Max accel (G)", numeric: true },
  { key: "descentSpeedMph", label: "Descent speed (mph)", numeric: true },
  { key: "predictedAltitudeFt", label: "Predicted altitude (ft)", numeric: true },
  { key: "predictedAveTimeS", label: "Predicted time (s)", numeric: true },
  { key: "altitudeErrorFt", label: "Altitude error (ft)", numeric: true },
  { key: "altitudeErrorPct", label: "Altitude error (%)", numeric: true },
  { key: "timeErrorS", label: "Time error (s)", numeric: true },
];

const SIM_FIELDS: { key: string; label: string; numeric: boolean }[] = [
  { key: "name", label: "Name", numeric: false },
  { key: "rocketName", label: "Rocket", numeric: false },
  { key: "motorName", label: "Motor", numeric: false },
  { key: "apogee", label: "Apogee (m)", numeric: true },
  { key: "maxVelocity", label: "Max velocity (m/s)", numeric: true },
  { key: "timeToApogee", label: "Time to apogee (s)", numeric: true },
  { key: "ejectionTime", label: "Ejection time (s)", numeric: true },
  { key: "totalFlightTime", label: "Total flight time (s)", numeric: true },
  { key: "windDrift", label: "Wind drift (m)", numeric: true },
  { key: "windSpeed", label: "Wind speed (m/s)", numeric: true },
  { key: "launchAngle", label: "Launch angle (deg)", numeric: true },
  { key: "rocketMassG", label: "Rocket mass (g)", numeric: true },
  { key: "motorMassG", label: "Motor mass (g)", numeric: true },
];

function getFieldsForSource(source: DataSourceType) {
  switch (source) {
    case "flightLogs":
      return FLIGHT_LOG_FIELDS;
    case "rocketTrials":
      return TRIAL_FIELDS;
    case "simulations":
      return SIM_FIELDS;
  }
}

function getNumericFieldsForSource(source: DataSourceType) {
  return getFieldsForSource(source).filter(f => f.numeric);
}

function getFieldLabel(source: DataSourceType, key: string): string {
  return getFieldsForSource(source).find(f => f.key === key)?.label ?? key;
}

function createDefaultWidget(): DataWidget {
  return {
    id: crypto.randomUUID(),
    chartType: "bar",
    dataSource: "rocketTrials",
    xField: "motor",
    yField: "totalScore",
    tableColumns: ["motor", "altitudeFt", "aveTimeS", "totalScore"],
    configOpen: true,
    title: "",
  };
}

interface DataTabProps {
  savedSimulations: SavedSimulation[];
}

function DataTab({ savedSimulations }: DataTabProps) {
  const [widgets, setWidgets] = useState<DataWidget[]>([]);

  const { data: flightLogs, isLoading: flLoading } = useOsdkObjects(flightLog, {
    pageSize: 200,
    orderBy: {},
  });

  const { data: rocketTrials, isLoading: rtLoading } = useOsdkObjects(RocketTrial, {
    pageSize: 200,
    orderBy: {},
  });

  const addWidget = useCallback(() => {
    setWidgets(prev => [...prev, createDefaultWidget()]);
  }, []);

  const removeWidget = useCallback((id: string) => {
    setWidgets(prev => prev.filter(w => w.id !== id));
  }, []);

  const updateWidget = useCallback((id: string, patch: Partial<DataWidget>) => {
    setWidgets(prev => prev.map(w => (w.id === id ? { ...w, ...patch } : w)));
  }, []);

  // Resolve the data array for a widget's source
  const getDataForSource = useCallback(
    (source: DataSourceType): Record<string, unknown>[] => {
      switch (source) {
        case "flightLogs":
          return (flightLogs ?? []) as unknown as Record<string, unknown>[];
        case "rocketTrials":
          return (rocketTrials ?? []) as unknown as Record<string, unknown>[];
        case "simulations":
          return savedSimulations as unknown as Record<string, unknown>[];
      }
    },
    [flightLogs, rocketTrials, savedSimulations],
  );

  const isLoading = flLoading || rtLoading;

  return (
    <div className="h-full overflow-y-auto">
      <div className="p-6 space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-text-primary" style={{ fontFamily: "Outfit, sans-serif" }}>
              Data workspace
            </h3>
            <p className="mt-0.5 text-xs text-text-secondary/60">Create charts and tables from your flight data</p>
          </div>
          <Button
            onClick={addWidget}
            className="rounded-lg bg-cyan px-3 py-2 text-xs font-semibold text-obsidian hover:bg-cyan/90"
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            Add widget
          </Button>
        </div>

        {isLoading && widgets.length === 0 && (
          <div className="flex items-center justify-center py-16">
            <p className="text-sm text-text-secondary">Loading data...</p>
          </div>
        )}

        {/* Empty state */}
        {widgets.length === 0 && !isLoading && (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div
              className="mb-4 flex h-14 w-14 items-center justify-center rounded-xl"
              style={{ background: "rgba(0,212,255,0.06)", border: "1px solid rgba(0,212,255,0.12)" }}
            >
              <BarChart3 className="h-7 w-7 text-cyan/50" />
            </div>
            <p className="text-sm font-medium text-text-primary">No widgets yet</p>
            <p className="mt-1 text-xs text-text-secondary/60">Add a widget to start visualizing your data</p>
            <Button
              onClick={addWidget}
              variant="outline"
              className="mt-4 rounded-lg border-border-subtle text-xs font-medium text-text-secondary hover:bg-secondary hover:text-text-primary"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Add your first widget
            </Button>
          </div>
        )}

        {/* Widgets grid */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {widgets.map(widget => (
            <DataWidgetCard
              key={widget.id}
              widget={widget}
              data={getDataForSource(widget.dataSource)}
              onUpdate={updateWidget}
              onRemove={removeWidget}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

// ─── Data Widget Card ───────────────────────────────────────────────────────

interface DataWidgetCardProps {
  widget: DataWidget;
  data: Record<string, unknown>[];
  onUpdate: (id: string, patch: Partial<DataWidget>) => void;
  onRemove: (id: string) => void;
}

const CHART_TYPE_OPTIONS: { value: ChartType; label: string; icon: React.ReactNode }[] = [
  { value: "bar", label: "Bar chart", icon: <BarChart3 className="h-3.5 w-3.5" /> },
  { value: "line", label: "Line chart", icon: <BarChart3 className="h-3.5 w-3.5 rotate-45" /> },
  { value: "scatter", label: "Scatter plot", icon: <Database className="h-3.5 w-3.5" /> },
  { value: "pie", label: "Pie chart", icon: <Database className="h-3.5 w-3.5" /> },
  { value: "table", label: "Data table", icon: <Table2 className="h-3.5 w-3.5" /> },
];

const DATA_SOURCE_OPTIONS: { value: DataSourceType; label: string }[] = [
  { value: "flightLogs", label: "Flight logs" },
  { value: "rocketTrials", label: "Rocket trials" },
  { value: "simulations", label: "Saved simulations" },
];

function DataWidgetCard({ widget, data, onUpdate, onRemove }: DataWidgetCardProps) {
  const fields = getFieldsForSource(widget.dataSource);
  const numericFields = getNumericFieldsForSource(widget.dataSource);
  const isChart = widget.chartType !== "table";

  // When the data source changes, reset to sensible defaults
  const handleDataSourceChange = (source: DataSourceType) => {
    const newFields = getFieldsForSource(source);
    const newNumericFields = newFields.filter(f => f.numeric);
    const firstString = newFields.find(f => !f.numeric)?.key ?? newFields[0]?.key ?? "";
    const firstNumeric = newNumericFields[0]?.key ?? "";
    onUpdate(widget.id, {
      dataSource: source,
      xField: firstString,
      yField: firstNumeric,
      tableColumns: newFields.slice(0, 4).map(f => f.key),
    });
  };

  // Prepare chart data: filter out rows where key fields are null
  const chartData = useMemo(() => {
    if (!data.length) return [];
    return data
      .map((row, idx) => {
        const xVal = row[widget.xField];
        const yVal = row[widget.yField];
        return {
          ...row,
          _index: idx,
          _x: xVal != null ? xVal : undefined,
          _y: typeof yVal === "number" ? yVal : undefined,
          _xLabel: xVal != null ? String(xVal) : `#${idx + 1}`,
        };
      })
      .filter(d => d._x !== undefined || !isChart);
  }, [data, widget.xField, widget.yField, isChart]);

  // For pie chart, aggregate data by xField
  const pieData = useMemo(() => {
    if (widget.chartType !== "pie" || !chartData.length) return [];
    const agg: Record<string, number> = {};
    for (const row of chartData) {
      const key = String(row._xLabel);
      const val = typeof row._y === "number" ? row._y : 0;
      agg[key] = (agg[key] ?? 0) + val;
    }
    return Object.entries(agg).map(([name, value]) => ({ name, value }));
  }, [chartData, widget.chartType]);

  // Column toggle for table view
  const toggleColumn = (col: string) => {
    const current = widget.tableColumns;
    if (current.includes(col)) {
      if (current.length > 1) {
        onUpdate(widget.id, { tableColumns: current.filter(c => c !== col) });
      }
    } else {
      onUpdate(widget.id, { tableColumns: [...current, col] });
    }
  };

  const widgetTitle =
    widget.title ||
    (isChart
      ? `${getFieldLabel(widget.dataSource, widget.yField)} by ${getFieldLabel(widget.dataSource, widget.xField)}`
      : `${DATA_SOURCE_OPTIONS.find(d => d.value === widget.dataSource)?.label ?? ""} table`);

  return (
    <div
      className="rounded-xl overflow-hidden"
      style={{ background: "#1A1D27", border: "1px solid rgba(255,255,255,0.06)" }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between px-4 py-3"
        style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}
      >
        <div className="flex items-center gap-2 min-w-0">
          {CHART_TYPE_OPTIONS.find(c => c.value === widget.chartType)?.icon}
          <span
            className="truncate text-sm font-semibold text-text-primary"
            style={{ fontFamily: "Outfit, sans-serif" }}
          >
            {widgetTitle}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => onUpdate(widget.id, { configOpen: !widget.configOpen })}
            className="rounded-md p-1.5 text-text-secondary/40 transition-colors hover:bg-cyan/10 hover:text-cyan"
            aria-label="Toggle configuration"
          >
            <Settings2 className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => onRemove(widget.id)}
            className="rounded-md p-1.5 text-text-secondary/30 transition-colors hover:bg-danger/10 hover:text-danger"
            aria-label="Remove widget"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Configuration panel (collapsible) */}
      {widget.configOpen && (
        <div
          className="px-4 py-3 space-y-3"
          style={{ background: "rgba(255,255,255,0.01)", borderBottom: "1px solid rgba(255,255,255,0.04)" }}
        >
          {/* Title override */}
          <div className="space-y-1">
            <Label className="text-[10px] font-medium uppercase tracking-[0.5px] text-text-secondary">
              Title (optional)
            </Label>
            <Input
              value={widget.title}
              onChange={e => onUpdate(widget.id, { title: e.target.value })}
              placeholder="Auto-generated from fields"
              className="h-8 rounded-lg border-border-subtle bg-obsidian text-xs text-text-primary placeholder:text-text-secondary/40"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            {/* Chart type */}
            <div className="space-y-1">
              <Label className="text-[10px] font-medium uppercase tracking-[0.5px] text-text-secondary">
                Widget type
              </Label>
              <Select value={widget.chartType} onValueChange={(v: ChartType) => onUpdate(widget.id, { chartType: v })}>
                <SelectTrigger className="h-8 rounded-lg border-border-subtle bg-obsidian text-xs text-text-primary">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CHART_TYPE_OPTIONS.map(opt => (
                    <SelectItem key={opt.value} value={opt.value}>
                      <div className="flex items-center gap-2">
                        {opt.icon}
                        <span>{opt.label}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Data source */}
            <div className="space-y-1">
              <Label className="text-[10px] font-medium uppercase tracking-[0.5px] text-text-secondary">
                Data source
              </Label>
              <Select value={widget.dataSource} onValueChange={(v: DataSourceType) => handleDataSourceChange(v)}>
                <SelectTrigger className="h-8 rounded-lg border-border-subtle bg-obsidian text-xs text-text-primary">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DATA_SOURCE_OPTIONS.map(opt => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Axis selectors for charts */}
          {isChart && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[10px] font-medium uppercase tracking-[0.5px] text-text-secondary">
                  {widget.chartType === "pie" ? "Category" : "X axis"}
                </Label>
                <Select value={widget.xField} onValueChange={v => onUpdate(widget.id, { xField: v })}>
                  <SelectTrigger className="h-8 rounded-lg border-border-subtle bg-obsidian text-xs text-text-primary">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {fields.map(f => (
                      <SelectItem key={f.key} value={f.key}>
                        {f.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[10px] font-medium uppercase tracking-[0.5px] text-text-secondary">
                  {widget.chartType === "pie" ? "Value" : "Y axis"}
                </Label>
                <Select value={widget.yField} onValueChange={v => onUpdate(widget.id, { yField: v })}>
                  <SelectTrigger className="h-8 rounded-lg border-border-subtle bg-obsidian text-xs text-text-primary">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {numericFields.map(f => (
                      <SelectItem key={f.key} value={f.key}>
                        {f.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          {/* Column selector for tables */}
          {!isChart && (
            <div className="space-y-1">
              <Label className="text-[10px] font-medium uppercase tracking-[0.5px] text-text-secondary">Columns</Label>
              <div className="flex flex-wrap gap-1.5">
                {fields.map(f => {
                  const active = widget.tableColumns.includes(f.key);
                  return (
                    <button
                      key={f.key}
                      onClick={() => toggleColumn(f.key)}
                      className="rounded-md px-2 py-1 text-[10px] font-medium transition-colors"
                      style={{
                        background: active ? "rgba(0,212,255,0.1)" : "rgba(255,255,255,0.03)",
                        color: active ? "#00D4FF" : "#8B8FA3",
                        border: `1px solid ${active ? "rgba(0,212,255,0.2)" : "rgba(255,255,255,0.06)"}`,
                      }}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Visualization area */}
      <div className="px-4 py-4">
        {data.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <Database className="mb-2 h-6 w-6 text-text-secondary/20" />
            <p className="text-xs text-text-secondary/50">No data available for this source</p>
          </div>
        ) : isChart ? (
          <WidgetChart widget={widget} chartData={chartData} pieData={pieData} />
        ) : (
          <WidgetTable widget={widget} data={data} />
        )}
      </div>
    </div>
  );
}

// ─── Widget Chart Renderer ──────────────────────────────────────────────────

function WidgetChart({
  widget,
  chartData,
  pieData,
}: {
  widget: DataWidget;
  chartData: Record<string, unknown>[];
  pieData: { name: string; value: number }[];
}) {
  const yLabel = getFieldLabel(widget.dataSource, widget.yField);
  const xLabel = getFieldLabel(widget.dataSource, widget.xField);

  const tooltipStyle = {
    contentStyle: { background: "#1A1D27", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, fontSize: 11 },
    labelStyle: { color: "#E8EAED", fontSize: 11 },
    itemStyle: { color: "#E8EAED", fontSize: 11 },
  };

  if (widget.chartType === "pie") {
    return (
      <div className="h-[280px]">
        <ResponsiveContainer width="100%" height="100%">
          <RechartsPieChart>
            <Pie
              data={pieData}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              outerRadius={100}
              label={({ name, percent }) => `${name} (${(percent * 100).toFixed(0)}%)`}
              labelLine={false}
              fontSize={10}
            >
              {pieData.map((_, i) => (
                <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
              ))}
            </Pie>
            <RechartsTooltip {...tooltipStyle} />
            <Legend wrapperStyle={{ fontSize: 10, color: "#8B8FA3" }} />
          </RechartsPieChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (widget.chartType === "scatter") {
    return (
      <div className="h-[280px]">
        <ResponsiveContainer width="100%" height="100%">
          <RechartsScatterChart margin={{ top: 10, right: 20, bottom: 30, left: 10 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
            <XAxis
              dataKey="_x"
              name={xLabel}
              tick={{ fill: "#8B8FA3", fontSize: 10 }}
              label={{ value: xLabel, position: "bottom", offset: 10, fill: "#8B8FA3", fontSize: 10 }}
              type="number"
            />
            <YAxis
              dataKey="_y"
              name={yLabel}
              tick={{ fill: "#8B8FA3", fontSize: 10 }}
              label={{ value: yLabel, angle: -90, position: "insideLeft", fill: "#8B8FA3", fontSize: 10 }}
            />
            <RechartsTooltip {...tooltipStyle} />
            <Scatter data={chartData} fill="#00D4FF" fillOpacity={0.7} />
          </RechartsScatterChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // Line or Bar chart
  const ChartComponent = widget.chartType === "line" ? RechartsLineChart : RechartsBarChart;

  return (
    <div className="h-[280px]">
      <ResponsiveContainer width="100%" height="100%">
        <ChartComponent data={chartData} margin={{ top: 10, right: 20, bottom: 30, left: 10 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
          <XAxis
            dataKey="_xLabel"
            tick={{ fill: "#8B8FA3", fontSize: 10 }}
            label={{ value: xLabel, position: "bottom", offset: 10, fill: "#8B8FA3", fontSize: 10 }}
            interval="preserveStartEnd"
          />
          <YAxis
            tick={{ fill: "#8B8FA3", fontSize: 10 }}
            label={{ value: yLabel, angle: -90, position: "insideLeft", fill: "#8B8FA3", fontSize: 10 }}
          />
          <RechartsTooltip {...tooltipStyle} />
          {widget.chartType === "line" ? (
            <Line
              type="monotone"
              dataKey="_y"
              stroke="#00D4FF"
              strokeWidth={2}
              dot={{ r: 3, fill: "#00D4FF" }}
              name={yLabel}
            />
          ) : (
            <Bar dataKey="_y" fill="#00D4FF" radius={[4, 4, 0, 0]} name={yLabel} />
          )}
        </ChartComponent>
      </ResponsiveContainer>
    </div>
  );
}

// ─── Widget Table Renderer ──────────────────────────────────────────────────

function WidgetTable({ widget, data }: { widget: DataWidget; data: Record<string, unknown>[] }) {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const fields = getFieldsForSource(widget.dataSource);

  const toggleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir(prev => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  };

  const sortedData = useMemo(() => {
    if (!sortKey) return data;
    return [...data].sort((a, b) => {
      const aVal = a[sortKey];
      const bVal = b[sortKey];
      if (aVal == null && bVal == null) return 0;
      if (aVal == null) return 1;
      if (bVal == null) return -1;
      if (typeof aVal === "number" && typeof bVal === "number") {
        return sortDir === "asc" ? aVal - bVal : bVal - aVal;
      }
      const cmp = String(aVal).localeCompare(String(bVal));
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [data, sortKey, sortDir]);

  const activeCols = widget.tableColumns.filter(c => fields.some(f => f.key === c));

  return (
    <div className="overflow-x-auto rounded-lg" style={{ border: "1px solid rgba(255,255,255,0.04)" }}>
      <table className="w-full text-left text-xs">
        <thead>
          <tr style={{ background: "rgba(255,255,255,0.02)" }}>
            {activeCols.map(col => {
              const fieldDef = fields.find(f => f.key === col);
              const isSorted = sortKey === col;
              return (
                <th
                  key={col}
                  className="cursor-pointer whitespace-nowrap px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-text-secondary transition-colors hover:text-text-primary"
                  onClick={() => toggleSort(col)}
                >
                  <div className="flex items-center gap-1">
                    {fieldDef?.label ?? col}
                    {isSorted && (
                      <span className="text-cyan">
                        {sortDir === "asc" ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                      </span>
                    )}
                  </div>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sortedData.slice(0, 100).map((row, idx) => (
            <tr
              key={idx}
              className="transition-colors hover:bg-[rgba(255,255,255,0.02)]"
              style={{ borderTop: idx > 0 ? "1px solid rgba(255,255,255,0.03)" : undefined }}
            >
              {activeCols.map(col => {
                const val = row[col];
                const formatted =
                  val == null
                    ? "—"
                    : typeof val === "number"
                      ? val.toLocaleString(undefined, { maximumFractionDigits: 2 })
                      : String(val);
                return (
                  <td
                    key={col}
                    className="whitespace-nowrap px-3 py-2 text-text-primary"
                    style={{ fontVariantNumeric: "tabular-nums" }}
                  >
                    {formatted}
                  </td>
                );
              })}
            </tr>
          ))}
          {sortedData.length === 0 && (
            <tr>
              <td colSpan={activeCols.length} className="px-3 py-6 text-center text-text-secondary/50">
                No data
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {sortedData.length > 100 && (
        <div
          className="px-3 py-2 text-[10px] text-text-secondary/40"
          style={{ borderTop: "1px solid rgba(255,255,255,0.04)" }}
        >
          Showing 100 of {sortedData.length} rows
        </div>
      )}
    </div>
  );
}

// ─── Main Analysis Panel ────────────────────────────────────────────────────

interface AnalysisPanelProps {
  savedSimulations: SavedSimulation[];
}

export function AnalysisPanel({ savedSimulations }: AnalysisPanelProps) {
  const [activeSubTab, setActiveSubTab] = useState("compare");

  return (
    <div className="flex h-full flex-col" style={{ background: "#0F1117" }}>
      {/* Sub-tab bar */}
      <div className="shrink-0 flex items-center px-6 pt-4 pb-2">
        <Tabs value={activeSubTab} onValueChange={setActiveSubTab} className="w-auto">
          <TabsList
            className="h-9 rounded-lg p-0.5"
            style={{ background: "#1A1D27", border: "1px solid rgba(255,255,255,0.06)" }}
          >
            <TabsTrigger
              value="compare"
              className="gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold data-[state=active]:bg-[rgba(0,212,255,0.1)] data-[state=active]:text-cyan data-[state=active]:shadow-none data-[state=active]:border-0 data-[state=inactive]:text-text-secondary data-[state=inactive]:bg-transparent border-0"
            >
              <GitCompare className="h-3.5 w-3.5" />
              Compare
            </TabsTrigger>
            <TabsTrigger
              value="flight-log"
              className="gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold data-[state=active]:bg-[rgba(0,212,255,0.1)] data-[state=active]:text-cyan data-[state=active]:shadow-none data-[state=active]:border-0 data-[state=inactive]:text-text-secondary data-[state=inactive]:bg-transparent border-0"
            >
              <ClipboardList className="h-3.5 w-3.5" />
              Flight log
            </TabsTrigger>
            <TabsTrigger
              value="data"
              className="gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold data-[state=active]:bg-[rgba(0,212,255,0.1)] data-[state=active]:text-cyan data-[state=active]:shadow-none data-[state=active]:border-0 data-[state=inactive]:text-text-secondary data-[state=inactive]:bg-transparent border-0"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Data
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* Sub-tab content */}
      <div className="flex-1 min-h-0 overflow-hidden">
        {activeSubTab === "compare" && <CompareTab savedSimulations={savedSimulations} />}
        {activeSubTab === "flight-log" && <FlightLogTab />}
        {activeSubTab === "data" && <DataTab savedSimulations={savedSimulations} />}
      </div>
    </div>
  );
}
