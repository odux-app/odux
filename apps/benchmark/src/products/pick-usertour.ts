// `pnpm --filter @odux/benchmark usertour:pick`: picks every step on every
// fixture and case page with Usertour's element picker, and writes what it
// saved to products/usertour/picks.json.
//
// Usertour's picker is OpenPicker (https://github.com/usertour/openpicker,
// MIT), a browser extension its builder calls through OpenPicker's SDK.
// This runs the extension itself, built from that repo, in Chromium, and
// asks it for each pick as the builder does: `pick({ url, screenshot:
// "none" })`. Its selector rules are left at their defaults, as for an
// author who doesn't configure it. The builder saves the selector the pick
// returns as the step's CSS selector, and nothing else.
//
// OPENPICKER_REPO names a checkout of that repo with the extension built
// (products/usertour/README.md says how).
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { build } from "esbuild";
import { chromium, type BrowserContext, type Page } from "playwright";
import { bundlePageScripts } from "../harness/bundle.ts";
import { fileFor, hosts, listFixtures, type Fixture } from "../fixtures.ts";
import { pageSettings } from "../harness/harness.ts";
import { marker } from "../results.ts";
import { picksFile, type Pick, type Picks } from "./picks.ts";

interface PickerWindow {
  op: {
    isAvailable(): Promise<boolean>;
    pick(options: {
      url: string;
      screenshot: "none";
    }): Promise<{ selector: string; matchCount: number }>;
  };
  picked?: { readonly ok: Pick } | { readonly error: string };
  restoreMarkers?: () => void;
}

const types: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

