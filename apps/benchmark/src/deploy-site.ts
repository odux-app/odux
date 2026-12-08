// `pnpm --filter @odux/benchmark deploy-site`: serves the results page that
// `pnpm --filter @odux/benchmark site` wrote to dist/site from Cloudflare, as a
// Worker with static assets and no script (wrangler.jsonc, ODUX-176), and
// prints its address. It refuses a page that can't go live, saying why
// (site/deployable.ts). CI never deploys: the copy that goes live comes from a
// `pnpm bench` run on a commit anyone can check out.
//
// Wrangler runs at the exact version below, through `pnpm dlx`, and isn't a
// dependency: as one, every `pnpm install` would fetch it and the Workers
// runtime it brings, CI's included, and only this script uses it. That is
// also why its version is pinned here and not in the pnpm catalog, which holds
// the tools workspaces share. Its usage metrics are turned off.
//
// The first `pnpm dlx` of it on a machine would stop to ask which of its
// dependencies may run install scripts: esbuild and workerd, which Wrangler
// pins exactly. Each script only checks the platform binary that pnpm already
// installs as an optional dependency, so Wrangler works without them, but
// dlx's only answer that doesn't ask is to allow them, so they are allowed.
//
// No credential is in the repo. Options:
//   --login   signs this machine in to Cloudflare, in a browser, and deploys
//             nothing. A CLOUDFLARE_API_TOKEN in the environment works too.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { whyNotDeployable } from "./site/deployable.ts";

const wrangler = "wrangler@4.168.0";

const { values } = parseArgs({ options: { login: { type: "boolean", default: false } } });

/** apps/benchmark, where wrangler.jsonc is. */
const app = fileURLToPath(new URL("..", import.meta.url));

/** Runs Wrangler in apps/benchmark, its output passed through and kept. */
function run(...args: string[]): Promise<{ code: number; output: string }> {
  return new Promise((resolve, reject) => {
    const builds = ["--allow-build=esbuild", "--allow-build=workerd"];
    const child = spawn("pnpm", ["dlx", ...builds, wrangler, ...args], {
      cwd: app,
      env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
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

if (values.login) {
  process.exit((await run("login")).code);
}

const problem = await whyNotDeployable(fileURLToPath(new URL("../dist/site", import.meta.url)));
if (problem !== null) {
  console.error(`Not deployed. ${problem}`);
  process.exit(1);
}
const { code, output } = await run("deploy");
if (code !== 0) process.exit(code);
// Wrangler lists every address the Worker answers at: the workers.dev one,
// then each custom domain as "<host> (custom domain)". The custom domain is
// the page's address (wrangler.jsonc); workers.dev is only kept on for links
// made before it.
const customDomain = /^\s*(\S+) \(custom domain\)/m.exec(output)?.[1];
const workersDev = /https:\/\/\S+\.workers\.dev/.exec(output)?.[0];
const address = customDomain === undefined ? workersDev : `https://${customDomain}`;
console.log(
  address === undefined
    ? "Deployed. Wrangler printed no address for the page."
    : `Results page live at ${address}/`,
);
