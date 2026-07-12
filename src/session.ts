import * as vscode from "vscode";
import { CodeGraphClient } from "./api/client.js";
import type { RemediationPlan, RepoDetail } from "./api/types.js";
import { readConfig } from "./config.js";
import { RepoLink } from "./repoLink.js";

/**
 * Central mutable state for the extension: the API client (rebuilt on
 * config change), which repo the active workspace folder is linked to,
 * and the last-fetched `RepoDetail`/`RemediationPlan`. Everything that
 * needs to react to state changes (status bar, tree view, diagnostics)
 * subscribes to `onDidChange` rather than each command file reaching into
 * globals — this is the same "one owning session object, everything else
 * subscribes" shape as a typical language-server client extension.
 */
export class CodeGraphSession implements vscode.Disposable {
  private client: CodeGraphClient;
  private repoId: string | undefined;
  private repoDetail: RepoDetail | undefined;
  private plan: RemediationPlan | undefined;
  private readonly changeEmitter = new vscode.EventEmitter<void>();
  readonly onDidChange = this.changeEmitter.event;
  readonly repoLink: RepoLink;

  constructor(context: vscode.ExtensionContext) {
    this.repoLink = new RepoLink(context);
    this.client = CodeGraphSession.buildClient();

    const folder = vscode.workspace.workspaceFolders?.[0];
    if (folder) this.repoId = this.repoLink.get(folder);
  }

  private static buildClient(): CodeGraphClient {
    const config = readConfig();
    return new CodeGraphClient({
      baseUrl: config.serverUrl,
      basicAuthUser: config.basicAuthUser || undefined,
      basicAuthPassword: config.basicAuthPassword || undefined,
      timeoutMs: config.requestTimeoutMs,
    });
  }

  /** Call when `codegraph.*` settings change — picks up a new server URL/credentials. */
  reloadConfig(): void {
    this.client = CodeGraphSession.buildClient();
    this.changeEmitter.fire();
  }

  getClient(): CodeGraphClient {
    return this.client;
  }

  get linkedRepoId(): string | undefined {
    return this.repoId;
  }

  get repo(): RepoDetail | undefined {
    return this.repoDetail;
  }

  get remediationPlan(): RemediationPlan | undefined {
    return this.plan;
  }

  async link(folder: vscode.WorkspaceFolder, repoId: string): Promise<void> {
    this.repoId = repoId;
    this.plan = undefined;
    await this.repoLink.set(folder, repoId);
    await this.refreshRepo();
  }

  async unlink(folder: vscode.WorkspaceFolder): Promise<void> {
    this.repoId = undefined;
    this.repoDetail = undefined;
    this.plan = undefined;
    await this.repoLink.set(folder, undefined);
    this.changeEmitter.fire();
  }

  async refreshRepo(): Promise<RepoDetail | undefined> {
    if (!this.repoId) return undefined;
    this.repoDetail = await this.client.getRepo(this.repoId);
    this.changeEmitter.fire();
    return this.repoDetail;
  }

  async runAgentSwarm(): Promise<RemediationPlan> {
    if (!this.repoId) throw new Error("No repo linked to this workspace. Run 'CodeGraph: Connect Workspace to a Repo' first.");
    this.plan = await this.client.runAgentSwarm(this.repoId);
    this.changeEmitter.fire();
    return this.plan;
  }

  clearPlan(): void {
    this.plan = undefined;
    this.changeEmitter.fire();
  }

  dispose(): void {
    this.changeEmitter.dispose();
  }
}
