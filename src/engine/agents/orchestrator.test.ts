import { describe, expect, it } from "vitest";
import { QueryEngine } from "../queryEngine.js";
import type { Issue, SymbolGraph } from "../types.js";
import { runSwarm } from "./orchestrator.js";
import type { SpecialistContext } from "./specialists.js";

const emptyGraph: SymbolGraph = { symbols: [], edges: [], stats: { symbols: 0, edges: 0, resolvedCalls: 0 } };

function contextWith(issues: Issue[]): SpecialistContext {
  return { engine: new QueryEngine(emptyGraph), issues, hubFanIn: 10 };
}

describe("runSwarm — critique (dedup/corroboration)", () => {
  it("collapses findings at the same file:line into one, keeping the highest-severity as primary", () => {
    const issues: Issue[] = [
      { id: "i1", dimension: "security", severity: 5, title: "Hardcoded secret in config", file: "a.ts", line: 10, blastRadius: 1 },
      { id: "i2", dimension: "maintainability", severity: 2, title: "God file: too many responsibilities", file: "a.ts", line: 10, blastRadius: 1 },
    ];

    const plan = runSwarm(contextWith(issues), 60);

    expect(plan.totalFindings).toBe(1);
    const finding = plan.topFindings[0]!;
    expect(finding.agent).toBe("security");
    expect(finding.corroboratedBy).toEqual(["refactor"]);
    expect(finding.confidence).toBeCloseTo(0.95, 10); // 0.8 (security base) + 1 corroborator * 0.15
  });

  it("forces P0 for any security finding with severity >= 4, even when its score alone would not clear the P0 threshold", () => {
    const issues: Issue[] = [{ id: "i1", dimension: "security", severity: 5, title: "eval() usage", file: "a.ts", line: 1, blastRadius: 1 }];
    const plan = runSwarm(contextWith(issues), 60);
    const finding = plan.buckets.P0[0]!;

    // score = round(severity=5 * log2(1+blastRadius=1)=1 * confidence=0.8 * effortBonus(M)=1.0 * 10) = 40 (would be P1 by score alone)
    expect(finding.score).toBe(40);
    expect(finding.priority).toBe("P0");
  });
});

describe("runSwarm — judge (deterministic scoring and priority buckets)", () => {
  it("computes score = round(severity * log2(1+blastRadius) * confidence * effortBonus * 10) and buckets P0..P3 at the 70/40/20 thresholds", () => {
    // Dependency specialist fixes confidence=0.7 and effort="S" (effortBonus 1.2) for every finding it emits,
    // so severity * log2(1+blastRadius) alone determines the score: severity * log2(1+blastRadius) * 8.4.
    const issues: Issue[] = [
      { id: "d1", dimension: "dependencyHygiene", severity: 2, title: "unpinned dep 1", file: "b1.ts", line: 1, blastRadius: 1 }, // 2*1*8.4=16.8 -> 17 -> P3
      { id: "d2", dimension: "dependencyHygiene", severity: 3, title: "unpinned dep 2", file: "b2.ts", line: 1, blastRadius: 1 }, // 3*1*8.4=25.2 -> 25 -> P2
      { id: "d3", dimension: "dependencyHygiene", severity: 5, title: "unpinned dep 3", file: "b3.ts", line: 1, blastRadius: 1 }, // 5*1*8.4=42.0 -> 42 -> P1
      { id: "d4", dimension: "dependencyHygiene", severity: 4, title: "unpinned dep 4", file: "b4.ts", line: 1, blastRadius: 3 }, // 4*2*8.4=67.2 -> 67 -> P1
      { id: "d5", dimension: "dependencyHygiene", severity: 5, title: "unpinned dep 5", file: "b5.ts", line: 1, blastRadius: 15 }, // 5*4*8.4=168 -> P0
    ];

    const plan = runSwarm(contextWith(issues), 50);

    expect(plan.totalFindings).toBe(5);
    expect(plan.buckets.P3.map((f) => f.score)).toEqual([17]);
    expect(plan.buckets.P2.map((f) => f.score)).toEqual([25]);
    expect(plan.buckets.P1.map((f) => f.score)).toEqual([67, 42]); // sorted descending within the bucket
    expect(plan.buckets.P0.map((f) => f.score)).toEqual([168]);

    // topFindings = P0, then P1 (sorted), then P2, then P3
    expect(plan.topFindings.map((f) => f.score)).toEqual([168, 67, 42, 25, 17]);

    // projectedScore = min(100, currentScore + P0.length*2 + P1.length) = 50 + 1*2 + 2 = 54
    expect(plan.projectedScore).toBe(54);
    expect(plan.summary).toBe("Found 5 issues across 7 domains. Addressing P0 and P1 issues will improve the health score to roughly 54/100.");
  });

  it("reports one AgentReport per specialist, including specialists that found nothing", () => {
    const plan = runSwarm(contextWith([]), 100);

    expect(plan.agents).toHaveLength(7);
    expect(plan.agents.every((report) => report.findings === 0)).toBe(true);
    expect(plan.totalFindings).toBe(0);
    expect(plan.projectedScore).toBe(100);
  });
});
