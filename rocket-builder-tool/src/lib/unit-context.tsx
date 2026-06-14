/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useState, useCallback, useMemo, type ReactNode } from "react";

export type UnitSystem = "mm" | "cm" | "in" | "ft";

interface UnitContextValue {
  unit: UnitSystem;
  setUnit: (u: UnitSystem) => void;
  /** Convert from storage (mm) to display unit */
  len: (mm: number) => number;
  /** Convert from display unit back to storage (mm) */
  toMm: (val: number) => number;
  /** Convert from storage (g) to display unit */
  mass: (g: number) => number;
  /** Convert display mass back to grams */
  toG: (val: number) => number;
  /** Length label: "mm", "cm", or "in" */
  lenLabel: string;
  /** Mass label: "g" or "oz" */
  massLabel: string;
  /** Format a length value (in mm) with unit suffix */
  fmtLen: (mm: number, decimals?: number) => string;
  /** Format a mass value (in g) with unit suffix */
  fmtMass: (g: number, decimals?: number) => string;
}

const MM_PER_CM = 10;
const MM_PER_IN = 25.4;
const MM_PER_FT = 304.8;
const G_PER_OZ = 28.3495;

const UnitContext = createContext<UnitContextValue | null>(null);

export function UnitProvider({ children }: { children: ReactNode }) {
  const [unit, setUnit] = useState<UnitSystem>("cm");

  const len = useCallback(
    (mm: number): number => {
      switch (unit) {
        case "cm":
          return mm / MM_PER_CM;
        case "in":
          return mm / MM_PER_IN;
        case "ft":
          return mm / MM_PER_FT;
        default:
          return mm;
      }
    },
    [unit],
  );

  const toMm = useCallback(
    (val: number): number => {
      switch (unit) {
        case "cm":
          return val * MM_PER_CM;
        case "in":
          return val * MM_PER_IN;
        case "ft":
          return val * MM_PER_FT;
        default:
          return val;
      }
    },
    [unit],
  );

  const mass = useCallback(
    (g: number): number => {
      if (unit === "in") return g / G_PER_OZ;
      return g;
    },
    [unit],
  );

  const toG = useCallback(
    (val: number): number => {
      if (unit === "in") return val * G_PER_OZ;
      return val;
    },
    [unit],
  );

  const lenLabel = unit === "cm" ? "cm" : unit === "in" ? "in" : unit === "ft" ? "ft" : "mm";
  const massLabel = unit === "in" ? "oz" : "g";

  const defaultLenDecimals = unit === "mm" ? 0 : unit === "cm" ? 1 : unit === "ft" ? 2 : 2;
  const defaultMassDecimals = unit === "in" ? 2 : 1;

  const fmtLen = useCallback(
    (mm: number, decimals?: number): string => {
      const d = decimals ?? defaultLenDecimals;
      const val = len(mm);
      return `${Number(val.toFixed(d))}${lenLabel}`;
    },
    [len, lenLabel, defaultLenDecimals],
  );

  const fmtMass = useCallback(
    (g: number, decimals?: number): string => {
      const d = decimals ?? defaultMassDecimals;
      const val = mass(g);
      return `${Number(val.toFixed(d))}${massLabel}`;
    },
    [mass, massLabel, defaultMassDecimals],
  );

  const value = useMemo<UnitContextValue>(
    () => ({ unit, setUnit, len, toMm, mass, toG, lenLabel, massLabel, fmtLen, fmtMass }),
    [unit, setUnit, len, toMm, mass, toG, lenLabel, massLabel, fmtLen, fmtMass],
  );

  return <UnitContext.Provider value={value}>{children}</UnitContext.Provider>;
}

export function useUnits(): UnitContextValue {
  const ctx = useContext(UnitContext);
  if (!ctx) throw new Error("useUnits must be used within <UnitProvider>");
  return ctx;
}
