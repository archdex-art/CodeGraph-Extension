import type { CodeSymbol, Dimension, DimensionScore, Issue, SymbolGraph } from "./types.js";

export interface HealthScoreInput {
  readonly graph: SymbolGraph;
  readonly contentByFile: ReadonlyMap<string, string>;
  readonly packageJson: Record<string, unknown> | undefined;
  readonly hasLockfile: boolean;
  readonly godFileLoc: number;
}

export interface HealthScoreResult {
  readonly dimensions: DimensionScore[];
  readonly issues: Issue[];
  readonly score: number;
}

const DIMENSION_WEIGHT: Record<Dimension, number> = {
  security: 0.3,
  correctness: 0.2,
  maintainability: 0.2,
  dependencyHygiene: 0.15,
  testIntegrity: 0.15,
};

const SECRET_PATTERN = /(api[_-]?key|secret|password|token)\s*[:=]\s*['"][a-zA-Z0-9_\-/+]{12,}['"]/gi;
const EMPTY_CATCH_PATTERN = /catch\s*\([^)]*\)\s*\{\s*\}/g;
const TODO_PATTERN = /\/\/\s*(TODO|FIXME|XXX)\b/gi;
const SQL_CONCAT_PATTERN = /\b(SELECT|INSERT|UPDATE|DELETE)\b[^;'"]{0,300}['"]\s*\+\s*\w/gi;
const HIGH_COMPLEXITY_THRESHOLD = 15;

/**
 * Computes a blast-radius-weighted 0..100 health score from static
 * signals: security patterns (eval, hardcoded secrets, SQL string
 * concatenation), correctness smells (empty catch blocks, TODO/FIXME
 * markers), maintainability (god files, high-complexity symbols),
 * dependency hygiene (package.json wildcard ranges, missing lockfile),
 * and test integrity (ratio of test-tagged files to source files).
 *
 * Each dimension's raw penalty (sum of `severity * blastRadiusWeight`
 * across its issues) is mapped through a saturating curve
 * (`100 / (1 + penalty/10)`) so a single issue barely dents the score
 * while many compound with diminishing marginal effect — the same shape
 * as a CVSS-style aggregate, without pretending false precision.
 */
export function computeHealthScore(input: HealthScoreInput): HealthScoreResult {
  const symbolByFileLine = indexByFileLine(input.graph.symbols);
  const issues: Issue[] = [];
  let issueCounter = 0;
  const nextId = (): string => `issue-${(issueCounter += 1)}`;

  const blastRadiusAt = (file: string, line: number): number => {
    const symbol = nearestSymbol(symbolByFileLine, file, line);
    return Math.max(1, (symbol?.fanIn ?? 0) + 1);
  };

  // --- security ---
  for (const [file, content] of input.contentByFile) {
    for (const match of matchAllWithLine(content, /\beval\s*\(/g)) {
      issues.push(makeIssue(nextId(), "security", 4, "Use of eval()", file, match.line, blastRadiusAt(file, match.line)));
    }
    for (const match of matchAllWithLine(content, SECRET_PATTERN)) {
      issues.push(makeIssue(nextId(), "security", 5, "Possible hardcoded secret", file, match.line, blastRadiusAt(file, match.line)));
    }
    for (const match of matchAllWithLine(content, SQL_CONCAT_PATTERN)) {
      issues.push(makeIssue(nextId(), "security", 4, "SQL built via string concatenation", file, match.line, blastRadiusAt(file, match.line)));
    }
  }

  // --- correctness ---
  for (const [file, content] of input.contentByFile) {
    for (const match of matchAllWithLine(content, EMPTY_CATCH_PATTERN)) {
      issues.push(makeIssue(nextId(), "correctness", 3, "Empty catch block swallows the error", file, match.line, blastRadiusAt(file, match.line)));
    }
    for (const match of matchAllWithLine(content, TODO_PATTERN)) {
      issues.push(makeIssue(nextId(), "correctness", 1, "Unresolved TODO/FIXME", file, match.line, 1));
    }
  }

  // --- maintainability ---
  const locByFile = new Map<string, number>();
  for (const symbol of input.graph.symbols) {
    if (symbol.container !== null) continue;
    locByFile.set(symbol.file, (locByFile.get(symbol.file) ?? 0) + symbol.loc);
  }
  for (const [file, loc] of locByFile) {
    if (loc < input.godFileLoc) continue;
    issues.push(makeIssue(nextId(), "maintainability", loc >= input.godFileLoc * 2 ? 4 : 3, `God file (${loc} LOC)`, file, 1, 1));
  }
  for (const symbol of input.graph.symbols) {
    if (symbol.complexity < HIGH_COMPLEXITY_THRESHOLD) continue;
    issues.push(
      makeIssue(nextId(), "maintainability", 3, `High complexity: ${symbol.name} (${symbol.complexity})`, symbol.file, symbol.line, Math.max(1, symbol.fanIn + 1)),
    );
  }

  // --- dependency hygiene ---
  const dependencies = collectDependencyNames(input.packageJson);
  const wildcardDeps = collectWildcardDependencies(input.packageJson);
  if (input.packageJson && !input.hasLockfile) {
    issues.push(makeIssue(nextId(), "dependencyHygiene", 3, "No lockfile found — dependency versions are not pinned across installs", "package.json", 1, dependencies.length || 1));
  }
  for (const name of wildcardDeps) {
    issues.push(makeIssue(nextId(), "dependencyHygiene", 2, `Unpinned dependency version: ${name}`, "package.json", 1, 1));
  }

  // --- test integrity ---
  const sourceFiles = new Set(input.graph.symbols.filter((s) => !s.tags.includes("test")).map((s) => s.file));
  const testFiles = new Set(input.graph.symbols.filter((s) => s.tags.includes("test")).map((s) => s.file));
  if (sourceFiles.size >= 10) {
    const ratio = testFiles.size / sourceFiles.size;
    if (ratio < 0.1) {
      issues.push(makeIssue(nextId(), "testIntegrity", 2, `Low test-file ratio (${testFiles.size}/${sourceFiles.size} files)`, "", 0, sourceFiles.size));
    }
  }

  const dimensions = scoreDimensions(issues);
  const score = Math.round(dimensions.reduce((sum, d) => sum + d.score * DIMENSION_WEIGHT[d.dimension], 0));

  return { dimensions, issues, score };
}

function makeIssue(id: string, dimension: Dimension, severity: number, title: string, file: string, line: number, blastRadius: number): Issue {
  return { id, dimension, severity, title, file, line, blastRadius: Math.max(1, blastRadius) };
}

function scoreDimensions(issues: readonly Issue[]): DimensionScore[] {
  const dimensions: Dimension[] = ["correctness", "security", "maintainability", "dependencyHygiene", "testIntegrity"];
  return dimensions.map((dimension) => {
    const relevant = issues.filter((i) => i.dimension === dimension);
    const penalty = relevant.reduce((sum, issue) => sum + issue.severity * Math.min(3, Math.log2(1 + issue.blastRadius)), 0);
    const score = Math.round(100 / (1 + penalty / 10));
    return { dimension, score, penalty: Math.round(penalty), issueCount: relevant.length };
  });
}

function* matchAllWithLine(content: string, pattern: RegExp): Generator<{ line: number }> {
  const lineStarts = computeLineStarts(content);
  pattern.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(content)) !== null) {
    yield { line: lineForOffset(lineStarts, match.index) };
    if (match[0].length === 0) pattern.lastIndex += 1; // guard against zero-length infinite loop
  }
}

