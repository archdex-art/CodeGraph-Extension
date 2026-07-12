import * as vscode from "vscode";
import type { Finding, RemediationPlan } from "../api/types.js";
import { FindingsDiagnostics } from "../diagnostics.js";
import type { CodeGraphSession } from "../session.js";
import { openFileAtLine } from "./navigation.js";
import { requireLinkedRepo, showApiError } from "./errors.js";

export function registerAgentCommands(
  context: vscode.ExtensionContext,
  session: CodeGraphSession,
  diagnostics: FindingsDiagnostics,
  output: vscode.OutputChannel,
): void {
  context.subscriptions.push(
    vscode.commands.registerCommand("codegraph.runAgentSwarm", () => runAgentSwarm(session, diagnostics, output)),
    vscode.commands.registerCommand("codegraph.generateFix", () => generateFix(session, output)),
    vscode.commands.registerCommand("codegraph.clearFindings", () => clearFindings(session, diagnostics)),
    vscode.commands.registerCommand("codegraph.revealFinding", (finding: Finding) => openFileAtLine(finding.file, finding.line)),
  );
}

function allFindings(plan: RemediationPlan): Finding[] {
  return [...plan.buckets.P0, ...plan.buckets.P1, ...plan.buckets.P2, ...plan.buckets.P3];
}

async function runAgentSwarm(session: CodeGraphSession, diagnostics: FindingsDiagnostics, output: vscode.OutputChannel): Promise<void> {
  const repoId = requireLinkedRepo(session);
  if (!repoId) return;
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) return;

  await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: "CodeGraph: running the 7-agent swarm (deterministic, no LLM)…" },
    async () => {
      try {
        const plan = await session.runAgentSwarm();
        diagnostics.update(allFindings(plan), folder.uri);
        void vscode.window.showInformationMessage(
          `CodeGraph: ${plan.totalFindings} findings — P0:${plan.buckets.P0.length} P1:${plan.buckets.P1.length} P2:${plan.buckets.P2.length} P3:${plan.buckets.P3.length}. ` +
            `Projected score ${plan.repoScore} → ${plan.projectedScore} after fixing P0+P1.`,
        );
      } catch (error) {
        showApiError("Agent swarm failed", error, output);
      }
    },
  );
}

async function generateFix(session: CodeGraphSession, output: vscode.OutputChannel): Promise<void> {
  const repoId = requireLinkedRepo(session);
  if (!repoId) return;

  const mode = await vscode.window.showQuickPick(
    [
      { label: "Generate verified diff only", detail: "Clones to a disposable sandbox, applies safe fixers, re-indexes to verify, shows the diff.", withPr: false },
      { label: "Generate diff AND open a real GitHub PR", detail: "Same as above, then pushes a branch and opens a PR using a Personal Access Token you provide.", withPr: true },
    ],
    { placeHolder: "CodeGraph: Generate Verified Fix" },
  );
  if (!mode) return;

  let githubToken: string | undefined;
  if (mode.withPr) {
    githubToken = await vscode.window.showInputBox({
      prompt: "GitHub Personal Access Token (repo scope) — used once for this push, never stored",
      password: true,
      ignoreFocusOut: true,
    });
    if (!githubToken) return;
  }

  await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: "CodeGraph: generating verified fix (sandboxed clone → apply → re-index → diff)…" },
    async () => {
      try {
        const result = await session.getClient().generateFix(repoId, githubToken);

        void vscode.window.showInformationMessage(
          `CodeGraph: ${result.applied} edits across ${result.filesChanged} files. ` +
            `Score ${result.scoreBefore} → ${result.scoreAfter}, issues ${result.issuesBefore} → ${result.issuesAfter}. ` +
            `Verified: ${result.verified ? "yes (re-indexed, no regression)" : "no"}.`,
        );

        if (result.pr?.diff) {
          const diffDoc = await vscode.workspace.openTextDocument({ content: result.pr.diff, language: "diff" });
          await vscode.window.showTextDocument(diffDoc, { preview: false });
        }
        if (result.pr) {
          const prDoc = await vscode.workspace.openTextDocument({
            content: `# ${result.pr.title}\n\nBranch: \`${result.pr.branch}\`\n\n${result.pr.body}`,
            language: "markdown",
          });
          await vscode.window.showTextDocument(prDoc, { preview: false, viewColumn: vscode.ViewColumn.Beside });
        }
      } catch (error) {
        showApiError("Generate Verified Fix failed", error, output);
      }
    },
  );
}

function clearFindings(session: CodeGraphSession, diagnostics: FindingsDiagnostics): void {
  session.clearPlan();
  diagnostics.clear();
}
