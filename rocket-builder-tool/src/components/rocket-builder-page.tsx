import { useState, useMemo, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useOsdkObject, useOsdkObjects, useOsdkAction } from "@osdk/react/experimental";
import { rocket, rocketPart, $Actions } from "../../.osdk/src";
import { Button } from "@/components/ui/button";
import { ArrowLeft, ChevronDown, ChevronUp } from "lucide-react";
import { DEFAULT_FLOW_CONDITIONS, type FlowConditions, type DragResult } from "@/lib/cfd-physics";
import { PartsPanel } from "./parts-panel";
import { RocketPreview } from "./rocket-preview";
import { LaunchPredictionPanel, LaunchPredictionButton } from "./launch-prediction-panel";

import type { ViewMode } from "./rocket-preview";
import type { Osdk } from "@osdk/client";
import { computeStability } from "@/lib/constants";
import { useUnits, type UnitSystem } from "@/lib/unit-context";
export function RocketBuilderPage() {
  const { rocketId } = useParams<{ rocketId: string }>();
  const navigate = useNavigate();
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>("2d");
  const [predictionOpen, setPredictionOpen] = useState(false);
  const { unit, setUnit, fmtLen, fmtMass } = useUnits();

  // CFD state
  const [flowConditions, setFlowConditions] = useState<FlowConditions>(DEFAULT_FLOW_CONDITIONS);
  const [cfdPanelOpen, setCfdPanelOpen] = useState(true);

  // Drag coefficient result from the CFD canvas
  const [dragResult, setDragResult] = useState<DragResult | null>(null);

  const handleFlowChange = useCallback((key: keyof FlowConditions, value: number) => {
    setFlowConditions(prev => ({ ...prev, [key]: value }));
  }, []);
  const UNIT_OPTIONS: { value: UnitSystem; label: string }[] = [
    { value: "mm", label: "mm" },
    { value: "cm", label: "cm" },
    { value: "in", label: "in" },
    { value: "ft", label: "ft" },
  ];

  const { object: rocketObj, isLoading: rocketLoading } = useOsdkObject(rocket, rocketId!);

  const { data: parts, isLoading: partsLoading } = useOsdkObjects(rocketPart, {
    where: { rocketId: { $eq: rocketId! } },
    orderBy: { sortOrder: "asc" },
    pageSize: 100,
  });

  const { applyAction: editRocketAction } = useOsdkAction($Actions.editRocket);

  const sortedParts = useMemo(() => {
    if (!parts) return [];
    return [...parts].filter(Boolean).sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  }, [parts]);

  const stability = useMemo(() => computeStability(sortedParts), [sortedParts]);

  if (rocketLoading || partsLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-obsidian">
        <p className="text-sm text-text-secondary">Loading rocket...</p>
      </div>
    );
  }

  if (!rocketObj) {
    return (
      <div className="flex h-screen flex-col items-center justify-center bg-obsidian">
        <p className="text-sm text-text-secondary">Rocket not found</p>
        <Button
          variant="outline"
          className="mt-4 rounded-lg border-border-subtle text-sm text-text-secondary hover:bg-secondary hover:text-text-primary"
          onClick={() => navigate("/")}
        >
          Back to rockets
        </Button>
      </div>
    );
  }

  const handleUpdateRocket = async (name: string, description: string) => {
    await editRocketAction({
      rocket: rocketObj as Osdk.Instance<rocket>,
      rocketName: name,
      rocketDescription: description || undefined,
    });
  };

  return (
    <div className="flex h-screen flex-col bg-obsidian">
      {/* Top bar */}
      <header
        className="flex shrink-0 items-center gap-3 px-4 py-2.5"
        style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}
      >
        <Button
          variant="ghost"
          size="icon"
          onClick={() => navigate("/")}
          className="h-8 w-8 text-text-secondary hover:bg-secondary hover:text-text-primary"
          aria-label="Back to rockets"
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="h-4 w-px" style={{ background: "rgba(255,255,255,0.06)" }} />
        <h1 className="text-sm font-semibold text-text-primary" style={{ fontFamily: "Outfit, sans-serif" }}>
          {rocketObj.rocketName ?? "Untitled"}
        </h1>
        <div className="flex-1" />
        <LaunchPredictionButton onClick={() => setPredictionOpen(true)} />
      </header>

      {/* Launch Prediction Dialog */}
      <LaunchPredictionPanel parts={sortedParts} dialogMode open={predictionOpen} onOpenChange={setPredictionOpen} />

      {/* Top-Bottom layout: Component tree on top, rocket preview on bottom */}
      <div className="flex min-h-0 flex-1 flex-col">
        {/* Top Section — Component Tree */}
        <div
          className="min-h-0 shrink-0"
          style={{
            height: "28%",
            minHeight: 140,
            maxHeight: 280,
            borderBottom: "1px solid rgba(255,255,255,0.06)",
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <PartsPanel
            rocketObj={rocketObj as Osdk.Instance<rocket>}
            parts={sortedParts as Osdk.Instance<rocketPart>[]}
            rocketId={rocketId!}
            selectedPartId={selectedPartId}
            onSelectPart={setSelectedPartId}
            onUpdateRocket={handleUpdateRocket}
          />
        </div>

        {/* Bottom Section — Rocket Preview */}
        <div className="relative min-h-0 flex-1">
          {/* View mode toggle + CG/CP readout */}
          <div className="absolute right-3 top-3 z-10 flex items-start gap-2">
            {/* CG / CP / Stability readout */}
            {stability.valid && (
              <div
                className="flex items-center gap-3 rounded-lg px-3 py-1.5"
                style={{
                  background: "#1A1D27",
                  border: "1px solid rgba(255,255,255,0.06)",
                  fontFamily: "'DM Sans', sans-serif",
                }}
              >
                <div className="flex items-center gap-1.5">
                  <span className="inline-block h-2 w-2 rounded-full" style={{ background: "#4488FF" }} />
                  <span className="text-xs" style={{ color: "#8B8FA3" }}>
                    CG
                  </span>
                  <span
                    className="text-xs font-medium"
                    style={{ color: "#E8EAED", fontVariantNumeric: "tabular-nums" }}
                  >
                    {fmtLen(stability.cgMm)}
                  </span>
                </div>
                <div className="h-3 w-px" style={{ background: "rgba(255,255,255,0.08)" }} />
                <div className="flex items-center gap-1.5">
                  <span className="inline-block h-2 w-2 rounded-full" style={{ background: "#FF4444" }} />
                  <span className="text-xs" style={{ color: "#8B8FA3" }}>
                    CP
                  </span>
                  <span
                    className="text-xs font-medium"
                    style={{ color: "#E8EAED", fontVariantNumeric: "tabular-nums" }}
                  >
                    {fmtLen(stability.cpMm)}
                  </span>
                </div>
                <div className="h-3 w-px" style={{ background: "rgba(255,255,255,0.08)" }} />
                <div className="flex items-center gap-1.5">
                  <span className="text-xs" style={{ color: "#8B8FA3" }}>
                    Stability
                  </span>
                  <span
                    className="text-xs font-semibold"
                    style={{
                      fontVariantNumeric: "tabular-nums",
                      color:
                        stability.stabilityCal >= 1.0
                          ? "#4ADE80"
                          : stability.stabilityCal >= 0.5
                            ? "#FACC15"
                            : "#FF4D6A",
                    }}
                  >
                    {stability.stabilityCal.toFixed(1)} cal
                  </span>
                </div>
                <div className="flex items-center gap-3 border-l border-white/10 pl-3">
                  {(() => {
                    const totalMass = sortedParts.reduce((s, p) => s + (p?.massGrams ?? 0), 0);
                    const bodyDiam = Math.max(
                      ...sortedParts.map(p =>
                        ["Nose Cone", "Body Tube"].includes(p?.partType ?? "") ? (p?.diameterMm ?? 0) : 0,
                      ),
                      0,
                    );
                    const totalLen = sortedParts
                      .filter(p => ["Nose Cone", "Body Tube"].includes(p?.partType ?? ""))
                      .reduce((s, p) => s + (p?.lengthMm ?? 0), 0);
                    return (
                      <>
                        <div className="flex items-center gap-1">
                          <span className="text-xs" style={{ color: "#8B8FA3" }}>
                            Mass
                          </span>
                          <span
                            className="text-xs font-semibold text-text-primary"
                            style={{ fontVariantNumeric: "tabular-nums" }}
                          >
                            {fmtMass(totalMass)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          <span className="text-xs" style={{ color: "#8B8FA3" }}>
                            Dia
                          </span>
                          <span
                            className="text-xs font-semibold text-text-primary"
                            style={{ fontVariantNumeric: "tabular-nums" }}
                          >
                            {fmtLen(bodyDiam)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          <span className="text-xs" style={{ color: "#8B8FA3" }}>
                            Len
                          </span>
                          <span
                            className="text-xs font-semibold text-text-primary"
                            style={{ fontVariantNumeric: "tabular-nums" }}
                          >
                            {fmtLen(totalLen)}
                          </span>
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>
            )}

            {/* Unit selector */}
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

            {/* View mode toggle */}
            <div
              className="flex items-center rounded-lg p-0.5"
              style={{
                background: "#1A1D27",
                border: "1px solid rgba(255,255,255,0.06)",
              }}
            >
              <button
                onClick={() => setViewMode("2d")}
                className="rounded-md px-3 py-1.5 text-xs font-medium transition-colors"
                style={{
                  fontFamily: "'DM Sans', sans-serif",
                  background: viewMode === "2d" ? "rgba(255,255,255,0.08)" : "transparent",
                  color: viewMode === "2d" ? "#E8EAED" : "#8B8FA3",
                }}
              >
                2D
              </button>
              <button
                onClick={() => setViewMode("3d")}
                className="rounded-md px-3 py-1.5 text-xs font-medium transition-colors"
                style={{
                  fontFamily: "'DM Sans', sans-serif",
                  background: viewMode === "3d" ? "rgba(255,255,255,0.08)" : "transparent",
                  color: viewMode === "3d" ? "#E8EAED" : "#8B8FA3",
                }}
              >
                3D
              </button>
            </div>
          </div>

          <RocketPreview
            parts={sortedParts as Osdk.Instance<rocketPart>[]}
            selectedPartId={selectedPartId}
            onSelectPart={setSelectedPartId}
            viewMode={viewMode}
            stability={stability}
            flowConditions={flowConditions}
            showPressureValues={false}
            onDragResult={setDragResult}
          />

          {/* CFD Environment Panel */}
          {viewMode === "cfd" && (
            <div
              className="absolute bottom-14 left-3 z-10 w-72 overflow-hidden rounded-xl"
              style={{
                background: "#1A1D27",
                border: "1px solid rgba(255,255,255,0.06)",
                fontFamily: "'DM Sans', sans-serif",
              }}
            >
              {/* Panel header */}
              <button
                onClick={() => setCfdPanelOpen(prev => !prev)}
                className="flex w-full items-center justify-between px-4 py-2.5 transition-colors hover:bg-white/[0.02]"
              >
                <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: "#00D4FF" }}>
                  Flow environment
                </span>
                {cfdPanelOpen ? (
                  <ChevronDown className="h-3.5 w-3.5" style={{ color: "#8B8FA3" }} />
                ) : (
                  <ChevronUp className="h-3.5 w-3.5" style={{ color: "#8B8FA3" }} />
                )}
              </button>

              {cfdPanelOpen && (
                <div className="space-y-3 px-4 pb-4">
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
                    max={10000}
                    step={100}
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

                  {/* Divider */}
                  <div className="h-px w-full" style={{ background: "rgba(255,255,255,0.06)" }} />

                  {/* Drag coefficient — prominent display */}
                  <div className="flex flex-col items-center py-2">
                    <span
                      className="text-[10px] font-semibold uppercase tracking-wider"
                      style={{ color: "#8B8FA3", letterSpacing: "0.08em" }}
                    >
                      Cd
                    </span>
                    <span
                      className="text-3xl font-bold"
                      style={{
                        color: "#00D4FF",
                        fontFamily: "Outfit, sans-serif",
                        fontVariantNumeric: "tabular-nums",
                        lineHeight: 1.2,
                      }}
                    >
                      {dragResult ? dragResult.cd.toFixed(3) : "\u2014"}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── CFD Panel Sub-components ──────────────────────────────────────────────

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
