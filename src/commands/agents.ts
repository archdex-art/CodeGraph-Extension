import * as vscode from "vscode";
import type { Finding, RemediationPlan } from "../engine/types.js";
import { executeFixes, WorkspaceIndex } from "../engine/workspaceIndex.js";
import { FindingsDiagnostics } from "../diagnostics.js";
import type { CodeGraphSession } from "../session.js";
import { openFileAtLine } from "./navigation.js";
import { requireIndexed, showApiError } from "./intel.js";

export function registerAgentCommands(
  context: vscode.ExtensionContext,
  session: CodeGraphSession,
  diagnostics: FindingsDiagnostics,
  output: vscode.OutputChannel,
): void {
  context.subscriptions.push(
    vscode.commands.registerCommand("codegraphLocal.runAgentSwarm", () => runAgentSwarm(session, diagnostics, output)),
    vscode.commands.registerCommand("codegraphLocal.generateFix", () => generateFix(session, output)),
    vscode.commands.registerCommand("codegraphLocal.clearFindings", () => clearFindings(session, diagnostics)),
    vscode.commands.registerCommand("codegraphLocal.revealFinding", (finding: Finding) => openFileAtLine(finding.file, finding.line)),
  );
}

function allFindings(plan: RemediationPlan): Finding[] {
  return [...plan.buckets.P0, ...plan.buckets.P1, ...plan.buckets.P2, ...plan.buckets.P3];
}

async function runAgentSwarm(session: CodeGraphSession, diagnostics: FindingsDiagnostics, output: vscode.OutputChannel): Promise<void> {
  if (!requireIndexed(session)) return;
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) return;

  await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: "CodeGraph Local: Running agent swarm…" },
    async () => {
      try {
        const plan = session.runAgentSwarm();
        diagnostics.update(allFindings(plan), folder.uri);
        void vscode.window.showInformationMessage(
          `CodeGraph Local: ${plan.totalFindings} findings (P0:${plan.buckets.P0.length} P1:${plan.buckets.P1.length} P2:${plan.buckets.P2.length} P3:${plan.buckets.P3.length}). Projected score ${plan.repoScore} → ${plan.projectedScore}.`,
        );
      } catch (error) {
        showApiError("Agent swarm failed", error, output);
      }
    },
  );
}

async function generateFix(session: CodeGraphSession, output: vscode.OutputChannel): Promise<void> {
  if (!requireIndexed(session)) return;
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) return;

  await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: "CodeGraph Local: Generating verified fix (sandboxed clone → apply → verify)…" },
    async () => {
      try {
        // Run the sandboxed execution using the same configuration as the main scan
        const result = await executeFixes(folder.uri.fsPath, async (root) => {
          const config = vscode.workspace.getConfiguration("codegraphLocal");
          const index = new WorkspaceIndex(root, {
            excludeGlobs: config.get<string[]>("exclude") ?? [],
            maxFiles: config.get<number>("maxFiles") ?? 4000,
            godFileLoc: config.get<number>("godFileLoc") ?? 500,
          });
          return index.scan();
        });

        void vscode.window.showInformationMessage(
          `CodeGraph Local: ${result.applied} edits across ${result.filesChanged} files. ` +
            `Score ${result.scoreBefore} → ${result.scoreAfter}. Verified: ${result.verified ? "yes" : "no"}.`,
        );

        if (result.diff) {
          const diffDoc = await vscode.workspace.openTextDocument({ content: result.diff, language: "diff" });
          await vscode.window.showTextDocument(diffDoc, { preview: false });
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
