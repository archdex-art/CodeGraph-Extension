import { useMemo, useState } from "react";
import type { ScanResult } from "../../src/engine/types.js";
import { GraphSearch } from "./GraphSearch.js";
import { kindColor } from "./lib/colors.js";
import { forceLayout } from "./lib/layout.js";
import { NodeGraph, type NGEdge, type NGNode } from "./NodeGraph.js";
import { postToExtension } from "./vscodeApi.js";

const BOX_W = 156;
const BOX_H = 56;
const MAX_NODES = 120;

export function NetworkTab({ result }: { result: ScanResult | undefined }) {
  const [focusId, setFocusId] = useState<string | null>(null);

  const { nodes, edges, shown, total } = useMemo(() => {
    if (!result) return { nodes: [] as NGNode[], edges: [] as NGEdge[], shown: 0, total: 0 };

    const callEdges = result.graph.edges.filter((e) => e.kind === "calls");
    const degree = new Map<string, number>();
    for (const e of callEdges) {
      degree.set(e.source, (degree.get(e.source) || 0) + 1);
      degree.set(e.target, (degree.get(e.target) || 0) + 1);
    }

    const ranked = [...result.graph.symbols].sort(
      (a, b) => (degree.get(b.id) || 0) - (degree.get(a.id) || 0) || b.fanIn - a.fanIn || b.loc - a.loc,
    );
    const connected = ranked.filter((s) => (degree.get(s.id) || 0) > 0).slice(0, MAX_NODES);
    const pool = connected.length >= 3 ? connected : ranked.slice(0, Math.min(MAX_NODES, 40));
    const ids = new Set(pool.map((s) => s.id));

    const edgesIn: NGEdge[] = callEdges.filter((e) => ids.has(e.source) && ids.has(e.target)).map((e) => ({ source: e.source, target: e.target }));

    const pos = forceLayout(
      pool.map((s) => s.id),
      edgesIn,
      { collideW: BOX_W, collideH: BOX_H },
    );

    const ngNodes: NGNode[] = pool.map((s) => {
      const p = pos.get(s.id)!;
      return {
        id: s.id,
        x: p.x,
        y: p.y,
        w: BOX_W,
        h: BOX_H,
        label: s.name,
        subtitle: s.kind,
        meta: `${s.loc} LOC · in ${s.fanIn}`,
        color: kindColor(s.kind),
        issues: s.issues,
      };
    });

    return { nodes: ngNodes, edges: edgesIn, shown: pool.length, total: result.graph.symbols.length };
  }, [result]);

  if (!result) {
    return <div className="text-center py-10 text-gray-600">No scan data yet.</div>;
  }
  if (!nodes.length) {
    return <p className="text-sm text-gray-600 border border-dashed border-white-10 rounded-xl p-8 text-center">No call network to display — no resolved calls between symbols.</p>;
  }

  return (
    <div className="space-y-2">
      <GraphSearch nodes={nodes} onFocus={setFocusId} placeholder="Search symbols…" />
      <NodeGraph
        nodes={nodes}
        edges={edges}
        height={560}
        focusId={focusId}
        onSelect={(id) => {
          if (!id) return;
          const symbol = result.graph.symbols.find((s) => s.id === id);
          if (symbol) postToExtension({ type: "open-file", file: symbol.file, line: symbol.line });
        }}
      />
      <p className="mt-2 text-[11px] text-gray-600">
        Symbol-level call network. Each box is a function/class/method; arrows point from caller → callee. Hover a node to highlight its connections.
        {shown < total ? ` Showing ${shown} most-connected of ${total} symbols.` : ""}
      </p>
    </div>
  );
}
