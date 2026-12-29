// Runs the benchmark's test on the machine of whoever changed what it reads,
// and hands its result to CI, which replays it instead of running it.
//
//   pnpm bench:check                      # run it here and hand its result over
//   node scripts/bench-result.ts take     # in CI: take the result handed over
//
// The test loads every page under every change, which takes under 2 minutes
// on an M-series Mac and about 20 on the runner GitHub gives a private repo. In
// December 2026 it was over half of all the minutes CI's tests took, and the
// check that failed in no run. So it runs before the push, on the machine
// already there, and every other test still runs on the runner.
//
// Nothing here is taken on trust. Turborepo keeps a task's result under a
// hash of every file the task reads (turbo.json), and the same files hash the
// same on a Mac and on CI's Linux. The result goes to the repo under that
// hash, and CI asks for the hash of the files it checks. So a result made
// before the last edit, or on a branch that lacks something of master's, is
// never found. Turborepo keeps only a task that passed, so a benchmark that
// failed hands nothing over.
//
// It travels as a git ref, refs/bench/<hash>: a commit with no parent that
// holds the three files Turborepo keeps for a result. A ref needs no other
// service and no other login than the push that follows it, starts no
// workflow, and is in nobody's clone, since git fetches branches and tags
// alone. A result is about 300 kB, most of it the report the results page is
// made from.
//
// In a public repo CI runs the test itself, since a runner costs nothing
// there. So the public copy runs it on Linux after each merge that changes a
// file it reads, and once a week with nothing from the cache.
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { turbo } from "./ci-plan.ts";

const root = join(import.meta.dirname, "..");

/** The task whose result is handed over. */
const task = "@odux/benchmark#test";

/** Where the result kept under a hash is, in the repo on GitHub. */
export const refOf = (hash: string) => `refs/bench/${hash}`;

/**
 * Whether a file of Turborepo's cache belongs to the result kept under a
 * hash: `<hash>.tar.zst`, `<hash>-meta.json` and `<hash>-manifest.json`.
 * Also what a name taken from a ref has to be before it is written.
 */
export function belongsTo(hash: string, name: string): boolean {
  return (
    /^[0-9a-f]{16}$/.test(hash) && name.startsWith(hash) && /^[-.][\w.-]+$/.test(name.slice(16))
  );
}

function git(cwd: string, args: readonly string[], input?: string): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    input,
    stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
  }).trim();
}

/** Whether the repo on GitHub has the result kept under a hash. */
export function isHandedOver({ cwd, hash }: { cwd: string; hash: string }): boolean {
  return git(cwd, ["ls-remote", "origin", refOf(hash)]) !== "";
}

/**
 * Pushes the result kept under a hash, from the first of `caches` that has
 * it. False where none does.
 */
export function handOver({
  cwd,
  hash,
  caches,
}: {
  cwd: string;
  hash: string;
  caches: readonly string[];
}): boolean {
  for (const cache of caches) {
    if (!existsSync(cache)) continue;
    const names = readdirSync(cache).filter((name) => belongsTo(hash, name));
    if (names.length === 0) continue;
    const entries = names.map((name) => {
      const blob = git(cwd, ["hash-object", "-w", "--no-filters", join(cache, name)]);
      return `100644 blob ${blob}\t${name}\n`;
    });
    const tree = git(cwd, ["mktree"], entries.join(""));
    const commit = git(cwd, ["commit-tree", tree, "-m", `The benchmark's result for ${hash}`]);
    git(cwd, ["push", "--quiet", "origin", `${commit}:${refOf(hash)}`]);
    return true;
  }
  return false;
}

