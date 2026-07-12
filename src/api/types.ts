/**
 * Domain types mirroring the CodeGraph server's REST API contract.
 *
 * This extension is a standalone client — it never imports from or
 * depends on the CodeGraph repository's source. These types are a
 * deliberate, hand-verified copy of the shapes actually returned by
 * `app/src/app/api/**\/route.ts` and defined in `app/src/lib/types.ts`,
 * `app/src/lib/agents/types.ts`, and `app/src/lib/agents/executor-types.ts`
 * as of the version studied. If the server's API changes shape, update
 * these types and the call sites that break — there is no compiler link
 * between the two projects to catch drift automatically.
 */

export type JobStatus = "queued" | "cloning" | "indexing" | "scoring" | "done" | "error";
export type SourceType = "git" | "local";

export interface Job {
  id: string;
  repoId: string;
  status: JobStatus;
  progress: number; // 0..100
  message: string;
  error: string | null;
}

export type Dimension = "correctness" | "security" | "maintainability" | "dependency_hygiene" | "test_integrity";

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
  blastRadius: number;
}

export interface LanguageStat {
  language: string;
  files: number;
  loc: number;
}

export interface GraphStats {
  nodes: number;
  edges: number;
  files: number;
  dirs: number;
  dependencies: number;
}

export interface RepoSummary {
  id: string;
  url: string;
  name: string;
  status: JobStatus;
  sourceType: SourceType;
  score: number | null;
  createdAt: number;
  finishedAt: number | null;
}

/** Full repo detail. `viz`/`tree`/`modules` (visualization-only graphs) are intentionally omitted here — this client never renders them. */
export interface RepoDetail extends RepoSummary {
  hasWorkspace: boolean;
  error: string | null;
  loc: number;
  languages: LanguageStat[];
  graph: GraphStats;
  dimensions: DimensionScore[];
  issues: Issue[];
  dependencies: string[];
  symbolGraph: SymbolGraph;
}

// --- Code intelligence: symbol-level knowledge graph ---

export type SymbolKind = "function" | "method" | "class" | "interface" | "type" | "enum" | "struct" | "constant" | "component";

export interface CodeSymbol {
  id: string; // `${file}#${name}@${line}`
  name: string;
  kind: SymbolKind;
  file: string;
  line: number; // 1-indexed
  endLine: number;
  signature: string;
  doc: string | null;
  exported: boolean;
  language: string;
  loc: number;
  container: string | null;
  fanIn: number;
  fanOut: number;
  issues: number;
  tags: string[];
}

export type SymbolEdgeKind = "calls" | "references" | "contains" | "imports" | "extends" | "implements";

export interface SymbolEdge {
  source: string;
  target: string;
  kind: SymbolEdgeKind;
}

export interface SymbolGraph {
  symbols: CodeSymbol[];
  edges: SymbolEdge[];
  truncated: boolean;
  stats: { symbols: number; edges: number; resolvedCalls: number };
}

export interface ContextSlice {
  symbol: CodeSymbol;
  reason: string;
  score: number;
}

export interface AIContext {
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

// --- Remediation executor (verified fix) ---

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

export interface PRDraft {
  title: string;
  body: string;
  branch: string;
  diff: string;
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
  pr: PRDraft | null;
  steps: ExecutionStep[];
  message: string;
}

// --- Health ---

export interface HealthResponse {
  status: "ok";
  uptime: number;
  ts: number;
  localAccessAllowed: boolean;
}

export type ApiError = { error: string };
