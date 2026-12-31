// Builds the two files of the snippet: the loader a customer's script tag
// loads, and the runtime the loader loads where the user has a flow to see.
//
// The runtime's file is built first. Its hash goes into its name and into
// the loader, which loads that file by that name and tells the browser to
// run it only if its bytes have that hash. So:
//
// - a file once served is never changed: a release writes a file with
//   another name, and a loader built before it goes on asking for its own;
// - whoever serves the files can let browsers keep the runtime's for good,
//   and has to serve both with `Access-Control-Allow-Origin`, since a browser
//   checks a file from another origin against its hash only then;
// - a customer who pins the loader, by an address that keeps serving that
//   build and an integrity hash of their own (`integrity` below), has pinned
//   the runtime with it.
//
// Nothing here serves or publishes the files.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { build, type BuildOptions } from "esbuild";
import type { Built } from "../src/loader/built.ts";

/** One file of the snippet. */
export interface SnippetFile {
  /** The name it is served under, beside the other. */
  readonly name: string;
  readonly text: string;
  /** The hash of its bytes, as a script tag's `integrity` holds it: `sha384-…`. */
  readonly integrity: string;
}

/** The snippet, built. */
export interface Snippet {
  /** What a customer's script tag loads: `loader.js`. */
  readonly loader: SnippetFile;
  /** What the loader loads: `runtime.<the start of its hash>.js`. */
  readonly runtime: SnippetFile;
  /** The version of the engine in the runtime's file, which the loader tells the API. */
  readonly engine: string;
}

export interface SnippetOptions {
  /**
   * The file the runtime's is built from, where a page needs more than a
   * customer's gets, as a test's page that keeps what the engine said of
   * each step. The runtime's own (runtime.ts) when left out.
   */
  readonly runtime?: string;
  /** Whether the files are minified, as the ones a customer loads are. True when left out. */
  readonly minify?: boolean;
}

const here = import.meta.dirname;

/** The name of the loader's file. */
export const loaderName = "loader.js";

/**
 * The version of the engine the runtime's file is built from: engine-web's,
 * which engine-core and flow-schema share.
 */
export function engineVersion(): string {
  const { version } = JSON.parse(
    readFileSync(join(here, "../../engine-web/package.json"), "utf8"),
  ) as { version: string };
  return version;
}

/** How both files are bundled: each as one classic script, which a script tag with no `type` loads. */
export const bundling = {
  bundle: true,
  format: "iife",
  platform: "browser",
  write: false,
  logLevel: "silent",
} satisfies BuildOptions;

/**
 * The syntax the loader's file is written in, whatever its source uses: that
 * of 2020, which every browser since Chrome 80, Firefox 74 and Safari 13.1
 * reads, all of February and March 2020.
 *
 * The loader checks the browser before it does anything else
 * (src/loader/floor.ts), and a browser gets as far as that check only in a file it
 * can read. So this is older than the floor: a browser between the two
 * reads the file, fails the check and loads nothing, with nothing in its
 * console. One older than this can't read the file, and says so in its
 * console once, as it does of any script of the last years.
 *
 * Going lower costs every page view: written in the syntax of 2019, which
 * Chrome 66, Firefox 58 and Safari 11.1 read, the file is 0.1 kB larger
 * gzipped, a thirteenth of it.
 */
export const loaderSyntax = "es2020";

/**
 * The browsers the runtime's file is written for: the floor (src/loader/floor.ts),
 * since the loader loads it nowhere else. Syntax one of them can't read is
 * written out in what they all can, so a newer way to write something never
 * reaches a browser at the floor as a file it can't run.
 */
export const runtimeBrowsers = ["chrome92", "edge92", "firefox101", "safari16.4"];

/** What stands for the build's values in the loader's source (loader.ts). */
export const builtName = "ODUX_BUILT";

async function bundle(entry: string, options: BuildOptions): Promise<string> {
  const result = await build({ ...bundling, ...options, entryPoints: [entry] });
  return result.outputFiles?.[0]?.text ?? "";
}

const digest = (text: string, encoding: "base64" | "hex"): string =>
  createHash("sha384").update(text).digest(encoding);

const integrityOf = (text: string): string => `sha384-${digest(text, "base64")}`;

/** Builds the loader and the runtime it loads. */
export async function buildSnippet(options: SnippetOptions = {}): Promise<Snippet> {
  const minify = options.minify ?? true;
  const engine = engineVersion();

  const runtimeText = await bundle(options.runtime ?? join(here, "runtime.ts"), {
    minify,
    target: runtimeBrowsers,
  });
  const runtime: SnippetFile = {
    name: `runtime.${digest(runtimeText, "hex").slice(0, 16)}.js`,
    text: runtimeText,
    integrity: integrityOf(runtimeText),
  };

  const built: Built = { file: runtime.name, integrity: runtime.integrity, engine };
  const loaderText = await bundle(join(here, "loader.ts"), {
    minify,
    target: loaderSyntax,
    define: { [builtName]: JSON.stringify(built) },
  });
  return {
    loader: { name: loaderName, text: loaderText, integrity: integrityOf(loaderText) },
    runtime,
    engine,
  };
}
