/**
 * Domain model for CodeGraph Local's standalone analysis engine.
 *
 * The shapes here (symbol graph, health-score dimensions, agent swarm
 * findings) mirror the *feature surface* of the CodeGraph product studied
 * as this extension's functional reference — but every type and every
 * line of engine code in `src/engine/**` is original, written fresh for
 * this standalone extension. There is no shared code, build, or API
 * contract with that project.
 */

// --- Symbol-level knowledge graph ---

export type SymbolKind = "function" | "method" | "class" | "interface" | "type" | "enum" | "constant" | "component";

export interface CodeSymbol {
  id: string; // `${file}#${name}@${line}`
  name: string;
  kind: SymbolKind;
  file: string; // workspace-relative, posix separators
  line: number; // 1-indexed start
  endLine: number;
  signature: string;
  doc: string | null;
  exported: boolean;
  language: string;
  loc: number;
  complexity: number;
  container: string | null; // enclosing symbol id (method -> class)
  fanIn: number;
  fanOut: number;
  issues: number;
  tags: string[]; // semantic tags: auth, db, http, ui, crypto, test
}

export type SymbolEdgeKind = "calls" | "contains";

export interface SymbolEdge {
  source: string;
  target: string;
  kind: SymbolEdgeKind;
}

export interface SymbolGraph {
  symbols: CodeSymbol[];
  edges: SymbolEdge[];
  stats: { symbols: number; edges: number; resolvedCalls: number };
}

// --- Health score ---

export type Dimension = "correctness" | "security" | "maintainability" | "dependencyHygiene" | "testIntegrity";

export interface DimensionScore {
  dimension: Dimension;
  score: number; // 0..100
  penalty: number;
  issueCount: number;
}

export interface Issue {
  id: string;
  dimension: Dimension;
  severity: number; // 1..5
  title: string;
  file: string;
  line: number;
  blastRadius: number; // >=1, fan-in weighted
}

export interface LanguageStat {
  language: string;
  files: number;
  loc: number;
}

/** Full result of scanning a workspace. */
export interface ScanResult {
  readonly scannedAt: number;
  readonly fileCount: number;
  readonly loc: number;
  readonly languages: LanguageStat[];
  readonly graph: SymbolGraph;
  readonly dimensions: DimensionScore[];
  readonly issues: Issue[];
  readonly score: number; // 0..100 overall
  readonly dependencies: string[]; // package names from package.json
  readonly truncated: boolean; // hit codegraphLocal.maxFiles
}

// --- Graph-RAG-style context assembly ---

export interface ContextSlice {
  symbol: CodeSymbol;
  reason: string;
  score: number;
}

export interface AssembledContext {
  query: string;
  seeds: string[];
  slices: ContextSlice[];
  prompt: string;
  tokenEstimate: number;
  truncated: boolean;
}

// --- Agent swarm ---

export type AgentId = "security" | "performance" | "refactor" | "deadcode" | "dependency" | "architecture" | "test";
export type Priority = "P0" | "P1" | "P2" | "P3";

export interface Finding {
  id: string;
  agent: AgentId;
  severity: number; // 1..5
  confidence: number; // 0..1
  title: string;
  detail: string;
  file: string;
  line: number;
  symbol: string | null;
  blastRadius: number;
  suggestedFix: string;
  effort: "S" | "M" | "L";
  priority?: Priority;
  score?: number;
  corroboratedBy?: AgentId[];
}

export interface AgentReport {
  agent: AgentId;
  label: string;
  findings: number;
  summary: string;
}

export interface RemediationPlan {
  generatedAt: number;
  repoScore: number;
  projectedScore: number;
  totalFindings: number;
  agents: AgentReport[];
  buckets: Record<Priority, Finding[]>;
  topFindings: Finding[];
  summary: string;
}

// --- Verified fix executor ---

export interface FileEdit {
  file: string;
  line: number;
  before: string;
  after: string | null; // null = line removed
  fixer: string;
  reason: string;
}

export interface ExecutionStep {
  step: number;
  phase: "acquire" | "analyze" | "apply" | "verify" | "diff" | "record";
  detail: string;
  ok: boolean;
  ms: number;
}

export interface FixResult {
  ok: boolean;
  applied: number;
  filesChanged: number;
  edits: FileEdit[];
  scoreBefore: number;
  scoreAfter: number;
  issuesBefore: number;
  issuesAfter: number;
  verified: boolean;
  diff: string; // unified diff, empty if nothing applied
  steps: ExecutionStep[];
  message: string;
}
