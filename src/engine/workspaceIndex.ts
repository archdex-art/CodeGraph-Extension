import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { buildSymbolGraph } from "./graphBuilder.js";
import { loadGitignoreExcludes } from "./gitignore.js";
import { computeHealthScore } from "./healthScore.js";
import { ModuleResolver } from "./moduleResolver.js";
import { QueryEngine } from "./queryEngine.js";
import { extractFile, SUPPORTED_EXTENSIONS } from "./symbolExtractor.js";
import { scanFiles } from "./fileScanner.js";
import type { ScanResult } from "./types.js";

export interface IndexOptions {
  readonly excludeGlobs: readonly string[];
  readonly maxFiles: number;
  readonly godFileLoc: number;
}

export type ScanProgress = (scanned: number, total: number) => void;

/** Files processed per event-loop turn during extraction — small enough to keep the extension host responsive on any repo size. */
const YIELD_BATCH_SIZE = 20;

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

/**
 * The core orchestrator of the standalone CodeGraph Local engine.
 * Scans a workspace, parses TS/JS files via the compiler API, resolves
 * the symbol-level call graph, computes the health score, and provides
 * a `QueryEngine` for intel features.
 *
 * `scan()` is asynchronous and yields to the event loop every
 * `YIELD_BATCH_SIZE` files during extraction (the CPU-bound, per-file AST
 * parsing step) — the single most expensive phase. Without this, scanning
 * a few hundred real files fully blocks the single-threaded extension
 * host with zero opportunity for the progress notification to render or
 * for VS Code's own UI to stay responsive; past a few seconds of that,
 * VS Code flags the extension host as unresponsive. Empirically measured
 * against a real 394-file workspace: 0 event-loop ticks fired during a
 * fully-synchronous scan of that size.
 */
export class WorkspaceIndex {
  private readonly resolver = new ModuleResolver();
  private result: ScanResult | undefined;
  private qe: QueryEngine | undefined;

  constructor(
    readonly workspaceRoot: string,
    private readonly options: IndexOptions,
  ) {}

  get isIndexed(): boolean {
    return this.result !== undefined;
  }

  get scanResult(): ScanResult {
    if (!this.result) throw new Error("Workspace not indexed. Run scan() first.");
    return this.result;
  }

  get queryEngine(): QueryEngine {
    if (!this.qe) throw new Error("Workspace not indexed. Run scan() first.");
    return this.qe;
  }

  async scan(onProgress?: ScanProgress): Promise<ScanResult> {
    const excludeGlobs = [...this.options.excludeGlobs, ...loadGitignoreExcludes(this.workspaceRoot)];
    const scanOpts = {
      extensions: SUPPORTED_EXTENSIONS,
      excludeGlobs,
      maxFiles: this.options.maxFiles,
    };

    const { files, truncated } = scanFiles(this.workspaceRoot, scanOpts);

    const extracted: Array<{ relPath: string; absPath: string; content: string; extraction: ReturnType<typeof extractFile> }> = [];
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i]!;
      const content = readFileSync(file.absPath, "utf8");
      extracted.push({
        relPath: file.relPath,
        absPath: file.absPath,
        content,
        extraction: extractFile(file.relPath, file.absPath, content),
      });

      if ((i + 1) % YIELD_BATCH_SIZE === 0 || i === files.length - 1) {
        onProgress?.(i + 1, files.length);
        await yieldToEventLoop();
      }
    }

    const graph = buildSymbolGraph(extracted, this.resolver);
    this.qe = new QueryEngine(graph);

    let packageJson: Record<string, unknown> | undefined;
    try {
      packageJson = JSON.parse(readFileSync(join(this.workspaceRoot, "package.json"), "utf8"));
    } catch {
      // Ignore if missing/invalid
    }

    const hasLockfile =
      existsSync(join(this.workspaceRoot, "package-lock.json")) ||
      existsSync(join(this.workspaceRoot, "yarn.lock")) ||
      existsSync(join(this.workspaceRoot, "pnpm-lock.yaml"));

    const contentByFile = new Map(extracted.map((e) => [e.relPath, e.content]));

    const health = computeHealthScore({
      graph,
      contentByFile,
      packageJson,
      hasLockfile,
      godFileLoc: this.options.godFileLoc,
    });

    const languages = [
      { language: "typescript", files: extracted.filter((e) => e.absPath.endsWith(".ts") || e.absPath.endsWith(".tsx")).length, loc: 0 },
      { language: "javascript", files: extracted.filter((e) => e.absPath.endsWith(".js") || e.absPath.endsWith(".jsx")).length, loc: 0 },
    ].filter((lang) => lang.files > 0);

    let totalLoc = 0;
    for (const file of extracted) {
      const loc = file.content.split("\n").length;
      totalLoc += loc;
      const ext = file.absPath.split(".").pop();
      const lang = ext === "ts" || ext === "tsx" ? "typescript" : "javascript";
      const langStat = languages.find((l) => l.language === lang);
      if (langStat) langStat.loc += loc;
    }

    this.result = {
      scannedAt: Date.now(),
      fileCount: files.length,
      loc: totalLoc,
      languages,
      graph,
      dimensions: health.dimensions,
      issues: health.issues,
      score: health.score,
      dependencies: Object.keys(packageJson?.dependencies ?? {}),
      truncated,
    };

    return this.result;
  }
}

// Re-export for the extension wiring
export { buildContext } from "./context.js";
export { runSwarm } from "./agents/orchestrator.js";
export { executeFixes } from "./agents/executor.js";
