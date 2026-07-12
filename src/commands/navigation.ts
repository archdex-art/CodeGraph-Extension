import { sep } from "node:path";
import * as vscode from "vscode";
import type { CodeSymbol } from "../engine/types.js";

/** Converts an absolute file URI to the repo-relative POSIX path CodeGraph uses in every symbol/finding. */
export function toRepoRelativePath(folder: vscode.WorkspaceFolder, fileUri: vscode.Uri): string {
  const rel = vscode.workspace.asRelativePath(fileUri, false);
  return rel.split(sep).join("/");
}

/**
 * Opens a repo-relative file at a 1-indexed line inside the currently
 * linked workspace folder. This assumes the local working tree matches
 * what CodeGraph indexed server-side — if the file or line has since
 * diverged, this degrades to "file not found" rather than a wrong jump.
 */
export async function openFileAtLine(file: string, oneIndexedLine: number): Promise<void> {
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) return;

  const uri = vscode.Uri.joinPath(folder.uri, file);
  try {
    const document = await vscode.workspace.openTextDocument(uri);
    const editor = await vscode.window.showTextDocument(document, { preview: false });
    const position = new vscode.Position(Math.max(0, oneIndexedLine - 1), 0);
    editor.selection = new vscode.Selection(position, position);
    editor.revealRange(new vscode.Range(position, position), vscode.TextEditorRevealType.InCenter);
  } catch {
    void vscode.window.showWarningMessage(
      `CodeGraph: couldn't open "${file}" locally — does your working tree match what was indexed? Try 'CodeGraph: Refresh Health Score' after re-indexing.`,
    );
  }
}

export function symbolQuickPickItem(symbol: CodeSymbol): vscode.QuickPickItem & { symbol: CodeSymbol } {
  return {
    label: symbol.name,
    description: `${symbol.kind} · fanIn ${symbol.fanIn} · fanOut ${symbol.fanOut}${symbol.exported ? " · exported" : ""}`,
    detail: `${symbol.file}:${symbol.line} — ${symbol.signature}`,
    symbol,
  };
}
