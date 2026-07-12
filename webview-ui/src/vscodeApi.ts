import type { ExtensionToWebviewMessage, WebviewToExtensionMessage } from "../../src/engine/webviewProtocol.js";

// @ts-ignore
const vscode = acquireVsCodeApi();

export function postToExtension(message: WebviewToExtensionMessage): void {
  vscode.postMessage(message);
}

export function onExtensionMessage(handler: (message: ExtensionToWebviewMessage) => void): () => void {
  const listener = (event: MessageEvent<ExtensionToWebviewMessage>): void => handler(event.data);
  window.addEventListener("message", listener);
  return () => window.removeEventListener("message", listener);
}
