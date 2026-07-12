import type { CodeSymbol } from "./engine/types.js";

/**
 * Finds the symbol a cursor is "inside" or nearest to, given every symbol
 * CodeGraph extracted for one file. There is no LSP-level column mapping
 * available from the API (`CodeSymbol` only carries `line`/`endLine`), so
 * this is a best-effort heuristic, not exact resolution:
 * 1. Prefer a symbol whose `[line, endLine]` range contains the cursor,
 *    picking the smallest (most specific) containing range — e.g. a
 *    method over its enclosing class.
 * 2. Otherwise fall back to the closest preceding symbol by start line.
 *
 * Callers MUST pre-filter `symbols` to the current file — this function
 * does no file matching itself, so it stays trivially testable.
 */
export function findSymbolAtLine(symbolsInFile: readonly CodeSymbol[], oneIndexedLine: number): CodeSymbol | undefined {
  const containing = symbolsInFile.filter((s) => s.line <= oneIndexedLine && oneIndexedLine <= s.endLine);
  if (containing.length > 0) {
    return containing.reduce((best, candidate) =>
      candidate.endLine - candidate.line < best.endLine - best.line ? candidate : best,
    );
  }

  const preceding = symbolsInFile.filter((s) => s.line <= oneIndexedLine);
  if (preceding.length === 0) return undefined;
  return preceding.reduce((closest, candidate) =>
    oneIndexedLine - candidate.line < oneIndexedLine - closest.line ? candidate : closest,
  );
}
