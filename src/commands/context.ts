import * as vscode from "vscode";
import { buildContext } from "../engine/workspaceIndex.js";
import type { CodeGraphSession } from "../session.js";
import { requireIndexed, showApiError } from "./intel.js";

export function registerContextCommand(context: vscode.ExtensionContext, session: CodeGraphSession, output: vscode.OutputChannel): void {
  context.subscriptions.push(vscode.commands.registerCommand("codegraphLocal.generateContext", () => generateContext(session, output)));
}

async function generateContext(session: CodeGraphSession, output: vscode.OutputChannel): Promise<void> {
  if (!requireIndexed(session)) return;

  const task = await vscode.window.showInputBox({
    prompt: 'Describe the task (e.g. "render a view template") — CodeGraph will seed and expand relevant symbols from the call graph',
    ignoreFocusOut: true,
  });
  if (!task) return;

  try {
    const engine = session.index!.queryEngine;
    const result = buildContext(task, engine);

    if (result.slices.length === 0) {
      void vscode.window.showInformationMessage(`CodeGraph Local: no relevant symbols found for "${task}".`);
      return;
    }

    await vscode.env.clipboard.writeText(result.prompt);
    void vscode.window.showInformationMessage(
      `CodeGraph Local: ${result.seeds.length} seeds, ${result.slices.length} slices, ~${result.tokenEstimate} tokens${result.truncated ? " (truncated to budget)" : ""}. Copied to clipboard.`,
    );

    const doc = await vscode.workspace.openTextDocument({ content: result.prompt, language: "xml" });
    await vscode.window.showTextDocument(doc, { preview: false });
  } catch (error) {
    showApiError("Graph-RAG context generation failed", error, output);
  }
}
