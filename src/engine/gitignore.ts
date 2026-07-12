import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";

const MAX_ANCESTOR_DEPTH = 10;

/**
 * Best-effort conversion of every `.gitignore` between the workspace root
 * and its enclosing git repository's root into extra exclude globs.
 *
 * Walking upward matters: a monorepo's `.gitignore` almost always lives at
 * the repo root, one or more levels above the actual package a developer
 * opens as their VS Code workspace (e.g. opening `app/` inside a repo
 * whose `.gitignore` is at the repo root) — checking only `workspaceRoot`
 * itself misses exactly the directories a project's own `.gitignore`
 * already flags as generated/vendored/scratch data. Stops once it reaches
 * a directory containing `.git` (the actual repo root) or after
 * {@link MAX_ANCESTOR_DEPTH} levels, whichever comes first.
 *
 * Not a spec-complete gitignore implementation: no negation (`!pattern`)
 * support, and anchored patterns (containing an internal `/`) are rebased
 * onto `workspaceRoot` — a pattern from an ancestor `.gitignore` that
 * doesn't fall under `workspaceRoot` at all is simply dropped, since it
 * can never match anything the scanner would visit anyway.
 */
export function loadGitignoreExcludes(workspaceRoot: string): string[] {
  const globs: string[] = [];
  let current = workspaceRoot;

  for (let depth = 0; depth < MAX_ANCESTOR_DEPTH; depth += 1) {
    globs.push(...loadOneGitignore(current, workspaceRoot));

    if (existsSync(join(current, ".git"))) break;
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }

  return globs;
}

function loadOneGitignore(gitignoreDir: string, workspaceRoot: string): string[] {
  let content: string;
  try {
    content = readFileSync(join(gitignoreDir, ".gitignore"), "utf8");
  } catch {
    return [];
  }

  const globs: string[] = [];
  for (const rawLine of content.split("\n")) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith("#") || line.startsWith("!")) continue;

    const anchored = line.includes("/") && !line.endsWith("/**");
    const pattern = line.replace(/^\/+/, "").replace(/\/+$/, "");
    if (pattern.length === 0) continue;

    if (!anchored) {
      // Unanchored (e.g. "*.log", "dist", ".next") — matches at any depth under this .gitignore's directory,
      // which (since gitignoreDir is workspaceRoot or an ancestor of it) means any depth under workspaceRoot too.
      globs.push(`**/${pattern}`, `**/${pattern}/**`);
      continue;
    }

    // Anchored pattern (contains an internal "/") — relative to gitignoreDir specifically. Rebase onto
    // workspaceRoot: if gitignoreDir is an ancestor of workspaceRoot, the pattern needs the path segment
    // between them stripped; if the pattern falls outside workspaceRoot entirely, it can never match
    // anything the scanner visits, so drop it.
    const rebased = rebasePattern(gitignoreDir, workspaceRoot, pattern);
    if (rebased === undefined) continue;
    globs.push(rebased, `${rebased}/**`);
  }
  return globs;
}

/** Rebases an anchored gitignore pattern (relative to `gitignoreDir`) onto `workspaceRoot`, or returns undefined if it falls outside it. */
function rebasePattern(gitignoreDir: string, workspaceRoot: string, pattern: string): string | undefined {
  const patternAbsPath = join(gitignoreDir, pattern);
  const relFromWorkspace = relative(workspaceRoot, patternAbsPath);
  if (relFromWorkspace.startsWith("..")) return undefined;
  return relFromWorkspace.split(sep).join("/");
}
