import * as vscode from "vscode";
import { readConfig } from "../config.js";
import type { CodeGraphSession } from "../session.js";
import { requireLinkedRepo, showApiError } from "./errors.js";

export function registerMiscCommands(context: vscode.ExtensionContext, session: CodeGraphSession, output: vscode.OutputChannel): void {
  context.subscriptions.push(
    vscode.commands.registerCommand("codegraph.refresh", () => refresh(session, output)),
    vscode.commands.registerCommand("codegraph.openInBrowser", () => openInBrowser(session)),
  );
}

async function refresh(session: CodeGraphSession, output: vscode.OutputChannel): Promise<void> {
  if (!requireLinkedRepo(session)) return;
  try {
    const repo = await session.refreshRepo();
    if (repo) void vscode.window.showInformationMessage(`CodeGraph: "${repo.name}" score is ${repo.score ?? "—"}/100.`);
  } catch (error) {
    showApiError("Refresh failed", error, output);
  }
}

function openInBrowser(session: CodeGraphSession): void {
  const repoId = requireLinkedRepo(session);
  if (!repoId) return;
  const { serverUrl } = readConfig();
  void vscode.env.openExternal(vscode.Uri.parse(`${serverUrl}/repos/${repoId}`));
}
