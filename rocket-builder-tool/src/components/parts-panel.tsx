import { useState, useCallback } from "react";
import { useOsdkAction } from "@osdk/react/experimental";
import { $Actions } from "../../.osdk/src";
import type { Osdk } from "@osdk/client";
import type { rocket, rocketPart } from "../../.osdk/src";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Plus, Save, RotateCcw } from "lucide-react";
import {
  PART_TYPES,
  PART_TYPE_DEFAULTS,
  MATERIALS,
  FIN_SHAPES,
  NOSE_SHAPES,
  FIN_MOUNT_TYPES,
  POSITION_REFERENCES,
  PART_TYPE_ICONS,
  PART_TYPE_ORDER,
  MATERIAL_DENSITIES,
  calculateAutoMass,
  type PartType,
  type Material,
  type FinShape,
  type NoseShape,
} from "@/lib/constants";
import { toast } from "sonner";
import { ComponentTree } from "./component-tree";
import { useUnits } from "@/lib/unit-context";

// ─── Styling constants ──────────────────────────────────────────────────────
const labelCls = "text-[11px] font-medium uppercase tracking-[0.5px] text-text-secondary";
const inputCls =
  "rounded-lg border-border-subtle bg-obsidian text-sm text-text-primary placeholder:text-text-secondary/50 focus-visible:ring-cyan h-8";
const selectTriggerCls =
  "w-full rounded-lg border-border-subtle bg-obsidian text-sm text-text-primary focus:ring-cyan h-8";
const selectContentCls = "rounded-lg bg-slate-card text-text-primary border border-border-subtle";
const dialogContentStyle = {
  background: "#1A1D27",
  border: "1px solid rgba(255,255,255,0.06)",
};

// ─── Fin Shape Thumbnail SVG ────────────────────────────────────────────────

function FinShapeIcon({ shape, selected }: { shape: FinShape; selected: boolean }) {
  const stroke = selected ? "#00D4FF" : "#8B8FA3";
  const fill = selected ? "rgba(0,212,255,0.1)" : "none";
  const size = 32;

  const paths: Record<FinShape, string> = {
    Trapezoidal: "M6,28 L10,6 L22,6 L26,28 Z",
    Elliptical: "M6,28 Q6,6 16,6 Q26,6 26,28 Z",
    Swept: "M6,28 L22,6 L26,6 L26,28 Z",
    "Clipped Delta": "M6,28 L16,6 L26,6 L26,28 Z",
    Rectangular: "M6,28 L6,6 L26,6 L26,28 Z",
  };

  return (
    <svg width={size} height={size} viewBox="0 0 32 32">
      <path d={paths[shape]} fill={fill} stroke={stroke} strokeWidth={1.5} strokeLinejoin="round" />
    </svg>
  );
}

// ─── Nose Shape Thumbnail SVG ───────────────────────────────────────────────

function NoseShapeIcon({ shape, selected }: { shape: NoseShape; selected: boolean }) {
  const stroke = selected ? "#00D4FF" : "#8B8FA3";
  const fill = selected ? "rgba(0,212,255,0.1)" : "none";
  const size = 32;

  const paths: Record<NoseShape, string> = {
    Conical: "M4,8 L28,16 L4,24 Z",
    Ogive: "M4,8 C14,8 24,12 28,16 C24,20 14,24 4,24 Z",
    Elliptical: "M4,8 C4,8 12,8 20,12 C26,14 28,16 28,16 C28,16 26,18 20,20 C12,24 4,24 4,24 Z",
    Parabolic: "M4,8 C10,8 22,10 28,16 C22,22 10,24 4,24 Z",
    "Power Series": "M4,8 C6,8 18,9 28,16 C18,23 6,24 4,24 Z",
    "Haack Series": "M4,8 C12,8 22,11 28,16 C22,21 12,24 4,24 Z",
    "Von Karman": "M4,8 C13,8 23,11 28,16 C23,21 13,24 4,24 Z",
    "Bi-Conic": "M4,8 L16,12 L28,16 L16,20 L4,24 Z",
  };

  return (
    <svg width={size} height={size} viewBox="0 0 32 32">
      <path d={paths[shape]} fill={fill} stroke={stroke} strokeWidth={1.5} strokeLinejoin="round" />
    </svg>
  );
}

// ─── Component ──────────────────────────────────────────────────────────────

interface PartsPanelProps {
  rocketObj: Osdk.Instance<rocket>;
  parts: Osdk.Instance<rocketPart>[];
  rocketId: string;
  selectedPartId: string | null;
  onSelectPart: (id: string | null) => void;
  onUpdateRocket: (name: string, description: string) => Promise<void>;
}

