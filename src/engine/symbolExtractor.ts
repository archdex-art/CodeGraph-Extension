import { extname } from "node:path";
import ts from "typescript";
import type { CodeSymbol, SymbolKind } from "./types.js";
import { estimateComplexity } from "./complexity.js";

export interface ImportBinding {
  readonly localName: string;
  readonly specifier: string;
  /** Original exported name in the source module, `"default"`, or `"*"` for a namespace import. */
  readonly importedName: string;
}

export interface RawCall {
  /** Enclosing symbol id, or `${file}#<module>@0` for a call made at module top level. */
  readonly fromSymbolId: string;
  readonly calleeName: string;
  /** Receiver identifier for `a.b()` calls (i.e. `"a"`) when the receiver is a simple identifier — used to resolve namespace-import calls. */
  readonly receiverName: string | undefined;
  readonly line: number;
}

export interface FileExtraction {
  readonly symbols: CodeSymbol[];
  readonly rawCalls: RawCall[];
  readonly imports: ImportBinding[];
}

const EXTENSION_LANGUAGE: Record<string, string> = {
  ".ts": "typescript",
  ".tsx": "typescript",
  ".js": "javascript",
  ".jsx": "javascript",
  ".mjs": "javascript",
  ".cjs": "javascript",
};

export const SUPPORTED_EXTENSIONS = Object.keys(EXTENSION_LANGUAGE);

export function supportsFile(path: string): boolean {
  return SUPPORTED_EXTENSIONS.includes(extname(path));
}

const TAG_PATTERNS: ReadonlyArray<readonly [string, RegExp]> = [
  ["auth", /auth|login|session|token|jwt|oauth/i],
  ["db", /\bdb\b|database|query|\bsql\b|mongo|prisma|repository/i],
  ["http", /http|fetch|axios|request|route|controller|handler|endpoint/i],
  ["crypto", /crypto|hash|encrypt|decrypt|cipher/i],
  ["ui", /component|view|page|render/i],
];

/**
 * Parses one file with the TypeScript compiler and extracts, in a single
 * recursive walk: every top-level symbol (functions, classes + their
 * methods, interfaces, types, enums, exported constants, and
 * component-like functions in `.tsx`), every call expression found
 * anywhere (attributed to its lexically enclosing symbol via an explicit
 * stack, not a post-hoc range lookup), and every import binding (for
 * cross-file call resolution in the graph builder's second pass).
 *
 * Call resolution here is name-based, not type-checked (no full TS
 * program/checker is built — that would be far slower for a whole
 * workspace and isn't needed for architecture-level analysis). `a.b()`
 * resolves on the member name `b` alone; this can occasionally match the
 * wrong same-named method across unrelated classes, a documented,
 * accepted heuristic limitation of every graph-RAG-style tool that skips
 * full type resolution for speed.
 */
export function extractFile(relPath: string, absPath: string, content: string): FileExtraction {
  const ext = extname(absPath);
  const language = EXTENSION_LANGUAGE[ext] ?? "unknown";
  const scriptKind =
    ext === ".tsx" ? ts.ScriptKind.TSX : ext === ".jsx" ? ts.ScriptKind.JSX : ext === ".ts" ? ts.ScriptKind.TS : ts.ScriptKind.JS;

  const sourceFile = ts.createSourceFile(absPath, content, ts.ScriptTarget.Latest, true, scriptKind);
  const symbols: CodeSymbol[] = [];
  const rawCalls: RawCall[] = [];
  const imports: ImportBinding[] = [];
  const moduleSymbolId = `${relPath}#<module>@0`;
  const enclosingStack: string[] = [];

  const lineOf = (node: ts.Node): number => sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
  const endLineOf = (node: ts.Node): number => sourceFile.getLineAndCharacterOfPosition(node.getEnd()).line + 1;

  function pushSymbol(name: string, kind: SymbolKind, node: ts.Node, exported: boolean, container: string | null): string {
    const startLine = lineOf(node);
    const finishLine = Math.max(startLine, endLineOf(node));
    const id = `${relPath}#${name}@${startLine}`;
    symbols.push({
      id,
      name,
      kind,
      file: relPath,
      line: startLine,
      endLine: finishLine,
      signature: extractSignature(node, sourceFile),
      doc: extractDoc(node, sourceFile),
      exported,
      language,
      loc: finishLine - startLine + 1,
      complexity: estimateComplexity(node),
      container,
      fanIn: 0,
      fanOut: 0,
      issues: 0,
      tags: deriveTags(name, relPath),
    });
    return id;
  }

  function withEnclosing(id: string, body: () => void): void {
    enclosingStack.push(id);
    body();
    enclosingStack.pop();
  }

  function visit(node: ts.Node, containerId: string | null): void {
    if (ts.isFunctionDeclaration(node) && node.name) {
      const kind: SymbolKind = isComponentLike(node, relPath) ? "component" : "function";
      const id = pushSymbol(node.name.text, kind, node, isExported(node), containerId);
      withEnclosing(id, () => ts.forEachChild(node, (child) => visit(child, containerId)));
      return;
    }

    if (ts.isClassDeclaration(node) && node.name) {
      const classId = pushSymbol(node.name.text, "class", node, isExported(node), containerId);
      for (const member of node.members) {
        if (ts.isMethodDeclaration(member) || ts.isConstructorDeclaration(member) || ts.isGetAccessor(member) || ts.isSetAccessor(member)) {
          const memberName = ts.isConstructorDeclaration(member) ? "constructor" : memberIdentifierName(member.name);
          if (!memberName) continue;
          const isPrivate = hasModifier(member, ts.SyntaxKind.PrivateKeyword);
          const methodId = pushSymbol(memberName, "method", member, !isPrivate, classId);
          withEnclosing(methodId, () => ts.forEachChild(member, (child) => visit(child, classId)));
        } else {
          ts.forEachChild(member, (child) => visit(child, classId));
        }
      }
      return;
    }

    if (ts.isInterfaceDeclaration(node)) {
      pushSymbol(node.name.text, "interface", node, isExported(node), containerId);
      return;
    }
    if (ts.isTypeAliasDeclaration(node)) {
      pushSymbol(node.name.text, "type", node, isExported(node), containerId);
      return;
    }
    if (ts.isEnumDeclaration(node)) {
      pushSymbol(node.name.text, "enum", node, isExported(node), containerId);
      return;
    }

    if (ts.isVariableStatement(node)) {
      const exported = isExported(node);
      for (const decl of node.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name) || !decl.initializer) continue;
        const name = decl.name;
        const initializer = decl.initializer;
        if (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer)) {
          const looksLikeComponent = isComponentLike(initializer, relPath) || (/\.tsx$/.test(relPath) && /^[A-Z]/.test(name.text));
          const kind: SymbolKind = looksLikeComponent ? "component" : "function";
          const id = pushSymbol(name.text, kind, decl, exported, containerId);
          withEnclosing(id, () => ts.forEachChild(initializer, (child) => visit(child, containerId)));
        } else {
          if (exported && containerId === null) pushSymbol(name.text, "constant", decl, true, containerId);
          ts.forEachChild(initializer, (child) => visit(child, containerId));
        }
      }
      return;
    }

    if (ts.isCallExpression(node)) {
      const info = calleeInfoOf(node.expression);
      if (info) {
        rawCalls.push({
          fromSymbolId: enclosingStack.length > 0 ? enclosingStack[enclosingStack.length - 1]! : moduleSymbolId,
          calleeName: info.name,
          receiverName: info.receiver,
          line: lineOf(node),
        });
      }
    }

    ts.forEachChild(node, (child) => visit(child, containerId));
  }

  for (const statement of sourceFile.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      collectImportBindings(statement, statement.moduleSpecifier.text, imports);
    }
    visit(statement, null);
  }

  return { symbols, rawCalls, imports };
}

