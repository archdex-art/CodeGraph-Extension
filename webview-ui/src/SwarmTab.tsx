import type { Finding, Priority, RemediationPlan } from "../../src/engine/types.js";
import { postToExtension } from "./vscodeApi.js";

const PRIORITY_COLORS: Record<Priority, string> = { P0: "#f85149", P1: "#d29922", P2: "#58a6ff", P3: "#8b949e" };

function FindingCard({ finding }: { finding: Finding }) {
  return (
    <div
      className="finding-card"
      style={{ borderLeftColor: PRIORITY_COLORS[finding.priority ?? "P3"] }}
      onClick={() => postToExtension({ type: "open-file", file: finding.file, line: finding.line })}
    >
      <div className="finding-title">{finding.title}</div>
      <div className="finding-meta">
        <span className="finding-agent-tag" style={{ color: PRIORITY_COLORS[finding.priority ?? "P3"] }}>
          {finding.agent}
        </span>
        <span>{finding.file}:{finding.line}</span>
        <span>Score: {finding.score}</span>
      </div>
    </div>
  );
}

export function SwarmTab({ plan }: { plan: RemediationPlan | undefined }) {
  if (!plan) {
    return (
      <div className="empty-state">
        <p>No swarm results yet.</p>
        <button onClick={() => postToExtension({ type: "request-swarm" })}>Run Agent Swarm</button>
      </div>
    );
  }

  return (
    <div>
      <div className="swarm-header">
        <div>
          <h2 style={{ margin: 0 }}>Remediation Plan</h2>
          <p style={{ color: "var(--fg-muted)", margin: "4px 0 0" }}>
            {plan.totalFindings} findings · Score {plan.repoScore} → {plan.projectedScore} (projected)
          </p>
        </div>
        <button onClick={() => postToExtension({ type: "request-swarm" })}>Re-run Swarm</button>
      </div>

      <div className="priority-columns">
        {(["P0", "P1", "P2", "P3"] as Priority[]).map((p) => (
          <div key={p}>
            <div className={`priority-column-header ${p.toLowerCase()}`}>
              {p} ({plan.buckets[p].length})
            </div>
            {plan.buckets[p].map((f) => (
              <FindingCard key={f.id} finding={f} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
