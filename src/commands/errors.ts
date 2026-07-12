import * as vscode from "vscode";
import { CodeGraphApiError } from "../api/client.js";

/** Surfaces an API failure as both a user-facing toast and a logged detail line, without silently swallowing it. */
export function showApiError(context: string, error: unknown, output: vscode.OutputChannel): void {
  const message = error instanceof CodeGraphApiError ? error.message : error instanceof Error ? error.message : String(error);
  output.appendLine(`[error] ${context}: ${message}`);
  void vscode.window.showErrorMessage(`CodeGraph: ${context} — ${message}`);
}

export function requireLinkedRepo(session: { linkedRepoId: string | undefined }): string | undefined {
  if (!session.linkedRepoId) {
    void vscode.window.showWarningMessage("CodeGraph: no repo linked to this workspace. Run 'CodeGraph: Connect Workspace to a Repo' first.");
    return undefined;
  }
  return session.linkedRepoId;
}
