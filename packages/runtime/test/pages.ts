import { join } from "node:path";
import { build } from "esbuild";
import type { Plugin } from "vitest/config";

// The pages a test loads in an iframe from the test server, each under a real
// Content-Security-Policy header. A policy is the page's own, so the tests'
// page can't hold one for the runtime alone, and one set in a `<meta>` tag
// isn't what a customer's server sends.

/** Where the pages are served, below the test server's own address. */
const base = "/odux-test-pages/";

/**
 * A strict policy: scripts and styles from the page's own origin and nothing
 * else. No `unsafe-inline` and no `unsafe-eval`, so an inline script, a
 * `<style>` element, a `style` attribute and `eval` are all refused.
 */
const strictPolicy = "default-src 'none'; script-src 'self'; style-src 'self'";

/**
 * The runtime with what mounts it (pages/boot.ts), as one classic script,
 * which is what a customer's page loads. Bundled on each request, so a run
 * never tests an older build.
 */
async function bootScript(): Promise<string> {
  const result = await build({
    entryPoints: [join(import.meta.dirname, "pages/boot.ts")],
    bundle: true,
    format: "iife",
    platform: "browser",
    write: false,
    logLevel: "silent",
  });
  return result.outputFiles[0]?.text ?? "";
}

/** A page that loads the runtime in its `<head>`, before there is a `<body>`. */
const strictPage = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>A page under a strict Content Security Policy</title>
    <script src="${base}boot.js"></script>
  </head>
  <body>
    <p id="text">A customer's page.</p>
  </body>
</html>
`;

/** What each path serves, or undefined for a path that isn't one of the pages. */
async function serve(path: string): Promise<{ type: string; body: string } | undefined> {
  switch (path) {
    case `${base}boot.js`:
      return { type: "text/javascript", body: await bootScript() };
    case `${base}strict.html`:
      return { type: "text/html", body: strictPage };
    default:
      return undefined;
  }
}

/** Serves the test pages from the server the tests run on, so they share its origin. */
export function testPages(): Plugin {
  return {
    name: "odux:test-pages",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        serve((request.url ?? "").split("?")[0] ?? "").then((served) => {
          if (served === undefined) {
            next();
            return;
          }
          response.statusCode = 200;
          response.setHeader("Content-Type", `${served.type}; charset=utf-8`);
          response.setHeader("Content-Security-Policy", strictPolicy);
          response.setHeader("Cache-Control", "no-store");
          response.end(served.body);
        }, next);
      });
    },
  };
}
