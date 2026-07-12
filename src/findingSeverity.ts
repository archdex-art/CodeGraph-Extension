import type { Finding } from "./engine/types.js";

/**
 * Maps a CodeGraph `Finding` to a VS Code-style severity level (0=Error,
 * 1=Warning, 2=Information, 3=Hint — matching `vscode.DiagnosticSeverity`'s
 * numeric values so this stays independently testable without importing
 * the `vscode` module). Security findings and anything judged P0 are
 * always errors regardless of raw severity — a security P0 buried as a
 * "Warning" would defeat the point of surfacing it in the Problems panel.
 */
export function diagnosticSeverityFor(finding: Finding): 0 | 1 | 2 | 3 {
  if (finding.priority === "P0" || finding.agent === "security") return 0;
  if (finding.priority === "P1") return 1;
  if (finding.priority === "P2") return 2;
  if (finding.priority === "P3") return 3;
  // No priority computed (shouldn't happen post-judge, but degrade gracefully): fall back to raw severity.
  if (finding.severity >= 4) return 0;
  if (finding.severity >= 3) return 1;
  if (finding.severity >= 2) return 2;
  return 3;
}

export function diagnosticMessageFor(finding: Finding): string {
  const corroboration =
    finding.corroboratedBy && finding.corroboratedBy.length > 0
      ? ` (corroborated by ${finding.corroboratedBy.join(", ")})`
      : "";
  return `[${finding.agent}] ${finding.title}${corroboration} — ${finding.detail}\nSuggested fix: ${finding.suggestedFix}`;
}
