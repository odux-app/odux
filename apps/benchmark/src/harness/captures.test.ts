import { beforeAll, expect, it } from "vitest";
import {
  captureEveryPage,
  capturesFile,
  readCaptures,
  storedPages,
  writeCommand,
  type CaptureRun,
} from "./captures.ts";
import { listFixtures } from "../fixtures.ts";

// The capture-version check (captures.ts). Each icon-button step on these
// pages is one a later fix will capture differently: once flows are stored,
// such a fix without a bump leaves every stored step on an icon button
// matching nothing, with nothing to say why.

const fixtures = await listFixtures();
let run: CaptureRun;

// Loads every page once. That takes a CI runner 30 to 54 seconds, and about a
// quarter more beside the whole benchmark, which runs its pages side by side.
beforeAll(async () => {
  run = await captureEveryPage(fixtures);
}, 120_000);

it.each(fixtures)("captures $name as its stored captures say", async ({ name }) => {
  const { version, pages } = run;
  const now = pages.get(name);
  const stored = await readCaptures(version, name);
  const file = capturesFile(version, name);
  expect(stored, `${file} is missing. Run \`${writeCommand}\` to write it.`).toBeDefined();
  expect(
    stored?.page,
    `${name}'s page changed since ${file} was written. Run \`${writeCommand}\` to write it again.`,
  ).toBe(now?.page);
  expect(
    now?.steps,
    `Capture's output for ${name} changed, and captureVersion is still ${version}. Bump it in ` +
      `packages/engine-web/src/capture/capture-version.ts, add a line saying what changed above ` +
      `its export in capture.ts, and run ` +
      `\`${writeCommand}\` to write version ${version + 1}'s captures.`,
  ).toEqual(stored?.steps);
});

// A page renamed would otherwise leave captures behind for a page that
// isn't there, which reads as if it were still checked.
it("stores captures under the current version only for pages that exist", async () => {
  const names = new Set(fixtures.map(({ name }) => name));
  const gone = (await storedPages(run.version)).filter((page) => !names.has(page));
  expect(
    gone.map((page) => capturesFile(run.version, page)),
    "These are captures of pages that no longer exist. Delete them.",
  ).toEqual([]);
});
