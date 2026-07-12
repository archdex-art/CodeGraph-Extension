import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import type { NGNode } from "./NodeGraph.js";

export function GraphSearch({ nodes, onFocus, placeholder }: { nodes: NGNode[]; onFocus: (id: string | null) => void; placeholder?: string }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);

  const matches = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (needle.length < 1) return [];
    return nodes.filter((n) => n.label.toLowerCase().includes(needle)).slice(0, 8);
  }, [q, nodes]);

  return (
    <div className="relative">
      <Search className="w-4 h-4 text-gray-500" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
      <input
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder={placeholder ?? "Search…"}
        className="input-field pl-9"
      />
      {open && matches.length > 0 && (
        <div
          className="card"
          style={{ position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, zIndex: 10, padding: 4, maxHeight: 240, overflowY: "auto" }}
        >
          {matches.map((n) => (
            <button
              key={n.id}
              onClick={() => {
                onFocus(n.id);
                setOpen(false);
                setQ(n.label);
              }}
              className="w-full text-left px-2 py-1_5 hover-bg-white-3 rounded"
              style={{ width: "100%", display: "block", background: "transparent", border: "none", color: "#e5e7eb" }}
            >
              <span className="text-sm">{n.label}</span>
              {n.subtitle && <span className="text-xs text-gray-600" style={{ marginLeft: 8 }}>{n.subtitle}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
