import * as vscode from "vscode";
import type { ExtensionToWebviewMessage, WebviewToExtensionMessage } from "../engine/webviewProtocol.js";
import { buildContext } from "../engine/workspaceIndex.js";
import type { CodeGraphSession } from "../session.js";

/**
 * Docks the Dashboard webview in the Activity Bar sidebar (alongside the
 * Findings tree view), via VS Code's `WebviewViewProvider` API — the same
 * mechanism the built-in Explorer/Search/Extensions views use — rather
 * than opening it as a separate editor tab. VS Code owns the view's
 * lifecycle (created when the container is first revealed, kept alive
 * while visible); there is no `dispose()`/`reveal()` panel management to
 * do ourselves.
 */
export class DashboardViewProvider implements vscode.WebviewViewProvider {
  static readonly viewId = "codegraphLocal.dashboardView";

  private view: vscode.WebviewView | undefined;
  private readonly disposables: vscode.Disposable[] = [];

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly session: CodeGraphSession,
  ) {
    // Push state whenever the session changes, for as long as this provider lives.
    this.disposables.push(session.onDidChange(() => this.pushState()));
  }

  resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, "media")],
    };
    webviewView.webview.html = this.buildHtml(webviewView.webview);

    webviewView.webview.onDidReceiveMessage((m: WebviewToExtensionMessage) => void this.handleMessage(m));
    vscode.window.onDidChangeActiveColorTheme((t) => this.post({ type: "theme", kind: this.themeKind(t.kind) }));

    // A freshly (re)created webview needs its current state pushed immediately —
    // "ready" also triggers this, but resolveWebviewView can fire again after the
    // view was previously collapsed/disposed, before the webview's own JS reloads.
    this.pushState();
  }

  reveal(): void {
    // Focuses the view, auto-expanding its container if collapsed. VS Code
    // generates a `<viewId>.focus` command for every registered view.
    void vscode.commands.executeCommand(`${DashboardViewProvider.viewId}.focus`);
  }

  private buildHtml(webview: vscode.Webview): string {
    const mediaUri = vscode.Uri.joinPath(this.context.extensionUri, "media");
    const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(mediaUri, "webview.js"));
    const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(mediaUri, "webview.css"));

    const csp = [
      "default-src 'none'",
      `img-src ${webview.cspSource} data:`,
      `style-src ${webview.cspSource} 'unsafe-inline'`,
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
    void this.view?.webview.postMessage(msg);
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
          const editor = await vscode.window.showTextDocument(doc, { preview: false, viewColumn: vscode.ViewColumn.One });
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
          void vscode.window.showErrorMessage(e instanceof Error ? e.message : String(e));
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
            void vscode.window.showErrorMessage(e instanceof Error ? e.message : String(e));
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

  dispose(): void {
    this.disposables.forEach((d) => d.dispose());
  }
}
