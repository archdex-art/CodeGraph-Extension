import type { FileEdit } from "../types.js";

export interface Fixer {
  readonly id: string;
  apply(file: string, content: string): { newContent: string; edits: FileEdit[] } | undefined;
}

const DEBUG_PATTERN = /^\s*(console\.(log|debug|info|warn|error)|debugger;).*$/i;

/**
 * Removes standalone debug output lines. Whole-line removal only —
 * never splits an expression — so it's structurally safe without an AST.
 */
const removeDebugOutput: Fixer = {
  id: "remove-debug-output",
  apply(file, content) {
    const lines = content.split("\n");
    let changed = false;
    const edits: FileEdit[] = [];
    const newLines: string[] = [];

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i]!;
      if (DEBUG_PATTERN.test(line)) {
        changed = true;
        edits.push({
          file,
          line: i + 1,
          before: line.trim(),
          after: null,
          fixer: "remove-debug-output",
          reason: "Removed debug statement",
        });
        // Skip adding to newLines
      } else {
        newLines.push(line);
      }
    }

    if (!changed) return undefined;
    return { newContent: newLines.join("\n"), edits };
  },
};

export const FIXERS: readonly Fixer[] = [removeDebugOutput];
