import { describe, expect, it } from "vitest";
import type { CodeSymbol } from "./api/types.js";
import { findSymbolAtLine } from "./symbolAtCursor.js";

function symbol(overrides: Partial<CodeSymbol>): CodeSymbol {
  return {
    id: "id",
    name: "name",
    kind: "function",
    file: "a.ts",
    line: 1,
    endLine: 1,
    signature: "()",
    doc: null,
    exported: false,
    language: "typescript",
    loc: 1,
    container: null,
    fanIn: 0,
    fanOut: 0,
    issues: 0,
    tags: [],
    ...overrides,
  };
}

describe("findSymbolAtLine", () => {
  it("finds the symbol containing the cursor line", () => {
    const symbols = [symbol({ name: "outer", line: 1, endLine: 20 }), symbol({ name: "inner", line: 5, endLine: 10 })];
    expect(findSymbolAtLine(symbols, 7)?.name).toBe("inner");
  });

  it("prefers the most specific (smallest range) containing symbol", () => {
    const symbols = [symbol({ name: "class", line: 1, endLine: 50 }), symbol({ name: "method", line: 10, endLine: 15 })];
    expect(findSymbolAtLine(symbols, 12)?.name).toBe("method");
  });

  it("falls back to the nearest preceding symbol when nothing contains the cursor", () => {
    const symbols = [symbol({ name: "first", line: 1, endLine: 3 }), symbol({ name: "second", line: 10, endLine: 12 })];
    expect(findSymbolAtLine(symbols, 20)?.name).toBe("second");
  });

  it("returns undefined when the cursor is before every symbol", () => {
    const symbols = [symbol({ name: "first", line: 10, endLine: 12 })];
    expect(findSymbolAtLine(symbols, 1)).toBeUndefined();
  });

  it("returns undefined for an empty symbol list", () => {
    expect(findSymbolAtLine([], 5)).toBeUndefined();
  });
});
