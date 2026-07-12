import type { AssembledContext, CodeSymbol, ContextSlice } from "./types.js";
import type { QueryEngine } from "./queryEngine.js";

const STOPWORDS = new Set(["a", "an", "the", "of", "to", "for", "and", "or", "in", "on", "with", "is", "it", "this", "that"]);
const CHARS_PER_TOKEN = 4;

export interface BuildContextOptions {
  readonly tokenBudget?: number;
  readonly maxSymbols?: number;
}

/**
 * Seeds on a task description, expands along the call/containment graph,
 * greedily fills a token budget by descending relevance, and assembles a
 * structured prompt grouped by file — the same shape as CodeGraph's
 * Graph-RAG context engine, reimplemented here from scratch: seed via
 * per-keyword search, expand each seed's callees (what it depends on),
 * top callers (how it's used), its container and siblings, and its
 * members, dedupe, budget, assemble.
 */
export function buildContext(query: string, engine: QueryEngine, options: BuildContextOptions = {}): AssembledContext {
  const tokenBudget = options.tokenBudget ?? 3000;
  const maxSymbols = options.maxSymbols ?? 24;

  const keywords = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 1 && !STOPWORDS.has(word));

  const seedScores = new Map<string, number>();
  for (const keyword of [query, ...keywords]) {
    for (const symbol of engine.search(keyword, 5)) {
      seedScores.set(symbol.id, (seedScores.get(symbol.id) ?? 0) + 1);
    }
  }
  const seeds = [...seedScores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([id]) => id);

  const slices = new Map<string, ContextSlice>();
  const addSlice = (symbol: CodeSymbol | undefined, reason: string, score: number): void => {
    if (!symbol) return;
    const existing = slices.get(symbol.id);
    if (existing && existing.score >= score) return;
    slices.set(symbol.id, { symbol, reason, score });
  };

  for (const seedId of seeds) {
    const seedSymbol = engine.get(seedId);
    addSlice(seedSymbol, "seed", 100);
    if (!seedSymbol) continue;

    for (const callee of engine.callees(seedId)) addSlice(callee, "callee (dependency)", 60);
    for (const caller of engine.callers(seedId).slice(0, 5)) addSlice(caller, "caller (usage)", 50);
    if (seedSymbol.container) {
      const container = engine.get(seedSymbol.container);
      addSlice(container, "container", 40);
      if (container) for (const sibling of engine.members(container.id)) addSlice(sibling, "sibling", 20);
    }
    for (const member of engine.members(seedId)) addSlice(member, "member", 30);
  }

  const ranked = [...slices.values()].sort((a, b) => b.score - a.score);

  let tokenEstimate = 0;
  const included: ContextSlice[] = [];
  let truncated = false;
  for (const slice of ranked) {
    if (included.length >= maxSymbols) {
      truncated = truncated || ranked.length > included.length;
      break;
    }
    const cost = Math.ceil((slice.symbol.signature.length + (slice.symbol.doc?.length ?? 0)) / CHARS_PER_TOKEN) + 15;
    if (tokenEstimate + cost > tokenBudget) {
      truncated = true;
      break;
    }
    tokenEstimate += cost;
    included.push(slice);
  }

  return {
    query,
    seeds,
    slices: included,
    prompt: renderPrompt(query, included),
    tokenEstimate,
    truncated,
  };
}

function renderPrompt(query: string, slices: readonly ContextSlice[]): string {
  const byFile = new Map<string, ContextSlice[]>();
  for (const slice of slices) {
    const list = byFile.get(slice.symbol.file);
    if (list) list.push(slice);
    else byFile.set(slice.symbol.file, [slice]);
  }

  const lines: string[] = [`<task>${escapeXml(query)}</task>`, `<context symbols="${slices.length}">`];
  for (const [file, fileSlices] of byFile) {
    lines.push(`  <file path="${escapeXml(file)}">`);
    for (const slice of fileSlices) {
      const s = slice.symbol;
      lines.push(`    <symbol kind="${s.kind}" name="${escapeXml(s.name)}" line="${s.line}" role="${slice.reason}">`);
      lines.push(`      <signature>${escapeXml(s.signature)}</signature>`);
      if (s.doc) lines.push(`      <doc>${escapeXml(s.doc)}</doc>`);
      lines.push(`    </symbol>`);
    }
    lines.push(`  </file>`);
  }
  lines.push("</context>");
  return lines.join("\n");
}

function escapeXml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
