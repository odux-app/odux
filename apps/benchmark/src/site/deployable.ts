import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { uncommittedBanner } from "./page.ts";

/**
 * Why the page in `dir` can't go live, or null if it can. The deploy
 * (deploy-site.ts) refuses:
 *
 * - a folder with no page in it, which `pnpm --filter @odux/benchmark site`
 *   hasn't written yet;
 * - a page made from a run with uncommitted changes. Readers are told to
 *   check out the page's commit and run `pnpm bench` to get its numbers, and
 *   no checkout has those changes. The page's banner would say so on the
 *   live page, too;
 * - a page with no `_headers` beside it, written before write-site.ts copied
 *   it, which Cloudflare would serve with no Content-Security-Policy.
 */
export async function whyNotDeployable(dir: string): Promise<string | null> {
  const where = (file: string) => path.join(dir, file);
  const page = await readFile(where("index.html"), "utf8").catch(() => null);
  if (page === null) {
    return `There is no ${where("index.html")}. Write it with \`pnpm --filter @odux/benchmark site\`.`;
  }
  if (page.includes(uncommittedBanner.html)) {
    return (
      "The page was made from a run with uncommitted changes, so no checkout reproduces its " +
      "numbers, and its banner says so. Commit them, run `pnpm bench` again and write the page."
    );
  }
  const headers = await access(where("_headers")).then(
    () => true,
    () => false,
  );
  if (!headers) {
    return (
      `There is no ${where("_headers")}, so Cloudflare would serve the page with no ` +
      "Content-Security-Policy. Write the page again with `pnpm --filter @odux/benchmark site`."
    );
  }
  return null;
}
