// `pnpm --filter @odux/benchmark captures`: writes the capture-version
// check's captures (captures.ts) under the current capture version, for
// every page that has none yet or whose page has changed since they were
// written. It refuses to rewrite a page's captures while the page stays the
// same: capture's output changed, so captureVersion needs a bump instead.
import { isDeepStrictEqual } from "node:util";
import {
  captureEveryPage,
  capturesFile,
  readCaptures,
  writeCaptures,
} from "../harness/captures.ts";
import { listFixtures } from "../fixtures.ts";

const { version, pages } = await captureEveryPage(await listFixtures());
const refused: string[] = [];
for (const [page, captures] of pages) {
  const file = capturesFile(version, page);
  const stored = await readCaptures(version, page);
  if (stored?.page === captures.page) {
    if (!isDeepStrictEqual(stored.steps, captures.steps)) refused.push(file);
    continue;
  }
  await writeCaptures(version, page, captures);
  console.log(`${stored ? "Rewrote, since its page changed," : "Wrote"} ${file}`);
}

if (refused.length > 0) {
  console.error(
    `Capture's output changed for pages that didn't, so their captures stay as they are:\n` +
      refused.map((file) => `  ${file}\n`).join("") +
      `Bump captureVersion in packages/engine-web/src/capture/capture-version.ts, add a line saying ` +
      `what changed above its export in capture.ts, and run this again to write version ` +
      `${version + 1}'s captures.`,
  );
  process.exitCode = 1;
} else {
  console.log(`Every page's captures under capture version ${version} are up to date.`);
}
