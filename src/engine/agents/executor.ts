import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPatch } from "diff";
import type { ExecutionStep, FixResult, ScanResult } from "../types.js";
import { FIXERS } from "./fixers.js";

/** Function signature of the main workspace scanner, injected to avoid circular dependencies. */
export type ScannerFn = (root: string) => Promise<ScanResult>;

/**
 * Sandboxed verified-fix executor: copies the target workspace to a
 * disposable temp directory, applies deterministic fixers, re-runs the
 * engine to verify no score/issue regression, and builds a unified diff.
 */
export async function executeFixes(workspaceRoot: string, scan: ScannerFn): Promise<FixResult> {
  const steps: ExecutionStep[] = [];
  const start = Date.now();
  let ms = start;

  function pushStep(phase: ExecutionStep["phase"], detail: string, ok: boolean): void {
    const now = Date.now();
    steps.push({ step: steps.length + 1, phase, detail, ok, ms: now - ms });
    ms = now;
  }

  const sandbox = mkdtempSync(join(tmpdir(), "codegraph-fix-"));
  pushStep("acquire", `Created sandbox at ${sandbox}`, true);

  try {
    cpSync(workspaceRoot, sandbox, { recursive: true, filter: (src) => !src.includes("node_modules") && !src.includes(".git") });
    pushStep("acquire", "Copied workspace to sandbox", true);

    const baseline = await scan(sandbox);
    pushStep("analyze", `Indexed baseline (score: ${baseline.score}, issues: ${baseline.issues.length})`, true);

    let applied = 0;
    const edits = [];
    const changedFiles = new Set<string>();
    const diffs: string[] = [];

    for (const file of baseline.graph.symbols.map((s) => s.file)) {
      const absPath = join(sandbox, file);
      let content: string;
      try {
        content = readFileSync(absPath, "utf8");
      } catch {
        continue;
      }
      const origContent = content;

      for (const fixer of FIXERS) {
        const result = fixer.apply(file, content);
        if (result) {
          content = result.newContent;
          edits.push(...result.edits);
          applied += result.edits.length;
          changedFiles.add(file);
        }
      }

      if (content !== origContent) {
        writeFileSync(absPath, content);
        const patch = createPatch(file, origContent, content, "original", "fixed");
        // Strip the diff header to just the hunks
        const hunks = patch.split("\n").slice(4).join("\n");
        diffs.push(`--- a/${file}\n+++ b/${file}\n${hunks}`);
      }
    }

    pushStep("apply", `Applied ${applied} edits across ${changedFiles.size} files`, true);

    if (applied === 0) {
      pushStep("verify", "No fixes applied", true);
      return {
        ok: true,
        applied: 0,
        filesChanged: 0,
        edits: [],
        scoreBefore: baseline.score,
        scoreAfter: baseline.score,
        issuesBefore: baseline.issues.length,
        issuesAfter: baseline.issues.length,
        verified: true,
        diff: "",
        steps,
        message: "No fixes were applicable.",
      };
    }

    const verification = await scan(sandbox);
    const scoreRegressed = verification.score < baseline.score;
    const issuesRegressed = verification.issues.length > baseline.issues.length;
    const verified = !scoreRegressed && !issuesRegressed;

    pushStep(
      "verify",
      `Re-indexed. Score ${baseline.score} -> ${verification.score}, Issues ${baseline.issues.length} -> ${verification.issues.length}`,
      verified,
    );
    pushStep("diff", "Generated unified diff", true);

    return {
      ok: true,
      applied,
      filesChanged: changedFiles.size,
      edits,
      scoreBefore: baseline.score,
      scoreAfter: verification.score,
      issuesBefore: baseline.issues.length,
      issuesAfter: verification.issues.length,
      verified,
      diff: diffs.join("\n"),
      steps,
      message: verified ? "Fixes verified successfully." : "Fixes applied but caused a score or issue regression.",
    };
  } catch (error) {
    pushStep("record", `Execution failed: ${error instanceof Error ? error.message : String(error)}`, false);
    return {
      ok: false,
      applied: 0,
      filesChanged: 0,
      edits: [],
      scoreBefore: 0,
      scoreAfter: 0,
      issuesBefore: 0,
      issuesAfter: 0,
      verified: false,
      diff: "",
      steps,
      message: "Sandbox execution failed.",
    };
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
}
