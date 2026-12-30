// Decides which checks CI runs on a pull request: only those a change could
// make fail, and every check whenever that can't be shown. CI's first step
// runs it (.github/workflows/ci.yml), and scripts/ci-plan.test.ts holds it to
// a table of real changes and what each must run.
//
// The rule, decided on 10 Dec 2026 (ODUX-210): "we still catch everything
// but we don't run the tests we don't need to". So no change may skip a check
// that could fail because of it, and saving minutes never justifies a gap.
//
// Turborepo decides, from the map in turbo.json, in the two ways its guide to
// CI gives (https://turborepo.dev/docs/crafting-your-repository/constructing-ci):
// - Its cache decides what runs. A task whose hash of all it reads hasn't
//   changed replays its last result, which CI keeps from master's runs.
// - `turbo query` says what a PR can't reach, so its steps are skipped whole.
//   It names every task of a workspace the PR changes a file of, and of those
//   that depend on it, so a README's change names that workspace's tests. They
//   replay.
// So a PR runs exactly what it could break, plus what always runs because it is
// cheap: Prettier, the root's type-check, the
// release check, the PR message check and the scripts' own tests. Every check
// runs instead:
// - on master after a merge, and in a run started by hand, as the backstop
//   for anything the map misses;
// - once a week on master, with nothing from the cache (ci.yml says why),
//   but for the benchmark's test in our private repo, which the public
//   copy's own weekly run has;
// - when the PR can't be compared, or Turborepo can't answer;
// - when the PR changes a file in `everythingWhen` below.
//
// The benchmark's test is planned like every other, and CI replays the result
// of whoever ran it on their machine (scripts/bench-result.ts).
//
// Run it locally to see what CI would run for your branch:
//   node scripts/ci-plan.ts            # against origin/master
//   node scripts/ci-plan.ts <commit>   # against any commit
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

/** The checks CI runs through Turborepo, a step each, in this order. */
export const turboChecks = ["lint", "typecheck", "test", "build"] as const;
export type TurboCheck = (typeof turboChecks)[number];

export type Browser = "chromium" | "webkit" | "firefox";

/**
 * What makes every check run, whatever Turborepo says. Each is about how CI
 * itself installs and runs the checks, so a change to one is checked by
 * running them all:
 */
