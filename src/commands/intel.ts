import * as vscode from "vscode";
import type { CodeSymbol } from "../api/types.js";
import type { CodeGraphSession } from "../session.js";
import { findSymbolAtLine } from "../symbolAtCursor.js";
import { openFileAtLine, symbolQuickPickItem, toRepoRelativePath } from "./navigation.js";
import { requireLinkedRepo, showApiError } from "./errors.js";

export function registerIntelCommands(context: vscode.ExtensionContext, session: CodeGraphSession, output: vscode.OutputChannel): void {
  context.subscriptions.push(
    vscode.commands.registerCommand("codegraph.searchSymbols", () => searchSymbols(session, output)),
    vscode.commands.registerCommand("codegraph.showCallers", () => relatedAtCursor(session, output, "callers", "Callers")),
    vscode.commands.registerCommand("codegraph.showCallees", () => relatedAtCursor(session, output, "callees", "Callees")),
    vscode.commands.registerCommand("codegraph.showImpact", () => relatedAtCursor(session, output, "impact", "Impact (transitive callers)")),
    vscode.commands.registerCommand("codegraph.findCycles", () => findCycles(session, output)),
    vscode.commands.registerCommand("codegraph.findDeadCode", () => findSymbolList(session, output, "deadcode", "Dead code (0 resolved callers)")),
    vscode.commands.registerCommand("codegraph.findHubs", () => findSymbolList(session, output, "hubs", "Hub symbols (highest connectivity)")),
  );
}

async function searchSymbols(session: CodeGraphSession, output: vscode.OutputChannel): Promise<void> {
  const repoId = requireLinkedRepo(session);
  if (!repoId) return;

  const quickPick = vscode.window.createQuickPick<vscode.QuickPickItem & { symbol?: CodeSymbol }>();
  quickPick.placeholder = "Search symbols by name, signature, tag, or doc comment…";
  quickPick.matchOnDescription = true;
  quickPick.matchOnDetail = true;

  let debounce: ReturnType<typeof setTimeout> | undefined;
  quickPick.onDidChangeValue((value) => {
    clearTimeout(debounce);
    const query = value.trim();
    if (query.length < 2) {
      quickPick.items = [];
      return;
    }
    debounce = setTimeout(() => {
      void (async () => {
        quickPick.busy = true;
        try {
          const results = await session.getClient().intelSearch(repoId, query);
          quickPick.items = results.map(symbolQuickPickItem);
        } catch (error) {
          showApiError("Symbol search failed", error, output);
        } finally {
          quickPick.busy = false;
        }
      })();
    }, 250);
  });

  quickPick.onDidAccept(() => {
    const picked = quickPick.selectedItems[0];
    quickPick.hide();
    if (picked?.symbol) void openFileAtLine(picked.symbol.file, picked.symbol.line);
  });
  quickPick.onDidHide(() => quickPick.dispose());
  quickPick.show();
}

async function resolveSymbolAtCursor(session: CodeGraphSession, output: vscode.OutputChannel): Promise<CodeSymbol | undefined> {
  const editor = vscode.window.activeTextEditor;
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!editor || !folder) {
    void vscode.window.showWarningMessage("CodeGraph: open a file in the linked workspace first.");
    return undefined;
  }

  let repo = session.repo;
  if (!repo) {
    try {
      repo = await session.refreshRepo();
    } catch (error) {
      showApiError("Could not load repo symbols", error, output);
      return undefined;
    }
  }
  if (!repo) return undefined;

  const relFile = toRepoRelativePath(folder, editor.document.uri);
  const symbolsInFile = repo.symbolGraph.symbols.filter((s) => s.file === relFile);
  const symbol = findSymbolAtLine(symbolsInFile, editor.selection.active.line + 1);
  if (!symbol) {
    void vscode.window.showWarningMessage(`CodeGraph: no indexed symbol found near the cursor in "${relFile}".`);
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
  const repoId = requireLinkedRepo(session);
  if (!repoId) return;
  const symbol = await resolveSymbolAtCursor(session, output);
  if (!symbol) return;

  try {
    const { results } = await session.getClient().intelRelated(repoId, op, symbol.id);
    if (results.length === 0) {
      void vscode.window.showInformationMessage(`CodeGraph: no ${label.toLowerCase()} found for "${symbol.name}".`);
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
  const repoId = requireLinkedRepo(session);
  if (!repoId) return;

  try {
    const results = op === "deadcode" ? await session.getClient().intelDeadCode(repoId) : await session.getClient().intelHubs(repoId);
    if (results.length === 0) {
      void vscode.window.showInformationMessage(`CodeGraph: ${title} — none found.`);
      return;
    }
    const picked = await vscode.window.showQuickPick(results.map(symbolQuickPickItem), { placeHolder: `${title} (${results.length})` });
    if (picked) await openFileAtLine(picked.symbol.file, picked.symbol.line);
  } catch (error) {
    showApiError(title, error, output);
  }
}

async function findCycles(session: CodeGraphSession, output: vscode.OutputChannel): Promise<void> {
  const repoId = requireLinkedRepo(session);
  if (!repoId) return;

  try {
    const cycles = await session.getClient().intelCycles(repoId);
    if (cycles.length === 0) {
      void vscode.window.showInformationMessage("CodeGraph: no circular dependencies found.");
      return;
    }
    const picked = await vscode.window.showQuickPick(
      cycles.map((cycle, index) => ({ label: `Cycle ${index + 1} (${cycle.length} symbols)`, detail: cycle.join(" → "), cycle })),
      { placeHolder: `${cycles.length} circular dependencies found` },
    );
    if (!picked) return;

    // Cycles are reported as symbol NAMES, not ids (server-side API contract) — resolve the
    // first name back to a symbol via the already-loaded symbol graph on a best-effort basis.
    const firstName = picked.cycle[0];
    const symbol = session.repo?.symbolGraph.symbols.find((s) => s.name === firstName);
    if (symbol) await openFileAtLine(symbol.file, symbol.line);
    else void vscode.window.showInformationMessage(`Cycle: ${picked.cycle.join(" → ")}`);
  } catch (error) {
    showApiError("Circular dependency lookup failed", error, output);
  }
}