export function PartsPanel({
  rocketObj,
  parts,
  rocketId,
  selectedPartId,
  onSelectPart,
  onUpdateRocket,
}: PartsPanelProps) {
  const { len, toMm, mass, toG, lenLabel, massLabel, fmtLen, fmtMass } = useUnits();
  const [editingRocket, setEditingRocket] = useState(false);
  const [rocketName, setRocketName] = useState(rocketObj.rocketName ?? "");
  const [rocketDesc, setRocketDesc] = useState(rocketObj.rocketDescription ?? "");
  const [editingPart, setEditingPart] = useState<Osdk.Instance<rocketPart> | null>(null);

  // ── Edit part form state ────────────────────────────────────────────────
  const [editPartName, setEditPartName] = useState("");
  const [editPartType, setEditPartType] = useState("");
  const [editLengthMm, setEditLengthMm] = useState("");
  const [editDiameterMm, setEditDiameterMm] = useState("");
  const [editMaterial, setEditMaterial] = useState("");
  const [editMassGrams, setEditMassGrams] = useState("");
  const [editFinShape, setEditFinShape] = useState("");
  const [editFinRootChord, setEditFinRootChord] = useState("");
  const [editFinTipChord, setEditFinTipChord] = useState("");
  const [editFinSpan, setEditFinSpan] = useState("");
  const [editFinSweep, setEditFinSweep] = useState("");
  const [editFinCount, setEditFinCount] = useState("");
  const [editInnerDiameter, setEditInnerDiameter] = useState("");
  const [editThickness, setEditThickness] = useState("");
  const [editNoseShape, setEditNoseShape] = useState("");
  const [editNoseShapeParam, setEditNoseShapeParam] = useState("");
  const [massOverride, setMassOverride] = useState(false);

  // New fields
  const [editPositionMm, setEditPositionMm] = useState("");
  const [editPositionReference, setEditPositionReference] = useState("After previous part");
  const [editFinMountType, setEditFinMountType] = useState("Sleeve");
  const [editFinTabLength, setEditFinTabLength] = useState("");
  const [editFinTabHeight, setEditFinTabHeight] = useState("");
  const [editBallastMassGrams, setEditBallastMassGrams] = useState("");

  const { applyAction: addPartAction, isPending: isAdding } = useOsdkAction($Actions.addRocketPart);
  const { applyAction: editPartAction, isPending: isEditingPart } = useOsdkAction($Actions.editRocketPart);
  const { applyAction: deletePartAction } = useOsdkAction($Actions.deleteRocketPart);

  // Compute auto mass from current edit form values (convert display→mm first)
  const editAutoMass = (() => {
    if (editPartType === "Miscellaneous Mass" || editPartType === "Parachute") return 0;
    return calculateAutoMass(editPartType, editMaterial, {
      lengthMm: toMm(parseFloat(editLengthMm) || 0),
      diameterMm: toMm(parseFloat(editDiameterMm) || 0),
      innerDiameterMm: parseFloat(editInnerDiameter) ? toMm(parseFloat(editInnerDiameter)) : undefined,
      thicknessMm: parseFloat(editThickness) ? toMm(parseFloat(editThickness)) : undefined,
      finRootChordMm: parseFloat(editFinRootChord) ? toMm(parseFloat(editFinRootChord)) : undefined,
      finSpanMm: parseFloat(editFinSpan) ? toMm(parseFloat(editFinSpan)) : undefined,
      finCount: parseInt(editFinCount) || undefined,
    });
  })();

  const recalcAutoMass = useCallback(
    (overrides: Record<string, string | number | undefined> = {}) => {
      const pt = (overrides.partType as string) ?? editPartType;
      const mat = (overrides.material as string) ?? editMaterial;
      if (pt === "Miscellaneous Mass" || pt === "Parachute") return;
      // Form values are in display units — convert to mm for auto-mass calc
      const parseMm = (v: string) => toMm(parseFloat(v) || 0);
      const parseMmOpt = (v: string) => {
        const n = parseFloat(v);
        return n ? toMm(n) : undefined;
      };
      const auto = calculateAutoMass(pt, mat, {
        lengthMm: parseMm((overrides.lengthMm as string) ?? editLengthMm),
        diameterMm: parseMm((overrides.diameterMm as string) ?? editDiameterMm),
        innerDiameterMm: parseMmOpt((overrides.innerDiameter as string) ?? editInnerDiameter),
        thicknessMm: parseMmOpt((overrides.thickness as string) ?? editThickness),
        finRootChordMm: parseMmOpt((overrides.finRootChord as string) ?? editFinRootChord),
        finSpanMm: parseMmOpt((overrides.finSpan as string) ?? editFinSpan),
        finCount: parseInt((overrides.finCount as string) ?? editFinCount) || undefined,
      });
      // Auto mass is in grams — convert to display unit for the form field
      const displayMass = mass(auto);
      setEditMassGrams(displayMass > 0 ? String(Math.round(displayMass * 100) / 100) : "0");
    },
    [
      editPartType,
      editMaterial,
      editLengthMm,
      editDiameterMm,
      editInnerDiameter,
      editThickness,
      editFinRootChord,
      editFinSpan,
      editFinCount,
      toMm,
      mass,
    ],
  );

  // Wrapper setters that auto-recalculate mass
  const handleDimensionChange = useCallback(
    (setter: (v: string) => void, key: string) => (v: string) => {
      setter(v);
      if (!massOverride) {
        recalcAutoMass({ [key]: v });
      }
    },
    [massOverride, recalcAutoMass],
  );

  const handleMaterialChange = useCallback(
    (v: string) => {
      setEditMaterial(v);
      if (!massOverride) {
        recalcAutoMass({ material: v });
      }
    },
    [massOverride, recalcAutoMass],
  );

  const handlePartTypeChangeInDialog = useCallback(
    (v: string) => {
      setEditPartType(v);
      if (!massOverride) {
        recalcAutoMass({ partType: v });
      }
    },
    [massOverride, recalcAutoMass],
  );

  const handleSaveRocketInfo = async () => {
    await onUpdateRocket(rocketName, rocketDesc);
    setEditingRocket(false);
    toast("Rocket updated");
  };

  // ── Add Part (quick add via dropdown) ───────────────────────────────────
  const handleQuickAdd = useCallback(
    async (type: PartType) => {
      const defaults = PART_TYPE_DEFAULTS[type];
      const typeOrder = PART_TYPE_ORDER[type];

      // Calculate the correct sortOrder based on canonical part ordering
      let sortOrder: number;
      if (type === "Miscellaneous Mass") {
        sortOrder = parts.length > 0 ? Math.max(...parts.map(p => p.sortOrder ?? 0)) + 1 : 0;
      } else {
        const partsAfter = parts.filter(p => {
          const pOrder = PART_TYPE_ORDER[p.partType as PartType] ?? 99;
          return pOrder > typeOrder && p.partType !== "Miscellaneous Mass";
        });

        if (partsAfter.length > 0) {
          const firstAfterSortOrder = Math.min(...partsAfter.map(p => p.sortOrder ?? 0));
          sortOrder = firstAfterSortOrder;
          for (const p of parts) {
            if ((p.sortOrder ?? 0) >= sortOrder) {
              await editPartAction({ rocketPart: p, sortOrder: (p.sortOrder ?? 0) + 1 });
            }
          }
        } else {
          const nonMiscParts = parts.filter(p => p.partType !== "Miscellaneous Mass");
          if (nonMiscParts.length > 0) {
            sortOrder = Math.max(...nonMiscParts.map(p => p.sortOrder ?? 0)) + 1;
          } else {
            sortOrder = 0;
          }
        }
      }

      // Auto-calculate mass from density
      const autoMass = calculateAutoMass(type, defaults.material, {
        lengthMm: defaults.lengthMm,
        diameterMm: defaults.diameterMm,
        innerDiameterMm: defaults.innerDiameterMm,
        thicknessMm: defaults.thicknessMm,
        finRootChordMm: defaults.finRootChordMm,
        finSpanMm: defaults.finSpanMm,
        finCount: defaults.finCount,
      });

      // Smart default name for body tubes
      let partName: string = type;
      if (type === "Body Tube") {
        const existingTubes = parts.filter(p => p.partType === "Body Tube");
        if (existingTubes.length === 0) partName = "Upper Body Tube";
        else if (existingTubes.length === 1) partName = "Lower Body Tube";
        else partName = `Body Tube ${existingTubes.length + 1}`;
      }

      await addPartAction({
        partId: crypto.randomUUID(),
        partName,
        partType: type,
        lengthMm: defaults.lengthMm,
        diameterMm: defaults.diameterMm,
        sortOrder,
        rocketId,
        material: defaults.material,
        massGrams: autoMass > 0 ? autoMass : defaults.massGrams,
        finShape: defaults.finShape,
        finRootChordMm: defaults.finRootChordMm,
        finTipChordMm: defaults.finTipChordMm,
        finSpanMm: defaults.finSpanMm,
        finSweepMm: defaults.finSweepMm,
        finCount: defaults.finCount,
        innerDiameterMm: defaults.innerDiameterMm,
        thicknessMm: defaults.thicknessMm,
        noseShape: defaults.noseShape,
        noseShapeParam: defaults.noseShapeParam,
        positionReference: "After previous part",
        finMountType: defaults.finMountType,
        finTabLengthMm: defaults.finTabLengthMm,
        finTabHeightMm: defaults.finTabHeightMm,
      });
      toast(`${type} added`);
    },
    [parts, rocketId, addPartAction, editPartAction],
  );

  // ── Open edit dialog ────────────────────────────────────────────────────
  // Helper: format a mm value to display unit string (for form fields)
  const lenToDisplay = (mm: number) => String(Number(len(mm).toFixed(6)));
  const massToDisplay = (g: number) => String(Number(mass(g).toFixed(6)));

  const handleOpenEdit = (part: Osdk.Instance<rocketPart>) => {
    setEditingPart(part);
    setEditPartName(part.partName ?? "");
    setEditPartType(part.partType ?? "");
    setEditLengthMm(lenToDisplay(part.lengthMm ?? 0));
    setEditDiameterMm(lenToDisplay(part.diameterMm ?? 0));
    setEditMaterial(part.material ?? "");
    setEditFinShape(part.finShape ?? "");
    setEditFinRootChord(lenToDisplay(part.finRootChordMm ?? 0));
    setEditFinTipChord(lenToDisplay(part.finTipChordMm ?? 0));
    setEditFinSpan(lenToDisplay(part.finSpanMm ?? 0));
    setEditFinSweep(lenToDisplay(part.finSweepMm ?? 0));
    setEditFinCount(String(part.finCount ?? 3));
    setEditInnerDiameter(lenToDisplay(part.innerDiameterMm ?? 0));
    setEditThickness(lenToDisplay(part.thicknessMm ?? 0));
    setEditNoseShape(part.noseShape ?? "Ogive");
    setEditNoseShapeParam(String(part.noseShapeParam ?? ""));

    // New fields
    setEditPositionMm(part.positionMm != null ? lenToDisplay(part.positionMm) : "");
    setEditPositionReference((part.positionReference as string) ?? "After previous part");
    setEditFinMountType((part.finMountType as string) ?? "Sleeve");
    setEditFinTabLength(part.finTabLengthMm != null ? lenToDisplay(part.finTabLengthMm) : "");
    setEditFinTabHeight(part.finTabHeightMm != null ? lenToDisplay(part.finTabHeightMm) : "");
    setEditBallastMassGrams(massToDisplay(part.ballastMassGrams ?? 0));

    // Determine if the current mass matches auto-calculated mass
    const autoMass = calculateAutoMass(part.partType ?? "", part.material ?? "", {
      lengthMm: part.lengthMm ?? 0,
      diameterMm: part.diameterMm ?? 0,
      innerDiameterMm: part.innerDiameterMm ?? undefined,
      thicknessMm: part.thicknessMm ?? undefined,
      finRootChordMm: part.finRootChordMm ?? undefined,
      finSpanMm: part.finSpanMm ?? undefined,
      finCount: part.finCount ?? undefined,
    });
    const currentMass = part.massGrams ?? 0;
    const isAutoMass = Math.abs(currentMass - autoMass) < 0.1;
    setMassOverride(
      !isAutoMass && part.partType !== "Miscellaneous Mass" && part.partType !== "Parachute" && autoMass > 0,
    );
    setEditMassGrams(massToDisplay(currentMass));
  };

  // Helper to parse a display-unit length field and convert back to mm
  const fieldToMm = (v: string): number => toMm(parseFloat(v) || 0);
  const fieldToMmOpt = (v: string): number | undefined => {
    const n = parseFloat(v);
    return n ? toMm(n) : undefined;
  };
  const fieldToG = (v: string): number => toG(parseFloat(v) || 0);

  const handleSaveEdit = async () => {
    if (!editingPart) return;
    const isFinSet = editPartType === "Fin Set";
    const isNoseCone = editPartType === "Nose Cone";
    const isInnerTube = editPartType === "Inner Body Tube";
    const isCenteringRing = editPartType === "Centering Ring";
    const isIndividualWithTabs = isFinSet && editFinMountType === "Individual with Tabs";
    const isBallastHolder = editPartType === "Ballast Holder";

    await editPartAction({
      rocketPart: editingPart,
      partName: editPartName.trim(),
      partType: editPartType,
      lengthMm: fieldToMm(editLengthMm),
      diameterMm: fieldToMm(editDiameterMm),
      material: editMaterial || undefined,
      massGrams: fieldToG(editMassGrams),
      ballastMassGrams: isBallastHolder ? fieldToG(editBallastMassGrams) : undefined,
      finShape: isFinSet ? editFinShape || undefined : undefined,
      finRootChordMm: isFinSet ? fieldToMmOpt(editFinRootChord) : undefined,
      finTipChordMm: isFinSet ? fieldToMmOpt(editFinTipChord) : undefined,
      finSpanMm: isFinSet ? fieldToMmOpt(editFinSpan) : undefined,
      finSweepMm: isFinSet ? fieldToMmOpt(editFinSweep) : undefined,
      finCount: isFinSet ? parseInt(editFinCount) || undefined : undefined,
      innerDiameterMm: isInnerTube || isCenteringRing ? fieldToMmOpt(editInnerDiameter) : undefined,
      thicknessMm: isInnerTube || isCenteringRing ? fieldToMmOpt(editThickness) : undefined,
      noseShape: isNoseCone ? editNoseShape || undefined : undefined,
      noseShapeParam: isNoseCone && editNoseShapeParam ? parseFloat(editNoseShapeParam) || undefined : undefined,
      // Position fields — convert back to mm
      positionMm: editPositionReference !== "After previous part" ? fieldToMmOpt(editPositionMm) : undefined,
      positionReference: editPositionReference || "After previous part",
      // Fin mount type
      finMountType: isFinSet ? editFinMountType : undefined,
      finTabLengthMm: isIndividualWithTabs ? fieldToMmOpt(editFinTabLength) : undefined,
      finTabHeightMm: isIndividualWithTabs ? fieldToMmOpt(editFinTabHeight) : undefined,
    });
    setEditingPart(null);
    toast("Part updated");
  };

  const handleDeletePart = async (part: Osdk.Instance<rocketPart>) => {
    await deletePartAction({ rocketPart: part });
    if (selectedPartId === part.partId) onSelectPart(null);
    toast("Part deleted");
  };

  // ── Reorder Part (drag-and-drop) ─────────────────────────────────────────
  const handleReorderPart = useCallback(
    async (partId: string, newSortOrder: number) => {
      const movedPart = parts.find(p => p.partId === partId);
      if (!movedPart) return;

      const currentSortOrder = movedPart.sortOrder ?? 0;
      if (currentSortOrder === newSortOrder) return;

      // Shift all parts at the target position and above to make room
      const partsToShift = parts.filter(p => p.partId !== partId && (p.sortOrder ?? 0) >= newSortOrder);

      // Sort so we update from highest to lowest to avoid collisions
      partsToShift.sort((a, b) => (b.sortOrder ?? 0) - (a.sortOrder ?? 0));

      for (const p of partsToShift) {
        await editPartAction({ rocketPart: p, sortOrder: (p.sortOrder ?? 0) + 1 });
      }

      // Set the moved part to the target sort order
      await editPartAction({ rocketPart: movedPart, sortOrder: newSortOrder });
      toast("Part reordered");
    },
    [parts, editPartAction],
  );

  // ── Total mass ──────────────────────────────────────────────────────────
  const totalMass = parts.reduce((sum, p) => sum + (p?.massGrams ?? 0) + (p?.ballastMassGrams ?? 0), 0);

  // Whether the current edit type shows dimensions
  const isNonDimensionalType = editPartType === "Miscellaneous Mass" || editPartType === "Parachute";
  const isBallastHolderType = editPartType === "Ballast Holder";

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      {/* Header bar: rocket info + add part */}
      <div
        className="flex shrink-0 items-center justify-between px-3 py-2"
        style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}
      >
        {editingRocket ? (
          <div className="flex flex-1 items-center gap-2">
            <Input
              value={rocketName}
              onChange={e => setRocketName(e.target.value)}
              className={`${inputCls} w-36`}
              placeholder="Rocket name"
            />
            <Input
              value={rocketDesc}
              onChange={e => setRocketDesc(e.target.value)}
              className={`${inputCls} w-44`}
              placeholder="Description"
            />
            <Button
              size="sm"
              onClick={handleSaveRocketInfo}
              className="h-7 rounded-md bg-cyan px-2 text-[11px] font-semibold text-obsidian hover:bg-cyan/90"
            >
              <Save className="mr-1 h-3 w-3" />
              Save
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setEditingRocket(false)}
              className="h-7 rounded-md border-border-subtle px-2 text-[11px] text-text-secondary hover:bg-secondary hover:text-text-primary"
            >
              Cancel
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setRocketName(rocketObj.rocketName ?? "");
                setRocketDesc(rocketObj.rocketDescription ?? "");
                setEditingRocket(true);
              }}
              className="text-xs font-semibold text-text-primary transition-colors hover:text-cyan"
              style={{ fontFamily: "Outfit, sans-serif" }}
              aria-label="Edit rocket details"
            >
              {rocketObj.rocketName ?? "Untitled"}
            </button>
            {rocketObj.rocketDescription && (
              <span className="text-[11px] text-text-secondary/60">— {rocketObj.rocketDescription}</span>
            )}
            {totalMass > 0 && (
              <span
                className="ml-1 rounded bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-medium text-text-secondary"
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {fmtMass(totalMass)}
              </span>
            )}
          </div>
        )}

        <div className="flex items-center gap-2">
          <span className="text-[10px] font-medium uppercase tracking-wider text-text-secondary/50">
            {parts.length} parts
          </span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                className="h-7 rounded-md bg-cyan px-2.5 text-[11px] font-semibold text-obsidian hover:bg-cyan/90"
                disabled={isAdding}
              >
                <Plus className="mr-1 h-3 w-3" />
                Add part
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="rounded-lg bg-slate-card text-text-primary"
              style={{ border: "1px solid rgba(255,255,255,0.06)" }}
            >
              {PART_TYPES.map(type => (
                <DropdownMenuItem
                  key={type}
                  onClick={() => handleQuickAdd(type)}
                  className="cursor-pointer text-sm hover:bg-secondary focus:bg-secondary"
                >
                  <span className="mr-2 w-4 text-center text-xs opacity-60">{PART_TYPE_ICONS[type]}</span>
                  {type}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Component tree */}
      <ScrollArea className="min-h-0 flex-1 overflow-auto">
        <ComponentTree
          parts={parts}
          selectedPartId={selectedPartId}
          onSelectPart={onSelectPart}
          onEditPart={handleOpenEdit}
          onDeletePart={handleDeletePart}
          onReorderPart={handleReorderPart}
          rocketName={rocketObj.rocketName ?? "Untitled"}
        />
      </ScrollArea>

      {/* Edit Part Dialog */}
      <Dialog open={editingPart !== null} onOpenChange={open => !open && setEditingPart(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg" style={dialogContentStyle}>
          <DialogHeader>
            <DialogTitle className="text-lg text-text-primary" style={{ fontFamily: "Outfit, sans-serif" }}>
              Edit part
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {/* Part type */}
            <div className="space-y-1.5">
              <Label className={labelCls}>Part type</Label>
              <Select value={editPartType} onValueChange={handlePartTypeChangeInDialog}>
                <SelectTrigger className={selectTriggerCls}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className={selectContentCls}>
                  {PART_TYPES.map(type => (
                    <SelectItem key={type} value={type} className="text-sm hover:bg-secondary focus:bg-secondary">
                      {type}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Part name */}
            <div className="space-y-1.5">
              <Label className={labelCls}>Part name</Label>
              <Input value={editPartName} onChange={e => setEditPartName(e.target.value)} className={inputCls} />
            </div>

            {/* Position (all part types) */}
            <div className="space-y-1.5">
              <Label className={labelCls}>Position</Label>
              <div className="grid grid-cols-2 gap-3">
                <Select value={editPositionReference} onValueChange={setEditPositionReference}>
                  <SelectTrigger className={selectTriggerCls}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className={selectContentCls}>
                    {POSITION_REFERENCES.map(ref => (
                      <SelectItem key={ref} value={ref} className="text-sm hover:bg-secondary focus:bg-secondary">
                        {ref}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {editPositionReference !== "After previous part" && (
                  <div className="space-y-1">
                    <Input
                      type="number"
                      value={editPositionMm}
                      onChange={e => setEditPositionMm(e.target.value)}
                      className={inputCls}
                      placeholder={`Offset (${lenLabel})`}
                    />
                  </div>
                )}
              </div>
              <p className="text-[10px] text-text-secondary/60">
                {editPositionReference === "After previous part"
                  ? "Part is placed sequentially after the previous one"
                  : `Offset in ${lenLabel} from ${editPositionReference.toLowerCase()}`}
              </p>

              {/* Auto-align fin centered on centering rings */}
              {editPartType === "Fin Set" &&
                (() => {
                  // Reproduce the EXACT rendering layout to find centering ring positions.
                  // The renderer: sorts parts nose-to-tail, filters to internal types,
                  // reverses (so tail-to-nose), then stacks sequentially from x=0.
                  const INTERNAL = new Set(["Inner Body Tube", "Centering Ring", "Coupler"]);
                  const sorted = [...parts]
                    .filter(p => p && INTERNAL.has(p.partType ?? ""))
                    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
                  const reversed = [...sorted].reverse();

                  // Stack them exactly like the renderer does
                  let stackX = 0;
                  const ringCenters: number[] = [];
                  for (const p of reversed) {
                    const len = p.lengthMm ?? 0;
                    const posRef = (p.positionReference as string) ?? "After previous part";
                    const posMm = p.positionMm ?? 0;
                    let xPos = stackX;

                    if (posRef === "Bottom of rocket") {
                      xPos = posMm;
                    } else if (posRef !== "After previous part") {
                      // skip complex refs for now
                    } else if (p.partType !== "Coupler") {
                      xPos = stackX;
                      stackX += len;
                    }

                    if (p.partType === "Centering Ring") {
                      ringCenters.push(xPos + len / 2);
                    }
                  }

                  if (ringCenters.length < 2) return null;
                  const ring1 = Math.min(...ringCenters);
                  const ring2 = Math.max(...ringCenters);
                  const midpoint = (ring1 + ring2) / 2;
                  const rootChord = parseFloat(editFinRootChord) || 60;
                  // rootChord is in display units, convert to mm for computation
                  const rootChordMm = toMm(rootChord);
                  const autoPosMm = Math.max(0, midpoint - rootChordMm / 2);
                  const autoPos = lenToDisplay(autoPosMm);

                  return (
                    <button
                      type="button"
                      onClick={() => {
                        setEditPositionReference("Bottom of rocket");
                        setEditPositionMm(autoPos);
                      }}
                      className="mt-1 rounded px-2 py-1 text-[10px] font-medium text-cyan transition-colors hover:bg-cyan/10"
                      style={{ border: "1px solid rgba(0,212,255,0.15)" }}
                    >
                      Auto: Center between rings (rings at {fmtLen(ring1)} &amp; {fmtLen(ring2)}, fin center at{" "}
                      {fmtLen(midpoint)})
                    </button>
                  );
                })()}
            </div>

            {/* Dimensions (not shown for Misc Mass / Parachute) */}
            {!isNonDimensionalType && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className={labelCls}>Length ({lenLabel})</Label>
                  <Input
                    type="number"
                    value={editLengthMm}
                    onChange={e => handleDimensionChange(setEditLengthMm, "lengthMm")(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className={labelCls}>
                    {editPartType === "Body Tube" || editPartType === "Inner Body Tube" || editPartType === "Coupler"
                      ? `Outer diameter (${lenLabel})`
                      : `Diameter (${lenLabel})`}
                  </Label>
                  <Input
                    type="number"
                    value={editDiameterMm}
                    onChange={e => {
                      const val = e.target.value;
                      handleDimensionChange(setEditDiameterMm, "diameterMm")(val);
                      // Auto-calc inner diameter if thickness is set (for tube types)
                      const od = parseFloat(val);
                      const t = parseFloat(editThickness);
                      if (!isNaN(od) && !isNaN(t) && t > 0 && od > 2 * t) {
                        setEditInnerDiameter(String((od - 2 * t).toFixed(2)));
                      }
                    }}
                    className={inputCls}
                  />
                </div>
              </div>
            )}

            {/* Inner diameter & thickness — for Body Tube, Inner Body Tube, Centering Ring, Coupler */}
            {(editPartType === "Body Tube" ||
              editPartType === "Inner Body Tube" ||
              editPartType === "Centering Ring" ||
              editPartType === "Coupler") && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className={labelCls}>Inner diameter ({lenLabel})</Label>
                  <Input
                    type="number"
                    value={editInnerDiameter}
                    onChange={e => {
                      const val = e.target.value;
                      setEditInnerDiameter(val);
                      // Auto-calc thickness from outer - inner
                      const od = parseFloat(editDiameterMm);
                      const id = parseFloat(val);
                      if (!isNaN(od) && !isNaN(id) && od > id) {
                        setEditThickness(String(((od - id) / 2).toFixed(2)));
                      }
                      if (!massOverride) recalcAutoMass({ innerDiameter: val });
                    }}
                    className={inputCls}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className={labelCls}>Wall thickness ({lenLabel})</Label>
                  <Input
                    type="number"
                    value={editThickness}
                    onChange={e => {
                      const val = e.target.value;
                      setEditThickness(val);
                      // Auto-calc inner diameter from outer - 2*thickness
                      const od = parseFloat(editDiameterMm);
                      const t = parseFloat(val);
                      if (!isNaN(od) && !isNaN(t) && od > 2 * t) {
                        setEditInnerDiameter(String((od - 2 * t).toFixed(2)));
                      }
                      if (!massOverride) recalcAutoMass({ thickness: val });
                    }}
                    className={inputCls}
                  />
                </div>
              </div>
            )}

            {/* Nose Cone specific */}
            {editPartType === "Nose Cone" && (
              <>
                {/* Nose shape selector */}
                <div className="space-y-1.5">
                  <Label className={labelCls}>Nose cone shape</Label>
                  <div className="grid grid-cols-4 gap-2">
                    {NOSE_SHAPES.map(shape => (
                      <button
                        key={shape}
                        type="button"
                        onClick={() => setEditNoseShape(shape)}
                        className="flex flex-col items-center gap-1 rounded-lg p-2 transition-all duration-200"
                        style={{
                          border: editNoseShape === shape ? "1px solid #00D4FF" : "1px solid rgba(255,255,255,0.06)",
                          background: editNoseShape === shape ? "rgba(0,212,255,0.08)" : "transparent",
                          boxShadow: editNoseShape === shape ? "0 0 12px rgba(0,212,255,0.2)" : "none",
                        }}
                      >
                        <NoseShapeIcon shape={shape} selected={editNoseShape === shape} />
                        <span
                          className="text-[9px] font-medium uppercase tracking-wide"
                          style={{
                            color: editNoseShape === shape ? "#00D4FF" : "#8B8FA3",
                          }}
                        >
                          {shape}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
                {/* Shape parameter */}
                {(editNoseShape === "Power Series" || editNoseShape === "Haack Series") && (
                  <div className="space-y-1.5">
                    <Label className={labelCls}>{editNoseShape === "Power Series" ? "Exponent (n)" : "C value"}</Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={editNoseShapeParam}
                      onChange={e => setEditNoseShapeParam(e.target.value)}
                      className={inputCls}
                      placeholder={editNoseShape === "Power Series" ? "0.75" : "0.33"}
                    />
                    <p className="text-[10px] text-text-secondary/60">
                      {editNoseShape === "Power Series"
                        ? "0.5 = blunt, 0.75 = moderate, 1.0 = conical"
                        : "0 = LD-Haack (min drag), 0.33 = LV-Haack"}
                    </p>
                  </div>
                )}
              </>
            )}

            {/* Fin Set specific */}
            {editPartType === "Fin Set" && (
              <>
                {/* Fin mount type */}
                <div className="space-y-1.5">
                  <Label className={labelCls}>Fin mount type</Label>
                  <div className="flex gap-3">
                    {FIN_MOUNT_TYPES.map(mt => (
                      <button
                        key={mt}
                        type="button"
                        onClick={() => setEditFinMountType(mt)}
                        className="flex-1 rounded-lg px-3 py-2 text-xs font-medium transition-all duration-200"
                        style={{
                          border: editFinMountType === mt ? "1px solid #00D4FF" : "1px solid rgba(255,255,255,0.06)",
                          background: editFinMountType === mt ? "rgba(0,212,255,0.08)" : "transparent",
                          color: editFinMountType === mt ? "#00D4FF" : "#8B8FA3",
                        }}
                      >
                        {mt}
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-text-secondary/60">
                    {editFinMountType === "Sleeve"
                      ? "Fins mounted on a cylindrical sleeve that slides over the body tube"
                      : "Individual fin panels with tabs for through-the-wall (TTW) mounting"}
                  </p>
                </div>

                {/* Fin shape selector */}
                <div className="space-y-1.5">
                  <Label className={labelCls}>Fin shape</Label>
                  <div className="flex gap-2">
                    {FIN_SHAPES.map(shape => (
                      <button
                        key={shape}
                        type="button"
                        onClick={() => setEditFinShape(shape)}
                        className="flex flex-col items-center gap-1 rounded-lg p-2 transition-all duration-200"
                        style={{
                          border: editFinShape === shape ? "1px solid #00D4FF" : "1px solid rgba(255,255,255,0.06)",
                          background: editFinShape === shape ? "rgba(0,212,255,0.08)" : "transparent",
                          boxShadow: editFinShape === shape ? "0 0 12px rgba(0,212,255,0.2)" : "none",
                        }}
                      >
                        <FinShapeIcon shape={shape} selected={editFinShape === shape} />
                        <span
                          className="text-[9px] font-medium uppercase tracking-wide"
                          style={{
                            color: editFinShape === shape ? "#00D4FF" : "#8B8FA3",
                          }}
                        >
                          {shape}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
                {/* Fin dimensions — show only relevant fields per shape */}
                <div className="grid grid-cols-2 gap-3">
                  {/* Root chord — all shapes */}
                  <div className="space-y-1.5">
                    <Label className={labelCls}>
                      {editFinShape === "Elliptical" ? `Width (${lenLabel})` : `Root chord (${lenLabel})`}
                    </Label>
                    <Input
                      type="number"
                      value={editFinRootChord}
                      onChange={e => handleDimensionChange(setEditFinRootChord, "finRootChord")(e.target.value)}
                      className={inputCls}
                    />
                  </div>

                  {/* Tip chord — only Trapezoidal, Clipped Delta */}
                  {(editFinShape === "Trapezoidal" || editFinShape === "Clipped Delta") && (
                    <div className="space-y-1.5">
                      <Label className={labelCls}>Tip chord ({lenLabel})</Label>
                      <Input
                        type="number"
                        value={editFinTipChord}
                        onChange={e => setEditFinTipChord(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                  )}

                  {/* Span — all shapes */}
                  <div className="space-y-1.5">
                    <Label className={labelCls}>
                      {editFinShape === "Elliptical" ? `Height (${lenLabel})` : `Span (${lenLabel})`}
                    </Label>
                    <Input
                      type="number"
                      value={editFinSpan}
                      onChange={e => handleDimensionChange(setEditFinSpan, "finSpan")(e.target.value)}
                      className={inputCls}
                    />
                  </div>

                  {/* Sweep — only Trapezoidal, Clipped Delta, Swept */}
                  {(editFinShape === "Trapezoidal" || editFinShape === "Clipped Delta" || editFinShape === "Swept") && (
                    <div className="space-y-1.5">
                      <Label className={labelCls}>Sweep ({lenLabel})</Label>
                      <Input
                        type="number"
                        value={editFinSweep}
                        onChange={e => setEditFinSweep(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                  )}

                  {/* Fin count — all shapes */}
                  <div className="space-y-1.5">
                    <Label className={labelCls}>Fin count</Label>
                    <Input
                      type="number"
                      value={editFinCount}
                      onChange={e => handleDimensionChange(setEditFinCount, "finCount")(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                </div>

                {/* Fin tab dimensions (only for Individual with Tabs) */}
                {editFinMountType === "Individual with Tabs" &&
                  (() => {
                    // Auto-calc tab height: (lower body tube ID - inner body tube OD) / 2
                    const lowerBodyTube =
                      parts.find(
                        p =>
                          p?.partType === "Body Tube" &&
                          (p.sortOrder ?? 0) > (parts.find(q => q?.partType === "Coupler")?.sortOrder ?? 999),
                      ) ??
                      parts
                        .filter(p => p?.partType === "Body Tube")
                        .sort((a, b) => (b.sortOrder ?? 0) - (a.sortOrder ?? 0))[0];
                    const innerBodyTube = parts.find(p => p?.partType === "Inner Body Tube");
                    const bodyID = lowerBodyTube?.innerDiameterMm ?? lowerBodyTube?.diameterMm;
                    const innerOD = innerBodyTube?.diameterMm;
                    const autoTabHeight =
                      bodyID && innerOD && bodyID > innerOD ? ((bodyID - innerOD) / 2).toFixed(1) : null;

                    return (
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <Label className={labelCls}>Tab length ({lenLabel})</Label>
                          <Input
                            type="number"
                            value={editFinTabLength}
                            onChange={e => setEditFinTabLength(e.target.value)}
                            className={inputCls}
                            placeholder="Along root chord"
                          />
                          <p className="text-[10px] text-text-secondary/60">
                            Length along the root chord (60-80% typical)
                          </p>
                        </div>
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <Label className={labelCls}>Tab height ({lenLabel})</Label>
                            {autoTabHeight && (
                              <button
                                type="button"
                                onClick={() => setEditFinTabHeight(lenToDisplay(parseFloat(autoTabHeight)))}
                                className="rounded px-1.5 py-0.5 text-[10px] font-medium text-cyan transition-colors hover:bg-cyan/10"
                              >
                                Auto ({fmtLen(parseFloat(autoTabHeight))})
                              </button>
                            )}
                          </div>
                          <Input
                            type="number"
                            value={editFinTabHeight}
                            onChange={e => setEditFinTabHeight(e.target.value)}
                            className={inputCls}
                            placeholder="Extends inward"
                          />
                          {autoTabHeight ? (
                            <p className="text-[10px] text-text-secondary/60">
                              Auto = (body tube ID {fmtLen(bodyID ?? 0)} − motor tube OD {fmtLen(innerOD ?? 0)}) ÷ 2
                            </p>
                          ) : (
                            <p className="text-[10px] text-text-secondary/60">
                              Height extending inward (10-15mm typical)
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })()}
              </>
            )}

            {/* Material & Mass (all part types) */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className={labelCls}>Material</Label>
                <Select value={editMaterial} onValueChange={handleMaterialChange}>
                  <SelectTrigger className={selectTriggerCls}>
                    <SelectValue placeholder="Select" />
                  </SelectTrigger>
                  <SelectContent className={selectContentCls}>
                    {MATERIALS.map(m => (
                      <SelectItem key={m} value={m} className="text-sm hover:bg-secondary focus:bg-secondary">
                        {m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {editMaterial && MATERIAL_DENSITIES[editMaterial as Material] && (
                  <p className="text-[10px] text-text-secondary" style={{ fontVariantNumeric: "tabular-nums" }}>
                    Density: {MATERIAL_DENSITIES[editMaterial as Material]} g/cm&sup3;
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className={labelCls}>
                    {isBallastHolderType ? `Holder mass (${massLabel})` : `Mass (${massLabel})`}
                  </Label>
                  {!isNonDimensionalType && !isBallastHolderType && (
                    <div className="flex items-center gap-1">
                      {massOverride ? (
                        <button
                          type="button"
                          onClick={() => {
                            setMassOverride(false);
                            recalcAutoMass();
                          }}
                          className="flex items-center gap-0.5 rounded px-1 py-0.5 text-[9px] font-medium text-cyan transition-colors hover:bg-cyan/10"
                          title="Reset to auto-calculated mass"
                        >
                          <RotateCcw className="h-2.5 w-2.5" />
                          Auto
                        </button>
                      ) : (
                        <span className="rounded bg-cyan/10 px-1 py-0.5 text-[9px] font-medium text-cyan">Auto</span>
                      )}
                    </div>
                  )}
                </div>
                <Input
                  type="number"
                  value={editMassGrams}
                  onChange={e => {
                    setEditMassGrams(e.target.value);
                    if (!isNonDimensionalType) {
                      setMassOverride(true);
                    }
                  }}
                  className={inputCls}
                  style={{ fontVariantNumeric: "tabular-nums" }}
                  placeholder={
                    !isNonDimensionalType && !isBallastHolderType && editAutoMass > 0
                      ? String(Math.round(mass(editAutoMass) * 100) / 100)
                      : undefined
                  }
                />
                {!isNonDimensionalType && !isBallastHolderType && !massOverride && editAutoMass > 0 && (
                  <p className="text-[10px] text-text-secondary/60" style={{ fontVariantNumeric: "tabular-nums" }}>
                    Calculated from volume &times; density
                  </p>
                )}
              </div>
            </div>

            {/* Ballast Mass — only for Ballast Holder */}
            {isBallastHolderType && (
              <div className="space-y-1.5">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className={labelCls}>Ballast mass ({massLabel})</Label>
                    <Input
                      type="number"
                      value={editBallastMassGrams}
                      onChange={e => setEditBallastMassGrams(e.target.value)}
                      className={inputCls}
                      style={{ fontVariantNumeric: "tabular-nums" }}
                      placeholder="Additional ballast"
                    />
                    <p className="text-[10px] text-text-secondary/60">Additional ballast mass added to the holder</p>
                  </div>
                  <div className="space-y-1.5">
                    <Label className={labelCls}>Total mass ({massLabel})</Label>
                    <div
                      className="flex items-center rounded-lg px-3 py-2 h-8"
                      style={{ background: "rgba(255,255,255,0.03)", fontVariantNumeric: "tabular-nums" }}
                    >
                      <span className="text-sm font-semibold text-text-primary">
                        {(
                          Math.round(
                            ((parseFloat(editMassGrams) || 0) + (parseFloat(editBallastMassGrams) || 0)) * 100,
                          ) / 100
                        ).toFixed(1)}
                      </span>
                    </div>
                    <p className="text-[10px] text-text-secondary/60">Holder + Ballast</p>
                  </div>
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setEditingPart(null)}
              className="rounded-lg border-border-subtle text-sm text-text-secondary hover:bg-secondary hover:text-text-primary"
            >
              Cancel
            </Button>
            <Button
              onClick={handleSaveEdit}
              disabled={isEditingPart}
              className="rounded-lg bg-cyan text-sm font-semibold text-obsidian hover:bg-cyan/90"
            >
              {isEditingPart ? "Saving..." : "Save changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
