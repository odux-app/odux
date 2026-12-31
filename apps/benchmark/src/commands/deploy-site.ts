// `pnpm --filter @odux/benchmark deploy-site`: serves the results page that
// `pnpm --filter @odux/benchmark site` wrote to dist/site from Cloudflare, as a
// Worker with static assets and no script (wrangler.jsonc, ODUX-176), and
// prints its address. It refuses a page that can't go live, saying why
// (site/deployable.ts). It runs in CI once CI has passed on a merge to master
// that can change the page (.github/workflows/deploy-benchmark.yml), and never
// by hand (decided on 9 Dec 2026): the page is written from the report CI's
// run made of that commit's files, and it names that commit, which anyone
// can check out.
//
// Wrangler is the one in the lockfile, which pnpm installs from the catalog
// (pnpm-workspace.yaml), so the step that holds our Cloudflare token runs
// exactly what was reviewed, down to Wrangler's own dependencies.
//
// No credential is in the repo: CI passes a CLOUDFLARE_API_TOKEN and a
// CLOUDFLARE_ACCOUNT_ID from the repository's secret and variable.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { whyNotDeployable } from "../site/deployable.ts";

/** apps/benchmark, where wrangler.jsonc is. */
const app = fileURLToPath(new URL("../..", import.meta.url));

/** Runs Wrangler in apps/benchmark, its output passed through and kept. */
function run(...args: string[]): Promise<{ code: number; output: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn("pnpm", ["exec", "wrangler", ...args], {
      cwd: app,
      stdio: ["inherit", "pipe", "inherit"],
    });
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => {
      process.stdout.write(chunk);
      output += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code: code ?? 1, output }));
  });
}

const problem = await whyNotDeployable(fileURLToPath(new URL("../../dist/site", import.meta.url)));
if (problem !== null) {
  console.error(`Not deployed. ${problem}`);
  process.exit(1);
}
const { code, output } = await run("deploy");
if (code !== 0) process.exit(code);
// Wrangler lists each address the Worker answers at, a custom domain as
// "<host> (custom domain)". The page has one, and no workers.dev address
// (wrangler.jsonc).
const customDomain = /^\s*(\S+) \(custom domain\)/m.exec(output)?.[1];
console.log(
  customDomain === undefined
    ? "Deployed. Wrangler printed no address for the page."
    : `Results page live at https://${customDomain}/`,
);
