// The capture-version check: what capture made of every step on every page,
// stored once per version of the capture rules, so a change to capture's
// output that leaves captureVersion (packages/engine-web/src/capture/capture-version.ts)
// as it was fails a test (captures.test.ts).
//
// Each version has a folder in captures/, with one file per page. A file is
// written by `pnpm --filter @odux/benchmark captures` (write-captures.ts),
// which never rewrites one while its page stays the same. A snapshot would
// let `vitest -u` accept a change to capture without a bump, and a bump is
// what lets the engine treat the fingerprints stored under the old rules as
// old ones. Each file stores a hash of its page, so a changed page can be
// told from a changed capture: one needs its file written again, the other
// a bump.
//
// Older versions' folders stay as they were. They hold what each version
// made of the same pages, to test the engine against when it meets a
// fingerprint captured under older rules.
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Fingerprint } from "@odux/flow-schema";
import { chromium } from "playwright";
import { bundlePageScripts } from "./bundle.ts";
import type { Fixture } from "../fixtures.ts";
import { captureOn, onFreshPage } from "./harness.ts";

/** The command that writes a version's captures, as the failures name it. */
export const writeCommand = "pnpm --filter @odux/benchmark captures";

const folder = fileURLToPath(new URL("../../captures/", import.meta.url));

/** One page's captures, as `captures/<version>/<page>.json` stores them. */
export interface PageCaptures {
  /** SHA-256 over every file in the page's folder, from hashPage. */
  readonly page: string;
  /** Each step's fingerprint. */
  readonly steps: Readonly<Record<string, Fingerprint>>;
}

/** What capture made of every page, and the capture version it wrote on each fingerprint. */
export interface CaptureRun {
  readonly version: number;
  readonly pages: ReadonlyMap<string, PageCaptures>;
}

/**
 * Captures every step on every page, as the benchmark does before any
 * mutation, and hashes each page.
 *
 * Nothing a fingerprint holds depends on the machine that draws the page,
 * such as its fonts, so captures written on a Mac pass on CI's Linux. Until
 * capture version 4 a fingerprint held the element's box, which did, and the
 * captures of versions 1 to 3 were stored without it.
 */
export async function captureEveryPage(fixtures: readonly Fixture[]): Promise<CaptureRun> {
  const [scripts, browser] = await Promise.all([bundlePageScripts(), chromium.launch()]);
  try {
    const versions = new Set<number | undefined>();
    const pages = new Map<string, PageCaptures>();
    for (const fixture of fixtures) {
      const captured = await onFreshPage(browser, scripts, fixture, (page) =>
        captureOn(page, fixture),
      );
      const steps: Record<string, Fingerprint> = {};
      for (const { step, fingerprint } of captured) {
        versions.add(fingerprint.captureVersion);
        steps[step] = fingerprint;
      }
      pages.set(fixture.name, { page: await hashFixture(fixture), steps });
    }
    const [version, ...others] = versions;
    if (version === undefined || others.length > 0) {
      throw new Error(
        `Capture wrote capture versions ${[...versions].join(", ")} in one run. ` +
          "It must write the current one on every fingerprint.",
      );
    }
    return { version, pages };
  } finally {
    await browser.close();
  }
}

/** Where the page script that virtualizes a list is. */
const virtualizer = fileURLToPath(new URL("../page/virtualize.ts", import.meta.url));

/**
 * The hash of the fixture's page. A fixture virtualized as it loads is its
 * page drawn by src/page/virtualize.ts, so a change to how that draws the
 * list, such as more rows either side, is a change to the page, which needs
 * its captures written again, not a bump. So is a new version of
 * @tanstack/virtual-core, which this hash can't see.
 */
async function hashFixture(fixture: Fixture): Promise<string> {
  const page = await hashPage(fixture.folder);
  if (!fixture.virtualizedOnLoad) return page;
  const script = createHash("sha256")
    .update(await readFile(virtualizer))
    .digest("hex");
  return createHash("sha256").update(`${page} ${script}`).digest("hex");
}

/**
 * A hash of every file in the page's folder, its path and content: the
 * HTML, the page.ts that declares its route, and every stylesheet and image
 * it loads. Files whose names start with a dot, such as the .DS_Store macOS
 * leaves behind, aren't the page's.
 */
async function hashPage(pageFolder: string): Promise<string> {
  const entries = await readdir(pageFolder, { recursive: true, withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && !entry.name.startsWith("."))
    .map((entry) => path.relative(pageFolder, path.join(entry.parentPath, entry.name)))
    .map((file) => file.split(path.sep).join("/"))
    .sort();
  const hash = createHash("sha256");
  for (const file of files) {
    const content = await readFile(path.join(pageFolder, file));
    hash.update(`${file} ${createHash("sha256").update(content).digest("hex")}\n`);
  }
  return hash.digest("hex");
}

/** Where a page's captures under a version are stored, relative to apps/benchmark. */
export function capturesFile(version: number, page: string): string {
  return `captures/${version}/${page}.json`;
}

/** A page's captures under the version, or undefined when none are stored. */
export async function readCaptures(
  version: number,
  page: string,
): Promise<PageCaptures | undefined> {
  const file = path.join(folder, String(version), `${page}.json`);
  const text = await readFile(file, "utf8").catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  });
  return text === undefined ? undefined : (JSON.parse(text) as PageCaptures);
}

export async function writeCaptures(
  version: number,
  page: string,
  captures: PageCaptures,
): Promise<void> {
  await mkdir(path.join(folder, String(version)), { recursive: true });
  const file = path.join(folder, String(version), `${page}.json`);
  await writeFile(file, `${JSON.stringify(captures, null, 2)}\n`);
}

/** The pages that have captures stored under the version. */
export async function storedPages(version: number): Promise<string[]> {
  const files = await readdir(path.join(folder, String(version))).catch(() => []);
  return files.filter((file) => file.endsWith(".json")).map((file) => file.slice(0, -5));
}
