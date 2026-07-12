import { useEffect, useState } from "react";
import { Bot, Gauge, Network, RefreshCw, Sparkles } from "lucide-react";
import type { AssembledContext, RemediationPlan, ScanResult } from "../../src/engine/types.js";
import { NetworkTab } from "./NetworkTab.js";
import { OverviewTab } from "./OverviewTab.js";
import { RagTab } from "./RagTab.js";
import { SwarmTab } from "./SwarmTab.js";
import { onExtensionMessage, postToExtension } from "./vscodeApi.js";

type Tab = "overview" | "network" | "swarm" | "rag";

const TABS: Array<{ id: Tab; label: string; icon: React.ReactNode }> = [
  { id: "overview", label: "Overview", icon: <Gauge className="w-4 h-4" /> },
  { id: "network", label: "Network", icon: <Network className="w-4 h-4" /> },
  { id: "swarm", label: "Agent Swarm", icon: <Bot className="w-4 h-4" /> },
  { id: "rag", label: "Graph-RAG", icon: <Sparkles className="w-4 h-4" /> },
];

export function App() {
  const [tab, setTab] = useState<Tab>("overview");
  const [scanResult, setScanResult] = useState<ScanResult | undefined>();
  const [plan, setPlan] = useState<RemediationPlan | undefined>();
  const [ragContext, setRagContext] = useState<AssembledContext | undefined>();

  useEffect(() => {
    const unsubscribe = onExtensionMessage((message) => {
      switch (message.type) {
        case "scan-result":
          setScanResult(message.result);
          return;
        case "swarm-result":
          setPlan(message.plan);
          return;
        case "rag-result":
          setRagContext(message.context);
          return;
        default:
          return;
      }
    });
    postToExtension({ type: "ready" });
    return unsubscribe;
  }, []);

  return (
    <div className="app">
      <div className="flex items-center justify-between px-6 py-3 border-b border-white-5" style={{ flexShrink: 0 }}>
        <div className="flex items-center gap-2">
          <Network className="w-4 h-4 text-cyan-400" />
          <span className="text-sm font-semibold text-white">CodeGraph Local</span>
          {scanResult && <span className="text-xs text-gray-500">· {scanResult.fileCount} files</span>}
        </div>
        <div className="flex items-center gap-3">
          <div className="tab-bar">
            {TABS.map((t) => (
              <button key={t.id} onClick={() => setTab(t.id)} className={`tab-btn ${tab === t.id ? "active" : ""}`}>
                {t.icon} {t.label}
              </button>
            ))}
          </div>
          <button
            onClick={() => postToExtension({ type: "rescan" })}
            className="graph-ctrl-btn graph-ctrl-btn-wide"
            title="Rescan workspace"
            style={{ display: "flex", alignItems: "center", gap: 4 }}
          >
            <RefreshCw className="w-3 h-3" /> Rescan
          </button>
        </div>
      </div>
      <div className="content">
        {tab === "overview" && <OverviewTab result={scanResult} />}
        {tab === "network" && <NetworkTab result={scanResult} />}
        {tab === "swarm" && <SwarmTab plan={plan} />}
        {tab === "rag" && <RagTab context={ragContext} />}
      </div>
    </div>
  );
}
