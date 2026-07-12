import type { CodeSymbol, SymbolGraph } from "./types.js";

const ENTRYPOINT_NAMES = new Set(["main", "default", "handler", "index", "render", "app", "page", "route", "get", "post", "put", "delete", "constructor"]);

/**
 * Deterministic, IDE-grade queries over a `SymbolGraph` — no caching
 * between calls (a fresh `QueryEngine` is cheap to construct; the graph
 * itself, not a query index, is the thing worth caching across calls).
 */
export class QueryEngine {
  private readonly byId = new Map<string, CodeSymbol>();
  private readonly outgoingCalls = new Map<string, string[]>();
  private readonly incomingCalls = new Map<string, string[]>();
  private readonly outgoingContains = new Map<string, string[]>();

  constructor(private readonly graph: SymbolGraph) {
    for (const symbol of graph.symbols) this.byId.set(symbol.id, symbol);
    for (const edge of graph.edges) {
      const bucket = edge.kind === "calls" ? this.outgoingCalls : this.outgoingContains;
      const list = bucket.get(edge.source);
      if (list) list.push(edge.target);
      else bucket.set(edge.source, [edge.target]);

      if (edge.kind === "calls") {
        const incoming = this.incomingCalls.get(edge.target);
        if (incoming) incoming.push(edge.source);
        else this.incomingCalls.set(edge.target, [edge.source]);
      }
    }
  }

  get(id: string): CodeSymbol | undefined {
    return this.byId.get(id);
  }

  /** Ranked fuzzy match on name/signature/tag/doc, boosted by fan-in and exported status. */
  search(query: string, limit = 40): CodeSymbol[] {
    const needle = query.trim().toLowerCase();
    if (needle.length === 0) return [];

    const scored: Array<{ symbol: CodeSymbol; score: number }> = [];
    for (const symbol of this.graph.symbols) {
      const score = matchScore(needle, symbol);
      if (score > 0) scored.push({ symbol, score });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit).map((entry) => entry.symbol);
  }

  callers(id: string): CodeSymbol[] {
    return (this.incomingCalls.get(id) ?? []).map((sid) => this.byId.get(sid)).filter((s): s is CodeSymbol => s !== undefined);
  }

  callees(id: string): CodeSymbol[] {
    return (this.outgoingCalls.get(id) ?? []).map((sid) => this.byId.get(sid)).filter((s): s is CodeSymbol => s !== undefined);
  }

  members(id: string): CodeSymbol[] {
    return (this.outgoingContains.get(id) ?? []).map((sid) => this.byId.get(sid)).filter((s): s is CodeSymbol => s !== undefined);
  }

  /** Transitive callers up to `depth` hops — "what breaks if I change this". */
  impact(id: string, depth = 3): CodeSymbol[] {
    const visited = new Set<string>([id]);
    let frontier = [id];
    for (let hop = 0; hop < depth && frontier.length > 0; hop += 1) {
      const next: string[] = [];
      for (const current of frontier) {
        for (const caller of this.incomingCalls.get(current) ?? []) {
          if (visited.has(caller)) continue;
          visited.add(caller);
          next.push(caller);
        }
      }
      frontier = next;
    }
    visited.delete(id);
    return [...visited].map((sid) => this.byId.get(sid)).filter((s): s is CodeSymbol => s !== undefined);
  }

  /** Tarjan SCC over the CALLS graph — every strongly connected component with >1 member is a real circular dependency. */
  cycles(maxReport = 20): CodeSymbol[][] {
    const sccs = tarjanSCC([...this.byId.keys()], (id) => this.outgoingCalls.get(id) ?? []);
    return sccs
      .filter((component) => component.length > 1)
      .slice(0, maxReport)
      .map((component) => component.map((id) => this.byId.get(id)).filter((s): s is CodeSymbol => s !== undefined));
  }

  /** Functions/methods with zero resolved callers, excluding common entrypoint names and test-tagged symbols. */
  deadCode(limit = 100): CodeSymbol[] {
    return this.graph.symbols
      .filter((s) => (s.kind === "function" || s.kind === "method") && s.fanIn === 0)
      .filter((s) => !ENTRYPOINT_NAMES.has(s.name.toLowerCase()) && !s.tags.includes("test"))
      .slice(0, limit);
  }

  /** Highest-connectivity symbols by fanIn + fanOut. */
  hubs(limit = 20): CodeSymbol[] {
    return [...this.graph.symbols].sort((a, b) => b.fanIn + b.fanOut - (a.fanIn + a.fanOut)).slice(0, limit);
  }
}

function matchScore(needle: string, symbol: CodeSymbol): number {
  let score = 0;
  const name = symbol.name.toLowerCase();
  if (name === needle) score += 100;
  else if (name.startsWith(needle)) score += 60;
  else if (name.includes(needle)) score += 30;

  if (symbol.signature.toLowerCase().includes(needle)) score += 10;
  if (symbol.tags.some((tag) => tag.toLowerCase().includes(needle))) score += 15;
  if (symbol.doc?.toLowerCase().includes(needle)) score += 8;
  if (score === 0) return 0;

  score += Math.min(20, symbol.fanIn);
  if (symbol.exported) score += 5;
  return score;
}

/** Iterative Tarjan's algorithm — avoids call-stack overflow on deep chains. */
function tarjanSCC(nodeIds: readonly string[], successorsOf: (id: string) => readonly string[]): string[][] {
  let counter = 0;
  const index = new Map<string, number>();
  const lowlink = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const result: string[][] = [];

  type Frame = { node: string; successors: readonly string[]; i: number };

  for (const root of nodeIds) {
    if (index.has(root)) continue;
    const work: Frame[] = [{ node: root, successors: successorsOf(root), i: 0 }];
    index.set(root, counter);
    lowlink.set(root, counter);
    counter += 1;
    stack.push(root);
    onStack.add(root);

    while (work.length > 0) {
      const frame = work[work.length - 1]!;
      if (frame.i < frame.successors.length) {
        const next = frame.successors[frame.i]!;
        frame.i += 1;
        if (!index.has(next)) {
          index.set(next, counter);
          lowlink.set(next, counter);
          counter += 1;
          stack.push(next);
          onStack.add(next);
          work.push({ node: next, successors: successorsOf(next), i: 0 });
        } else if (onStack.has(next)) {
          lowlink.set(frame.node, Math.min(lowlink.get(frame.node)!, index.get(next)!));
        }
      } else {
        work.pop();
        const parent = work[work.length - 1];
        if (parent) lowlink.set(parent.node, Math.min(lowlink.get(parent.node)!, lowlink.get(frame.node)!));

        if (lowlink.get(frame.node) === index.get(frame.node)) {
          const component: string[] = [];
          let member: string;
          do {
            member = stack.pop()!;
            onStack.delete(member);
            component.push(member);
          } while (member !== frame.node);
          result.push(component);
        }
      }
    }
  }

  return result;
}
