import * as vscode from "vscode";
import type { CodeGraphSession } from "./session.js";

/** Health-score status bar item — click scans the workspace (if unindexed) or opens the visual Dashboard (once indexed). */
export class HealthStatusBar implements vscode.Disposable {
  private readonly item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  private readonly subscription: vscode.Disposable;

  constructor(private readonly session: CodeGraphSession) {
    this.subscription = session.onDidChange(() => this.render());
    this.render();
    this.item.show();
  }

  private render(): void {
    if (!this.session.index || !this.session.index.isIndexed) {
      this.item.text = "$(circuit-board) CodeGraph Local: unindexed";
      this.item.tooltip = "Click to scan the workspace";
      this.item.command = "codegraphLocal.scanWorkspace";
      return;
    }

    const result = this.session.index.scanResult;
    const score = result.score;
    const plan = this.session.remediationPlan;
    this.item.text = `$(circuit-board) CodeGraph: ${score}/100`;
    this.item.tooltip = `${result.issues.length} static issues${plan ? `\n${plan.totalFindings} agent findings (projected ${plan.projectedScore}/100)` : "\nRun the agent swarm for a remediation plan"}\nClick to open the Dashboard`;
    this.item.command = "codegraphLocal.showDashboard";
  }

  dispose(): void {
    this.subscription.dispose();
    this.item.dispose();
  }
}
