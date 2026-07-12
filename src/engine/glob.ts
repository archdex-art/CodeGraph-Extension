/**
 * Minimal glob matcher for workspace-relative POSIX paths. Supports `*`
 * (run of non-`/` characters), `**` (any run including `/`), and `?`
 * (single character), with `**\/` and `/**` treated as atomic
 * zero-or-more-path-segment tokens — the detail that makes `**\/node_modules/**`
 * correctly match a top-level `node_modules` (not just a nested one),
 * matching real-world glob semantics used by `.gitignore`/`fdignore`-style
 * tools.
 */
export function globToRegExp(pattern: string): RegExp {
  let source = "";
  let i = 0;
  while (i < pattern.length) {
    if (pattern.startsWith("**/", i)) {
      source += "(?:.*/)?";
      i += 3;
      continue;
    }
    if (pattern.startsWith("/**", i)) {
      source += "(?:/.*)?";
      i += 3;
      continue;
    }
    if (pattern.startsWith("**", i)) {
      source += ".*";
      i += 2;
      continue;
    }
    const ch = pattern[i]!;
    if (ch === "*") {
      source += "[^/]*";
    } else if (ch === "?") {
      source += "[^/]";
    } else if (".+^${}()|[]\\".includes(ch)) {
      source += `\\${ch}`;
    } else {
      source += ch;
    }
    i += 1;
  }
  return new RegExp(`^${source}$`);
}

export function matchesAnyGlob(path: string, patterns: readonly string[]): boolean {
  return patterns.some((pattern) => globToRegExp(pattern).test(path));
}
