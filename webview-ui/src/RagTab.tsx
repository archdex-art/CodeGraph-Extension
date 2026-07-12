import { useEffect, useState } from "react";
import { Check, Copy, Loader2, Sparkles } from "lucide-react";
import type { AssembledContext } from "../../src/engine/types.js";
import { postToExtension } from "./vscodeApi.js";

export function RagTab({ context }: { context: AssembledContext | undefined }) {
  const [task, setTask] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setLoading(false);
  }, [context]);

  function run(): void {
    if (!task.trim()) return;
    setLoading(true);
    postToExtension({ type: "request-rag", task });
  }

  return (
    <div className="rounded-xl border border-purple-500-20 bg-purple-gradient-soft p-4">
      <h3 className="text-sm font-semibold text-white flex items-center gap-2 mb-1">
        <Sparkles className="w-4 h-4 text-purple-300" /> Graph-RAG AI Context
      </h3>
      <p className="text-xs text-gray-500 mb-3">Describe a task; CodeGraph Local assembles a token-budgeted, structurally-relevant prompt from the symbol graph.</p>
      <div className="flex gap-2" style={{ flexDirection: "row" }}>
        <input
          value={task}
          onChange={(e) => setTask(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && run()}
          placeholder="e.g. optimize authentication and session handling"
          className="input-field"
          style={{ flex: 1 }}
        />
        <button onClick={run} disabled={loading || !task.trim()} className="cta-btn" style={{ borderRadius: 8, padding: "10px 20px" }}>
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />} Build
        </button>
      </div>
      {context && (
        <div className="mt-3">
          <div className="flex justify-between text-xs text-gray-500 mb-1">
            <span>
              {context.slices.length} symbols · ~{context.tokenEstimate} tokens{context.truncated ? " · budget-capped" : ""}
            </span>
            <button
              onClick={() => {
                void navigator.clipboard.writeText(context.prompt);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="flex items-center gap-1 text-gray-500"
              style={{ background: "transparent", border: "none" }}
            >
              {copied ? (
                <>
                  <Check className="w-3 h-3 text-emerald-400" /> copied
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" /> copy prompt
                </>
              )}
            </button>
          </div>
          <pre
            className="text-[11px] leading-relaxed text-gray-300 font-mono"
            style={{ background: "rgba(0,0,0,0.4)", borderRadius: 8, padding: 12, maxHeight: 340, overflow: "auto", whiteSpace: "pre-wrap" }}
          >
            {context.prompt}
          </pre>
        </div>
      )}
    </div>
  );
}