function memberIdentifierName(name: ts.PropertyName | undefined): string | undefined {
  return name && ts.isIdentifier(name) ? name.text : undefined;
}

function hasModifier(node: ts.Node, kind: ts.SyntaxKind): boolean {
  const modifiers = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
  return modifiers?.some((m) => m.kind === kind) ?? false;
}

function isExported(node: ts.Node): boolean {
  return hasModifier(node, ts.SyntaxKind.ExportKeyword);
}

function calleeInfoOf(expr: ts.LeftHandSideExpression): { name: string; receiver: string | undefined } | undefined {
  if (ts.isIdentifier(expr)) return { name: expr.text, receiver: undefined };
  if (ts.isPropertyAccessExpression(expr)) {
    const receiver = ts.isIdentifier(expr.expression) ? expr.expression.text : undefined;
    return { name: expr.name.text, receiver };
  }
  return undefined;
}

function isComponentLike(node: ts.Node, relPath: string): boolean {
  if (!/\.tsx$/.test(relPath)) return false;
  let found = false;
  function check(n: ts.Node): void {
    if (found) return;
    if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n) || ts.isJsxFragment(n)) {
      found = true;
      return;
    }
    ts.forEachChild(n, check);
  }
  check(node);
  return found;
}

function extractSignature(node: ts.Node, sourceFile: ts.SourceFile): string {
  const full = node.getText(sourceFile);
  const braceIndex = full.indexOf("{");
  const raw = braceIndex >= 0 ? full.slice(0, braceIndex) : full;
  return raw.replace(/\s+/g, " ").trim().slice(0, 200);
}

function extractDoc(node: ts.Node, sourceFile: ts.SourceFile): string | null {
  const fullText = sourceFile.getFullText();
  const ranges = ts.getLeadingCommentRanges(fullText, node.getFullStart());
  if (!ranges || ranges.length === 0) return null;
  const last = ranges[ranges.length - 1]!;
  const raw = fullText.slice(last.pos, last.end);
  if (!raw.startsWith("/**")) return null;
  const cleaned = raw
    .replace(/^\/\*\*|\*\/$/g, "")
    .split("\n")
    .map((line) => line.replace(/^\s*\*\s?/, "").trim())
    .filter(Boolean)
    .join(" ")
    .slice(0, 300);
  return cleaned.length > 0 ? cleaned : null;
}

function deriveTags(name: string, relPath: string): string[] {
  const haystack = `${name} ${relPath}`;
  const tags: string[] = [];
  for (const [tag, pattern] of TAG_PATTERNS) {
    if (pattern.test(haystack)) tags.push(tag);
  }
  if (/\.(test|spec)\.[jt]sx?$/.test(relPath) || /(^|\/)(__tests__|tests?)\//.test(relPath)) tags.push("test");
  return tags;
}

function collectImportBindings(statement: ts.ImportDeclaration, specifier: string, imports: ImportBinding[]): void {
  const clause = statement.importClause;
  if (!clause) return;
  if (clause.name) imports.push({ localName: clause.name.text, specifier, importedName: "default" });
  const bindings = clause.namedBindings;
  if (bindings && ts.isNamespaceImport(bindings)) imports.push({ localName: bindings.name.text, specifier, importedName: "*" });
  if (bindings && ts.isNamedImports(bindings)) {
    for (const element of bindings.elements) {
      const importedName = element.propertyName ? element.propertyName.text : element.name.text;
      imports.push({ localName: element.name.text, specifier, importedName });
    }
  }
}
