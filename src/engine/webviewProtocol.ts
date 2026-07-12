import type { AssembledContext, RemediationPlan, ScanResult } from "./types.js";

/** Protocol for messages from the Extension Host -> React Webview */
export type ExtensionToWebviewMessage =
  | { readonly type: "scan-result"; readonly result: ScanResult }
  | { readonly type: "swarm-result"; readonly plan: RemediationPlan }
  | { readonly type: "rag-result"; readonly context: AssembledContext }
  | { readonly type: "theme"; readonly kind: "light" | "dark" | "high-contrast" };

/** Protocol for messages from the React Webview -> Extension Host */
export type WebviewToExtensionMessage =
  | { readonly type: "ready" }
  | { readonly type: "open-file"; readonly file: string; readonly line?: number }
  | { readonly type: "request-rag"; readonly task: string }
  | { readonly type: "request-swarm" }
  | { readonly type: "rescan" };
