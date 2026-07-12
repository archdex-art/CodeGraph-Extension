import * as vscode from "vscode";
import type { RemediationPlan } from "./engine/types.js";
import { WorkspaceIndex } from "./engine/workspaceIndex.js";
import { runSwarm } from "./engine/workspaceIndex.js";

/**
 * Central mutable state for the extension: owns the `WorkspaceIndex`
 * (the local analysis engine) and the last-run `RemediationPlan`.
 * Everything that needs to react to state changes (status bar, tree view,
 * diagnostics) subscribes to `onDidChange`.
 */
export class CodeGraphSession implements vscode.Disposable {
  private _index: WorkspaceIndex | undefined;
  private _plan: RemediationPlan | undefined;
  private readonly changeEmitter = new vscode.EventEmitter<void>();
  readonly onDidChange = this.changeEmitter.event;

  constructor(private readonly context: vscode.ExtensionContext) {}

  get index(): WorkspaceIndex | undefined {
    return this._index;
  }

  get remediationPlan(): RemediationPlan | undefined {
    return this._plan;
  }

  /** Performs a full synchronous scan of the workspace, rebuilding the index. */
  async scanWorkspace(folder: vscode.WorkspaceFolder): Promise<void> {
    const config = vscode.workspace.getConfiguration("codegraphLocal");
    this._index = new WorkspaceIndex(folder.uri.fsPath, {
      excludeGlobs: config.get<string[]>("exclude") ?? [],
      maxFiles: config.get<number>("maxFiles") ?? 4000,
      godFileLoc: config.get<number>("godFileLoc") ?? 500,
    });

    // The scan is synchronous (Node fs calls), but we wrap it in a microtask
    // so the UI can paint the "Scanning..." progress bar first.
    await new Promise((resolve) => setTimeout(resolve, 10));
    this._index.scan();
    
    // Clear old plan when graph changes
    this._plan = undefined;
    this.changeEmitter.fire();
  }

  runAgentSwarm(): RemediationPlan {
    if (!this._index || !this._index.isIndexed) {
      throw new Error("Workspace not scanned. Run 'CodeGraph Local: Scan Workspace' first.");
    }

    const config = vscode.workspace.getConfiguration("codegraphLocal");
    this._plan = runSwarm(
      {
        engine: this._index.queryEngine,
        issues: this._index.scanResult.issues,
        hubFanIn: config.get<number>("hubFanIn") ?? 10,
      },
      this._index.scanResult.score,
    );

    this.changeEmitter.fire();
    return this._plan;
  }

  clearPlan(): void {
    this._plan = undefined;
    this.changeEmitter.fire();
  }

  dispose(): void {
    this.changeEmitter.dispose();
  }
}
