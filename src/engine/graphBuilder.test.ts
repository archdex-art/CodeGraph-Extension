import { describe, expect, it } from "vitest";
import { buildSymbolGraph, type FileEntry } from "./graphBuilder.js";
import { ModuleResolver } from "./moduleResolver.js";
import { extractFile } from "./symbolExtractor.js";

const resolver = new ModuleResolver();
// For tests without real disk access, override resolve to just echo back an assumed path.
resolver.resolve = (from, specifier) => (specifier.startsWith(".") ? `/abs/${specifier.replace("./", "")}.ts` : undefined);

function makeFile(relPath: string, content: string): FileEntry {
  return { relPath, absPath: `/abs/${relPath}`, extraction: extractFile(relPath, `/abs/${relPath}`, content) };
}

describe("graphBuilder", () => {
  it("resolves same-file calls by name", () => {
    const f1 = makeFile("a.ts", `function callee() {} \n function caller() { callee(); }`);
    const graph = buildSymbolGraph([f1], resolver);

    const caller = graph.symbols.find((s) => s.name === "caller")!;
    const callee = graph.symbols.find((s) => s.name === "callee")!;
    const edge = graph.edges.find((e) => e.kind === "calls");

    expect(edge).toMatchObject({ source: caller.id, target: callee.id });
    expect(callee.fanIn).toBe(1);
    expect(caller.fanOut).toBe(1);
    expect(graph.stats.resolvedCalls).toBe(1);
  });

  it("resolves cross-file calls via named imports", () => {
    const f1 = makeFile("callee.ts", `export function target() {}`);
    const f2 = makeFile("caller.ts", `import { target } from "./callee"; \n function caller() { target(); }`);
    const graph = buildSymbolGraph([f1, f2], resolver);

    const edge = graph.edges.find((e) => e.kind === "calls");
    expect(edge).toBeDefined();
    expect(edge?.target).toBe(graph.symbols.find((s) => s.name === "target")!.id);
  });

  it("adds containment edges for methods", () => {
    const f1 = makeFile("a.ts", `class A { method() {} }`);
    const graph = buildSymbolGraph([f1], resolver);

    const cls = graph.symbols.find((s) => s.name === "A")!;
    const mth = graph.symbols.find((s) => s.name === "method")!;
    expect(graph.edges).toContainEqual({ source: cls.id, target: mth.id, kind: "contains" });
  });
});
