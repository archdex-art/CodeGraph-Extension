import { existsSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, resolve as resolvePath } from "node:path";

const RESOLVABLE_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"];

/** TypeScript's NodeNext convention: source imports "./foo.js" but only "foo.ts"/"foo.tsx" exists on disk. */
const JS_TO_TS_EXTENSIONS: Record<string, readonly string[]> = {
  ".js": [".ts", ".tsx"],
  ".jsx": [".tsx"],
  ".mjs": [".mts"],
  ".cjs": [".cts"],
};

/**
 * Resolves a relative import specifier to a file on disk, within a single
 * workspace root. Bare specifiers (npm packages) resolve to `undefined` —
 * this engine only builds a graph over the workspace's own code, treating
 * third-party packages as opaque (matching the "resolvedCalls" concept:
 * calls into node_modules are simply not part of the local call graph).
 */
export class ModuleResolver {
  resolve(fromAbsPath: string, specifier: string): string | undefined {
    if (!specifier.startsWith(".") && !isAbsolute(specifier)) return undefined;
    const base = isAbsolute(specifier) ? specifier : join(dirname(fromAbsPath), specifier);
    return this.resolveFileOrIndex(base);
  }

  private resolveFileOrIndex(base: string): string | undefined {
    return this.resolveAsFile(base) ?? this.resolveAsFile(join(base, "index"));
  }

  private resolveAsFile(base: string): string | undefined {
    const literal = this.tryFile(base);
    if (literal) return literal;

    for (const [jsExt, tsExts] of Object.entries(JS_TO_TS_EXTENSIONS)) {
      if (!base.endsWith(jsExt)) continue;
      const stem = base.slice(0, -jsExt.length);
      for (const tsExt of tsExts) {
        const swapped = this.tryFile(stem + tsExt);
        if (swapped) return swapped;
      }
    }

    for (const ext of RESOLVABLE_EXTENSIONS) {
      const candidate = this.tryFile(base + ext);
      if (candidate) return candidate;
    }
    return undefined;
  }

  private tryFile(candidate: string): string | undefined {
    return existsSync(candidate) && statSync(candidate).isFile() ? resolvePath(candidate) : undefined;
  }
}