export const everythingWhen: readonly { file: RegExp; why: string }[] = [
  // Turborepo reads which workspaces' dependencies changed from the lockfile,
  // but a dependency can reach a check by other ways too: hoisted, or through
  // the root's tools.
  { file: /^pnpm-lock\.yaml$/, why: "the lockfile changed" },
  { file: /^pnpm-workspace\.yaml$/, why: "the catalog or pnpm's settings changed" },
  { file: /^package\.json$/, why: "the root's package.json changed" },
  { file: /^\.nvmrc$/, why: "the Node version changed" },
  { file: /(^|\/)turbo\.json$/, why: "the map of what each check reads changed" },
  { file: /^\.github\/(workflows|actions)\//, why: "how CI runs changed" },
  { file: /^scripts\/ci-plan\.ts$/, why: "what decides which checks run changed" },
];

/**
 * The browsers each workspace's tests run in, which CI installs before the
 * tests. A workspace with tests is listed even with none, and
 * ci-plan.test.ts fails on one that isn't, so a new one can't run its tests
 * without the browsers they need.
 */
export const browsersFor: Readonly<Record<string, readonly Browser[]>> = {
  // Most of the API's tests call it with a Request, in Node. One opens a
  // customer's page on the snippet its Worker serves, in all three
  // (apps/api/src/page.test.ts).
  "@odux/api": ["chromium", "webkit", "firefox"],
  "@odux/flow-schema": [],
  "@odux/engine-core": [],
  // Vitest's browser mode, in all three (packages/engine-web/vitest.config.ts).
  "@odux/engine-web": ["chromium", "webkit", "firefox"],
  // The same, for what it draws on a customer's page (packages/runtime/vitest.config.ts).
  "@odux/runtime": ["chromium", "webkit", "firefox"],
  // The harness drives each fixture in Chromium.
  "@odux/benchmark": ["chromium"],
  // The landing page's tests, in Chromium (apps/web/playwright.config.ts).
  "@odux/web": ["chromium"],
  // The demo app's tests, the snippet on a real app from end to end, in all
  // three (apps/demo/playwright.config.ts).
  "@odux/demo": ["chromium", "webkit", "firefox"],
};

export interface Plan {
  /** Why every check runs, or null when only the affected ones do. */
  everything: string | null;
  /** The workspaces whose tests are left out where every check runs. */
  untested: string[];
  /**
   * Each check's tasks, as "package#task", when only the affected ones run.
   * Empty when every check runs, and for a check nothing affected.
   */
  tasks: Record<TurboCheck, string[]>;
  /** Whether the size check runs (.size-limit.ts). */
  size: boolean;
  /** Whether the package check runs (scripts/check-packages.ts). */
  checkPackages: boolean;
  /** The browsers the tests need, where every one of them runs. */
  browsers: Browser[];
  /** Why each task runs, for the run's summary: "package#task" to a reason. */
  why: Map<string, string>;
}

/** The checks that belong to the repo's root and to no workspace. */
const rootTasks = { size: "//#size", checkPackages: "//#check:packages" } as const;

/**
 * Every task CI runs. Turborepo is asked about these alone, since it also
 * reports what an affected task needs first: a change that affects only a
 * task CI never runs, such as `bench`, would otherwise bring in its build.
 */
export const ciTasks = [...turboChecks, "size", "check:packages"];

const allBrowsers: Browser[] = ["chromium", "webkit", "firefox"];

/** Turborepo, as the repo pins it. */
export const turbo = createRequire(import.meta.url).resolve("turbo/bin/turbo");

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

/** Every check, for a reason, in every browser, but for the tests of the workspaces named. */
export function everything(why: string, untested: string[] = []): Plan {
  return {
    everything: why,
    untested,
    tasks: { lint: [], typecheck: [], test: [], build: [] },
    size: true,
    checkPackages: true,
    browsers: allBrowsers,
    why: new Map(),
  };
}

/** The browsers that the tests of these workspaces need, in a fixed order. */
export function browsersOf(workspaces: readonly string[]): Browser[] {
  const needed = new Set(workspaces.flatMap((name) => browsersFor[name] ?? allBrowsers));
  return allBrowsers.filter((browser) => needed.has(browser));
}

interface AffectedTask {
  name: string;
  package: { name: string };
  command: string | null;
  reason: {
    __typename: string;
    filePath?: string;
    description?: string;
    taskName?: string;
    packageName?: string;
  };
}

/** The tasks Turborepo finds affected between two commits, or why it couldn't say. */
function affectedTasks(cwd: string, base: string, head: string): AffectedTask[] | string {
  const query = `query {
    affectedTasks(base: ${JSON.stringify(base)}, head: ${JSON.stringify(head)}, tasks: ${JSON.stringify(ciTasks)}) {
      items {
        name
        package { name }
        command
        reason {
          __typename
          ... on TaskFileChanged { filePath }
          ... on TaskGlobalDepsChanged { filePath }
          ... on TaskGlobalFileChanged { filePath }
          ... on TaskAllChanged { description }
          ... on TaskDependencyTaskChanged { taskName packageName }
          ... on TaskPackageDependencyChanged { packageName }
        }
      }
    }
  }`;
  let output: string;
  try {
    output = execFileSync(process.execPath, [turbo, "query", query, "--skip-infer"], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    return `Turborepo failed: ${error instanceof Error ? error.message : String(error)}`;
  }
  const result = JSON.parse(output) as {
    data: { affectedTasks: { items: AffectedTask[] } } | null;
    errors?: { message: string }[];
  };
  if (result.data === null || (result.errors?.length ?? 0) > 0) {
    return `Turborepo failed: ${result.errors?.map((error) => error.message).join("; ") ?? "no answer"}`;
  }
  return result.data.affectedTasks.items;
}

/**
 * The browsers of the tests that will run rather than replay, from what
 * Turborepo has in its cache. `tasks` is what CI gives `turbo run`.
 */
export function browsersToInstall(cwd: string, tasks: readonly string[]): Browser[] {
  const output = execFileSync(process.execPath, [turbo, "run", ...tasks, "--dry=json"], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const dry = JSON.parse(output) as {
    tasks: { task: string; package: string; command: string; cache: { status: string } }[];
  };
  return browsersOf(
    dry.tasks
      .filter(({ task, command }) => task === "test" && command !== "<NONEXISTENT>")
      .filter(({ cache }) => cache.status !== "HIT")
      .map((task) => task.package),
  );
}

/** A reason in words, for the summary. */
function because(reason: AffectedTask["reason"]): string {
  switch (reason.__typename) {
    case "TaskFileChanged":
      return `${reason.filePath ?? "a file"} changed`;
    case "TaskGlobalDepsChanged":
    case "TaskGlobalFileChanged":
      return `${reason.filePath ?? "a file"}, which every check reads, changed`;
    case "TaskDependencyTaskChanged":
      return `it reads ${reason.packageName ?? "a dependency"}, which the change reaches`;
    case "TaskPackageDependencyChanged":
      return `its dependencies changed in the lockfile`;
    default:
      return reason.description ?? reason.__typename;
  }
}

/**
 * What CI runs for the change from `base` to `head`, in the checkout at
 * `cwd`. `base` is what the PR merges into, and `head` the PR merged into it.
 *
 * A PR into another PR's branch is compared with that branch too: each
 * check its own changes could break runs, the other PR's run covers that
 * PR's changes, and master runs every check once both are in.
 *
 * Turborepo also counts changes not committed in `cwd`, so a local run
 * counts them here too. In CI there are none.
 */
export function plan({ cwd, base, head }: { cwd: string; base: string; head: string }): Plan {
  let changed: string[];
  try {
    if (git(cwd, "merge-base", base, head) !== git(cwd, "rev-parse", base)) {
      return everything(`${base} isn't in the history of ${head}`);
    }
    const files = (...args: string[]) =>
      git(cwd, ...args)
        .split("\0")
        .filter(Boolean);
    changed = [
      ...files("diff", "--name-only", "-z", base, head),
      ...files("diff", "--name-only", "-z", "HEAD"),
      ...files("ls-files", "--others", "--exclude-standard", "-z"),
    ];
  } catch {
    return everything(`git can't compare ${base} with ${head}`);
  }

  for (const { file, why } of everythingWhen) {
    const match = changed.find((path) => file.test(path));
    if (match !== undefined) return everything(`${why} (${match})`);
  }

  const affected = affectedTasks(cwd, base, head);
  if (typeof affected === "string") return everything(affected);

  const runs = affected.filter((task) => task.command !== null);
  const ids = (name: string) =>
    runs
      .filter((task) => task.name === name && task.package.name !== "//")
      .map((task) => `${task.package.name}#${task.name}`)
      .sort();
  const has = (id: string) => runs.some((task) => `${task.package.name}#${task.name}` === id);
  const tested = runs
    .filter((task) => task.name === "test" && task.package.name !== "//")
    .map((task) => task.package.name);
  return {
    everything: null,
    untested: [],
    tasks: {
      lint: ids("lint"),
      typecheck: ids("typecheck"),
      test: ids("test"),
      build: ids("build"),
    },
    size: has(rootTasks.size),
    checkPackages: has(rootTasks.checkPackages),
    browsers: browsersOf(tested),
    why: new Map(runs.map((task) => [`${task.package.name}#${task.name}`, because(task.reason)])),
  };
}

/** The plan as Markdown, for the run's summary and for a local run. */
export function summary(result: Plan, base: string): string {
  if (result.everything !== null) {
    const but = result.untested.map((name) => `, but for ${name}'s tests`).join("");
    return `### Every check runs${but}\n\nBecause ${result.everything}.\n`;
  }
  const lines = [`### Checks affected by this change, compared with ${base}`, ""];
  const rows: [string, string][] = [];
  for (const check of turboChecks) {
    for (const id of result.tasks[check]) rows.push([id, result.why.get(id) ?? ""]);
  }
  if (result.size) rows.push(["size", result.why.get(rootTasks.size) ?? ""]);
  if (result.checkPackages) {
    rows.push(["check:packages", result.why.get(rootTasks.checkPackages) ?? ""]);
  }
  const always = "Prettier, the root's type-check, the PR's own checks and the map's test";
  if (rows.length === 0) {
    lines.push(`None: only ${always} run, as they always do.`);
  } else {
    lines.push(
      "One whose own files didn't change replays its last result.",
      "",
      "| Runs or replays | Because |",
      "| -- | -- |",
      ...rows.map(([id, why]) => `| ${id} | ${why} |`),
      "",
      `${always} always run.`,
    );
  }
  return `${lines.join("\n")}\n`;
}

/**
 * What the later steps of ci.yml read: for each check, the arguments to
 * `turbo run`, empty to skip the step, and the browsers its tests need.
 */
export function outputs(result: Plan): Record<string, string> {
  const run = (check: TurboCheck) =>
    result.everything !== null ? check : result.tasks[check].join(" ");
  return {
    lint: run("lint"),
    typecheck: run("typecheck"),
    test: [run("test"), ...result.untested.map((name) => `--filter=!${name}`)].join(" "),
    build: run("build"),
    size: result.size ? rootTasks.size : "",
    "check-packages": result.checkPackages ? rootTasks.checkPackages : "",
    browsers: result.browsers.join(" "),
  };
}

function main() {
  const root = join(import.meta.dirname, "..");
  // `node scripts/ci-plan.ts browsers <turbo run's arguments>`, once CI has
  // its cache back.
  if (process.argv[2] === "browsers") {
    console.log(browsersToInstall(root, process.argv.slice(3)).join(" "));
    return;
  }
  const { GITHUB_ACTIONS, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY } = process.env;
  let result: Plan;
  let base: string;
  if (GITHUB_ACTIONS === "true") {
    // From the event, through the environment (ci.yml).
    const { EVENT, BASE_SHA } = process.env;
    base = BASE_SHA ?? "";
    if (EVENT === "schedule") {
      // The public copy's weekly run has the same files of the benchmark, on
      // a runner that costs nothing (scripts/bench-result.ts).
      result = everything(
        "this is the weekly run, with nothing from the cache: it catches a check that reads a file the map doesn't declare",
        process.env.PRIVATE === "true" ? ["@odux/benchmark"] : [],
      );
    } else if (EVENT !== "pull_request") {
      result = everything(
        "this run is on master after a merge, or was started by hand: it is the backstop for anything the map misses",
      );
    } else if (base === "") {
      result = everything("the event names no base commit");
    } else {
      result = plan({ cwd: root, base, head: "HEAD" });
    }
  } else {
    base = process.argv[2] ?? git(root, "merge-base", "origin/master", "HEAD");
    result = plan({ cwd: root, base, head: "HEAD" });
  }

  const text = summary(result, base);
  console.log(text);
  if (GITHUB_OUTPUT !== undefined) {
    const lines = Object.entries(outputs(result)).map(([key, value]) => `${key}=${value}`);
    appendFileSync(GITHUB_OUTPUT, `${lines.join("\n")}\n`);
  }
  if (GITHUB_STEP_SUMMARY !== undefined) appendFileSync(GITHUB_STEP_SUMMARY, text);
}

if (import.meta.main) main();
