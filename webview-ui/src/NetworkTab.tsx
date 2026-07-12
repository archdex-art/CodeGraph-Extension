import { useEffect, useRef } from "react";
import cytoscape from "cytoscape";
// @ts-ignore
import fcose from "cytoscape-fcose";
import type { ScanResult } from "../../src/engine/types.js";
import { postToExtension } from "./vscodeApi.js";

cytoscape.use(fcose);

export function NetworkTab({ result }: { result: ScanResult | undefined }) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!containerRef.current || !result) return;

    const elements = [
      ...result.graph.symbols.map((s) => ({
        data: { id: s.id, label: s.name, kind: s.kind, fanIn: s.fanIn },
      })),
      ...result.graph.edges
        .filter((e) => e.kind === "calls")
        .map((e) => ({ data: { source: e.source, target: e.target } })),
    ];

    const cy = cytoscape({
      container: containerRef.current,
      elements,
      style: [
        {
          selector: "node",
          style: {
            "background-color": "#58a6ff",
            label: "data(label)",
            "font-size": 8,
            color: "#e6edf3",
            "text-valign": "bottom",
            "text-margin-y": 4,
            width: "mapData(fanIn, 0, 20, 10, 40)",
            height: "mapData(fanIn, 0, 20, 10, 40)",
          },
        },
        {
          selector: "node[kind='class']",
          style: { "background-color": "#a371f7", shape: "round-rectangle" },
        },
        {
          selector: "node[kind='component']",
          style: { "background-color": "#3fb950" },
        },
        {
          selector: "edge",
          style: {
            width: 1,
            "line-color": "#30363d",
            "target-arrow-color": "#30363d",
            "target-arrow-shape": "triangle",
            "curve-style": "bezier",
            opacity: 0.6,
          },
        },
      ],
      layout: { name: "fcose", animate: false, nodeRepulsion: 8000 } as any,
    });

    cy.on("tap", "node", (evt) => {
      const node = evt.target;
      const symbol = result.graph.symbols.find((s) => s.id === node.id());
      if (symbol) {
        postToExtension({ type: "open-file", file: symbol.file, line: symbol.line });
      }
    });

    return () => cy.destroy();
  }, [result]);

  if (!result) {
    return <div className="empty-state">No graph data yet.</div>;
  }

  return <div ref={containerRef} className="graph-container" />;
}
