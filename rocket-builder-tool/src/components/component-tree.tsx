import { useState, useMemo, useCallback, useRef } from "react";
import type { Osdk } from "@osdk/client";
import type { rocketPart } from "../../.osdk/src";
import { Pencil, Trash2, ChevronRight, ChevronDown, GripVertical } from "lucide-react";
import { PART_TYPE_ICONS, type PartType } from "@/lib/constants";
import { useUnits } from "@/lib/unit-context";

// Must match the PART_STROKES in rocket-preview.tsx
const PART_COLORS: Record<string, string> = {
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

// ─── Tree nesting logic ─────────────────────────────────────────────────────
// Top-level types form the main structure of the rocket
const TOP_LEVEL_TYPES = new Set(["Nose Cone", "Body Tube"]);

// Child types are physically inside/attached to a body-diameter parent
const CHILD_TYPES = new Set([
  "Coupler",
  "Inner Body Tube",
  "Centering Ring",
  "Fin Set",
  "Parachute",
  "Ballast Holder",
  "Miscellaneous Mass",
]);

interface TreeNode {
  part: Osdk.Instance<rocketPart>;
  children: TreeNode[];
}

function buildTree(sortedParts: Osdk.Instance<rocketPart>[]): TreeNode[] {
  const roots: TreeNode[] = [];
  let currentParent: TreeNode | null = null;
  // Filter out any undefined entries that may exist during deletion
  const safeParts = sortedParts.filter(Boolean);

  for (const part of safeParts) {
    const partType = part.partType ?? "";

    if (TOP_LEVEL_TYPES.has(partType)) {
      const node: TreeNode = { part, children: [] };
      roots.push(node);
      currentParent = node;
    } else if (CHILD_TYPES.has(partType)) {
      const node: TreeNode = { part, children: [] };
      if (currentParent) {
        currentParent.children.push(node);
      } else {
        // No parent yet — add as root
        roots.push(node);
      }
    } else {
      // Unknown type — add as root
      roots.push({ part, children: [] });
    }
  }

  return roots;
}

// ─── Component ──────────────────────────────────────────────────────────────

// ─── Flatten tree for drag-and-drop ordering ───────────────────────────────
function flattenTree(tree: TreeNode[]): Osdk.Instance<rocketPart>[] {
  const result: Osdk.Instance<rocketPart>[] = [];
  for (const node of tree) {
    result.push(node.part);
    for (const child of node.children) {
      result.push(child.part);
    }
  }
  return result;
}

interface ComponentTreeProps {
  parts: Osdk.Instance<rocketPart>[];
  selectedPartId: string | null;
  onSelectPart: (id: string | null) => void;
  onEditPart: (part: Osdk.Instance<rocketPart>) => void;
  onDeletePart: (part: Osdk.Instance<rocketPart>) => void;
  onReorderPart: (partId: string, newSortOrder: number) => void;
  rocketName: string;
}

export function ComponentTree({
  parts,
  selectedPartId,
  onSelectPart,
  onEditPart,
  onDeletePart,
  onReorderPart,
  rocketName,
}: ComponentTreeProps) {
  const tree = useMemo(() => buildTree(parts), [parts]);
  const flatParts = useMemo(() => flattenTree(tree), [tree]);

  // Track which nodes are expanded — default all expanded
  const [expanded, setExpanded] = useState<Set<string>>(() => {
    const ids = new Set<string>();
    parts.forEach(p => ids.add(p.partId));
    return ids;
  });

  // Drag-and-drop state
  const [draggedPartId, setDraggedPartId] = useState<string | null>(null);
  const [dropTargetPartId, setDropTargetPartId] = useState<string | null>(null);
  const [dropPosition, setDropPosition] = useState<"above" | "below">("below");

  const handleDragStart = useCallback((partId: string) => {
    setDraggedPartId(partId);
  }, []);

  const handleDragEnd = useCallback(() => {
    setDraggedPartId(null);
    setDropTargetPartId(null);
    setDropPosition("below");
  }, []);

  const handleDragOver = useCallback((partId: string, position: "above" | "below") => {
    setDropTargetPartId(partId);
    setDropPosition(position);
  }, []);

  const handleDrop = useCallback(
    (targetPartId: string, position: "above" | "below") => {
      if (!draggedPartId || draggedPartId === targetPartId) return;

      // Find the target part's index in the flat list
      const targetIndex = flatParts.findIndex(p => p.partId === targetPartId);
      if (targetIndex === -1) return;

      // Determine insertion index: above = target index, below = target index + 1
      const insertIndex = position === "above" ? targetIndex : targetIndex + 1;

      // The new sortOrder should be the sortOrder of the part at that position,
      // or one beyond the last if inserting at the end
      let newSortOrder: number;
      if (insertIndex < flatParts.length) {
        newSortOrder = flatParts[insertIndex].sortOrder ?? insertIndex;
      } else {
        const lastPart = flatParts[flatParts.length - 1];
        newSortOrder = (lastPart.sortOrder ?? flatParts.length - 1) + 1;
      }

      onReorderPart(draggedPartId, newSortOrder);
      setDraggedPartId(null);
      setDropTargetPartId(null);
    },
    [draggedPartId, flatParts, onReorderPart],
  );

  const toggleExpand = (partId: string) => {
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(partId)) {
        next.delete(partId);
      } else {
        next.add(partId);
      }
      return next;
    });
  };

  if (parts.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center px-4 py-12">
        <p className="text-xs font-medium text-text-secondary/40">No parts added</p>
        <p className="mt-1 text-center text-xs text-text-secondary/60">Add parts to start building your rocket</p>
      </div>
    );
  }

  return (
    <div className="select-none">
      {/* Rocket root node */}
      <div className="flex h-8 items-center gap-1.5 px-2" style={{ borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
        <span className="text-[10px] text-text-secondary/60">🚀</span>
        <span className="text-xs font-semibold text-text-primary" style={{ fontFamily: "Outfit, sans-serif" }}>
          {rocketName}
        </span>
      </div>

      {/* Tree nodes */}
      {tree.map(node => (
        <TreeNodeRow
          key={node.part.partId}
          node={node}
          depth={0}
          selectedPartId={selectedPartId}
          onSelectPart={onSelectPart}
          onEditPart={onEditPart}
          onDeletePart={onDeletePart}
          expanded={expanded}
          toggleExpand={toggleExpand}
          draggedPartId={draggedPartId}
          dropTargetPartId={dropTargetPartId}
          dropPosition={dropPosition}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
        />
      ))}
    </div>
  );
}

// ─── Tree Node Row ──────────────────────────────────────────────────────────

// Position reference short labels
const REF_SHORT: Record<string, string> = {
  "Top of rocket": "from top",
  "Bottom of rocket": "from bottom",
  "Absolute from nose tip": "abs",
};

interface TreeNodeRowProps {
  node: TreeNode;
  depth: number;
  selectedPartId: string | null;
  onSelectPart: (id: string | null) => void;
  onEditPart: (part: Osdk.Instance<rocketPart>) => void;
  onDeletePart: (part: Osdk.Instance<rocketPart>) => void;
  expanded: Set<string>;
  toggleExpand: (partId: string) => void;
  draggedPartId: string | null;
  dropTargetPartId: string | null;
  dropPosition: "above" | "below";
  onDragStart: (partId: string) => void;
  onDragEnd: () => void;
  onDragOver: (partId: string, position: "above" | "below") => void;
  onDrop: (targetPartId: string, position: "above" | "below") => void;
}

function TreeNodeRow({
  node,
  depth,
  selectedPartId,
  onSelectPart,
  onEditPart,
  onDeletePart,
  expanded,
  toggleExpand,
  draggedPartId,
  dropTargetPartId,
  dropPosition,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
}: TreeNodeRowProps) {
  const { part, children } = node;
  const hasChildren = children.length > 0;
  const isExpanded = expanded.has(part.partId);
  const isSelected = selectedPartId === part.partId;
  const isDragged = draggedPartId === part.partId;
  const isDropTarget = dropTargetPartId === part.partId && draggedPartId !== part.partId;
  const indent = 20 + depth * 20;
  const partType = (part.partType ?? "Body Tube") as PartType;
  const icon = PART_TYPE_ICONS[partType] ?? "●";
  const partColor = PART_COLORS[partType] ?? "#666666";
  const rowRef = useRef<HTMLDivElement>(null);
  const { fmtLen, fmtMass } = useUnits();

  // Compact dimension string
  const isNonDimensional = partType === "Miscellaneous Mass" || partType === "Parachute";
  const isBallastHolder = partType === "Ballast Holder";
  const totalPartMass = (part.massGrams ?? 0) + (part.ballastMassGrams ?? 0);
  const dims = isNonDimensional
    ? fmtMass(part.massGrams ?? 0)
    : `${fmtLen(part.lengthMm ?? 0)} × ${fmtLen(part.diameterMm ?? 0)}`;

  // Position info
  const posRef = part.positionReference as string | undefined;
  const posMm = part.positionMm;
  const posLabel =
    posRef && posRef !== "After previous part" && posMm != null
      ? `${fmtLen(posMm)} ${REF_SHORT[posRef] ?? posRef}`
      : null;

  const handleDragStartEvent = useCallback(
    (e: React.DragEvent) => {
      e.dataTransfer.setData("text/plain", part.partId);
      e.dataTransfer.effectAllowed = "move";
      // Delay to allow the browser to capture the drag image before dimming
      requestAnimationFrame(() => onDragStart(part.partId));
    },
    [part.partId, onDragStart],
  );

  const handleDragOverEvent = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      if (!rowRef.current) return;
      const rect = rowRef.current.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      const position = e.clientY < midY ? "above" : "below";
      onDragOver(part.partId, position);
    },
    [part.partId, onDragOver],
  );

  const handleDropEvent = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      if (!rowRef.current) return;
      const rect = rowRef.current.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      const position = e.clientY < midY ? "above" : "below";
      onDrop(part.partId, position);
    },
    [part.partId, onDrop],
  );

  // Drop indicator line styles
  const dropIndicatorAbove = isDropTarget && dropPosition === "above";
  const dropIndicatorBelow = isDropTarget && dropPosition === "below";

  return (
    <>
      {/* Node row */}
      <div
        ref={rowRef}
        role="button"
        tabIndex={0}
        draggable
        className="group relative flex items-center pr-1.5 transition-colors duration-150"
        style={{
          height: 32,
          paddingLeft: indent,
          background: isSelected ? "rgba(0,212,255,0.08)" : "transparent",
          borderLeft: isSelected ? "2px solid #00D4FF" : "2px solid transparent",
          cursor: isDragged ? "grabbing" : "grab",
          opacity: isDragged ? 0.4 : 1,
          // Drop indicator lines
          boxShadow: dropIndicatorAbove
            ? "inset 0 2px 0 0 #00D4FF"
            : dropIndicatorBelow
              ? "inset 0 -2px 0 0 #00D4FF"
              : "none",
        }}
        onClick={() => onSelectPart(isSelected ? null : part.partId)}
        onDoubleClick={e => {
          e.preventDefault();
          onEditPart(part);
        }}
        onKeyDown={e => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelectPart(isSelected ? null : part.partId);
          }
        }}
        onDragStart={handleDragStartEvent}
        onDragEnd={onDragEnd}
        onDragOver={handleDragOverEvent}
        onDrop={handleDropEvent}
      >
        {/* Drag handle indicator */}
        <GripVertical className="mr-0.5 h-3 w-3 shrink-0 text-text-secondary/30 transition-colors group-hover:text-text-secondary/60" />

        {/* Color bar matching the diagram stroke color */}
        <span
          className="mr-1.5 shrink-0 rounded-sm"
          style={{
            width: 3,
            height: 16,
            background: partColor,
          }}
        />

        {/* Expand/collapse chevron */}
        {hasChildren ? (
          <button
            className="mr-1 flex h-4 w-4 shrink-0 items-center justify-center rounded text-text-secondary/60 transition-colors hover:text-text-primary"
            onClick={e => {
              e.stopPropagation();
              toggleExpand(part.partId);
            }}
            aria-label={isExpanded ? "Collapse" : "Expand"}
          >
            {isExpanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          </button>
        ) : (
          <span className="mr-1 w-4 shrink-0" />
        )}

        {/* Part type icon */}
        <span className="mr-1.5 shrink-0 text-[11px] opacity-50">{icon}</span>

        {/* Part name */}
        <span
          className="min-w-0 flex-1 truncate text-xs font-medium"
          style={{
            color: isSelected ? "#E8EAED" : "#C0C4D0",
            fontFamily: "'DM Sans', sans-serif",
          }}
        >
          {part.partName ?? partType}
        </span>

        {/* Position label */}
        {posLabel && (
          <span
            className="ml-1.5 shrink-0 text-[9px] text-text-secondary/40"
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            {posLabel}
          </span>
        )}

        {/* Compact dimensions */}
        <span
          className="ml-2 shrink-0 text-[10px] text-text-secondary/50"
          style={{ fontVariantNumeric: "tabular-nums" }}
        >
          {dims}
        </span>

        {/* Material badge */}
        {part.material && (
          <span
            className="ml-1.5 shrink-0 rounded px-1 py-0.5 text-[9px] font-medium text-text-secondary/60"
            style={{
              background: "rgba(255,255,255,0.04)",
              border: "1px solid rgba(255,255,255,0.04)",
            }}
          >
            {part.material}
          </span>
        )}

        {/* Mass */}
        {(part.massGrams ?? 0) > 0 && !isNonDimensional && (
          <span
            className="ml-1 shrink-0 text-[10px] text-text-secondary/40"
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            {isBallastHolder ? fmtMass(totalPartMass) : fmtMass(part.massGrams ?? 0)}
          </span>
        )}

        {/* Action buttons — visible on hover */}
        <div className="ml-1.5 flex shrink-0 gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
          <button
            onClick={e => {
              e.stopPropagation();
              onEditPart(part);
            }}
            className="flex h-5 w-5 items-center justify-center rounded text-text-secondary/60 transition-colors hover:bg-white/[0.06] hover:text-text-primary"
            aria-label="Edit part"
          >
            <Pencil className="h-3 w-3" />
          </button>
          <button
            onClick={e => {
              e.stopPropagation();
              onDeletePart(part);
            }}
            className="flex h-5 w-5 items-center justify-center rounded text-text-secondary/60 transition-colors hover:bg-danger/10 hover:text-danger"
            aria-label="Delete part"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Tree guide line + children */}
      {hasChildren && isExpanded && (
        <div className="relative">
          {/* Vertical tree guide line */}
          <div
            className="absolute top-0"
            style={{
              left: indent + 7,
              width: 1,
              height: "100%",
              background: "rgba(255,255,255,0.08)",
            }}
          />
          {children.map(child => (
            <TreeNodeRow
              key={child.part.partId}
              node={child}
              depth={depth + 1}
              selectedPartId={selectedPartId}
              onSelectPart={onSelectPart}
              onEditPart={onEditPart}
              onDeletePart={onDeletePart}
              expanded={expanded}
              toggleExpand={toggleExpand}
              draggedPartId={draggedPartId}
              dropTargetPartId={dropTargetPartId}
              dropPosition={dropPosition}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
              onDragOver={onDragOver}
              onDrop={onDrop}
            />
          ))}
        </div>
      )}
    </>
  );
}
