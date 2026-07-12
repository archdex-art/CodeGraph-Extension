import { motion } from "framer-motion";
import { Boxes, FileWarning, Gauge, Network } from "lucide-react";
import type { ScanResult } from "../../src/engine/types.js";
import { DIMENSION_META, SEV_COLOR, scoreColor } from "./lib/colors.js";
import { postToExtension } from "./vscodeApi.js";

function Stat({ icon, label, value }: { icon?: React.ReactNode; label: string; value: number | string }) {
  return (
    <div className="stat-box">
      <div className="flex items-center gap-2">
        {icon}
        <span className="stat-value">{value}</span>
      </div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

export function OverviewTab({ result }: { result: ScanResult | undefined }) {
  if (!result) {
    return (
      <div className="text-center py-10 text-gray-600">
        <p>No scan data yet. Run &quot;CodeGraph Local: Scan Workspace&quot; from the Command Palette.</p>
      </div>
    );
  }

  const overall = result.score;

  return (
    <div>
      {/* Score + graph stats */}
      <div className="grid lg-grid-cols-5 gap-6 mb-6">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="lg-col-span-2 rounded-2xl border border-white-10 bg-purple-gradient p-8 flex flex-col items-center justify-center text-center"
        >
          <Gauge className="w-7 h-7 text-purple-300 mb-3" />
          <div className="text-6xl font-bold tracking-tight" style={{ color: scoreColor(overall) }}>
            {overall}
            <span className="text-2xl text-gray-600">/100</span>
          </div>
          <div className="mt-2 text-sm text-gray-400">Codebase Health Score</div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.1 }}
          className="lg-col-span-3 grid grid-cols-2 sm-grid-cols-4 gap-3"
        >
          <Stat icon={<Network className="w-4 h-4 text-cyan-400" />} label="Symbols" value={result.graph.stats.symbols} />
          <Stat icon={<Boxes className="w-4 h-4 text-purple-400" />} label="Call edges" value={result.graph.stats.edges} />
          <Stat label="Files" value={result.fileCount} />
          <Stat label="Lines of code" value={result.loc.toLocaleString()} />
          <Stat label="Resolved calls" value={result.graph.stats.resolvedCalls} />
          <Stat label="Dependencies" value={result.dependencies.length} />
          <Stat label="Issues found" value={result.issues.length} />
          <Stat label="Languages" value={result.languages.length} />
        </motion.div>
      </div>

      {/* Dimensions */}
      <div className="card mb-6" style={{ padding: 24 }}>
        <h2 className="text-sm font-semibold text-white mb-4">Score breakdown</h2>
        <div className="space-y-4">
          {result.dimensions.map((d, i) => {
            const meta = DIMENSION_META[d.dimension];
            return (
              <div key={d.dimension}>
                <div className="flex justify-between text-sm mb-1">
                  <span className="text-gray-300">
                    {meta.label} <span className="text-gray-600 text-xs">· {d.issueCount} issues · weight {Math.round(meta.weight * 100)}%</span>
                  </span>
                  <span className="font-mono text-gray-400">{d.score}</span>
                </div>
                <div className="rounded-full bg-white-5" style={{ height: 8, overflow: "hidden" }}>
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${d.score}%` }}
                    transition={{ duration: 0.7, delay: i * 0.05 }}
                    className="rounded-full"
                    style={{ height: "100%", background: meta.color }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Languages */}
      {result.languages.length > 0 && (
        <div className="card mb-6" style={{ padding: 24 }}>
          <h2 className="text-sm font-semibold text-white mb-4">Languages</h2>
          <div className="flex flex-wrap gap-2">
            {result.languages.map((l) => (
              <span key={l.language} className="text-xs px-3 py-1 rounded-full border border-white-10 text-gray-300">
                {l.language} <span className="text-gray-600">· {l.loc.toLocaleString()} LOC</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Top issues */}
      <div className="card" style={{ padding: 24 }}>
        <h2 className="text-sm font-semibold text-white mb-1 flex items-center gap-2">
          <FileWarning className="w-4 h-4 text-amber-400" /> Top issues by impact
        </h2>
        <p className="text-xs text-gray-600 mb-4">Ranked by severity × blast radius (graph fan-in).</p>
        {result.issues.length === 0 ? (
          <p className="text-sm text-emerald-400">No issues detected. Clean codebase.</p>
        ) : (
          <div className="divide-y">
            {[...result.issues]
              .sort((a, b) => b.severity * b.blastRadius - a.severity * a.blastRadius)
              .slice(0, 40)
              .map((iss) => (
                <div
                  key={iss.id}
                  className="py-3 flex items-start gap-3"
                  style={{ cursor: iss.file ? "pointer" : "default" }}
                  onClick={() => iss.file && postToExtension({ type: "open-file", file: iss.file, line: iss.line })}
                >
                  <span className={`badge shrink-0 mt-0_5 ${SEV_COLOR[iss.severity] ?? SEV_COLOR[1]}`}>S{iss.severity}</span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm text-gray-200">{iss.title}</div>
                    <div className="text-xs text-gray-600 font-mono truncate">
                      {iss.file}
                      {iss.line > 1 ? `:${iss.line}` : ""}
                    </div>
                  </div>
                  <span className="text-[10px] text-gray-600 shrink-0 mt-1">×{iss.blastRadius} blast</span>
                </div>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}
