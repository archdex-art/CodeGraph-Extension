import * as vscode from "vscode";
import type { Finding, Priority } from "../engine/types.js";
import type { CodeGraphSession } from "../session.js";

const PRIORITY_ORDER: readonly Priority[] = ["P0", "P1", "P2", "P3"];

const PRIORITY_ICON: Record<Priority, string> = {
  P0: "error",
  P1: "warning",
  P2: "info",
  P3: "circle-outline",
};

const AGENT_ICON: Record<Finding["agent"], string> = {
  security: "shield",
  performance: "dashboard",
  refactor: "wand",
  deadcode: "trash",
  dependency: "package",
  architecture: "type-hierarchy",
  test: "beaker",
};

type FindingsNode =
  | { readonly kind: "priority"; readonly priority: Priority; readonly findings: readonly Finding[] }
  | { readonly kind: "finding"; readonly finding: Finding };

/** Populates the "CodeGraph Local: Findings" activity-bar view from the last-run agent swarm plan. */
export class FindingsTreeProvider implements vscode.TreeDataProvider<FindingsNode> {
  private readonly emitter = new vscode.EventEmitter<FindingsNode | undefined>();
  readonly onDidChangeTreeData = this.emitter.event;

  constructor(session: CodeGraphSession) {
    this.session = session;
    session.onDidChange(() => this.emitter.fire(undefined));
  }

  private readonly session: CodeGraphSession;

  refresh(): void {
    this.emitter.fire(undefined);
  }

  getTreeItem(node: FindingsNode): vscode.TreeItem {
    if (node.kind === "priority") {
      const item = new vscode.TreeItem(`${node.priority} — ${node.findings.length} finding${node.findings.length === 1 ? "" : "s"}`, vscode.TreeItemCollapsibleState.Collapsed);
      item.iconPath = new vscode.ThemeIcon(PRIORITY_ICON[node.priority]);
      item.contextValue = "codegraphLocal.priorityGroup";
      return item;
    }

    const finding = node.finding;
    const item = new vscode.TreeItem(finding.title, vscode.TreeItemCollapsibleState.None);
    item.description = `${finding.file}:${finding.line}`;
    item.iconPath = new vscode.ThemeIcon(AGENT_ICON[finding.agent] ?? "circle-outline");
    item.contextValue = "codegraphLocal.finding";
    item.tooltip = new vscode.MarkdownString(
      `**${finding.agent}** · severity ${finding.severity}/5 · confidence ${Math.round(finding.confidence * 100)}% · effort ${finding.effort}\n\n` +
        `${finding.detail}\n\n**Suggested fix:** ${finding.suggestedFix}` +
        (finding.corroboratedBy && finding.corroboratedBy.length > 0
          ? `\n\n_Corroborated by: ${finding.corroboratedBy.join(", ")}_`
          : ""),
    );
    item.command = { command: "codegraphLocal.revealFinding", title: "Open in Editor", arguments: [finding] };
    return item;
  }

  getChildren(node?: FindingsNode): FindingsNode[] {
    const plan = this.session.remediationPlan;
    if (!plan) return [];

    if (!node) {
      return PRIORITY_ORDER.map((priority) => ({
        kind: "priority" as const,
        priority,
        findings: (plan.buckets[priority] as Finding[]) ?? [],
      })).filter((group) => group.findings.length > 0);
    }

    if (node.kind === "priority") {
      return node.findings.map((finding) => ({ kind: "finding" as const, finding }));
    }

    return [];
  }
}
