import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadGitignoreExcludes } from "./gitignore.js";
import { matchesAnyGlob } from "./glob.js";

describe("loadGitignoreExcludes", () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "codegraph-gitignore-"));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("loads unanchored patterns from the workspace root's own .gitignore", () => {
    writeFileSync(join(root, ".gitignore"), "*.log\ndist\n");
    const globs = loadGitignoreExcludes(root);

    expect(matchesAnyGlob("app.log", globs)).toBe(true);
    expect(matchesAnyGlob("src/app.log", globs)).toBe(true);
    expect(matchesAnyGlob("dist/index.js", globs)).toBe(true);
  });

  it("rebases an anchored pattern from a monorepo root .gitignore onto a nested workspace", () => {
    // Simulates: repo root has .gitignore with "app/data/workspaces/", but the
    // actual VS Code workspace is opened at <root>/app (a level down).
    mkdirSync(join(root, ".git"));
    writeFileSync(join(root, ".gitignore"), "app/data/workspaces/\n");
    const appDir = join(root, "app");
    mkdirSync(appDir);

    const globs = loadGitignoreExcludes(appDir);

    // Relative to the workspace root (appDir), this must match "data/workspaces/...",
    // NOT require a literal leading "app/" segment (which would never appear again since
    // we're already inside app/).
    expect(matchesAnyGlob("data/workspaces", globs)).toBe(true);
    expect(matchesAnyGlob("data/workspaces/some-clone/index.ts", globs)).toBe(true);
    // A sibling "data" dir that isn't under "app/" in the original pattern must not be dropped incorrectly either way.
  });

  it("drops an anchored ancestor pattern that falls outside the workspace root", () => {
    mkdirSync(join(root, ".git"));
    writeFileSync(join(root, ".gitignore"), "other-package/build/\n");
    const appDir = join(root, "app");
    mkdirSync(appDir);

    const globs = loadGitignoreExcludes(appDir);

    // "other-package/build" is a sibling of "app", not reachable from within it — must not produce
    // a nonsensical glob that could accidentally match something inside "app".
    expect(matchesAnyGlob("build/output.js", globs)).toBe(false);
  });

  it("stops walking upward once it passes the repository root", () => {
    // A .gitignore two levels above .git must not be picked up.
    const grandparent = join(root, "outside");
    mkdirSync(grandparent);
    writeFileSync(join(grandparent, ".gitignore"), "should-not-apply\n");

    const repoRoot = join(grandparent, "repo");
    mkdirSync(repoRoot);
    mkdirSync(join(repoRoot, ".git"));
    writeFileSync(join(repoRoot, ".gitignore"), "should-apply\n");

    const globs = loadGitignoreExcludes(repoRoot);

    expect(matchesAnyGlob("should-apply", globs)).toBe(true);
    expect(matchesAnyGlob("should-not-apply", globs)).toBe(false);
  });

  it("ignores negation lines and returns an empty list when there is no .gitignore", () => {
    expect(loadGitignoreExcludes(root)).toEqual([]);

    writeFileSync(join(root, ".gitignore"), "!important.log\n*.log\n");
    const globs = loadGitignoreExcludes(root);
    // Negation unsupported (documented limitation) but must not crash or produce a broken glob.
    expect(matchesAnyGlob("app.log", globs)).toBe(true);
  });
});