/** Puts the result handed over under a hash into `cache`. False where there is none. */
export function take({ cwd, hash, cache }: { cwd: string; hash: string; cache: string }): boolean {
  if (!isHandedOver({ cwd, hash })) return false;
  git(cwd, ["fetch", "--quiet", "--no-tags", "origin", refOf(hash)]);
  const commit = git(cwd, ["rev-parse", "FETCH_HEAD"]);
  const names = git(cwd, ["ls-tree", "--name-only", "-z", commit]).split("\0").filter(Boolean);
  const wrong = names.find((name) => !belongsTo(hash, name));
  if (wrong !== undefined)
    throw new Error(`${refOf(hash)} holds ${wrong}, which is no part of it.`);
  mkdirSync(cache, { recursive: true });
  for (const name of names) {
    const content = execFileSync("git", ["cat-file", "blob", `${commit}:${name}`], {
      cwd,
      maxBuffer: 1 << 28,
    });
    writeFileSync(join(cache, name), content);
  }
  return names.length > 0;
}

/** What Turborepo would keep the task's result under now, and whether it has it. */
function state(): { hash: string; kept: boolean } {
  const output = execFileSync(process.execPath, [turbo, "run", task, "--dry=json"], {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 1 << 28,
  });
  const { tasks } = JSON.parse(output) as {
    tasks: { taskId: string; hash: string; cache: { status: string } }[];
  };
  const found = tasks.find(({ taskId }) => taskId === task);
  if (!found) throw new Error(`Turborepo knows no ${task}.`);
  return { hash: found.hash, kept: found.cache.status === "HIT" };
}

/** Runs a command where its output is seen, and ends this one with it where it fails. */
function run(command: string, args: readonly string[]) {
  const { status } = spawnSync(command, args, { cwd: root, stdio: "inherit" });
  if (status !== 0) process.exit(status ?? 1);
}

function check() {
  // CI checks the branch as it will be once merged, so what master has and
  // the branch lacks is in the hash CI asks for.
  git(root, ["fetch", "--quiet", "origin", "master"]);
  const behind = git(root, ["rev-list", "--count", "HEAD..origin/master"]);
  if (behind !== "0") {
    console.log(
      `This branch lacks ${behind} of master's commits. CI checks the two merged, so if one of them changes what the benchmark reads, CI won't find this result: take master in first.\n`,
    );
  }
  const { hash, kept } = state();
  if (isHandedOver({ cwd: root, hash })) {
    console.log(`CI has the benchmark's result for these files already (${hash}).`);
    return;
  }
  if (!kept) {
    run("pnpm", [
      ...["--filter", "@odux/benchmark", "exec"],
      ...["playwright", "install", "--only-shell", "chromium"],
    ]);
  }
  run(process.execPath, [turbo, "run", task]);
  // A linked worktree keeps its results in the main one's folder.
  const main = dirname(resolve(root, git(root, ["rev-parse", "--git-common-dir"])));
  const caches = [root, main].map((folder) => join(folder, ".turbo/cache"));
  if (!handOver({ cwd: root, hash, caches })) {
    console.error(
      `The benchmark passed, but Turborepo kept no result under ${hash}: run this again.`,
    );
    process.exit(1);
  }
  console.log(`\nThe benchmark passed, and CI has its result (${hash}).`);
}

function takeInCI() {
  const say = (text: string) => {
    console.log(text);
    if (process.env.GITHUB_STEP_SUMMARY !== undefined)
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
  };
  const { hash, kept } = state();
  if (kept) {
    say(`An earlier run has the benchmark's result for these files (${hash}): it replays.`);
  } else if (take({ cwd: root, hash, cache: join(root, ".turbo/cache") })) {
    if (!state().kept) throw new Error(`Turborepo doesn't read the result taken for ${hash}.`);
    say(`Took the benchmark's result for these files from where it was run (${hash}): it replays.`);
  } else if (process.env.EVENT === "pull_request") {
    say(
      `The benchmark hasn't been run on these files (${hash}). On the branch, with master taken in, run \`pnpm bench:check\`, push what it was run on, and run this again.`,
    );
    console.log("::error::The benchmark hasn't been run on these files: run `pnpm bench:check`.");
    process.exit(1);
  } else {
    say(`The benchmark hasn't been run on these files (${hash}): it runs here.`);
  }
}

if (import.meta.main) {
  if (process.argv[2] === "take") takeInCI();
  else check();
}
