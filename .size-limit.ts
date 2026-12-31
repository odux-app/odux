// Bundle budgets, checked in CI by `pnpm size`. Each entry is bundled by
// esbuild, minified and gzipped, and the build fails over its limit. An entry
// with no limit is only printed.
//
// If a change pushes a bundle over, flag it in the PR. Don't raise the limit
// without agreeing it first, as the snippet's engine's was on 18 and 19 Nov
// 2026.
import type { BuildOptions, Metafile, Plugin } from "esbuild";
import type { SizeLimitConfig } from "size-limit";
import {
  buildSnippet,
  builtName,
  loaderSyntax,
  runtimeBrowsers,
} from "./packages/runtime/snippet/build.ts";

// What the build writes into the loader: the name and the hash of the
// runtime's file as it is built now, and the engine's version. So the loader
// bundled here is the file a customer's page loads, byte for byte, in the
// syntax the build writes it in (loaderSyntax). What is printed for an entry
// is 32 B under its file: size-limit takes off what an empty bundle gzips to.
const { runtime, engine } = await buildSnippet();
const built = JSON.stringify({ file: runtime.name, integrity: runtime.integrity, engine });

export default [
  {
    name: "The engine the snippet loads: anchor, with engine-core bundled in",
    path: "packages/engine-web/size-limit-snippet-entry.ts",
    // The engine's share of the runtime's 45 kB, measured on what the end
    // user's snippet loads: it anchors a stored fingerprint and never
    // captures one (agreed 15 Nov 2026, ODUX-118). The first limit, 14 kB,
    // assumed the engine would grow by about 0.15 kB a PR. The twelve engine
    // PRs from 15 to 18 Nov did, 10.28 to 11.72 kB, but reading the page's
    // route took more: ODUX-149 and ODUX-150 read Next.js's template when a
    // step is looked for, and ODUX-151 every other router's, and asked Vue
    // Router and React Router 5 which of their routes serves a path, which
    // brought it to 16.29 kB. Raised to 18 kB on 18 Nov 2026, and reached on
    // 19 Nov, at 17.99 kB, with fourteen engine tickets still open.
    //
    // Raised to 26 kB on 19 Nov 2026, with the runtime's budget raised from
    // 30 to 45 kB: a limit reached within days of
    // being set holds the next fix for a broken step to a size argument,
    // where the product is meant to beat every competitor at finding the
    // element. The 8 kB left is about what the engine grew from 15 to 19
    // Nov. Usertour 0.8.5 loads 278 kB gzipped on every page, measured the
    // same day, so 45 kB is still a sixth of it.
    //
    // The cost is the rest of the runtime's share: 19 kB for the renderer,
    // player, flow cache, telemetry and loader. So the tooltip places itself
    // and follows its element in 0.8 kB of its own, where Floating UI with
    // the middleware a tooltip needs is 7.1 kB and with flip and shift alone
    // 5.5 kB (measured 23 Dec 2026). The loader below gives some of the
    // engine's share back: it loads the engine only where a flow could
    // play. Loading only the reader of the app's own router would give back
    // about 1 kB of the 2.2 kB the routers' readers take, for one more
    // request on every page, so the snippet carries them all (measured
    // 27 Dec 2026).
    limit: "26 kB",
    gzip: true,
    modifyEsbuildConfig: (config: BuildOptions) => ({
      ...config,
      plugins: [refuseZod("the snippet's engine")],
    }),
  },
  {
    name: "The loader: all a page loads where its user has no guide to see",
    path: "packages/runtime/snippet/loader.ts",
    // What a customer's script tag loads on every page view, and most page
    // views have no guide to show: it asks the API for the page's flows and
    // loads the rest only where one could play. Set at 1.2 kB on 27 Dec
    // 2026, when it measured 971 B, and raised to 1.4 kB the same day, when
    // it began to ask again while a page stays open and measured 1.27 kB
    // (ODUX-205): a flow published or taken down has to reach a page that
    // loaded no runtime, so the asking is the loader's, with its wait, its
    // rule for a page in the background, the limit on a request's time and
    // the name of the flows the page has. Since that day it also checks the
    // browser first and loads nothing below the floor
    // (packages/runtime/src/loader/floor.ts), at 1.31 kB. Written in the syntax of
    // 2019, for browsers two years older, it is 94 B more, which is 5 B over
    // this limit. Its share is part of the runtime's 45 kB below, not on top
    // of it.
    limit: "1.4 kB",
    gzip: true,
    modifyEsbuildConfig: (config: BuildOptions) => ({
      ...config,
      target: loaderSyntax,
      define: { [builtName]: built },
      plugins: [refuseZod("the loader")],
    }),
  },
  {
    name: "The whole runtime: everything the snippet loads",
    // The loader, and the file it loads where the user has a flow: the
    // engine, the player and everything that draws. The two files as the
    // build makes them (packages/runtime/snippet/build.ts), added up.
    path: ["packages/runtime/snippet/loader.ts", "packages/runtime/snippet/runtime.ts"],
    // All of it, the engine's share above included. It is the number a
    // buyer compares, and the first note above has how it was set. Held
    // from the runtime's first day, so that a change which takes it over is
    // seen in its own PR and not at the end.
    limit: "45 kB",
    gzip: true,
    // One build makes both files here, so both are written in the runtime's
    // syntax. The loader's own is older, and its file is the same bytes in
    // either while its source uses nothing newer than its own, as now. The
    // runtime's file comes out 9 B larger here than from the build: the
    // minifier names things differently beside the loader's values.
    modifyEsbuildConfig: (config: BuildOptions) => ({
      ...config,
      target: runtimeBrowsers,
      define: { [builtName]: built },
      plugins: [refuseZod("the runtime")],
    }),
  },
  {
    name: "The engine's whole API, with capture: engine-web and engine-core",
    path: "packages/engine-web/size-limit-entry.ts",
    // No limit. Capture runs in the extension, which has no size budget. Its
    // size is printed on every run so that it doesn't grow unwatched.
    gzip: true,
    modifyEsbuildConfig: (config: BuildOptions) => ({
      ...config,
      plugins: [refuseZod("engine-web")],
    }),
  },
] satisfies SizeLimitConfig;

