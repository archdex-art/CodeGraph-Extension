import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, sep } from "node:path";
import { matchesAnyGlob } from "./glob.js";

export interface ScannedFile {
  readonly absPath: string;
  readonly relPath: string; // workspace-relative, POSIX separators
}

export interface ScanFilesOptions {
  readonly extensions: readonly string[]; // e.g. [".ts", ".tsx"]
  readonly excludeGlobs: readonly string[];
  readonly maxFiles: number;
  /** Files larger than this (bytes) are skipped entirely — avoids parsing generated/data blobs that slipped past excludes. */
  readonly maxFileSizeBytes?: number;
}

export interface ScanFilesResult {
  readonly files: ScannedFile[];
  readonly truncated: boolean;
  readonly skippedLargeFiles: number;
}

/**
 * Iteratively walks `root`, pruning excluded directories before
 * descending into them (so `**\/node_modules/**` skips the whole subtree
 * in O(1), never opening a single file inside it — the difference between
 * scanning a repo in milliseconds and minutes). Symlinks are not
 * followed, to avoid infinite loops on a cyclic link.
 */
export function scanFiles(root: string, options: ScanFilesOptions): ScanFilesResult {
  const maxFileSizeBytes = options.maxFileSizeBytes ?? 2 * 1024 * 1024;
  const files: ScannedFile[] = [];
  let truncated = false;
  let skippedLargeFiles = 0;
  const stack: string[] = [root];

  outer: while (stack.length > 0) {
    const dir = stack.pop()!;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      const absPath = join(dir, entry.name);
      const relPath = toPosixRelative(root, absPath);

      if (entry.isSymbolicLink()) continue;

      if (entry.isDirectory()) {
        if (matchesAnyGlob(relPath, options.excludeGlobs)) continue;
        stack.push(absPath);
        continue;
      }

      if (!entry.isFile()) continue;
      if (!options.extensions.includes(extname(entry.name))) continue;
      if (matchesAnyGlob(relPath, options.excludeGlobs)) continue;

      const stats = statSafe(absPath);
      if (stats && stats.size > maxFileSizeBytes) {
        skippedLargeFiles += 1;
        continue;
      }

      if (files.length >= options.maxFiles) {
        truncated = true;
        break outer;
      }
      files.push({ absPath, relPath });
    }
  }

  return { files, truncated, skippedLargeFiles };
}

export function readFileText(absPath: string): string | undefined {
  try {
    return readFileSync(absPath, "utf8");
  } catch {
    return undefined;
  }
}

export function statSafe(absPath: string): ReturnType<typeof statSync> | undefined {
  try {
    return statSync(absPath);
  } catch {
    return undefined;
  }
}

function toPosixRelative(root: string, absPath: string): string {
  const rel = absPath.slice(root.length).replace(/^[/\\]+/, "");
  return rel.split(sep).join("/");
}
