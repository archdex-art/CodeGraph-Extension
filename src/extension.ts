import * as vscode from "vscode";
import { registerAgentCommands } from "./commands/agents.js";
import { registerConnectCommands } from "./commands/connect.js";
import { registerContextCommand } from "./commands/context.js";
import { registerIntelCommands } from "./commands/intel.js";
import { registerMiscCommands } from "./commands/misc.js";
import { FindingsDiagnostics } from "./diagnostics.js";
import { CodeGraphSession } from "./session.js";
import { HealthStatusBar } from "./statusBar.js";
import { FindingsTreeProvider } from "./treeView/findingsProvider.js";

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel("CodeGraph");
  context.subscriptions.push(output);

  const session = new CodeGraphSession(context);
  context.subscriptions.push(session);

  const diagnostics = new FindingsDiagnostics();
  context.subscriptions.push(diagnostics);

  const statusBar = new HealthStatusBar(session);
  context.subscriptions.push(statusBar);

  const findingsProvider = new FindingsTreeProvider(session);
  context.subscriptions.push(vscode.window.registerTreeDataProvider("codegraph.findingsView", findingsProvider));
  context.subscriptions.push(vscode.commands.registerCommand("codegraph.findingsView.refresh", () => findingsProvider.refresh()));

  registerConnectCommands(context, session, output);
  registerIntelCommands(context, session, output);
  registerAgentCommands(context, session, diagnostics, output);
  registerContextCommand(context, session, output);
  registerMiscCommands(context, session, output);

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("codegraph")) session.reloadConfig();
    }),
  );

  // If this workspace was already linked in a previous session, load it immediately.
  if (session.linkedRepoId) {
    session.refreshRepo().catch((error: unknown) => {
      output.appendLine(`[warn] Could not load linked repo on startup: ${error instanceof Error ? error.message : String(error)}`);
    });
  }

  output.appendLine("CodeGraph Companion activated.");
}

export function deactivate(): void {
  // Everything is disposed via context.subscriptions.
}
