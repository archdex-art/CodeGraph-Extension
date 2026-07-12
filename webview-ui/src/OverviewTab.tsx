import type { ScanResult } from "../../src/engine/types.js";

function colorForScore(score: number): string {
  if (score >= 80) return "#3fb950";
  if (score >= 50) return "#d29922";
  return "#f85149";
}

export function OverviewTab({ result }: { result: ScanResult | undefined }) {
  if (!result) {
    return (
      <div className="empty-state">
        <p>No scan data yet. Run "CodeGraph Local: Scan Workspace" from the Command Palette.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="overview-grid">
        <div className="score-card">
          <div className="score-value">{result.score}</div>
          <div className="score-label">Health Score</div>
        </div>
        <div className="dimensions-grid">
          {result.dimensions.map((d) => (
            <div key={d.dimension} className="dimension-row">
              <div className="dimension-header">
                <span>{d.dimension.replace(/([A-Z])/g, " $1")}</span>
                <span style={{ color: colorForScore(d.score) }}>{d.score}/100</span>
              </div>
              <div className="dimension-bar-bg">
                <div
                  className="dimension-bar-fill"
                  style={{ width: `${d.score}%`, background: colorForScore(d.score) }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="stats-row">
        <div className="stat-box">
          <div className="stat-value">{result.fileCount}</div>
          <div className="stat-label">Files</div>
        </div>
        <div className="stat-box">
          <div className="stat-value">{result.loc.toLocaleString()}</div>
          <div className="stat-label">Lines of Code</div>
        </div>
        <div className="stat-box">
          <div className="stat-value">{result.graph.stats.symbols}</div>
          <div className="stat-label">Symbols</div>
        </div>
        <div className="stat-box">
          <div className="stat-value">{result.graph.stats.resolvedCalls}</div>
          <div className="stat-label">Resolved Calls</div>
        </div>
        <div className="stat-box">
          <div className="stat-value">{result.issues.length}</div>
          <div className="stat-label">Issues</div>
        </div>
      </div>
    </div>
  );
}
