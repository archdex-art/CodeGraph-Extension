import * as vscode from "vscode";
import type { CodeGraphSession } from "./session.js";

/** Health-score status bar item — click connects (if unlinked) or opens the full report in-browser (if linked). */
export class HealthStatusBar implements vscode.Disposable {
  private readonly item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  private readonly subscription: vscode.Disposable;

  constructor(private readonly session: CodeGraphSession) {
    this.subscription = session.onDidChange(() => this.render());
    this.render();
    this.item.show();
  }

  private render(): void {
    if (!this.session.linkedRepoId) {
      this.item.text = "$(circuit-board) CodeGraph: not linked";
      this.item.tooltip = "Click to connect this workspace to a CodeGraph repo";
      this.item.command = "codegraph.connect";
      return;
    }

    const repo = this.session.repo;
    if (!repo) {
      this.item.text = "$(sync~spin) CodeGraph: loading…";
      this.item.command = "codegraph.openInBrowser";
      return;
    }

    const score = repo.score ?? "—";
    const plan = this.session.remediationPlan;
    this.item.text = `$(circuit-board) CodeGraph: ${score}/100`;
    this.item.tooltip = `${repo.name}\n${repo.issues.length} static issues${plan ? `\n${plan.totalFindings} agent findings (projected ${plan.projectedScore}/100)` : "\nRun the agent swarm for a remediation plan"}`;
    this.item.command = "codegraph.openInBrowser";
  }

  dispose(): void {
    this.subscription.dispose();
    this.item.dispose();
  }
}
