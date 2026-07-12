import * as vscode from "vscode";
import { registerAgentCommands } from "./commands/agents.js";
import { registerContextCommand } from "./commands/context.js";
import { DashboardViewProvider } from "./commands/dashboard.js";
import { registerIntelCommands } from "./commands/intel.js";
import { FindingsDiagnostics } from "./diagnostics.js";
import { CodeGraphSession } from "./session.js";
import { HealthStatusBar } from "./statusBar.js";
import { FindingsTreeProvider } from "./treeView/findingsProvider.js";

function requireWorkspaceFolder(): vscode.WorkspaceFolder | undefined {
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) {
    void vscode.window.showErrorMessage("CodeGraph Local: open a folder or workspace first.");
  }
  return folder;
}

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel("CodeGraph Local");
  context.subscriptions.push(output);

  const session = new CodeGraphSession(context);
  context.subscriptions.push(session);

  const diagnostics = new FindingsDiagnostics();
  context.subscriptions.push(diagnostics);

  const statusBar = new HealthStatusBar(session);
  context.subscriptions.push(statusBar);

  const findingsProvider = new FindingsTreeProvider(session);
  context.subscriptions.push(vscode.window.registerTreeDataProvider("codegraphLocal.findingsView", findingsProvider));
  context.subscriptions.push(vscode.commands.registerCommand("codegraphLocal.findingsView.refresh", () => findingsProvider.refresh()));

  const dashboardProvider = new DashboardViewProvider(context, session);
  context.subscriptions.push(dashboardProvider);
  context.subscriptions.push(vscode.window.registerWebviewViewProvider(DashboardViewProvider.viewId, dashboardProvider));

  context.subscriptions.push(
    vscode.commands.registerCommand("codegraphLocal.showDashboard", () => dashboardProvider.reveal()),
    vscode.commands.registerCommand("codegraphLocal.findingsView.rescan", () => vscode.commands.executeCommand("codegraphLocal.scanWorkspace")),
    vscode.commands.registerCommand("codegraphLocal.scanWorkspace", async () => {
      const folder = requireWorkspaceFolder();
      if (!folder) return;

      await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: "CodeGraph Local: Scanning workspace…", cancellable: false },
        async (progress) => {
          try {
            output.appendLine(`Scanning ${folder.uri.fsPath}...`);
            let lastReported = 0;
            await session.scanWorkspace(folder, (scanned, total) => {
              if (total === 0) return;
              const percent = Math.round((scanned / total) * 100);
              progress.report({ increment: percent - lastReported, message: `${scanned}/${total} files` });
              lastReported = percent;
            });
            const res = session.index!.scanResult;
            output.appendLine(`Scanned ${res.fileCount} files (${res.loc} LOC). Found ${res.graph.stats.symbols} symbols, ${res.graph.stats.edges} edges. Score: ${res.score}/100.`);
            if (res.truncated) output.appendLine("[warn] Scan truncated due to maxFiles limit.");
          } catch (error) {
            output.appendLine(`[error] Scan failed: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
            void vscode.window.showErrorMessage(`CodeGraph Local scan failed: ${error instanceof Error ? error.message : String(error)}`);
          }
        },
      );
    }),
  );

  registerIntelCommands(context, session, output);
  registerAgentCommands(context, session, diagnostics, output);
  registerContextCommand(context, session, output);

  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument((document) => {
      if (!/\.(ts|tsx|js|jsx|mjs|cjs|json)$/.test(document.uri.fsPath)) return;
      triggerRescan();
    }),
  );

  function triggerRescan(): void {
    const config = vscode.workspace.getConfiguration("codegraphLocal");
    if (!config.get<boolean>("rescanOnSave")) return;
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) return;

    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      session.scanWorkspace(folder).catch((error: unknown) => output.appendLine(`[error] Auto-rescan failed: ${error instanceof Error ? error.message : String(error)}`));
    }, 1500);
  }

  const config = vscode.workspace.getConfiguration("codegraphLocal");
  if (config.get<boolean>("autoScanOnStartup") && vscode.workspace.workspaceFolders?.[0]) {
    void vscode.commands.executeCommand("codegraphLocal.scanWorkspace");
  }

  output.appendLine("CodeGraph Local activated.");
}

export function deactivate(): void {
  // Everything is disposed via context.subscriptions.
}