/**
 * Fails the build by name if any file from Zod is in the bundle. Zod alone is
 * 93 kB gzipped, twice the runtime's whole budget, so nothing in the
 * runtime parses with it. The boundary tests in engine-core, engine-web and
 * runtime catch a value import from flow-schema; this catches anything that gets
 * past them, and says "Zod" instead of only an over-budget number.
 */
function refuseZod(bundle: string): Plugin {
  const isZod = (file: string) => /(^|\/)node_modules\/zod\//.test(file);
  return {
    name: "refuse-zod",
    setup(build) {
      build.onEnd(({ metafile }) => {
        if (!metafile) return;
        // A file Zod's code was tree-shaken out of contributes 0 bytes.
        const bundled = new Set(
          Object.values(metafile.outputs).flatMap(({ inputs }) =>
            Object.keys(inputs).filter((file) => (inputs[file]?.bytesInOutput ?? 0) > 0),
          ),
        );
        const chain = importChain(metafile, (file) => isZod(file) && bundled.has(file));
        if (!chain) return;
        // Zod's own files import each other; name the package once.
        const through = [...chain.slice(0, chain.findIndex(isZod)), "zod"].join(" → ");
        return {
          errors: [
            {
              text:
                `Zod is in ${bundle}'s bundle, through ${through}. ` +
                "Import flow-schema types with `import type`, and values only " +
                "from @odux/flow-schema/values, which imports nothing.",
            },
          ],
        };
      });
    },
  };
}

/** The shortest chain of imports from an entry point to a file that matches. */
function importChain(metafile: Metafile, matches: (file: string) => boolean) {
  const entries = Object.values(metafile.outputs).flatMap(({ entryPoint }) => entryPoint ?? []);
  const importedBy = new Map<string, string | undefined>(entries.map((file) => [file, undefined]));
  // Breadth first: files pushed onto the queue are visited by this same loop.
  const queue = [...entries];
  for (const file of queue) {
    if (matches(file)) {
      const chain = [file];
      for (let from = importedBy.get(file); from !== undefined; from = importedBy.get(from)) {
        chain.unshift(from);
      }
      return chain;
    }
    for (const { path, external } of metafile.inputs[file]?.imports ?? []) {
      if (external || importedBy.has(path)) continue;
      importedBy.set(path, file);
      queue.push(path);
    }
  }
  return undefined;
}
