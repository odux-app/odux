import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { build, type BuildOptions } from "esbuild";

/** The scripts injected into each fixture page before it loads. */
export interface PageScripts {
  /**
   * The engine's whole API, engine-web with engine-core, minified as the
   * runtime will ship it. Capture is in it, which the snippet won't load,
   * because the benchmark's pages capture as well as resolve.
   */
  readonly engine: string;
  /** SHA-256 of `engine`, so results name the build they measured. */
  readonly engineHash: string;
  /** The harness's side of the page, unminified so its errors read. */
  readonly harness: string;
}

/**
 * What the harness's bundle needs to build Selenium IDE's recorder, copied
 * unchanged into vendor/selenium-ide: a path to reach it by, since the type
 * check is kept out of its code (src/page/baselines/tools.d.ts), and the
 * `process.env.NODE_ENV` its utils.ts reads, which a browser has none of.
 * The engine's bundle gets neither, so its hash stays the engine's own.
 */
const testTools = {
  alias: { "selenium-ide": fileURLToPath(new URL("../../vendor/selenium-ide", import.meta.url)) },
  define: { "process.env.NODE_ENV": '"production"' },
};

export async function bundlePageScripts(): Promise<PageScripts> {
  const [engine, harness] = await Promise.all([
    bundle("../page/engine.ts", "dapEngine", true),
    bundle("../page/index.ts", "dapBench", false, testTools),
  ]);
  return { engine, engineHash: createHash("sha256").update(engine).digest("hex"), harness };
}

async function bundle(
  entry: string,
  globalName: string,
  minify: boolean,
  options: Pick<BuildOptions, "alias" | "define"> = {},
): Promise<string> {
  const { outputFiles } = await build({
    ...options,
    entryPoints: [fileURLToPath(new URL(entry, import.meta.url))],
    bundle: true,
    write: false,
    format: "iife",
    globalName,
    // Playwright runs an init script inside a function, so the bundle's
    // top-level `var` wouldn't reach the page's scripts on its own.
    footer: { js: `globalThis.${globalName} = ${globalName};` },
    minify,
    platform: "browser",
    logLevel: "silent",
  });
  const [output] = outputFiles;
  if (!output) throw new Error(`esbuild wrote nothing for ${entry}`);
  return output.text;
}
