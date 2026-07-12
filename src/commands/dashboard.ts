import * as vscode from "vscode";
import type { ExtensionToWebviewMessage, WebviewToExtensionMessage } from "../engine/webviewProtocol.js";
import { buildContext } from "../engine/workspaceIndex.js";
import type { CodeGraphSession } from "../session.js";

export class DashboardPanel {
  private static current: DashboardPanel | undefined;

  private readonly panel: vscode.WebviewPanel;
  private readonly disposables: vscode.Disposable[] = [];

  static createOrShow(context: vscode.ExtensionContext, session: CodeGraphSession): DashboardPanel {
    if (DashboardPanel.current) {
      DashboardPanel.current.panel.reveal();
      return DashboardPanel.current;
    }
    const panel = vscode.window.createWebviewPanel(
      "codegraph.dashboard",
      "CodeGraph Dashboard",
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, "media")],
        retainContextWhenHidden: true,
      },
    );
    DashboardPanel.current = new DashboardPanel(panel, context, session);
    return DashboardPanel.current;
  }

  private constructor(
    panel: vscode.WebviewPanel,
    private readonly context: vscode.ExtensionContext,
    private readonly session: CodeGraphSession,
  ) {
    this.panel = panel;
    this.panel.webview.html = this.buildHtml();

    this.panel.webview.onDidReceiveMessage((m: WebviewToExtensionMessage) => void this.handleMessage(m), null, this.disposables);
    this.panel.onDidDispose(() => this.dispose(), null, this.disposables);

    vscode.window.onDidChangeActiveColorTheme((t) => this.post({ type: "theme", kind: this.themeKind(t.kind) }), null, this.disposables);

    // When the scan completes or swarm runs, push state
    session.onDidChange(() => this.pushState(), null, this.disposables);
  }

  private buildHtml(): string {
    const webview = this.panel.webview;
    const mediaUri = vscode.Uri.joinPath(this.context.extensionUri, "media");
    const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(mediaUri, "webview.js"));
    const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(mediaUri, "webview.css"));
    
    // A secure CSP matching VS Code best practices
    const csp = [
      "default-src 'none'",
      `img-src ${webview.cspSource} data:`,
      `style-src ${webview.cspSource} 'unsafe-inline'`, // React needs inline styles sometimes, though we prefer linked
      `script-src ${webview.cspSource}`,
    ].join("; ");

    return [
      `<!DOCTYPE html>`,
      `<html lang="en">`,
      `<head>`,
      `  <meta charset="UTF-8">`,
      `  <meta http-equiv="Content-Security-Policy" content="${csp}">`,
      `  <meta name="viewport" content="width=device-width, initial-scale=1.0">`,
      `  <link rel="stylesheet" href="${styleUri.toString()}">`,
      `  <title>CodeGraph Dashboard</title>`,
      `</head>`,
      `<body>`,
      `  <div id="root"></div>`,
      `  <script src="${scriptUri.toString()}"></script>`,
      `</body>`,
      `</html>`,
    ].join("\n");
  }

  private post(msg: ExtensionToWebviewMessage): void {
    void this.panel.webview.postMessage(msg);
  }

  private pushState(): void {
    if (this.session.index?.isIndexed) {
      this.post({ type: "scan-result", result: this.session.index.scanResult });
    }
    if (this.session.remediationPlan) {
      this.post({ type: "swarm-result", plan: this.session.remediationPlan });
    }
  }

  private async handleMessage(message: WebviewToExtensionMessage): Promise<void> {
    switch (message.type) {
      case "ready":
        this.post({ type: "theme", kind: this.themeKind(vscode.window.activeColorTheme.kind) });
        this.pushState();
        break;
      case "open-file":
        if (vscode.workspace.workspaceFolders?.[0]) {
          const uri = vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, message.file);
          const doc = await vscode.workspace.openTextDocument(uri);
          const editor = await vscode.window.showTextDocument(doc, { preview: false });
          if (message.line) {
            const pos = new vscode.Position(Math.max(0, message.line - 1), 0);
            editor.selection = new vscode.Selection(pos, pos);
            editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
          }
        }
        break;
      case "request-swarm":
        try {
          this.session.runAgentSwarm(); // Mutates session and fires onDidChange, so pushState() happens automatically
        } catch (e) {
          vscode.window.showErrorMessage(String(e));
        }
        break;
      case "rescan":
        void vscode.commands.executeCommand("codegraphLocal.scanWorkspace");
        break;
      case "request-rag":
        if (this.session.index?.isIndexed) {
          try {
            const ctx = buildContext(message.task, this.session.index.queryEngine);
            this.post({ type: "rag-result", context: ctx });
          } catch (e) {
            vscode.window.showErrorMessage(String(e));
          }
        }
        break;
      default:
        break;
    }
  }

  private themeKind(kind: vscode.ColorThemeKind): "light" | "dark" | "high-contrast" {
    return kind === vscode.ColorThemeKind.Light || kind === vscode.ColorThemeKind.HighContrastLight ? "light" : "dark";
  }

  private dispose(): void {
    DashboardPanel.current = undefined;
    this.disposables.forEach((d) => d.dispose());
    this.panel.dispose();
  }
}
