import * as vscode from "vscode";

export interface CodeGraphConfig {
  readonly serverUrl: string;
  readonly basicAuthUser: string;
  readonly basicAuthPassword: string;
  readonly requestTimeoutMs: number;
}

export function readConfig(): CodeGraphConfig {
  const config = vscode.workspace.getConfiguration("codegraph");
  const serverUrl = (config.get<string>("serverUrl") ?? "http://localhost:4000").replace(/\/+$/, "");
  return {
    serverUrl,
    basicAuthUser: config.get<string>("basicAuthUser") ?? "",
    basicAuthPassword: config.get<string>("basicAuthPassword") ?? "",
    requestTimeoutMs: config.get<number>("requestTimeoutMs") ?? 15000,
  };
}
