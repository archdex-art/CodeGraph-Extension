import { useEffect, useState } from "react";
import type { AssembledContext, RemediationPlan, ScanResult } from "../../src/engine/types.js";
import { NetworkTab } from "./NetworkTab.js";
import { OverviewTab } from "./OverviewTab.js";
import { RagTab } from "./RagTab.js";
import { SwarmTab } from "./SwarmTab.js";
import { onExtensionMessage, postToExtension } from "./vscodeApi.js";

type Tab = "overview" | "network" | "rag" | "swarm";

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
      <div className="tabs">
        <div className={`tab ${tab === "overview" ? "active" : ""}`} onClick={() => setTab("overview")}>
          Overview
        </div>
        <div className={`tab ${tab === "network" ? "active" : ""}`} onClick={() => setTab("network")}>
          Network Graph
        </div>
        <div className={`tab ${tab === "swarm" ? "active" : ""}`} onClick={() => setTab("swarm")}>
          Agent Swarm
        </div>
        <div className={`tab ${tab === "rag" ? "active" : ""}`} onClick={() => setTab("rag")}>
          Graph-RAG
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
