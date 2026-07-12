import * as vscode from "vscode";
import type { Finding } from "./engine/types.js";
import { diagnosticMessageFor, diagnosticSeverityFor } from "./findingSeverity.js";

const SEVERITY_MAP: Record<0 | 1 | 2 | 3, vscode.DiagnosticSeverity> = {
  0: vscode.DiagnosticSeverity.Error,
  1: vscode.DiagnosticSeverity.Warning,
  2: vscode.DiagnosticSeverity.Information,
  3: vscode.DiagnosticSeverity.Hint,
};

/**
 * Owns the "CodeGraph" `DiagnosticCollection` — turns agent-swarm
 * `Finding[]` into real Problems-panel entries. `finding.file` is a
 * repo-relative POSIX path from CodeGraph's own server-side clone; it is
 * resolved against the linked VS Code workspace folder, which assumes the
 * local working tree matches what was indexed (documented in the
 * extension's README — re-run indexing after pulling for line numbers to
 * stay accurate).
 */
export class FindingsDiagnostics implements vscode.Disposable {
  private readonly collection = vscode.languages.createDiagnosticCollection("codegraph");

  update(findings: readonly Finding[], workspaceRoot: vscode.Uri): void {
    this.collection.clear();
    const byFile = new Map<string, vscode.Diagnostic[]>();

    for (const finding of findings) {
      const zeroIndexedLine = Math.max(0, finding.line - 1);
      const diagnostic = new vscode.Diagnostic(
        new vscode.Range(zeroIndexedLine, 0, zeroIndexedLine, Number.MAX_SAFE_INTEGER),
        diagnosticMessageFor(finding),
        SEVERITY_MAP[diagnosticSeverityFor(finding)],
      );
      diagnostic.source = `CodeGraph (${finding.priority ?? "?"})`;
      diagnostic.code = finding.id;

      const list = byFile.get(finding.file);
      if (list) list.push(diagnostic);
      else byFile.set(finding.file, [diagnostic]);
    }

    for (const [file, diags] of byFile) {
      this.collection.set(vscode.Uri.joinPath(workspaceRoot, file), diags);
    }
  }

  clear(): void {
    this.collection.clear();
  }

  dispose(): void {
    this.collection.dispose();
  }
}