const repo = process.env.OPENPICKER_REPO;
if (!repo) throw new Error("Set OPENPICKER_REPO to a checkout of usertour/openpicker, built.");
const extension = path.join(repo, "packages/extension/.output/chrome-mv3");
const manifest = JSON.parse(await readFile(path.join(extension, "manifest.json"), "utf8")) as {
  version: string;
};
const commit = execFileSync("git", ["-C", repo, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();

// The SDK the builder imports, bundled for the page that asks for each pick.
const sdk = await build({
  entryPoints: [path.join(repo, "packages/sdk/src/index.ts")],
  bundle: true,
  write: false,
  format: "iife",
  globalName: "OpenPickerSDK",
  logLevel: "silent",
});
const asking =
  `<!doctype html><title>Asks for each pick</title><script>${sdk.outputFiles[0]?.text ?? ""}</script>` +
  `<script>window.op = OpenPickerSDK.createOpenpicker({ appName: "Usertour" });</script>`;
const askingHost = "picker.bench.test";

// The extension opens the page to pick on in a tab of its own, which
// Playwright can't serve from disk in time. So the pages are served over
// HTTP here, at the hosts the harness serves them under.
let serving: Fixture | undefined;
const server = http.createServer((request, response) => {
  void (async () => {
    const host = request.headers.host ?? "";
    if (host === askingHost) {
      response.writeHead(200, { "content-type": types[".html"] }).end(asking);
      return;
    }
    const file =
      serving && hosts.includes(host)
        ? await fileFor(serving, new URL(request.url ?? "/", `http://${host}`))
        : undefined;
    if (!file) {
      response.writeHead(404).end();
      return;
    }
    response
      .writeHead(200, {
        "content-type": types[path.extname(file)] ?? "application/octet-stream",
        "cache-control": "no-store",
      })
      .end(await readFile(file));
  })();
});
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
if (address === null || typeof address === "string") throw new Error("The server has no port.");

const scripts = await bundlePageScripts();
const profile = await mkdtemp(path.join(tmpdir(), "bench-pick-"));
const context = await chromium.launchPersistentContext(profile, {
  // An extension needs Chromium's new headless mode, which this channel is.
  channel: "chromium",
  headless: true,
  args: [
    `--disable-extensions-except=${extension}`,
    `--load-extension=${extension}`,
    `--host-resolver-rules=MAP *.bench.test 127.0.0.1:${address.port}`,
  ],
  ...pageSettings,
});

const pages: Record<string, Record<string, Pick | null>> = {};
try {
  // A fixture's -unstated version is the same page, which Usertour reads alike.
  for (const fixture of (await listFixtures()).filter(({ unstated }) => !unstated)) {
    serving = fixture;
    pages[fixture.name] = await pickOn(context, fixture);
  }
} finally {
  await context.close();
  server.close();
  await rm(profile, { recursive: true, force: true });
}
const picks: Picks = { picker: { name: "OpenPicker", version: manifest.version, commit }, pages };
await writeFile(picksFile, `${JSON.stringify(picks, null, 2)}\n`);
const all = Object.values(pages).flatMap((steps) => Object.values(steps));
console.log(
  `${all.length} steps on ${Object.keys(pages).length} pages: ${all.filter(Boolean).length} picked, ` +
    `${all.filter((pick) => pick === null).length} the picker can't pick. Written to ${picksFile}`,
);

/**
 * Picks every step on the fixture, as its author does: every step with the
 * page as it loads, and on a fixture virtualized as it loads, each step on
 * a row after scrolling to its row (`captureOn` in harness.ts).
 */
async function pickOn(
  context: BrowserContext,
  fixture: Fixture,
): Promise<Record<string, Pick | null>> {
  const source = await context.newPage();
  await source.goto(`http://${askingHost}/`);
  await source.waitForFunction(() => (window as unknown as PickerWindow).op.isAvailable());

  // The first pick opens the page in a tab, and every later one reuses it.
  let target: Page | undefined;
  const ask = async (): Promise<Page> => {
    await source.evaluate((url) => {
      const w = window as unknown as PickerWindow;
      delete w.picked;
      w.op.pick({ url, screenshot: "none" }).then(
        ({ selector, matchCount }) => (w.picked = { ok: { selector, matches: matchCount } }),
        (error: unknown) =>
          (w.picked = { error: String((error as { code?: string }).code ?? error) }),
      );
    }, fixture.url);
    if (!target) {
      target = await context.waitForEvent("page");
      await target.waitForLoadState("load");
      const declared = fixture.virtualizedOnLoad && fixture.declares.virtualize;
      if (declared) {
        await target.addScriptTag({ content: scripts.engine });
        await target.addScriptTag({ content: scripts.harness });
        await target.evaluate((list) => window.dapBench.virtualizeOnLoad(list), declared);
      }
    }
    await target.waitForFunction(() => !!document.querySelector("openpicker-ui")?.shadowRoot);
    return target;
  };

  const picked: Record<string, Pick | null> = {};
  try {
    const first = await ask();
    const { onPage, inFrames } = await first.evaluate((m) => {
      const names = (root: Document) =>
        Array.from(root.querySelectorAll(`[${m}]`), (element) => element.getAttribute(m) ?? "");
      const frames = Array.from(document.querySelectorAll("iframe")).flatMap((frame) =>
        frame.contentDocument ? names(frame.contentDocument) : [],
      );
      return { onPage: names(document), inFrames: frames };
    }, marker);
    const onRows = fixture.virtualizedOnLoad ? (fixture.declares.virtualize?.steps ?? []) : [];
    const order = [...onPage.filter((step) => !onRows.includes(step)), ...onRows];

    for (const [i, step] of order.entries()) {
      const page = i === 0 ? first : await ask();
      if (onRows.includes(step)) await page.evaluate((s) => window.dapBench.scrollToRow(s), step);
      picked[step] = await pick(source, page, step);
    }
    // The picker's script runs in the page's own document only, so nothing
    // inside an iframe can be pointed at. Usertour's docs say the same: "The
    // element picker currently picks elements on the page itself, not inside
    // a frame. For an element inside a frame, type its selector by hand."
    for (const step of inFrames) picked[step] = null;
    return picked;
  } finally {
    await target?.close();
    await source.close();
  }
}

/**
 * Picks one step's element in the tab the picker is open in, and returns
 * what the pick came to.
 *
 * The markers come off the page first. The picker's default rules take a
 * `data-*` attribute with a word for a value as a stable hook, so with the
 * markers on, every pick would come back as the marker itself.
 *
 * The click is sent to the element itself. The picker selects the element a
 * click lands on, and lets its user walk to any other from there, so which
 * element is selected is the author's choice, and the selector it then
 * makes depends on that element alone.
 */
async function pick(source: Page, page: Page, step: string): Promise<Pick> {
  await page.evaluate(
    async ([m, name]) => {
      const marked = Array.from(document.querySelectorAll(`[${m}]`), (element) => ({
        element,
        value: element.getAttribute(m) ?? "",
      }));
      const target = marked.find(({ value }) => value === name)?.element;
      if (!target) throw new Error(`No element is marked as step "${name}".`);
      for (const { element } of marked) element.removeAttribute(m);
      (window as unknown as PickerWindow).restoreMarkers = () => {
        for (const { element, value } of marked) element.setAttribute(m, value);
      };
      const box = target.getBoundingClientRect();
      const at = {
        bubbles: true,
        cancelable: true,
        composed: true,
        button: 0,
        clientX: box.left + box.width / 2,
        clientY: box.top + box.height / 2,
      };
      target.dispatchEvent(new MouseEvent("mousemove", at));
      await new Promise((resolve) => setTimeout(resolve, 50));
      target.dispatchEvent(new MouseEvent("click", at));
    },
    [marker, step] as const,
  );
  // The picker's panel shows the selector it made, with OK to confirm it.
  await page.waitForFunction(
    () => !!document.querySelector("openpicker-ui")?.shadowRoot?.querySelector("textarea")?.value,
  );
  await page.evaluate(() => {
    const panel = document.querySelector("openpicker-ui")?.shadowRoot;
    const ok = Array.from(panel?.querySelectorAll("button") ?? []).find(
      (button) => button.textContent?.trim() === "OK",
    );
    if (!ok) throw new Error("The picker's panel has no OK button.");
    ok.click();
  });
  await source.waitForFunction(() => (window as unknown as PickerWindow).picked !== undefined);
  const result = await source.evaluate(() => (window as unknown as PickerWindow).picked);
  await page.evaluate(() => (window as unknown as PickerWindow).restoreMarkers?.());
  if (!result || "error" in result) {
    throw new Error(`Picking step "${step}" failed: ${result ? result.error : "no result"}.`);
  }
  return result.ok;
}
