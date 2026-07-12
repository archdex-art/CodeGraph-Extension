import * as esbuild from "esbuild";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const watch = process.argv.includes("--watch");

/**
 * Bundles the extension entry point into a single bundle/extension.js —
 * kept separate from tsc's dist/ (used only for type-checking). `main` in
 * package.json points here, so the same self-contained artifact runs
 * whether launched via F5 or installed from a packaged .vsix. `vscode`
 * stays external (provided by the extension host at runtime); everything
 * else is bundled since there's no other workspace package to keep
 * external here (unlike a monorepo, this is a single focused extension).
 */
const options = {
  entryPoints: [join(here, "src", "extension.ts")],
  bundle: true,
  outfile: join(here, "bundle", "extension.js"),
  format: "cjs",
  platform: "node",
  target: "node18",
  external: ["vscode"],
  minify: !watch,
  sourcemap: watch,
};

if (watch) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  console.log("watching...");
} else {
  await esbuild.build(options);
  console.log("bundled ->", options.outfile);
}
