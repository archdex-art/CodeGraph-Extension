import * as vscode from "vscode";
import type { CodeSymbol } from "../engine/types.js";
import type { CodeGraphSession } from "../session.js";
import { findSymbolAtLine } from "../symbolAtCursor.js";
import { openFileAtLine, symbolQuickPickItem, toRepoRelativePath } from "./navigation.js";

export function requireIndexed(session: CodeGraphSession): boolean {
  if (!session.index || !session.index.isIndexed) {
    void vscode.window.showWarningMessage("CodeGraph Local: workspace not scanned yet. Run 'Scan Workspace' first.");
    return false;
  }
  return true;
}

export function showApiError(context: string, error: unknown, output: vscode.OutputChannel): void {
  const message = error instanceof Error ? error.message : String(error);
  output.appendLine(`[error] ${context}: ${message}`);
  void vscode.window.showErrorMessage(`CodeGraph Local: ${context} — ${message}`);
}

export function registerIntelCommands(context: vscode.ExtensionContext, session: CodeGraphSession, output: vscode.OutputChannel): void {
  context.subscriptions.push(
    vscode.commands.registerCommand("codegraphLocal.searchSymbols", () => searchSymbols(session)),
    vscode.commands.registerCommand("codegraphLocal.showCallers", () => relatedAtCursor(session, output, "callers", "Callers")),
    vscode.commands.registerCommand("codegraphLocal.showCallees", () => relatedAtCursor(session, output, "callees", "Callees")),
    vscode.commands.registerCommand("codegraphLocal.showImpact", () => relatedAtCursor(session, output, "impact", "Impact (transitive callers)")),
    vscode.commands.registerCommand("codegraphLocal.findCycles", () => findCycles(session, output)),
    vscode.commands.registerCommand("codegraphLocal.findDeadCode", () => findSymbolList(session, output, "deadcode", "Dead code (0 resolved callers)")),
    vscode.commands.registerCommand("codegraphLocal.findHubs", () => findSymbolList(session, output, "hubs", "Hub symbols (highest connectivity)")),
  );
}

async function searchSymbols(session: CodeGraphSession): Promise<void> {
  if (!requireIndexed(session)) return;

  const quickPick = vscode.window.createQuickPick<vscode.QuickPickItem & { symbol?: CodeSymbol }>();
  quickPick.placeholder = "Search symbols by name, signature, tag, or doc comment…";
  quickPick.matchOnDescription = true;
  quickPick.matchOnDetail = true;

  quickPick.onDidChangeValue((value) => {
    const query = value.trim();
    if (query.length < 2) {
      quickPick.items = [];
      return;
    }
    const results = session.index!.queryEngine.search(query, 40);
    quickPick.items = results.map(symbolQuickPickItem);
  });

  quickPick.onDidAccept(() => {
    const picked = quickPick.selectedItems[0];
    quickPick.hide();
    if (picked?.symbol) void openFileAtLine(picked.symbol.file, picked.symbol.line);
  });
  quickPick.onDidHide(() => quickPick.dispose());
  quickPick.show();
}

async function resolveSymbolAtCursor(session: CodeGraphSession): Promise<CodeSymbol | undefined> {
  const editor = vscode.window.activeTextEditor;
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!editor || !folder) {
    void vscode.window.showWarningMessage("CodeGraph Local: open a file in the workspace first.");
    return undefined;
  }

  const relFile = toRepoRelativePath(folder, editor.document.uri);
  const symbolsInFile = session.index!.scanResult.graph.symbols.filter((s) => s.file === relFile);
  const symbol = findSymbolAtLine(symbolsInFile, editor.selection.active.line + 1);
  if (!symbol) {
    void vscode.window.showWarningMessage(`CodeGraph Local: no symbol found near the cursor in "${relFile}".`);
    return undefined;
  }
  return symbol;
}

async function relatedAtCursor(
  session: CodeGraphSession,
  output: vscode.OutputChannel,
  op: "callers" | "callees" | "impact",
  label: string,
): Promise<void> {
  if (!requireIndexed(session)) return;
  const symbol = await resolveSymbolAtCursor(session);
  if (!symbol) return;

  try {
    const engine = session.index!.queryEngine;
    const results = op === "callers" ? engine.callers(symbol.id) : op === "callees" ? engine.callees(symbol.id) : engine.impact(symbol.id);

    if (results.length === 0) {
      void vscode.window.showInformationMessage(`CodeGraph Local: no ${label.toLowerCase()} found for "${symbol.name}".`);
      return;
    }
    const picked = await vscode.window.showQuickPick(results.map(symbolQuickPickItem), {
      placeHolder: `${label} of ${symbol.name} (${results.length})`,
    });
    if (picked) await openFileAtLine(picked.symbol.file, picked.symbol.line);
  } catch (error) {
    showApiError(`${label} lookup failed`, error, output);
  }
}

async function findSymbolList(
  session: CodeGraphSession,
  output: vscode.OutputChannel,
  op: "deadcode" | "hubs",
  title: string,
): Promise<void> {
  if (!requireIndexed(session)) return;

  try {
    const engine = session.index!.queryEngine;
    const results = op === "deadcode" ? engine.deadCode() : engine.hubs();
    if (results.length === 0) {
      void vscode.window.showInformationMessage(`CodeGraph Local: ${title} — none found.`);
      return;
    }
    const picked = await vscode.window.showQuickPick(results.map(symbolQuickPickItem), { placeHolder: `${title} (${results.length})` });
    if (picked) await openFileAtLine(picked.symbol.file, picked.symbol.line);
  } catch (error) {
    showApiError(title, error, output);
  }
}

async function findCycles(session: CodeGraphSession, output: vscode.OutputChannel): Promise<void> {
  if (!requireIndexed(session)) return;

  try {
    const cycles = session.index!.queryEngine.cycles();
    if (cycles.length === 0) {
      void vscode.window.showInformationMessage("CodeGraph Local: no circular dependencies found.");
      return;
    }
    const picked = await vscode.window.showQuickPick(
      cycles.map((cycle, index) => ({
        label: `Cycle ${index + 1} (${cycle.length} symbols)`,
        detail: cycle.map((s) => s.name).join(" → "),
        cycle,
      })),
      { placeHolder: `${cycles.length} circular dependencies found` },
    );
    if (!picked) return;

    const symbol = picked.cycle[0];
    if (symbol) await openFileAtLine(symbol.file, symbol.line);
  } catch (error) {
    showApiError("Circular dependency lookup failed", error, output);
  }
}
