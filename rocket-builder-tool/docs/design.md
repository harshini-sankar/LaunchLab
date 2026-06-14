# Model Rocket Builder — Design Spec

## 1. Aesthetic Direction: Midnight Workshop

A sleek, dark-mode engineering studio. Clean surfaces, sharp contrasts, and subtle depth through layered cards and soft glows. Think modern CAD software meets premium dashboard — professional but approachable, precise but not cold. Rounded corners, smooth transitions, and a sense of quiet confidence. No retro nostalgia, no blueprints — this is a contemporary design tool.

## 2. Color Palette

| Role         | Color         | Hex       |
| ------------ | ------------- | --------- |
| **Dominant** | Obsidian      | `#0F1117` |
| **Surface**  | Slate Card    | `#1A1D27` |
| **Accent**   | Electric Cyan | `#00D4FF` |

This is a **dark** design. Background is Obsidian, content cards are Slate Card with `1px solid rgba(255,255,255,0.06)` borders. Electric Cyan is the sole accent — used for selected states, active parts, hover highlights, and interactive controls. Text is `#E8EAED` (primary) and `#8B8FA3` (secondary/labels). Danger/delete actions use `#FF4D6A`.

## 3. Typography

- **Display: `Outfit`** (Google Fonts) — Geometric sans-serif with modern proportions. Clean, slightly rounded, confident. H1: 28px/700, H2: 20px/600, H3: 16px/600. Part labels and dimension readouts: 13px/500 tabular-nums.
- **Body: `DM Sans`** (Google Fonts) — Warm, legible, pairs perfectly with Outfit. Body text: 14px/400, line-height 1.5. Captions and metadata: 11px/500 uppercase, letter-spacing 0.5px, color `#8B8FA3`.

Numerical values (dimensions, mass) use `font-variant-numeric: tabular-nums` on DM Sans — no separate mono font needed.

## 4. Spatial Style

**Airy and layered.** 8px base unit. Generous breathing room within a structured grid.

- **Two-panel layout**: left panel (~420px fixed) for parts input/list, right panel (fluid) for horizontal rocket preview. Panels separated by a `1px solid rgba(255,255,255,0.06)` divider.
- Card padding: 16px. Card border-radius: 12px. Card background: `#1A1D27`. Form field gaps: 10px. Section gaps: 20px.
- Left panel scrolls independently. Parts list items are collapsible cards stacked vertically matching the rocket's physical assembly order (nose to tail, left to right). Parts are drag-reorderable.
- "Add Part" button at top of left panel opens a dropdown with part types: **Nose Cone, Body Tube, Inner Body Tube, Coupler, Fin Set, Engine Mount, Recovery Bay, Centering Ring, Miscellaneous Mass**. Each part card shows: part type icon, key dimensions summary, material badge, mass value, and expand/collapse + delete controls.

### Rocket Preview (Right Panel)

The rocket is drawn **horizontally, nose pointing right**, centered vertically in the panel. Each part renders proportionally based on input dimensions, aligned on a horizontal center axis. The selected part highlights with a `1px` Electric Cyan outline and a soft `0 0 12px rgba(0,212,255,0.25)` glow.

### Part Configuration Details

Each part form includes:

- **Dimensions** specific to part type (length, outer diameter, inner diameter, wall thickness, etc.)
- **Material** dropdown: Cardboard, Fiberglass, Carbon Fiber, Balsa Wood, Plywood, Plastic, Aluminum. Displayed as a compact pill/badge on the collapsed card.
- **Mass** field in grams, shown on the collapsed card summary.
- **Fin Set** has a **shape selector** (visual icons): Trapezoidal, Elliptical, Swept, Clipped Delta, Rectangular. Each fin shape exposes relevant dimension fields: root chord, tip chord, span, sweep length/angle, fin count, fin thickness.
- **Inner Body Tube**: length, outer diameter, wall thickness, position offset within parent body tube.
- **Centering Ring**: outer diameter, inner diameter, thickness, position.
- **Miscellaneous Mass**: name/label, mass, position along rocket axis.

## 5. Signature Detail: Cyan Selection Glow

When a part is selected (clicked in the list or on the rocket preview), it illuminates. The part outline on the rocket preview transitions to Electric Cyan with a soft outer glow (`box-shadow: 0 0 16px rgba(0,212,255,0.3)`), and its corresponding card in the left panel gains a left border accent (`3px solid #00D4FF`) with a subtle background shift to `rgba(0,212,255,0.04)`. The transition is smooth — `200ms ease`. This linked highlighting between list and preview is the core interaction moment: click a part, watch it light up everywhere. Simple, satisfying, unmistakable.
