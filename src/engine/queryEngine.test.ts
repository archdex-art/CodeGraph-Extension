import { describe, expect, it } from "vitest";
import { QueryEngine } from "./queryEngine.js";
import type { CodeSymbol, SymbolEdge, SymbolGraph } from "./types.js";

function sym(id: string, overrides: Partial<CodeSymbol> = {}): CodeSymbol {
  return {
    id,
    name: id,
    kind: "function",
    file: "f.ts",
    line: 1,
    endLine: 1,
    signature: `${id}()`,
    doc: null,
    exported: false,
    language: "typescript",
    loc: 1,
    complexity: 1,
    container: null,
    fanIn: 0,
    fanOut: 0,
    issues: 0,
    tags: [],
    ...overrides,
  };
}

function calls(source: string, target: string): SymbolEdge {
  return { source, target, kind: "calls" };
}

function contains(source: string, target: string): SymbolEdge {
  return { source, target, kind: "contains" };
}

function graphOf(symbols: CodeSymbol[], edges: SymbolEdge[] = []): SymbolGraph {
  return { symbols, edges, stats: { symbols: symbols.length, edges: edges.length, resolvedCalls: edges.filter((e) => e.kind === "calls").length } };
}

describe("QueryEngine.cycles (Tarjan SCC)", () => {
  it("finds a strongly connected component as a circular dependency", () => {
    const graph = graphOf(
      [sym("A"), sym("B"), sym("C"), sym("D"), sym("E")],
      [calls("A", "B"), calls("B", "C"), calls("C", "A"), calls("D", "E")],
    );
    const cycles = new QueryEngine(graph).cycles();

    expect(cycles).toHaveLength(1);
    expect(cycles[0]!.map((s) => s.id).sort()).toEqual(["A", "B", "C"]);
  });

  it("reports no cycles when the call graph is acyclic", () => {
    const graph = graphOf([sym("X"), sym("Y")], [calls("X", "Y")]);
    expect(new QueryEngine(graph).cycles()).toEqual([]);
  });
});

describe("QueryEngine.impact", () => {
  const graph = graphOf(
    [sym("root"), sym("mid"), sym("leaf1"), sym("leaf2"), sym("unrelated")],
    [calls("mid", "root"), calls("leaf1", "mid"), calls("leaf2", "mid")],
  );
  const qe = new QueryEngine(graph);

  it("excludes the seed itself and returns nothing at depth 0", () => {
    expect(qe.impact("root", 0)).toEqual([]);
  });

  it("returns direct callers at depth 1", () => {
    expect(qe.impact("root", 1).map((s) => s.id)).toEqual(["mid"]);
  });

  it("returns transitive callers up to the given hop depth", () => {
    expect(qe.impact("root", 2).map((s) => s.id).sort()).toEqual(["leaf1", "leaf2", "mid"]);
  });
});

describe("QueryEngine.deadCode", () => {
  it("flags zero-fan-in functions/methods, excluding entrypoint names and test-tagged symbols", () => {
    const graph = graphOf([
      sym("orphan", { kind: "function", fanIn: 0 }),
      sym("main", { kind: "function", fanIn: 0 }),
      sym("helperTest", { kind: "function", fanIn: 0, tags: ["test"] }),
      sym("OrphanClass", { kind: "class", fanIn: 0 }),
      sym("used", { kind: "function", fanIn: 2 }),
    ]);

    expect(new QueryEngine(graph).deadCode().map((s) => s.id)).toEqual(["orphan"]);
  });
});

describe("QueryEngine.hubs", () => {
  it("ranks symbols by combined fan-in + fan-out and respects the limit", () => {
    const graph = graphOf([
      sym("low", { fanIn: 1, fanOut: 0 }),
      sym("high", { fanIn: 5, fanOut: 5 }),
      sym("mid", { fanIn: 2, fanOut: 1 }),
    ]);
    const qe = new QueryEngine(graph);

    expect(qe.hubs().map((s) => s.id)).toEqual(["high", "mid", "low"]);
    expect(qe.hubs(1).map((s) => s.id)).toEqual(["high"]);
  });
});

describe("QueryEngine.search", () => {
  it("ranks exact name matches above prefix and substring matches", () => {
    const graph = graphOf([
      sym("foo", { fanIn: 5, exported: true }),
      sym("foobar", { fanIn: 0 }),
      sym("xfooy", { fanIn: 0 }),
      sym("unrelated", { fanIn: 0 }),
    ]);

    expect(new QueryEngine(graph).search("foo").map((s) => s.id)).toEqual(["foo", "foobar", "xfooy"]);
  });

  it("returns an empty result for a blank query", () => {
    expect(new QueryEngine(graphOf([sym("foo")])).search("   ")).toEqual([]);
  });
});

describe("QueryEngine callers/callees/members", () => {
  it("resolves relations from the underlying calls/contains edges", () => {
    const graph = graphOf(
      [sym("cls"), sym("method1", { container: "cls" }), sym("caller"), sym("callee")],
      [contains("cls", "method1"), calls("caller", "callee")],
    );
    const qe = new QueryEngine(graph);

    expect(qe.members("cls").map((s) => s.id)).toEqual(["method1"]);
    expect(qe.callees("caller").map((s) => s.id)).toEqual(["callee"]);
    expect(qe.callers("callee").map((s) => s.id)).toEqual(["caller"]);
  });
});
