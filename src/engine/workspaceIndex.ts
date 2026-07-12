import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { buildSymbolGraph } from "./graphBuilder.js";
import { computeHealthScore } from "./healthScore.js";
import { ModuleResolver } from "./moduleResolver.js";
import { QueryEngine } from "./queryEngine.js";
import { extractFile, supportsFile } from "./symbolExtractor.js";
import { scanFiles } from "./fileScanner.js";
import type { ScanResult } from "./types.js";

export interface IndexOptions {
  readonly excludeGlobs: readonly string[];
  readonly maxFiles: number;
  readonly godFileLoc: number;
}

/**
 * The core orchestrator of the standalone CodeGraph Local engine.
 * Scans a workspace, parses TS/JS files via the compiler API, resolves
 * the symbol-level call graph, computes the health score, and provides
 * a `QueryEngine` for intel features. Replaces the old REST client.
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

  scan(): ScanResult {
    const scanOpts = {
      extensions: [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"],
      excludeGlobs: this.options.excludeGlobs,
      maxFiles: this.options.maxFiles,
    };

    const { files, truncated } = scanFiles(this.workspaceRoot, scanOpts);

    const extracted = files.map((file) => {
      const content = readFileSync(file.absPath, "utf8");
      return {
        relPath: file.relPath,
        absPath: file.absPath,
        content,
        extraction: extractFile(file.relPath, file.absPath, content),
      };
    });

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
