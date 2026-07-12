import type { AgentId, Finding, Issue } from "../types.js";
import type { QueryEngine } from "../queryEngine.js";

export interface SpecialistContext {
  readonly engine: QueryEngine;
  readonly issues: readonly Issue[];
  readonly hubFanIn: number;
}

/** Open/Closed seam: add a specialist by implementing this interface and registering it in `SPECIALISTS` below — the orchestrator never changes. */
export interface Specialist {
  readonly id: AgentId;
  readonly label: string;
  run(context: SpecialistContext): Finding[];
}

let findingCounter = 0;
function nextFindingId(agent: AgentId): string {
  findingCounter += 1;
  return `${agent}-${findingCounter}`;
}

const securitySpecialist: Specialist = {
  id: "security",
  label: "Security",
  run(ctx) {
    return ctx.issues
      .filter((issue) => issue.dimension === "security")
      .map((issue) => ({
        id: nextFindingId("security"),
        agent: "security",
        severity: issue.severity,
        confidence: 0.8,
        title: issue.title,
        detail: `Detected at ${issue.file}:${issue.line}.`,
        file: issue.file,
        line: issue.line,
        symbol: null,
        blastRadius: issue.blastRadius,
        suggestedFix: suggestedSecurityFix(issue.title),
        effort: "M",
      }));
  },
};

const performanceSpecialist: Specialist = {
  id: "performance",
  label: "Performance",
  run(ctx) {
    return ctx.engine
      .hubs(30)
      .filter((symbol) => symbol.fanIn >= ctx.hubFanIn)
      .map((symbol) => ({
        id: nextFindingId("performance"),
        agent: "performance",
        severity: symbol.fanIn >= ctx.hubFanIn * 2 ? 4 : 3,
        confidence: 0.55,
        title: `Hot path: ${symbol.name} (${symbol.fanIn} callers)`,
        detail: `${symbol.name} is called from ${symbol.fanIn} sites. Optimizations here (caching, reduced allocation, memoization) have amplified impact.`,
        file: symbol.file,
        line: symbol.line,
        symbol: symbol.id,
        blastRadius: symbol.fanIn,
        suggestedFix: "Profile this symbol; consider memoization or reducing per-call work since it sits on a high-traffic path.",
        effort: "M",
      }));
  },
};

const refactorSpecialist: Specialist = {
  id: "refactor",
  label: "Refactor",
  run(ctx) {
    return ctx.issues
      .filter((issue) => issue.dimension === "maintainability")
      .map((issue) => ({
        id: nextFindingId("refactor"),
        agent: "refactor",
        severity: issue.severity,
        confidence: 0.6,
        title: issue.title,
        detail: `Flagged at ${issue.file}:${issue.line}.`,
        file: issue.file,
        line: issue.line,
        symbol: null,
        blastRadius: issue.blastRadius,
        suggestedFix: "Split by responsibility: identify cohesive groups of functions/exports and move each into its own focused module.",
        effort: "L",
      }));
  },
};

const deadcodeSpecialist: Specialist = {
  id: "deadcode",
  label: "Dead Code",
  run(ctx) {
    return ctx.engine.deadCode(100).map((symbol) => ({
      id: nextFindingId("deadcode"),
      agent: "deadcode",
      severity: 2,
      confidence: 0.5,
      title: `Unreferenced ${symbol.kind}: ${symbol.name}`,
      detail: `No resolved callers found for "${symbol.name}" in ${symbol.file}.`,
      file: symbol.file,
      line: symbol.line,
      symbol: symbol.id,
      blastRadius: 1,
      suggestedFix: "Confirm this is genuinely unreachable (not invoked dynamically or from outside the workspace), then delete it.",
      effort: "S",
    }));
  },
};

const dependencySpecialist: Specialist = {
  id: "dependency",
  label: "Dependency",
  run(ctx) {
    return ctx.issues
      .filter((issue) => issue.dimension === "dependencyHygiene")
      .map((issue) => ({
        id: nextFindingId("dependency"),
        agent: "dependency",
        severity: issue.severity,
        confidence: 0.7,
        title: issue.title,
        detail: "Unpinned or unlocked dependencies make builds non-reproducible.",
        file: issue.file,
        line: issue.line,
        symbol: null,
        blastRadius: issue.blastRadius,
        suggestedFix: "Pin the dependency to an exact version and commit a lockfile.",
        effort: "S",
      }));
  },
};

const architectureSpecialist: Specialist = {
  id: "architecture",
  label: "Architecture",
  run(ctx) {
    return ctx.engine.cycles(20).map((cycle) => ({
      id: nextFindingId("architecture"),
      agent: "architecture",
      severity: cycle.length >= 4 ? 4 : 3,
      confidence: 0.7,
      title: `Circular dependency among ${cycle.length} symbols`,
      detail: `${cycle.map((s) => s.name).join(" -> ")} -> ${cycle[0]?.name} form a call cycle: each symbol is transitively reachable from the others.`,
      file: cycle[0]?.file ?? "",
      line: cycle[0]?.line ?? 1,
      symbol: cycle[0]?.id ?? null,
      blastRadius: cycle.reduce((sum, s) => sum + s.fanIn, 0) || 1,
      suggestedFix: "Break the cycle by extracting the shared contract into a separate module, or inverting one dependency direction.",
      effort: "M",
    }));
  },
};

const testSpecialist: Specialist = {
  id: "test",
  label: "Test",
  run(ctx) {
    return ctx.issues
      .filter((issue) => issue.dimension === "testIntegrity")
      .map((issue) => ({
        id: nextFindingId("test"),
        agent: "test",
        severity: issue.severity,
        confidence: 0.5,
        title: issue.title,
        detail: "Consider adding tests proportional to how heavily-used the codebase's core symbols are.",
        file: issue.file || "package.json",
        line: issue.line,
        symbol: null,
        blastRadius: issue.blastRadius,
        suggestedFix: "Add unit tests for the highest fan-in symbols first — they have the widest blast radius if they break.",
        effort: "M",
      }));
  },
};

function suggestedSecurityFix(title: string): string {
  if (title.includes("eval")) return "Replace eval() with a safe parser or an explicit dispatch table.";
  if (title.includes("secret")) return "Move the credential to an environment variable or a secrets manager; rotate it if already committed.";
  if (title.includes("SQL")) return "Use parameterized queries / a query builder instead of string concatenation.";
  return "Review and remediate this security finding.";
}

export const SPECIALISTS: readonly Specialist[] = [
  securitySpecialist,
  performanceSpecialist,
  refactorSpecialist,
  deadcodeSpecialist,
  dependencySpecialist,
  architectureSpecialist,
  testSpecialist,
];
