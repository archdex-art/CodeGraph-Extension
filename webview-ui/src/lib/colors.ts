import type { Dimension, Priority, SymbolKind } from "../../../src/engine/types.js";

export const DIMENSION_META: Record<Dimension, { label: string; weight: number; color: string }> = {
  correctness: { label: "Correctness", weight: 0.2, color: "#34d399" },
  security: { label: "Security", weight: 0.3, color: "#fb7185" },
  maintainability: { label: "Maintainability", weight: 0.2, color: "#a78bfa" },
  dependencyHygiene: { label: "Dependency hygiene", weight: 0.15, color: "#fbbf24" },
  testIntegrity: { label: "Test integrity", weight: 0.15, color: "#22d3ee" },
};

export const KIND_COLOR: Record<SymbolKind, string> = {
  function: "#60a5fa",
  method: "#22d3ee",
  class: "#a78bfa",
  interface: "#f472b6",
  type: "#f472b6",
  enum: "#fbbf24",
  constant: "#94a3b8",
  component: "#34d399",
};
export const kindColor = (k: string): string => KIND_COLOR[k as SymbolKind] || "#9ca3af";

export const PRIO_STYLE: Record<Priority, string> = {
  P0: "text-rose-300 bg-rose-500-15 border-rose-500-30",
  P1: "text-orange-300 bg-orange-500-15 border-orange-500-30",
  P2: "text-amber-300 bg-amber-500-10-alt border-amber-500-20",
  P3: "text-gray-400 bg-white-5 border-white-10",
};
export const PRIO_DOT: Record<Priority, string> = { P0: "#fb7185", P1: "#fb923c", P2: "#fbbf24", P3: "#9ca3af" };

export const SEV_COLOR: Record<number, string> = {
  5: "text-rose-400 border-rose-500-20",
  4: "text-orange-400 border-orange-500-20",
  3: "text-amber-400 border-amber-500-20",
  2: "text-yellow-300 border-amber-500-20",
  1: "text-gray-400 border-white-10",
};

export function scoreColor(score: number): string {
  if (score >= 80) return "#34d399";
  if (score >= 60) return "#fbbf24";
  return "#fb7185";
}
