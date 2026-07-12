import { useEffect, useState } from "react";
import { Bot, ChevronRight, FlaskConical, Gauge, Loader2, Network, Package, Play, ShieldAlert, Skull, TrendingUp, Wrench } from "lucide-react";
import type { AgentId, Finding, Priority, RemediationPlan } from "../../src/engine/types.js";
import { PRIO_STYLE } from "./lib/colors.js";
import { postToExtension } from "./vscodeApi.js";

const AGENT_ICON: Record<AgentId, React.ReactNode> = {
  security: <ShieldAlert className="w-4 h-4 text-rose-400" />,
  performance: <Gauge className="w-4 h-4 text-amber-400" />,
  refactor: <Wrench className="w-4 h-4 text-purple-400" />,
  deadcode: <Skull className="w-4 h-4 text-gray-400" />,
  dependency: <Package className="w-4 h-4 text-emerald-400" />,
  architecture: <Network className="w-4 h-4 text-cyan-400" />,
  test: <FlaskConical className="w-4 h-4 text-blue-400" />,
};

export function SwarmTab({ plan }: { plan: RemediationPlan | undefined }) {
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<Priority | "all">("all");
  const [expanded, setExpanded] = useState<string | null>(null);

  // Clear the loading spinner once a fresh plan arrives via postMessage.
  useEffect(() => {
    setLoading(false);
  }, [plan]);

  function run(): void {
    setLoading(true);
    postToExtension({ type: "request-swarm" });
  }

  if (!plan) {
    return (
      <div className="rounded-xl border border-purple-500-20 bg-purple-gradient-soft p-8 text-center">
        <div className="w-14 h-14 rounded-2xl bg-white-5 border border-white-10 flex items-center justify-center mx-auto mb-4">
          <Bot className="w-7 h-7 text-purple-300" />
        </div>
        <h3 className="text-lg font-semibold text-white mb-1">Autonomous Agent Swarm</h3>
        <p className="text-sm text-gray-400" style={{ maxWidth: 480, margin: "0 auto 20px" }}>
          Seven specialists (Security, Performance, Refactor, Dead code, Dependency, Architecture, Test) analyze the
          symbol graph in parallel, cross-corroborate, and a judge produces a ranked remediation plan with a
          projected Health Score.
        </p>
        <button onClick={run} disabled={loading} className="cta-btn">
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
          {loading ? "Agents working…" : "Run agent swarm"}
        </button>
      </div>
    );
  }

  const findings = filter === "all" ? plan.topFindings : plan.buckets[filter];

  return (
    <div className="space-y-4">
      {/* Summary + projected score */}
      <div className="grid lg-grid-cols-3 gap-4">
        <div className="rounded-2xl border border-white-10 bg-purple-gradient p-5 flex flex-col items-center justify-center text-center">
          <div className="flex items-center gap-3">
            <div className="text-4xl font-bold text-white">{plan.repoScore}</div>
            <TrendingUp className="w-5 h-5 text-emerald-400" />
            <div className="text-4xl font-bold text-emerald-400">{plan.projectedScore}</div>
          </div>
          <div className="text-xs text-gray-500 mt-2">Health Score · projected after P0+P1</div>
        </div>
        <div className="lg-col-span-2 card">
          <p className="text-sm text-gray-300 leading-relaxed">{plan.summary}</p>
          <div className="flex gap-4 mt-3 text-xs">
            {(["P0", "P1", "P2", "P3"] as Priority[]).map((p) => (
              <span key={p} className={`px-2 py-0_5 rounded border ${PRIO_STYLE[p]}`}>
                {p}: {plan.buckets[p].length}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Agent reports */}
      <div className="grid grid-cols-2 lg-grid-cols-4 gap-3">
        {plan.agents.map((a) => (
          <div key={a.agent} className="card">
            <div className="flex items-center gap-2 mb-1">
              {AGENT_ICON[a.agent]}
              <span className="text-sm font-medium text-white">{a.label}</span>
              <span className="ml-auto text-xs text-gray-500">{a.findings}</span>
            </div>
            <p className="text-[11px] text-gray-500 leading-snug">{a.summary}</p>
          </div>
        ))}
      </div>

      {/* Filter + findings */}
      <div className="flex items-center gap-2">
        <span className="text-xs text-gray-500">Filter:</span>
        {(["all", "P0", "P1", "P2", "P3"] as const).map((p) => (
          <button key={p} onClick={() => setFilter(p)} className={`pill-btn ${filter === p ? "active" : ""}`}>
            {p === "all" ? "All" : p}
          </button>
        ))}
        <button onClick={run} disabled={loading} className="ml-auto text-xs flex items-center gap-1 text-gray-400" style={{ background: "transparent", border: "none" }}>
          {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />} re-run
        </button>
      </div>

      <div className="space-y-2">
        {findings.map((f) => (
          <FindingRow key={f.id} f={f} open={expanded === f.id} onToggle={() => setExpanded(expanded === f.id ? null : f.id)} />
        ))}
        {findings.length === 0 && <p className="text-sm text-emerald-400 text-center py-6">No findings in this bucket.</p>}
      </div>
    </div>
  );
}

function FindingRow({ f, open, onToggle }: { f: Finding; open: boolean; onToggle: () => void }) {
  return (
    <div className="card" style={{ padding: 0 }}>
      <button
        onClick={onToggle}
        className="w-full flex items-center gap-3 hover-bg-white-2"
        style={{ width: "100%", padding: "12px 16px", textAlign: "left", background: "transparent", border: "none", color: "inherit" }}
      >
        <span className={`badge shrink-0 ${PRIO_STYLE[f.priority ?? "P3"]}`}>{f.priority}</span>
        {AGENT_ICON[f.agent]}
        <div className="min-w-0 flex-1">
          <div className="text-sm text-white truncate">{f.title}</div>
          <div className="text-[11px] text-gray-600 font-mono truncate">
            {f.file ? `${f.file}${f.line > 1 ? `:${f.line}` : ""}` : "architecture"}
            {f.corroboratedBy?.length ? ` · corroborated by ${f.corroboratedBy.join(", ")}` : ""}
          </div>
        </div>
        <span className="text-[10px] text-gray-500 shrink-0">
          S{f.severity} · ×{f.blastRadius} · {f.effort}
        </span>
        <ChevronRight className={`w-4 h-4 text-gray-600 shrink-0 transition-transform ${open ? "rotate-90" : ""}`} />
      </button>
      {open && (
        <div className="space-y-2 border-t border-white-5" style={{ padding: "4px 16px 16px" }}>
          <p className="text-xs text-gray-400">{f.detail}</p>
          <div className="rounded-lg bg-emerald-500-06 border border-emerald-500-15 p-3">
            <div className="text-[10px] uppercase tracking-wide text-emerald-400 mb-1">Suggested fix</div>
            <p className="text-xs text-gray-300">{f.suggestedFix}</p>
          </div>
          <div className="flex gap-4 text-[10px] text-gray-600">
            <span>confidence {Math.round(f.confidence * 100)}%</span>
            <span>score {f.score}</span>
            <span>effort {f.effort === "S" ? "small" : f.effort === "M" ? "medium" : "large"}</span>
          </div>
          <button
            onClick={() => postToExtension({ type: "open-file", file: f.file, line: f.line })}
            className="text-xs text-cyan-400"
            style={{ background: "transparent", border: "none", padding: 0 }}
          >
            Open in editor →
          </button>
        </div>
      )}
    </div>
  );
}
