import { useState } from "react";
import type { AssembledContext } from "../../src/engine/types.js";
import { postToExtension } from "./vscodeApi.js";

export function RagTab({ context }: { context: AssembledContext | undefined }) {
  const [task, setTask] = useState("");
  const [loading, setLoading] = useState(false);

  const handleGenerate = (): void => {
    if (!task.trim()) return;
    setLoading(true);
    postToExtension({ type: "request-rag", task });
    // Loading state cleared when message arrives via App.tsx state update -> prop change
    setTimeout(() => setLoading(false), 500);
  };

  return (
    <div>
      <h2 style={{ marginTop: 0 }}>Graph-RAG Context Generator</h2>
      <p style={{ color: "var(--fg-muted)" }}>
        Describe a task. The engine will seed on relevant symbols, expand along the call graph
        (dependencies, usages, siblings), and assemble a token-budgeted, structured prompt.
      </p>
      <div className="rag-input-row">
        <input
          style={{ flex: 1 }}
          type="text"
          placeholder='e.g. "render a view template" or "add authentication middleware"'
          value={task}
          onChange={(e) => setTask(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleGenerate()}
        />
        <button onClick={handleGenerate} disabled={loading}>
          {loading ? "Generating..." : "Generate"}
        </button>
      </div>

      {context && (
        <>
          <div className="stats-row" style={{ marginTop: 0, marginBottom: 16 }}>
            <div className="stat-box">
              <div className="stat-value">{context.seeds.length}</div>
              <div className="stat-label">Seeds</div>
            </div>
            <div className="stat-box">
              <div className="stat-value">{context.slices.length}</div>
              <div className="stat-label">Slices</div>
            </div>
            <div className="stat-box">
              <div className="stat-value">~{context.tokenEstimate}</div>
              <div className="stat-label">Tokens</div>
            </div>
          </div>
          <textarea className="prompt-output" readOnly value={context.prompt} />
          <button
            style={{ marginTop: 8 }}
            onClick={() => navigator.clipboard.writeText(context.prompt)}
          >
            Copy to Clipboard
          </button>
        </>
      )}
    </div>
  );
}
