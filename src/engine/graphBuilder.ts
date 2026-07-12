import type { CodeSymbol, SymbolEdge, SymbolEdgeKind, SymbolGraph } from "./types.js";
import type { FileExtraction, ImportBinding, RawCall } from "./symbolExtractor.js";
import type { ModuleResolver } from "./moduleResolver.js";

export interface FileEntry {
  readonly relPath: string;
  readonly absPath: string;
  readonly extraction: FileExtraction;
}

/**
 * Second pass of the "2-pass reference resolution" pipeline: takes every
 * file's independently-extracted symbols + raw (unresolved) calls +
 * import bindings, and resolves calls into `SymbolEdge[]`, in tiers per
 * call, cheapest/most-reliable first:
 *
 * 1. **Same-file, by name** — matches any symbol in the same file sharing
 *    the callee's name (handles direct calls and `this.method()`, since a
 *    receiver of `this` carries no useful cross-file information).
 * 2. **Cross-file via a named/namespace import** — `receiver.member()`
 *    where `receiver` is bound to an import; resolves the import's target
 *    file and looks up an exported symbol named `member` there.
 * 3. **Cross-file via a direct imported call** — `imported()` where the
 *    bare callee name itself is an imported binding.
 *
 * Unresolved calls (external packages, dynamic dispatch, anything the
 * heuristics above can't reach) are silently dropped — `stats.resolvedCalls`
 * reports how many of the total raw calls made it into the graph, the same
 * transparency signal a type-checked resolver would give for free.
 */
export function buildSymbolGraph(files: readonly FileEntry[], resolver: ModuleResolver): SymbolGraph {
  const allSymbols: CodeSymbol[] = [];
  const symbolsByFile = new Map<string, CodeSymbol[]>();
  const relPathByAbs = new Map<string, string>();

  for (const file of files) {
    allSymbols.push(...file.extraction.symbols);
    symbolsByFile.set(file.relPath, file.extraction.symbols);
    relPathByAbs.set(file.absPath, file.relPath);
  }

  const exportedByFile = buildExportedIndex(symbolsByFile);
  const edges: SymbolEdge[] = [];
  const edgeKeys = new Set<string>();
  let resolvedCalls = 0;

  function addEdge(source: string, target: string, kind: SymbolEdgeKind): void {
    const key = `${source}->${target}#${kind}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({ source, target, kind });
  }

  for (const symbol of allSymbols) {
    if (symbol.container) addEdge(symbol.container, symbol.id, "contains");
  }

  for (const file of files) {
    const byName = groupByName(file.extraction.symbols);
    const importByLocalName = new Map(file.extraction.imports.map((binding) => [binding.localName, binding]));

    for (const call of file.extraction.rawCalls) {
      const targets = resolveCall(call, file, byName, importByLocalName, exportedByFile, relPathByAbs, resolver);
      for (const targetId of targets) addEdge(call.fromSymbolId, targetId, "calls");
      if (targets.length > 0) resolvedCalls += 1;
    }
  }

  const symbolById = new Map(allSymbols.map((s) => [s.id, s]));
  for (const edge of edges) {
    if (edge.kind !== "calls") continue;
    const from = symbolById.get(edge.source);
    const to = symbolById.get(edge.target);
    if (from) from.fanOut += 1;
    if (to) to.fanIn += 1;
  }

  return { symbols: allSymbols, edges, stats: { symbols: allSymbols.length, edges: edges.length, resolvedCalls } };
}

function groupByName(symbols: readonly CodeSymbol[]): Map<string, CodeSymbol[]> {
  const map = new Map<string, CodeSymbol[]>();
  for (const symbol of symbols) {
    const list = map.get(symbol.name);
    if (list) list.push(symbol);
    else map.set(symbol.name, [symbol]);
  }
  return map;
}

/** file -> exported top-level symbol name -> symbol id. */
function buildExportedIndex(symbolsByFile: ReadonlyMap<string, CodeSymbol[]>): Map<string, Map<string, string>> {
  const index = new Map<string, Map<string, string>>();
  for (const [relPath, symbols] of symbolsByFile) {
    const map = new Map<string, string>();
    for (const symbol of symbols) {
      if (symbol.exported && symbol.container === null) map.set(symbol.name, symbol.id);
    }
    index.set(relPath, map);
  }
  return index;
}

function resolveCall(
  call: RawCall,
  file: FileEntry,
  sameFileByName: ReadonlyMap<string, CodeSymbol[]>,
  importByLocalName: ReadonlyMap<string, ImportBinding>,
  exportedByFile: ReadonlyMap<string, Map<string, string>>,
  relPathByAbs: ReadonlyMap<string, string>,
  resolver: ModuleResolver,
): string[] {
  const sameFile = sameFileByName.get(call.calleeName);
  if (sameFile && sameFile.length > 0) return sameFile.map((s) => s.id);

  const bindingName = call.receiverName ?? call.calleeName;
  const binding = importByLocalName.get(bindingName);
  if (!binding) return [];

  const targetAbsPath = resolver.resolve(file.absPath, binding.specifier);
  if (!targetAbsPath) return [];
  const targetRelPath = relPathByAbs.get(targetAbsPath);
  if (!targetRelPath) return [];

  const exported = exportedByFile.get(targetRelPath);
  if (!exported) return [];

  const memberName = call.receiverName ? call.calleeName : bindingName;
  const direct = exported.get(memberName);
  if (direct) return [direct];

  // `import x from "./mod"; x.thing()` (default export used as a namespace) — no exact name
  // to match against, since object-literal default exports aren't symbol-extracted. Fall back
  // to the sole export if there is exactly one, a reasonable guess for `export default class X`.
  if (exported.size === 1) return [[...exported.values()][0]!];
  return [];
}
