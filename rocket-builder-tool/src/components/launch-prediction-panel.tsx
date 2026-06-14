import { useState, useMemo, useCallback, useEffect } from "react";
import { useOsdkObjects } from "@osdk/react/experimental";
import { RocketTrial, predictRocketLaunch } from "../../.osdk/src";
import client from "@/client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Rocket,
  Brain,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Timer,
  TrendingUp,
  AlertTriangle,
  Loader2,
  History,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
} from "lucide-react";

// ─── Types ──────────────────────────────────────────────────────────────────

interface PartLike {
  partType?: string | null;
  massGrams?: number | null;
  ballastMassGrams?: number | null;
  diameterMm?: number | null;
}

interface PredictionParams {
  motor: string;
  dry_weight_g: number;
  egg_weight_g: number;
  ballast_weight_g: number;
  glow_g: number;
  parachute_in: number;
  wind_kts: number;
  temperature_c: number;
  humidity_pct: number;
  ground_elevation_ft: number;
  launch_location: string;
  total_impulse_Ns: number;
  avg_thrust_N: number;
  thrust_time_s: number;
}

interface PredictionResult {
  predicted_altitude_ft: number;
  predicted_ave_time_s: number;
}

// ─── Styling ────────────────────────────────────────────────────────────────

const labelCls = "text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary";
const inputCls =
  "rounded-lg border-border-subtle bg-obsidian text-sm text-text-primary placeholder:text-text-secondary/50 focus-visible:ring-cyan h-8";

// ─── Helpers ────────────────────────────────────────────────────────────────

function feetToMeters(ft: number): number {
  return ft * 0.3048;
}

function formatTime(seconds: number): string {
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const min = Math.floor(seconds / 60);
  const sec = seconds % 60;
  return `${min}m ${sec.toFixed(0)}s`;
}

// ─── Historical Trial Card ──────────────────────────────────────────────────

interface TrialLike {
  trialId?: string | number | null;
  motor?: string | null;
  altitudeFt?: number | null;
  predictedAltitudeFt?: number | null;
  aveTimeS?: number | null;
  predictedAveTimeS?: number | null;
  altitudeErrorFt?: number | null;
  timeErrorS?: number | null;
  dryWeightG?: number | null;
  windKts?: number | null;
  glowG?: number | null;
}

function TrialCard({ trial }: { trial: TrialLike }) {
  const altError = trial.altitudeErrorFt ?? 0;
  const ErrorIcon = Math.abs(altError) < 20 ? Minus : altError > 0 ? ArrowUpRight : ArrowDownRight;
  const errorColor = Math.abs(altError) < 20 ? "#4ADE80" : Math.abs(altError) < 50 ? "#FACC15" : "#FF4D6A";

  return (
    <div
      className="rounded-lg px-3 py-2.5"
      style={{
        background: "rgba(255,255,255,0.02)",
        border: "1px solid rgba(255,255,255,0.04)",
      }}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span
            className="text-[10px] font-bold rounded-md px-1.5 py-0.5"
            style={{
              background: "rgba(0,212,255,0.1)",
              color: "#00D4FF",
            }}
          >
            {trial.motor ?? "N/A"}
          </span>
          <span className="text-[10px] text-text-secondary" style={{ fontVariantNumeric: "tabular-nums" }}>
            Trial #{trial.trialId}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <ErrorIcon className="h-3 w-3" style={{ color: errorColor }} />
          <span className="text-[10px] font-medium" style={{ color: errorColor, fontVariantNumeric: "tabular-nums" }}>
            {altError > 0 ? "+" : ""}
            {altError.toFixed(1)} ft
          </span>
        </div>
      </div>
      <div
        className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-1 text-[10px]"
        style={{ fontVariantNumeric: "tabular-nums" }}
      >
        <div className="flex justify-between">
          <span className="text-text-secondary/60">Actual alt</span>
          <span className="font-medium text-text-primary">{trial.altitudeFt?.toFixed(0) ?? "—"} ft</span>
        </div>
        <div className="flex justify-between">
          <span className="text-text-secondary/60">Predicted alt</span>
          <span className="font-medium text-text-primary">{trial.predictedAltitudeFt?.toFixed(0) ?? "—"} ft</span>
        </div>
        <div className="flex justify-between">
          <span className="text-text-secondary/60">Actual time</span>
          <span className="font-medium text-text-primary">{trial.aveTimeS?.toFixed(1) ?? "—"}s</span>
        </div>
        <div className="flex justify-between">
          <span className="text-text-secondary/60">GLOW</span>
          <span className="font-medium text-text-primary">{trial.glowG?.toFixed(0) ?? "—"}g</span>
        </div>
      </div>
    </div>
  );
}

