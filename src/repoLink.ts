import * as vscode from "vscode";

/** Persists which CodeGraph `repoId` a VS Code workspace folder is linked to, across sessions. */
export class RepoLink {
  constructor(private readonly context: vscode.ExtensionContext) {}

  private key(folder: vscode.WorkspaceFolder): string {
    return `codegraph.linkedRepoId:${folder.uri.toString()}`;
  }

  get(folder: vscode.WorkspaceFolder): string | undefined {
    return this.context.workspaceState.get<string>(this.key(folder));
  }

  async set(folder: vscode.WorkspaceFolder, repoId: string | undefined): Promise<void> {
    await this.context.workspaceState.update(this.key(folder), repoId);
  }
}
