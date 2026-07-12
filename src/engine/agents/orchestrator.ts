import type { AgentReport, Finding, Priority, RemediationPlan } from "../types.js";
import type { SpecialistContext } from "./specialists.js";
import { SPECIALISTS } from "./specialists.js";

/**
 * 1. Runs all deterministic specialists independently.
 * 2. Critic dedupes findings at the same locus and cross-corroborates (raising confidence).
 * 3. Judge scores them (severity * blastRadius * confidence) into P0..P3.
 * 4. Assembles the final remediation plan with a projected recovery score.
 */
export function runSwarm(context: SpecialistContext, currentScore: number): RemediationPlan {
  const rawFindings: Finding[] = [];
  const reports = new Map<string, AgentReport>();

  for (const specialist of SPECIALISTS) {
    const findings = specialist.run(context);
    rawFindings.push(...findings);
    reports.set(specialist.id, {
      agent: specialist.id,
      label: specialist.label,
      findings: findings.length,
      summary: "", // filled below
    });
  }

  const deduped = critique(rawFindings);
  const judged = judge(deduped);

  const buckets: Record<Priority, Finding[]> = { P0: [], P1: [], P2: [], P3: [] };
  for (const finding of judged) {
    if (finding.priority) buckets[finding.priority].push(finding);
  }

  for (const [p, list] of Object.entries(buckets)) {
    (list as Finding[]).sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  }

  const topFindings = [...buckets.P0, ...buckets.P1, ...buckets.P2, ...buckets.P3].slice(0, 60);
  const projectedScore = Math.min(100, currentScore + buckets.P0.length * 2 + buckets.P1.length);

  return {
    generatedAt: Date.now(),
    repoScore: currentScore,
    projectedScore,
    totalFindings: judged.length,
    agents: [...reports.values()],
    buckets,
    topFindings,
    summary: `Found ${judged.length} issues across ${reports.size} domains. Addressing P0 and P1 issues will improve the health score to roughly ${projectedScore}/100.`,
  };
}

function critique(findings: readonly Finding[]): Finding[] {
  const byLocus = new Map<string, Finding[]>();
  for (const f of findings) {
    const locus = `${f.file}:${f.line}`;
    const list = byLocus.get(locus);
    if (list) list.push(f);
    else byLocus.set(locus, [f]);
  }

  const result: Finding[] = [];
  for (const group of byLocus.values()) {
    if (group.length === 1) {
      result.push({ ...group[0]!, corroboratedBy: [] });
      continue;
    }

    const primary = group.reduce((best, f) => (f.severity > best.severity ? f : best));
    const others = group.filter((f) => f.id !== primary.id);
    const corroboratedBy = [...new Set(others.map((f) => f.agent))];

    result.push({
      ...primary,
      confidence: Math.min(1.0, primary.confidence + others.length * 0.15),
      corroboratedBy,
    });
  }
  return result;
}

function judge(findings: readonly Finding[]): Finding[] {
  return findings.map((f) => {
    const effortBonus = f.effort === "S" ? 1.2 : f.effort === "M" ? 1.0 : 0.8;
    const score = Math.round(f.severity * Math.log2(1 + f.blastRadius) * f.confidence * effortBonus * 10);
    let priority: Priority;

    if (f.agent === "security" && f.severity >= 4) priority = "P0";
    else if (score >= 70) priority = "P0";
    else if (score >= 40) priority = "P1";
    else if (score >= 20) priority = "P2";
    else priority = "P3";

    return { ...f, score, priority };
  });
}
