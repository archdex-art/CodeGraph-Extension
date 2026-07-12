import { describe, expect, it } from "vitest";
import { computeHealthScore } from "./healthScore.js";
import type { SymbolGraph } from "./types.js";

const emptyGraph: SymbolGraph = { symbols: [], edges: [], stats: { symbols: 0, edges: 0, resolvedCalls: 0 } };

describe("healthScore", () => {
  it("detects eval() and hardcoded secrets as high-severity security issues", () => {
    const contentByFile = new Map([
      ["a.ts", `const x = eval("1+1");\nconst apiKey = "aVeryLongSecretKeyThatLooksLikeAuth";`],
    ]);
    const { issues } = computeHealthScore({
      graph: emptyGraph,
      contentByFile,
      packageJson: undefined,
      hasLockfile: false,
      godFileLoc: 500,
    });

    const sec = issues.filter((i) => i.dimension === "security");
    expect(sec).toHaveLength(2);
    expect(sec.some((i) => i.title.includes("eval") && i.severity === 4)).toBe(true);
    expect(sec.some((i) => i.title.includes("secret") && i.severity === 5)).toBe(true);
  });

  it("detects missing lockfile and unpinned dependencies", () => {
    const { issues } = computeHealthScore({
      graph: emptyGraph,
      contentByFile: new Map(),
      packageJson: { dependencies: { react: "*" }, devDependencies: { eslint: "latest" } },
      hasLockfile: false,
      godFileLoc: 500,
    });

    const dep = issues.filter((i) => i.dimension === "dependencyHygiene");
    expect(dep).toHaveLength(3); // 1 for missing lockfile, 2 for unpinned deps
  });

  it("computes a score that degrades gracefully as issues accumulate", () => {
    const emptyResult = computeHealthScore({ graph: emptyGraph, contentByFile: new Map(), packageJson: {}, hasLockfile: true, godFileLoc: 500 });
    const poorResult = computeHealthScore({ graph: emptyGraph, contentByFile: new Map([["a.ts", "eval()"]]), packageJson: { dependencies: { a: "*" } }, hasLockfile: false, godFileLoc: 500 });

    expect(emptyResult.score).toBe(100);
    expect(poorResult.score).toBeLessThan(100);
  });
});
