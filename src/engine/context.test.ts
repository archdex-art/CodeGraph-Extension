import { describe, expect, it } from "vitest";
import { buildContext } from "./context.js";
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

function graphOf(symbols: CodeSymbol[], edges: SymbolEdge[] = []): SymbolGraph {
  return { symbols, edges, stats: { symbols: symbols.length, edges: edges.length, resolvedCalls: edges.filter((e) => e.kind === "calls").length } };
}

const graph = graphOf(
  [
    sym("processOrder", { signature: "processOrder(order): void", doc: "Processes an order.", container: "OrderService" }),
    sym("validateOrder"),
    sym("handleRequest"),
    sym("OrderService", { kind: "class" }),
    sym("cancelOrder", { container: "OrderService" }),
    sym("unrelatedThing"),
  ],
  [
    { source: "processOrder", target: "validateOrder", kind: "calls" },
    { source: "handleRequest", target: "processOrder", kind: "calls" },
    { source: "OrderService", target: "processOrder", kind: "contains" },
    { source: "OrderService", target: "cancelOrder", kind: "contains" },
  ],
);
const engine = new QueryEngine(graph);

describe("buildContext", () => {
  it("seeds on the query, then expands along callees, callers, container, and siblings", () => {
    const ctx = buildContext("processOrder", engine);

    expect(ctx.seeds).toContain("processOrder");
    const reasonById = new Map(ctx.slices.map((s) => [s.symbol.id, s.reason]));
    expect(reasonById.get("processOrder")).toBe("seed");
    expect(reasonById.get("validateOrder")).toBe("callee (dependency)");
    expect(reasonById.get("handleRequest")).toBe("caller (usage)");
    expect(reasonById.get("OrderService")).toBe("container");
    expect(reasonById.get("cancelOrder")).toBe("sibling");
    expect(reasonById.has("unrelatedThing")).toBe(false);
  });

  it("truncates once the token budget is exhausted", () => {
    const ctx = buildContext("processOrder", engine, { tokenBudget: 1 });
    expect(ctx.truncated).toBe(true);
    expect(ctx.slices).toEqual([]);
  });

  it("renders a prompt grouped by file, containing the escaped task query", () => {
    const ctx = buildContext("processOrder", engine);
    expect(ctx.slices.length).toBe(5);
    expect(ctx.prompt).toContain("<task>processOrder</task>");
    expect(ctx.prompt).toContain(`symbols="${ctx.slices.length}"`);
    expect(ctx.prompt).toContain('<file path="f.ts">');
  });
});
