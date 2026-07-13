import { describe, expect, it } from "vitest";
import { globToRegExp, matchesAnyGlob } from "./glob.js";

describe("globToRegExp", () => {
  it("matches '**/dir/**' against both a top-level and a nested directory", () => {
    const re = globToRegExp("**/node_modules/**");
    expect(re.test("node_modules/pkg/index.js")).toBe(true);
    expect(re.test("src/node_modules/pkg/index.js")).toBe(true);
    expect(re.test("src/pkg/index.js")).toBe(false);
  });

  it("'*' matches within a path segment but not across '/'", () => {
    const re = globToRegExp("*.min.js");
    expect(re.test("app.min.js")).toBe(true);
    expect(re.test("src/app.min.js")).toBe(false);
  });

  it("'?' matches exactly one character", () => {
    const re = globToRegExp("a?.ts");
    expect(re.test("ab.ts")).toBe(true);
    expect(re.test("abc.ts")).toBe(false);
    expect(re.test("a.ts")).toBe(false);
  });

  it("escapes regex metacharacters found in the literal portion of the pattern", () => {
    const re = globToRegExp("a+b.ts");
    expect(re.test("a+b.ts")).toBe(true);
    expect(re.test("axb.ts")).toBe(false);
  });

  it("restricts a plain 'dir/*.ts' pattern to direct children of dir", () => {
    const re = globToRegExp("src/*.ts");
    expect(re.test("src/a.ts")).toBe(true);
    expect(re.test("src/sub/a.ts")).toBe(false);
  });
});

describe("matchesAnyGlob", () => {
  it("is true if any pattern in the list matches", () => {
    const patterns = ["**/*.test.ts", "**/dist/**"];
    expect(matchesAnyGlob("src/foo.test.ts", patterns)).toBe(true);
    expect(matchesAnyGlob("dist/bundle.js", patterns)).toBe(true);
    expect(matchesAnyGlob("src/foo.ts", patterns)).toBe(false);
  });
});
