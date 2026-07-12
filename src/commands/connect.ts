import * as vscode from "vscode";
import type { RepoSummary } from "../api/types.js";
import { detectOriginRemote } from "../gitRemote.js";
import { pollJobUntilDone } from "../indexing.js";
import { findMatchingRepo } from "../repoMatching.js";
import type { CodeGraphSession } from "../session.js";
import { showApiError } from "./errors.js";

export function registerConnectCommands(
  context: vscode.ExtensionContext,
  session: CodeGraphSession,
  output: vscode.OutputChannel,
): void {
  context.subscriptions.push(
    vscode.commands.registerCommand("codegraph.connect", () => connectWorkspace(session, output)),
    vscode.commands.registerCommand("codegraph.indexWorkspace", () => indexCurrentWorkspace(session, output)),
  );
}

async function pickWorkspaceFolder(): Promise<vscode.WorkspaceFolder | undefined> {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) {
    void vscode.window.showErrorMessage("CodeGraph: open a folder or workspace first.");
    return undefined;
  }
  if (folders.length === 1) return folders[0];
  return vscode.window.showWorkspaceFolderPick();
}

interface ConnectAction {
  readonly label: string;
  readonly description?: string;
  readonly detail?: string;
  readonly run: () => Promise<void>;
}

async function connectWorkspace(session: CodeGraphSession, output: vscode.OutputChannel): Promise<void> {
  const folder = await pickWorkspaceFolder();
  if (!folder) return;

  let repos: RepoSummary[];
  try {
    repos = await session.getClient().listRepos();
  } catch (error) {
    showApiError("Could not reach CodeGraph server", error, output);
    return;
  }

  const remote = await detectOriginRemote(folder.uri.fsPath);
  const autoMatch = remote ? findMatchingRepo(repos, remote) : undefined;

  const actions: ConnectAction[] = [];

  if (autoMatch) {
    actions.push({
      label: `$(check) Link to detected repo: ${autoMatch.name}`,
      description: `score ${autoMatch.score ?? "—"}/100 · matched by git remote`,
      detail: autoMatch.url,
      run: () => linkAndReport(session, folder, autoMatch.id),
    });
  }

  for (const repo of repos) {
    if (autoMatch?.id === repo.id) continue;
    actions.push({
      label: repo.name,
      description: `${repo.sourceType} · score ${repo.score ?? "—"}/100 · ${repo.status}`,
      detail: repo.url,
      run: () => linkAndReport(session, folder, repo.id),
    });
  }

  actions.push({
    label: "$(cloud-download) Index a new repo by git URL…",
    run: () => indexByGitUrl(session, folder, output, remote),
  });

  let localAccessAllowed = false;
  try {
    localAccessAllowed = (await session.getClient().health()).localAccessAllowed;
  } catch {
    // Best-effort — if health is unreachable the repo listing above would already have failed loudly.
  }
  if (localAccessAllowed) {
    actions.push({
      label: "$(folder) Index this workspace folder directly (local)",
      detail: folder.uri.fsPath,
      run: () => indexLocalFolder(session, folder, output),
    });
  }

  const picked = await vscode.window.showQuickPick(
    actions.map((action) => ({ label: action.label, description: action.description, detail: action.detail, action })),
    { placeHolder: "Connect this workspace to a CodeGraph repo", matchOnDetail: true },
  );
  if (!picked) return;
  await picked.action.run();
}

async function indexCurrentWorkspace(session: CodeGraphSession, output: vscode.OutputChannel): Promise<void> {
  const folder = await pickWorkspaceFolder();
  if (!folder) return;
  const remote = await detectOriginRemote(folder.uri.fsPath);
  await indexByGitUrl(session, folder, output, remote);
}

async function linkAndReport(session: CodeGraphSession, folder: vscode.WorkspaceFolder, repoId: string): Promise<void> {
  await session.link(folder, repoId);
  const repo = session.repo;
  void vscode.window.showInformationMessage(
    repo ? `CodeGraph: linked to "${repo.name}" (score ${repo.score ?? "—"}/100).` : "CodeGraph: linked.",
  );
}

async function indexByGitUrl(
  session: CodeGraphSession,
  folder: vscode.WorkspaceFolder,
  output: vscode.OutputChannel,
  detectedRemote: string | undefined,
): Promise<void> {
  const repoUrl = await vscode.window.showInputBox({
    prompt: "Public git URL to index",
    value: detectedRemote ?? "",
    validateInput: (value) => (/^https?:\/\/[\w.-]+\/.+/.test(value.trim()) ? undefined : "Must be a public https:// git URL"),
  });
  if (!repoUrl) return;

  await runIndexJob(session, folder, { repoUrl: repoUrl.trim() }, output);
}

async function indexLocalFolder(session: CodeGraphSession, folder: vscode.WorkspaceFolder, output: vscode.OutputChannel): Promise<void> {
  await runIndexJob(session, folder, { localPath: folder.uri.fsPath }, output);
}

async function runIndexJob(
  session: CodeGraphSession,
  folder: vscode.WorkspaceFolder,
  source: { repoUrl: string } | { localPath: string },
  output: vscode.OutputChannel,
): Promise<void> {
  await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: "CodeGraph: indexing…", cancellable: false },
    async (progress) => {
      try {
        const { jobId, repoId } = await session.getClient().startIndex(source);
        let lastProgress = 0;
        const job = await pollJobUntilDone(session.getClient(), jobId, (update) => {
          const delta = update.progress - lastProgress;
          lastProgress = update.progress;
          progress.report({ increment: Math.max(0, delta), message: `${update.status} — ${update.message}` });
        });

        if (job.status === "error") {
          void vscode.window.showErrorMessage(`CodeGraph indexing failed: ${job.error ?? "unknown error"}`);
          output.appendLine(`Indexing failed for ${repoId}: ${job.error ?? "unknown error"}`);
          return;
        }

        await linkAndReport(session, folder, repoId);
      } catch (error) {
        showApiError("Indexing failed", error, output);
      }
    },
  );
}
