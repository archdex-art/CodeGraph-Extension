import { describe, expect, it } from "vitest";
import { extractFile } from "./symbolExtractor.js";

describe("symbolExtractor", () => {
  it("extracts top-level functions and classes", () => {
    const content = `
      export function foo() {}
      class Bar {}
    `;
    const result = extractFile("test.ts", "/abs/test.ts", content);

    expect(result.symbols).toHaveLength(2);
    expect(result.symbols[0]).toMatchObject({ name: "foo", kind: "function", exported: true, container: null });
    expect(result.symbols[1]).toMatchObject({ name: "Bar", kind: "class", exported: false, container: null });
  });

  it("extracts class methods with the class as container", () => {
    const content = `class Bar { method() {} }`;
    const result = extractFile("test.ts", "/abs/test.ts", content);

    expect(result.symbols).toHaveLength(2);
    expect(result.symbols[1]).toMatchObject({ name: "method", kind: "method", container: result.symbols[0]!.id });
  });

  it("extracts raw calls with their enclosing symbol", () => {
    const content = `
      function outer() {
        inner();
        obj.member();
      }
      topLevel();
    `;
    const result = extractFile("test.ts", "/abs/test.ts", content);

    expect(result.rawCalls).toHaveLength(3);
    const outerId = result.symbols.find((s) => s.name === "outer")!.id;
    expect(result.rawCalls.find((c) => c.calleeName === "inner")?.fromSymbolId).toBe(outerId);
    expect(result.rawCalls.find((c) => c.calleeName === "member")?.receiverName).toBe("obj");
    expect(result.rawCalls.find((c) => c.calleeName === "topLevel")?.fromSymbolId).toBe("test.ts#<module>@0");
  });

  it("extracts import bindings", () => {
    const content = `import defaultExpr, { named as renamed } from "./mod"; import * as ns from "ns";`;
    const result = extractFile("test.ts", "/abs/test.ts", content);

    expect(result.imports).toEqual(
      expect.arrayContaining([
        { localName: "defaultExpr", specifier: "./mod", importedName: "default" },
        { localName: "renamed", specifier: "./mod", importedName: "named" },
        { localName: "ns", specifier: "ns", importedName: "*" },
      ]),
    );
  });
});
