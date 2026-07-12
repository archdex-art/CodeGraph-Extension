import * as vscode from "vscode";
import type { CodeGraphSession } from "../session.js";
import { requireLinkedRepo, showApiError } from "./errors.js";

export function registerContextCommand(context: vscode.ExtensionContext, session: CodeGraphSession, output: vscode.OutputChannel): void {
  context.subscriptions.push(vscode.commands.registerCommand("codegraph.generateContext", () => generateContext(session, output)));
}

/** Graph-RAG: seed on a task description, expand via the call graph, token-budget, assemble a structured prompt. */
async function generateContext(session: CodeGraphSession, output: vscode.OutputChannel): Promise<void> {
  const repoId = requireLinkedRepo(session);
  if (!repoId) return;

  const task = await vscode.window.showInputBox({
    prompt: "Describe the task (e.g. \"render a view template\") — CodeGraph will seed and expand relevant symbols from the call graph",
    ignoreFocusOut: true,
  });
  if (!task) return;

  try {
    const result = await session.getClient().intelContext(repoId, task);
    if (result.slices.length === 0) {
      void vscode.window.showInformationMessage(`CodeGraph: no relevant symbols found for "${task}".`);
      return;
    }

    await vscode.env.clipboard.writeText(result.prompt);
    void vscode.window.showInformationMessage(
      `CodeGraph: ${result.seeds.length} seeds, ${result.slices.length} slices, ~${result.tokenEstimate} tokens${result.truncated ? " (truncated to budget)" : ""}. Copied to clipboard.`,
    );

    const doc = await vscode.workspace.openTextDocument({ content: result.prompt, language: "plaintext" });
    await vscode.window.showTextDocument(doc, { preview: false });
  } catch (error) {
    showApiError("Graph-RAG context generation failed", error, output);
  }
}