function computeLineStarts(content: string): number[] {
  const starts = [0];
  for (let i = 0; i < content.length; i += 1) {
    if (content[i] === "\n") starts.push(i + 1);
  }
  return starts;
}

function lineForOffset(lineStarts: readonly number[], offset: number): number {
  let low = 0;
  let high = lineStarts.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (lineStarts[mid]! <= offset) low = mid;
    else high = mid - 1;
  }
  return low + 1;
}

function indexByFileLine(symbols: readonly CodeSymbol[]): Map<string, CodeSymbol[]> {
  const map = new Map<string, CodeSymbol[]>();
  for (const symbol of symbols) {
    const list = map.get(symbol.file);
    if (list) list.push(symbol);
    else map.set(symbol.file, [symbol]);
  }
  return map;
}

function nearestSymbol(index: ReadonlyMap<string, CodeSymbol[]>, file: string, line: number): CodeSymbol | undefined {
  const inFile = index.get(file);
  if (!inFile) return undefined;
  const containing = inFile.filter((s) => s.line <= line && line <= s.endLine);
  if (containing.length > 0) return containing.reduce((best, c) => (c.endLine - c.line < best.endLine - best.line ? c : best));
  return undefined;
}

function collectDependencyNames(packageJson: Record<string, unknown> | undefined): string[] {
  if (!packageJson) return [];
  const deps = packageJson.dependencies as Record<string, string> | undefined;
  const devDeps = packageJson.devDependencies as Record<string, string> | undefined;
  return [...Object.keys(deps ?? {}), ...Object.keys(devDeps ?? {})];
}

function collectWildcardDependencies(packageJson: Record<string, unknown> | undefined): string[] {
  if (!packageJson) return [];
  const deps = { ...(packageJson.dependencies as Record<string, string> | undefined), ...(packageJson.devDependencies as Record<string, string> | undefined) };
  return Object.entries(deps)
    .filter(([, version]) => version === "*" || version === "latest")
    .map(([name]) => name);
}
