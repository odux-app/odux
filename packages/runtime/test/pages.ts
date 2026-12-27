import { join } from "node:path";
import { build } from "esbuild";
import type { Plugin } from "vitest/config";
import { buildSnippet } from "../snippet/build.ts";
import { base, installedPage as installedAt, snippetFolder, tamperedFolder } from "./where.ts";

// The pages a test loads in an iframe from the test server.
//
// One is under a real Content-Security-Policy header. A policy is the page's
// own, so the tests' page can't hold one for the runtime alone, and one set
// in a `<meta>` tag isn't what a customer's server sends.
//
// Another is an app's page with an address of its own, for what reads the
// address: a page a test writes into an iframe has none.
//
// The last is a customer's page with the snippet installed: one script tag
// in its `<head>`, which loads the loader as the build makes it
// (snippet/build.ts), under a policy that allows what an installed snippet
// needs and nothing more.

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

/**
 * An empty page, served at every address under `app/`, as a single-page
 * app's server answers every route with the one page. A test fills it in and
 * moves it from route to route, and a reload finds it again.
 */
const appPage = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>An app</title>
  </head>
  <body></body>
</html>
`;

/** The nonce of the page whose policy allows scripts by nonce alone. */
const nonce = "b2R1eC10ZXN0LXBhZ2U";

/**
 * What a policy has to allow for an installed snippet, by how the page
 * allows its scripts: by their host, or by a nonce on each tag. The host
 * here is the test server's own, which serves the loader, the runtime and
 * the stand-in for the API. Styles are allowed from nowhere: the runtime's
 * go in as stylesheets its root adopts.
 */
const installPolicies: Readonly<Record<string, string>> = {
  host: "default-src 'none'; script-src 'self'; connect-src 'self'",
  nonce: `default-src 'none'; script-src 'nonce-${nonce}'; connect-src 'self'`,
};

/**
 * What an installed page loads before the snippet, to hear what its policy
 * refuses and what is thrown into it from the first moment. Plain
 * JavaScript, served as it is.
 */
const watchScript = `
window.oduxRefused = [];
window.oduxThrown = [];
document.addEventListener("securitypolicyviolation", function (event) {
  window.oduxRefused.push(event.effectiveDirective + " " + event.blockedURI);
});
window.addEventListener("error", function (event) {
  window.oduxThrown.push(String(event.message));
});
window.addEventListener("unhandledrejection", function (event) {
  window.oduxThrown.push(String(event.reason));
});
`;

/** What an attribute of the installed page's tag may hold: an install key, or the stand-in API's address. */
const plain = /^[A-Za-z0-9_:/.-]*$/;

/**
 * A customer's page with the snippet installed in its `<head>`, asking the
 * API at `api` with the key `key`. Undefined where the address asks for a
 * policy that isn't one of the two, or for a tag that isn't plain.
 */
function installedPage(asked: URLSearchParams): Served | undefined {
  const policy = installPolicies[asked.get("policy") ?? "host"];
  const key = asked.get("key") ?? "";
  const api = asked.get("api") ?? "";
  if (policy === undefined || !plain.test(key) || !plain.test(api)) return undefined;
  const allowed = asked.get("policy") === "nonce" ? ` nonce="${nonce}"` : "";
  return {
    type: "text/html",
    policy,
    body: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>A customer's page with the snippet installed</title>
    <script src="${base}watch.js"${allowed}></script>
    <script async src="${snippetFolder}loader.js" data-odux-key="${key}" data-odux-api="${api}"${allowed}></script>
  </head>
  <body>
    <p id="text">A customer's page.</p>
  </body>
</html>
`,
  };
}

/**
 * The runtime's files of the builds so far, by name. The loader is built
 * each time it is asked for, so a run never tests an older build, and the
 * runtime's file it names is the one built with it.
 */
const runtimes = new Map<string, string>();

async function loaderScript(): Promise<string> {
  const { loader, runtime } = await buildSnippet();
  runtimes.set(runtime.name, runtime.text);
  return loader.text;
}

interface Served {
  readonly type: string;
  readonly body: string;
  /** The page's Content Security Policy, where it has one. */
  readonly policy?: string;
}

/** What each path serves, or undefined for a path that isn't one of the pages. */
async function serve(path: string, asked: URLSearchParams): Promise<Served | undefined> {
  if (path.startsWith(`${base}app/`)) return { type: "text/html", body: appPage };
  for (const folder of [snippetFolder, tamperedFolder]) {
    if (!path.startsWith(folder)) continue;
    const name = path.slice(folder.length);
    if (name === "loader.js") return { type: "text/javascript", body: await loaderScript() };
    const runtime = runtimes.get(name);
    if (runtime === undefined) return undefined;
    const added = folder === tamperedFolder ? "\n;window.oduxTampered = true;" : "";
    return { type: "text/javascript", body: runtime + added };
  }
  switch (path) {
    case installedAt:
      return installedPage(asked);
    case `${base}watch.js`:
      return { type: "text/javascript", body: watchScript };
    case `${base}boot.js`:
      return { type: "text/javascript", body: await bootScript(), policy: strictPolicy };
    case `${base}strict.html`:
      return { type: "text/html", body: strictPage, policy: strictPolicy };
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
        const url = new URL(request.url ?? "", "http://test");
        serve(url.pathname, url.searchParams).then((served) => {
          if (served === undefined) {
            next();
            return;
          }
          response.statusCode = 200;
          response.setHeader("Content-Type", `${served.type}; charset=utf-8`);
          if (served.policy !== undefined) {
            response.setHeader("Content-Security-Policy", served.policy);
          }
          response.setHeader("Cache-Control", "no-store");
          response.end(served.body);
        }, next);
      });
    },
  };
}