// ─── Prediction Results Display ─────────────────────────────────────────────

function PredictionResults({ result }: { result: PredictionResult }) {
  const altFt = result.predicted_altitude_ft ?? 0;
  const altM = feetToMeters(altFt);
  const timeS = result.predicted_ave_time_s ?? 0;

  return (
    <div className="space-y-3">
      <div
        className="text-[10px] font-semibold uppercase tracking-wider text-text-secondary"
        style={{ fontFamily: "'Outfit', sans-serif" }}
      >
        PINN model prediction
      </div>

      <div className="grid grid-cols-2 gap-2">
        {/* Altitude */}
        <div
          className="rounded-xl px-4 py-3"
          style={{
            background: "linear-gradient(135deg, rgba(0,212,255,0.08) 0%, rgba(0,212,255,0.02) 100%)",
            border: "1px solid rgba(0,212,255,0.15)",
          }}
        >
          <div className="flex items-center gap-1.5 mb-1">
            <Crosshair className="h-3.5 w-3.5 text-cyan" />
            <span className="text-[9px] font-medium uppercase tracking-wide text-cyan/70">Altitude</span>
          </div>
          <div
            className="text-xl font-bold text-text-primary"
            style={{
              fontFamily: "'Outfit', sans-serif",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {altFt.toFixed(0)} <span className="text-xs font-normal text-text-secondary">ft</span>
          </div>
          <div className="text-[10px] text-text-secondary/60 mt-0.5" style={{ fontVariantNumeric: "tabular-nums" }}>
            {altM.toFixed(1)} m
          </div>
        </div>

        {/* Flight Time */}
        <div
          className="rounded-xl px-4 py-3"
          style={{
            background: "linear-gradient(135deg, rgba(0,212,255,0.08) 0%, rgba(0,212,255,0.02) 100%)",
            border: "1px solid rgba(0,212,255,0.15)",
          }}
        >
          <div className="flex items-center gap-1.5 mb-1">
            <Timer className="h-3.5 w-3.5 text-cyan" />
            <span className="text-[9px] font-medium uppercase tracking-wide text-cyan/70">Flight time</span>
          </div>
          <div
            className="text-xl font-bold text-text-primary"
            style={{
              fontFamily: "'Outfit', sans-serif",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {formatTime(timeS)}
          </div>
          <div className="text-[10px] text-text-secondary/60 mt-0.5" style={{ fontVariantNumeric: "tabular-nums" }}>
            {timeS.toFixed(2)} seconds
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Main Panel Component ───────────────────────────────────────────────────

interface LaunchPredictionPanelProps {
  parts: PartLike[];
  dialogMode?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function LaunchPredictionPanel({
  parts,
  dialogMode = false,
  open = false,
  onOpenChange,
}: LaunchPredictionPanelProps) {
  const content = <PredictionContent parts={parts} />;

  if (dialogMode) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className="max-w-lg max-h-[85vh] overflow-hidden flex flex-col"
          style={{
            background: "#1A1D27",
            border: "1px solid rgba(255,255,255,0.06)",
          }}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Brain className="h-5 w-5 text-cyan" />
              <span className="text-lg font-semibold text-text-primary" style={{ fontFamily: "'Outfit', sans-serif" }}>
                Launch prediction
              </span>
            </DialogTitle>
          </DialogHeader>
          <ScrollArea className="flex-1 -mx-6 px-6">{content}</ScrollArea>
        </DialogContent>
      </Dialog>
    );
  }

  return content;
}

// ─── Prediction Content ─────────────────────────────────────────────────────

function PredictionContent({ parts }: { parts: PartLike[] }) {
  // ─── Form state ─────────────────────────────────────────────────────────

  const totalMassG = useMemo(() => parts.reduce((sum, p) => sum + (p.massGrams ?? 0), 0), [parts]);

  // Find parachute part and convert mm to inches
  const parachuteIn = useMemo(() => {
    const para = parts.find(p => p.partType === "Parachute" || p.partType === "Recovery Bay");
    if (para?.diameterMm) return para.diameterMm / 25.4;
    return 12; // default 12 inches
  }, [parts]);

  // Auto-populate ballast from parts
  const partsBallastG = useMemo(() => parts.reduce((sum, p) => sum + (p.ballastMassGrams ?? 0), 0), [parts]);

  const [motor, setMotor] = useState("F15-8");
  const [eggWeightG, setEggWeightG] = useState(0);
  const [ballastWeightG, setBallastWeightG] = useState(0);

  // Sync ballast from parts when they change
  useEffect(() => {
    if (partsBallastG > 0) {
      setBallastWeightG(Math.round(partsBallastG));
    }
  }, [partsBallastG]);
  const [windKts, setWindKts] = useState(5);
  const [temperatureC, setTemperatureC] = useState(20);
  const [humidityPct, setHumidityPct] = useState(50);
  const [groundElevationFt, setGroundElevationFt] = useState(0);
  const [launchLocation, setLaunchLocation] = useState("Default");
  const [totalImpulseNs, setTotalImpulseNs] = useState(36.0);
  const [avgThrustN, setAvgThrustN] = useState(15.0);
  const [thrustTimeS, setThrustTimeS] = useState(2.4);
  const [customParachuteIn, setCustomParachuteIn] = useState<number | null>(null);

  // Prediction state
  const [result, setResult] = useState<PredictionResult | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveParachute = customParachuteIn ?? parachuteIn;
  const dryWeight = totalMassG || 150;
  const glowG = dryWeight + eggWeightG + ballastWeightG;

  // ─── Historical trials query ──────────────────────────────────────────

  const { data: historicalTrials } = useOsdkObjects(RocketTrial, {
    where: {
      motor: { $eq: motor },
    },
    pageSize: 10,
    orderBy: { trialId: "asc" },
  });

  // Debug: fetch ALL trials to see what motors exist in the training data
  const { data: allTrials } = useOsdkObjects(RocketTrial, { pageSize: 100 });
  const availableMotors = useMemo(() => {
    if (!allTrials) return [];
    const motors = new Set(allTrials.map(t => t.motor).filter(Boolean));
    return Array.from(motors).sort();
  }, [allTrials]);

  // Log available motors once
  useEffect(() => {
    if (availableMotors.length > 0) {
      console.log("[Prediction] Available motors in RocketTrial data:", availableMotors);
    }
  }, [availableMotors]);

  const filteredTrials = useMemo(() => {
    if (!historicalTrials) return [];
    // Filter for similar weight range (within 30% of current GLOW)
    return historicalTrials
      .filter(t => {
        const trialGlow = t.glowG ?? 0;
        if (trialGlow === 0) return true; // include if no weight data
        const ratio = trialGlow / glowG;
        return ratio > 0.7 && ratio < 1.3;
      })
      .slice(0, 5);
  }, [historicalTrials, glowG]);

  // ─── Run prediction ──────────────────────────────────────────────────

  const handlePredict = useCallback(async () => {
    setIsPending(true);
    setError(null);
    try {
      const params: PredictionParams = {
        motor,
        dry_weight_g: dryWeight,
        egg_weight_g: eggWeightG,
        ballast_weight_g: ballastWeightG,
        glow_g: glowG,
        parachute_in: effectiveParachute,
        wind_kts: windKts,
        temperature_c: temperatureC,
        humidity_pct: humidityPct,
        ground_elevation_ft: groundElevationFt,
        launch_location: launchLocation,
        total_impulse_Ns: totalImpulseNs,
        avg_thrust_N: avgThrustN,
        thrust_time_s: thrustTimeS,
      };
      const res = await client(predictRocketLaunch).executeFunction(params);
      console.log("[Prediction] Raw response:", JSON.stringify(res));
      // OSDK may return result directly or wrapped
      const data = (res as any)?.value ?? res;
      const altFt = data?.predicted_altitude_ft ?? (data as any)?.predictedAltitudeFt;
      const timeS = data?.predicted_ave_time_s ?? (data as any)?.predictedAveTimeS;

      if (altFt == null && timeS == null) {
        // Model returned empty — likely no matching training data
        setError(
          `The PINN model returned no prediction. This may mean the motor "${motor}" or parameter combination isn't in the model's training data. Try a different motor (e.g., F15-8, C6-5, D12-5).`,
        );
        return;
      }
      setResult({
        predicted_altitude_ft: altFt ?? 0,
        predicted_ave_time_s: timeS ?? 0,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Prediction failed. Try again.");
    } finally {
      setIsPending(false);
    }
  }, [
    motor,
    dryWeight,
    eggWeightG,
    ballastWeightG,
    glowG,
    effectiveParachute,
    windKts,
    temperatureC,
    humidityPct,
    groundElevationFt,
    launchLocation,
    totalImpulseNs,
    avgThrustN,
    thrustTimeS,
  ]);

  // ─── Collapsible sections ─────────────────────────────────────────────

  const [showEnvironment, setShowEnvironment] = useState(false);
  const [showTrials, setShowTrials] = useState(false);

  const hasParts = parts.length > 0;

  return (
    <div className="space-y-4 py-2">
      {/* Rocket summary */}
      {hasParts && (
        <div
          className="flex items-center gap-3 rounded-lg px-3 py-2"
          style={{
            background: "rgba(0,212,255,0.04)",
            border: "1px solid rgba(0,212,255,0.08)",
          }}
        >
          <Rocket className="h-4 w-4 text-cyan" />
          <div className="flex items-center gap-3 text-[11px]" style={{ fontVariantNumeric: "tabular-nums" }}>
            <span className="text-text-secondary">
              Dry weight: <span className="font-semibold text-text-primary">{dryWeight.toFixed(0)}g</span>
            </span>
            <span className="text-text-secondary/30">|</span>
            <span className="text-text-secondary">
              GLOW: <span className="font-semibold text-text-primary">{glowG.toFixed(0)}g</span>
            </span>
            <span className="text-text-secondary/30">|</span>
            <span className="text-text-secondary">{parts.length} parts</span>
          </div>
        </div>
      )}

      {!hasParts && (
        <div className="flex items-start gap-2 rounded-lg px-2.5 py-2" style={{ background: "rgba(255,200,50,0.06)" }}>
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-[#FFC832]" />
          <span className="text-[11px] text-[#FFC832]/80">
            Add parts to your rocket for accurate weight calculations
          </span>
        </div>
      )}

      {/* Motor and Impulse */}
      <div className="space-y-2.5">
        <div
          className="text-[10px] font-semibold uppercase tracking-wider text-text-secondary"
          style={{ fontFamily: "'Outfit', sans-serif" }}
        >
          Motor configuration
        </div>

        <div>
          <Label className={labelCls} htmlFor="pred-motor">
            Motor designation
          </Label>
          <Input
            id="pred-motor"
            value={motor}
            onChange={e => setMotor(e.target.value)}
            placeholder="e.g. F15-8"
            className={inputCls + " mt-1"}
          />
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <Label className={labelCls} htmlFor="pred-impulse">
              Impulse (Ns)
            </Label>
            <Input
              id="pred-impulse"
              type="number"
              min={0}
              step={1}
              value={totalImpulseNs}
              onChange={e => setTotalImpulseNs(parseFloat(e.target.value) || 0)}
              className={inputCls + " mt-1"}
            />
          </div>
          <div>
            <Label className={labelCls} htmlFor="pred-thrust">
              Avg thrust (N)
            </Label>
            <Input
              id="pred-thrust"
              type="number"
              min={0}
              step={0.5}
              value={avgThrustN}
              onChange={e => setAvgThrustN(parseFloat(e.target.value) || 0)}
              className={inputCls + " mt-1"}
            />
          </div>
          <div>
            <Label className={labelCls} htmlFor="pred-burn">
              Burn time (s)
            </Label>
            <Input
              id="pred-burn"
              type="number"
              min={0}
              step={0.1}
              value={thrustTimeS}
              onChange={e => setThrustTimeS(parseFloat(e.target.value) || 0)}
              className={inputCls + " mt-1"}
            />
          </div>
        </div>
      </div>

      <Separator className="bg-border-subtle" />

      {/* Weight overrides */}
      <div className="space-y-2.5">
        <div
          className="text-[10px] font-semibold uppercase tracking-wider text-text-secondary"
          style={{ fontFamily: "'Outfit', sans-serif" }}
        >
          Payload and recovery
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <Label className={labelCls} htmlFor="pred-egg">
              Egg weight (g)
            </Label>
            <Input
              id="pred-egg"
              type="number"
              min={0}
              step={1}
              value={eggWeightG}
              onChange={e => setEggWeightG(parseFloat(e.target.value) || 0)}
              className={inputCls + " mt-1"}
            />
          </div>
          <div>
            <Label className={labelCls} htmlFor="pred-ballast">
              Ballast (g)
            </Label>
            <Input
              id="pred-ballast"
              type="number"
              min={0}
              step={1}
              value={ballastWeightG}
              onChange={e => setBallastWeightG(parseFloat(e.target.value) || 0)}
              className={inputCls + " mt-1"}
            />
          </div>
          <div>
            <Label className={labelCls} htmlFor="pred-parachute">
              Parachute (in)
            </Label>
            <Input
              id="pred-parachute"
              type="number"
              min={0}
              step={1}
              value={customParachuteIn ?? parachuteIn}
              onChange={e => setCustomParachuteIn(parseFloat(e.target.value) || 0)}
              className={inputCls + " mt-1"}
            />
          </div>
        </div>
      </div>

      {/* Environment section (collapsible) */}
      <div className="rounded-lg overflow-hidden" style={{ border: "1px solid rgba(255,255,255,0.04)" }}>
        <button
          onClick={() => setShowEnvironment(!showEnvironment)}
          className="flex w-full items-center justify-between px-3 py-2 transition-colors hover:bg-white/[0.02]"
        >
          <span
            className="text-[10px] font-semibold uppercase tracking-wider text-text-secondary"
            style={{ fontFamily: "'Outfit', sans-serif" }}
          >
            Environment conditions
          </span>
          {showEnvironment ? (
            <ChevronUp className="h-3 w-3 text-text-secondary" />
          ) : (
            <ChevronDown className="h-3 w-3 text-text-secondary" />
          )}
        </button>

        {showEnvironment && (
          <div className="px-3 pb-3 space-y-2.5" style={{ borderTop: "1px solid rgba(255,255,255,0.04)" }}>
            <div className="grid grid-cols-2 gap-2 pt-2">
              <div>
                <Label className={labelCls} htmlFor="pred-wind">
                  Wind (kts)
                </Label>
                <Input
                  id="pred-wind"
                  type="number"
                  min={0}
                  step={1}
                  value={windKts}
                  onChange={e => setWindKts(parseFloat(e.target.value) || 0)}
                  className={inputCls + " mt-1"}
                />
              </div>
              <div>
                <Label className={labelCls} htmlFor="pred-temp">
                  Temperature (C)
                </Label>
                <Input
                  id="pred-temp"
                  type="number"
                  step={1}
                  value={temperatureC}
                  onChange={e => setTemperatureC(parseFloat(e.target.value) || 0)}
                  className={inputCls + " mt-1"}
                />
              </div>
              <div>
                <Label className={labelCls} htmlFor="pred-humidity">
                  Humidity (%)
                </Label>
                <Input
                  id="pred-humidity"
                  type="number"
                  min={0}
                  max={100}
                  step={5}
                  value={humidityPct}
                  onChange={e => setHumidityPct(parseFloat(e.target.value) || 0)}
                  className={inputCls + " mt-1"}
                />
              </div>
              <div>
                <Label className={labelCls} htmlFor="pred-elevation">
                  Elevation (ft)
                </Label>
                <Input
                  id="pred-elevation"
                  type="number"
                  min={0}
                  step={50}
                  value={groundElevationFt}
                  onChange={e => setGroundElevationFt(parseFloat(e.target.value) || 0)}
                  className={inputCls + " mt-1"}
                />
              </div>
            </div>
            <div>
              <Label className={labelCls} htmlFor="pred-location">
                Launch location
              </Label>
              <Input
                id="pred-location"
                value={launchLocation}
                onChange={e => setLaunchLocation(e.target.value)}
                placeholder="e.g. Default"
                className={inputCls + " mt-1"}
              />
            </div>
          </div>
        )}
      </div>

      {/* Predict button */}
      <Button
        onClick={handlePredict}
        disabled={isPending || !motor}
        className="w-full rounded-lg font-semibold text-sm h-10 transition-all"
        style={{
          background: isPending
            ? "rgba(0,212,255,0.15)"
            : "linear-gradient(135deg, rgba(0,212,255,0.25) 0%, rgba(0,212,255,0.15) 100%)",
          color: "#00D4FF",
          border: "1px solid rgba(0,212,255,0.25)",
          fontFamily: "'Outfit', sans-serif",
        }}
      >
        {isPending ? (
          <span className="flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Running PINN model...
          </span>
        ) : (
          <span className="flex items-center gap-2">
            <Brain className="h-4 w-4" />
            Predict launch
          </span>
        )}
      </Button>

      {/* Error display */}
      {error && (
        <div
          className="flex items-start gap-2 rounded-lg px-3 py-2.5"
          style={{
            background: "rgba(255,77,106,0.08)",
            border: "1px solid rgba(255,77,106,0.15)",
          }}
        >
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-[#FF4D6A]" />
          <span className="text-[11px] text-[#FF4D6A]/90">{error}</span>
        </div>
      )}

      {/* Results */}
      {result && <PredictionResults result={result} />}

      {/* Historical trials section (collapsible) */}
      {historicalTrials && historicalTrials.length > 0 && (
        <div className="rounded-lg overflow-hidden" style={{ border: "1px solid rgba(255,255,255,0.04)" }}>
          <button
            onClick={() => setShowTrials(!showTrials)}
            className="flex w-full items-center justify-between px-3 py-2 transition-colors hover:bg-white/[0.02]"
          >
            <div className="flex items-center gap-2">
              <History className="h-3.5 w-3.5 text-text-secondary" />
              <span
                className="text-[10px] font-semibold uppercase tracking-wider text-text-secondary"
                style={{ fontFamily: "'Outfit', sans-serif" }}
              >
                Historical launches
              </span>
              <span
                className="rounded-md px-1.5 py-0.5 text-[10px] font-bold"
                style={{
                  background: "rgba(0,212,255,0.12)",
                  color: "#00D4FF",
                }}
              >
                {filteredTrials.length}
              </span>
            </div>
            {showTrials ? (
              <ChevronUp className="h-3 w-3 text-text-secondary" />
            ) : (
              <ChevronDown className="h-3 w-3 text-text-secondary" />
            )}
          </button>

          {showTrials && (
            <div className="px-3 pb-3 space-y-1.5" style={{ borderTop: "1px solid rgba(255,255,255,0.04)" }}>
              <div className="pt-2 text-[10px] text-text-secondary/50">
                Comparable launches with motor {motor} (similar weight range)
              </div>
              {filteredTrials.length > 0 ? (
                filteredTrials.map(trial => <TrialCard key={String(trial.trialId)} trial={trial} />)
              ) : (
                <div
                  className="flex flex-col items-center gap-1.5 rounded-lg py-4"
                  style={{ background: "rgba(255,255,255,0.02)" }}
                >
                  <TrendingUp className="h-4 w-4 text-text-secondary/30" />
                  <span className="text-[11px] text-text-secondary/50">
                    No comparable trials found for this motor and weight range
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Header Button (for embedding in the rocket builder toolbar) ────────────

export function LaunchPredictionButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={onClick}
      className="h-8 gap-1.5 rounded-lg px-3 text-xs font-semibold transition-all hover:bg-cyan/10"
      style={{
        color: "#00D4FF",
        border: "1px solid rgba(0,212,255,0.2)",
        fontFamily: "'Outfit', sans-serif",
      }}
    >
      <Brain className="h-3.5 w-3.5" />
      Predict launch
    </Button>
  );
}
