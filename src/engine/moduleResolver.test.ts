import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ModuleResolver } from "./moduleResolver.js";

describe("ModuleResolver", () => {
  let root: string;
  let resolver: ModuleResolver;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "codegraph-resolver-"));
    resolver = new ModuleResolver();
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("resolves a relative specifier with a literal extension that exists on disk", () => {
    writeFileSync(join(root, "foo.ts"), "");
    expect(resolver.resolve(join(root, "caller.ts"), "./foo.ts")).toBe(join(root, "foo.ts"));
  });

  it("resolves a NodeNext-style '.js' import to the on-disk '.ts' source (no .js file exists)", () => {
    writeFileSync(join(root, "foo.ts"), "");
    expect(resolver.resolve(join(root, "caller.ts"), "./foo.js")).toBe(join(root, "foo.ts"));
  });

  it("resolves a directory specifier to its index file", () => {
    mkdirSync(join(root, "dir"));
    writeFileSync(join(root, "dir", "index.ts"), "");
    expect(resolver.resolve(join(root, "caller.ts"), "./dir")).toBe(join(root, "dir", "index.ts"));
  });

  it("returns undefined for a bare (npm package) specifier without touching the filesystem", () => {
    expect(resolver.resolve(join(root, "caller.ts"), "lodash")).toBeUndefined();
  });

  it("returns undefined when no candidate file exists on disk", () => {
    expect(resolver.resolve(join(root, "caller.ts"), "./missing")).toBeUndefined();
  });
});
