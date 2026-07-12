import * as vscode from "vscode";

export function showApiError(context: string, error: unknown, output: vscode.OutputChannel): void {
  const message = error instanceof Error ? error.message : String(error);
  output.appendLine(`[error] ${context}: ${message}`);
  void vscode.window.showErrorMessage(`CodeGraph Local: ${context} — ${message}`);
}
