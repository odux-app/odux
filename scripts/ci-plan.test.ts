// Holds CI's choice of checks to the cases it must get right (ODUX-210): for
// each kind of change, the checks that could fail because of it. A change to
// turbo.json, to a workspace's dependencies or to ci-plan.ts that makes CI
// run less than a row says fails here, instead of letting CI skip a check.
// So does one that makes it run more: update the row, and say in the PR why
// the change now reaches further.
//
// Each case commits a change in a throwaway worktree of this checkout, with
// what isn't committed here copied in, so the map being edited is the one
// tested. It asks the same function CI asks (`plan`), so it tests what CI
// runs. CI runs this on every PR.
import { execFileSync } from "node:child_process";
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import ts from "typescript";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import sizeLimit from "../.size-limit.ts";
import {
  browsersFor,
  ciTasks,
  everything,
  outputs,
  plan,
  turbo,
  turboChecks,
  type Browser,
  type Plan,
  type TurboCheck,
} from "./ci-plan.ts";

const root = join(import.meta.dirname, "..");

// No hook runs, and the commits need an author wherever this runs.
const gitEnv = {
  ...process.env,
  GIT_AUTHOR_NAME: "ci-plan.test.ts",
  GIT_AUTHOR_EMAIL: "ci-plan@localhost",
  GIT_COMMITTER_NAME: "ci-plan.test.ts",
  GIT_COMMITTER_EMAIL: "ci-plan@localhost",
};
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "core.hooksPath=/dev/null", ...args], {
    cwd,
    env: gitEnv,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
const list = (cwd: string, ...args: string[]) =>
  git(cwd, ...args, "-z")
    .split("\0")
    .filter(Boolean);

interface Workspace {
  name: string;
  dir: string;
  scripts: Record<string, string>;
  /** Its workspaces' dependencies, by name. */
  uses: string[];
}

/** The workspaces of this checkout, from their package.json files. */
const workspaces: Workspace[] = ["apps", "packages"]
  .flatMap((group) =>
    existsSync(join(root, group)) ? list(root, "ls-files", `:(glob)${group}/*/package.json`) : [],
  )
  .map((manifest) => {
    const json = JSON.parse(readFileSync(join(root, manifest), "utf8")) as {
      name: string;
      scripts?: Record<string, string>;
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const deps = { ...json.dependencies, ...json.devDependencies };
    return {
      name: json.name,
      dir: dirname(manifest),
      scripts: json.scripts ?? {},
      uses: Object.keys(deps).filter((dep) => deps[dep]?.startsWith("workspace:")),
    };
  });
const byName = new Map(workspaces.map((workspace) => [workspace.name, workspace]));

/** A workspace by the last part of its name: "web" for @odux/web. */
const short = (name: string) => `@odux/${name}`;

/**
 * Where only the public parts of the repo are (the public copy has no
 * apps/web), a case about a workspace that isn't there is skipped, and the
 * others expect nothing of it.
 */
const present = (name: string) => byName.has(short(name));

/** What a case expects to run, by workspace: each check the workspace has a script for. */
function checksOf(...names: string[]): Record<TurboCheck, string[]> {
  const runs = { lint: [], typecheck: [], test: [], build: [] } as Record<TurboCheck, string[]>;
  for (const name of names.filter(present)) {
    const scripts = byName.get(short(name))?.scripts ?? {};
    for (const check of turboChecks)
      if (check in scripts) runs[check].push(`${short(name)}#${check}`);
  }
  for (const check of turboChecks) runs[check].sort();
  return runs;
}

const none: Record<TurboCheck, string[]> = { lint: [], typecheck: [], test: [], build: [] };
const allBrowsers: Browser[] = ["chromium", "webkit", "firefox"];

interface Affected {
  runs: Record<TurboCheck, string[]>;
  size?: boolean;
  checkPackages?: boolean;
  browsers: Browser[];
}

/** The engine's three packages are bundled into the snippet and published. */
const engine = { size: true, checkPackages: true, browsers: allBrowsers };

/**
 * The cases. Each is a change a real PR makes, in the files listed, and what
 * CI must run for it: every check, or the checks of the workspaces named,
 * with `pnpm size`, `pnpm check:packages` and the browsers as stated.
 */
const cases: { change: string; files: string[]; expect: Affected | "everything" }[] = [
  {
    change: "the landing page's code",
    files: ["apps/web/src/app/page.tsx"],
    expect: { runs: checksOf("web"), browsers: present("web") ? ["chromium"] : [] },
  },
  {
    change: "Markdown, anywhere",
    files: [
      "README.md",
      "docs/project-context.md",
      "packages/engine-core/README.md",
      "apps/benchmark/fixtures/README.md",
      "apps/web/README.md",
      "apps/demo/README.md",
      "apps/api/README.md",
    ],
    expect: { runs: none, browsers: [] },
  },
  {
    change: "the design system's Tailwind theme, which only the landing page reads",
    files: ["packages/config/tailwind/theme.css"],
    expect: { runs: checksOf("web"), browsers: present("web") ? ["chromium"] : [] },
  },
  {
    change: "the shared ESLint config, which every workspace lints with",
    files: ["packages/config/eslint.ts"],
    expect: { runs: checksOf(...workspaces.map((w) => w.name.slice("@odux/".length))), ...engine },
  },
  {
    change: "the shared tsconfig, which every workspace extends",
    files: ["packages/config/tsconfig/base.json"],
    expect: { runs: checksOf(...workspaces.map((w) => w.name.slice("@odux/".length))), ...engine },
  },
  {
    change: "the shared Prettier config",
    files: ["packages/config/prettier.ts"],
    expect: { runs: checksOf(...workspaces.map((w) => w.name.slice("@odux/".length))), ...engine },
  },
  {
    change: "flow-schema, which everything engine depends on",
    files: ["packages/flow-schema/src/flow.ts"],
    expect: {
      runs: checksOf(
        "flow-schema",
        "engine-core",
        "engine-web",
        "runtime",
        "benchmark",
        "demo",
        // The API sends flows by the version each needs, and its tests hold
        // the flows they publish to the schema.
        "api",
      ),
      ...engine,
    },
  },
  {
    change: "engine-core",
    files: ["packages/engine-core/src/resolve.ts"],
    expect: {
      runs: checksOf(
        "engine-core",
        "engine-web",
        "runtime",
        "benchmark",
        "demo",
        // The API puts first, of the fingerprints a step holds, the one made
        // for the client that asks, by engine-core's own rule.
        "api",
      ),
      ...engine,
    },
  },
  {
    change: "engine-web",
    files: ["packages/engine-web/src/anchor.ts"],
    // The runtime finds each step's element with engine-web, and its tests
    // show a tooltip beside what the engine found. The demo app captures its
    // flow with engine-web, and its tests hold the flow file to what capture
    // makes today. The API serves the snippet's build, which holds
    // engine-web, and its tests hold what it serves to the source's build.
    expect: { runs: checksOf("engine-web", "runtime", "benchmark", "demo", "api"), ...engine },
  },
  {
    // The demo app loads the runtime as its snippet, and the API serves the
    // runtime's build: its tests hold the files it serves to what the source
    // builds, and open a customer's page on them. Its two files have a
    // budget, so `pnpm size`
    // reads it, and builds them with the runtime's own build
    // (snippet/build.ts), as the demo's server does. It isn't published, so
    // `pnpm check:packages` doesn't. Its tests serve pages from test/, in
    // all three browsers.
    change: "the runtime, the build of its two files, and the pages its tests serve",
    files: [
      "packages/runtime/src/host.ts",
      "packages/runtime/snippet/build.ts",
      "packages/runtime/test/pages.ts",
    ],
    expect: { runs: checksOf("runtime", "demo", "api"), size: true, browsers: allBrowsers },
  },
  {
    // The benchmark's hashed-classes test reads these from engine-core's
    // folder, not through the package.
    change: "engine-core's fixtures, which the benchmark's tests read",
    files: ["packages/engine-core/fixtures/tokens/angular.json"],
    expect: {
      runs: checksOf("engine-core", "engine-web", "runtime", "benchmark", "demo", "api"),
      ...engine,
    },
  },
  {
    change: "the benchmark's fixtures and cases",
    files: [
      "apps/benchmark/fixtures/account-settings/index.html",
      "apps/benchmark/cases/added-page-backbone/page.ts",
    ],
    expect: { runs: checksOf("benchmark"), browsers: ["chromium"] },
  },
  {
    // Nothing depends on the demo app. Its tests serve the app themselves, in
    // all three browsers, and read the flow file to hold it to the pages.
    change: "the demo app: a page, its snippet, its flow file and a test",
    files: [
      "apps/demo/src/pages/Invoices.tsx",
      "apps/demo/snippet/runtime.ts",
      "apps/demo/public/flows/first-invoice.json",
      "apps/demo/test/guide.spec.ts",
    ],
    expect: { runs: checksOf("demo"), browsers: present("demo") ? allBrowsers : [] },
  },
  {
    // Nothing depends on the API. Most of its tests call it with a Request,
    // in Node, and one opens a customer's page on the snippet its Worker
    // serves, in all three browsers.
    change: "the API: its delivery rule",
    files: ["apps/api/src/deliver.ts"],
    expect: { runs: checksOf("api"), browsers: allBrowsers },
  },
  {
    // Its tests in Cloudflare's runtime start the Worker from this config,
    // with the Wrangler the script names, and serve the snippet's files
    // from its folder, with the headers that folder gives.
    change: "the API's Worker: its Cloudflare config, how Wrangler is run, and the snippet's files",
    files: [
      "apps/api/wrangler.jsonc",
      "apps/api/scripts/wrangler.ts",
      "apps/api/scripts/deploy.ts",
      "apps/api/snippet/_headers",
      "apps/api/snippet/loader.js",
    ],
    expect: { runs: checksOf("api"), browsers: allBrowsers },
  },
  {
    change: "the bundle budgets",
    files: [".size-limit.ts"],
    expect: { runs: none, size: true, browsers: [] },
  },
  {
    change: "the package check, or which packages are published",
    files: ["scripts/check-packages.ts", ".changeset/config.json"],
    expect: { runs: none, checkPackages: true, browsers: [] },
  },
  {
    // The check imports it. A row of its own, since the row above would pass
    // without it.
    change: "the package check's wait for npm after a release",
    files: ["scripts/until-served.ts"],
    expect: { runs: none, checkPackages: true, browsers: [] },
  },
  {
    // The check holds each published package's LICENSE to this one, so a
    // change to its terms that leaves a package's copy behind fails before
    // it merges, and not at the next release.
    change: "the repo's licence, which each published package's own must match",
    files: ["LICENSE"],
    expect: { runs: none, checkPackages: true, browsers: [] },
  },
  {
    change: "files no check reads",
    files: [
      "CLAUDE.md",
      "scripts/public-copy.ts",
      "scripts/ci-plan.test.ts",
      ".husky/pre-commit",
      ".vscode/settings.json",
      // Read only by what always runs: the release check, the schema check
      // and the scripts' tests, Prettier, the root's tsc and the PR message
      // check. And by the step that takes the benchmark's result, which
      // changes where the test ran and never what it says.
      "scripts/bench-result.ts",
      "scripts/bench-result.test.ts",
      "scripts/check-release.ts",
      "scripts/check-release.test.ts",
      "scripts/check-schema.ts",
      "scripts/check-schema.test.ts",
      "scripts/until-served.test.ts",
      // Read by the release, which runs only in the public copy.
      "scripts/release-tags.ts",
      "scripts/release-tags.test.ts",
      ".changeset/README.md",
      ".prettierignore",
      "tsconfig.json",
      "commitlint.config.ts",
      "lint-staged.config.ts",
    ],
    expect: { runs: none, browsers: [] },
  },
  ...[
    "pnpm-lock.yaml",
    "pnpm-workspace.yaml",
    "package.json",
    ".nvmrc",
    "turbo.json",
    "packages/config/turbo.json",
    "apps/web/turbo.json",
    "apps/benchmark/turbo.json",
    ".github/workflows/ci.yml",
    ".github/workflows/deploy-web.yml",
    ".github/workflows/deploy-api.yml",
    ".github/actions/setup/action.yml",
    "scripts/ci-plan.ts",
  ].map((file) => ({ change: file, files: [file], expect: "everything" as const })),
];

let worktree = "";
let base = "";
/** Each task's hash at `base`. */
let baseHashes = new Map<string, string>();

/**
 * The hash of each task CI may run, from which Turborepo finds it in the
 * cache. A task CI runs whose hash didn't change replays its last result:
 * from before the change, when the change is to something it reads and
 * doesn't declare.
 */
function hashes(): Map<string, string> {
  const output = execFileSync(
    process.execPath,
    [turbo, "run", ...ciTasks, "--dry=json", "--skip-infer"],
    { cwd: worktree, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  const dry = JSON.parse(output) as { tasks: { taskId: string; hash: string; command: string }[] };
  return new Map(
    dry.tasks
      .filter((task) => task.command !== "<NONEXISTENT>")
      .map((task) => [task.taskId, task.hash]),
  );
}

/**
 * Changes each file a little, as a commit on top of `base`, and plans CI for
 * it. Also says which tasks' hashes the change changed.
 */
function planFor(files: string[]): Plan & { rehashed: string[] } {
  for (const file of files) {
    const path = join(worktree, file);
    const text = readFileSync(path, "utf8");
    // Turborepo reads every package.json, so they stay valid. It reads no
    // other file here but turbo.json, which a case never reaches it with.
    if (file.endsWith("package.json")) {
      const json = JSON.parse(text) as Record<string, unknown>;
      writeFileSync(path, JSON.stringify({ ...json, changedByTest: true }, null, 2));
    } else if (/\.(ya?ml)$|^\.husky\/|^\.prettierignore$/.test(file)) {
      appendFileSync(path, "\n# changed by ci-plan.test.ts\n");
    } else if (/\.(ts|tsx|css|html|json)$/.test(file)) {
      appendFileSync(path, "\n/* changed by ci-plan.test.ts */\n");
    } else {
      appendFileSync(path, "\nchanged by ci-plan.test.ts\n");
    }
  }
  git(worktree, "commit", "--quiet", "--no-verify", "--all", "--message", "change");
  try {
    const after = hashes();
    const rehashed = [...after]
      .filter(([id, hash]) => baseHashes.get(id) !== hash)
      .map(([id]) => id);
    return { ...plan({ cwd: worktree, base, head: "HEAD" }), rehashed: rehashed.sort() };
  } finally {
    git(worktree, "reset", "--quiet", "--hard", base);
  }
}

beforeAll(() => {
  worktree = mkdtempSync(join(tmpdir(), "ci-plan-"));
  git(root, "worktree", "add", "--quiet", "--detach", worktree, "HEAD");
  // What isn't committed here, so the map being edited is the one tested.
  for (const file of list(root, "ls-files", "--modified", "--others", "--exclude-standard")) {
    const from = join(root, file);
    if (!existsSync(from)) continue;
    mkdirSync(dirname(join(worktree, file)), { recursive: true });
    copyFileSync(from, join(worktree, file));
  }
  for (const file of list(root, "ls-files", "--deleted"))
    rmSync(join(worktree, file), { force: true });
  git(worktree, "add", "--all");
  git(worktree, "commit", "--quiet", "--no-verify", "--allow-empty", "--message", "base");
  base = git(worktree, "rev-parse", "HEAD");
  baseHashes = hashes();
});

afterAll(() => {
  if (worktree !== "") git(root, "worktree", "remove", "--force", worktree);
});

describe("CI runs what a change could break, and only that", () => {
  test.each(cases)("$change", ({ files, expect: expected }) => {
    const here = files.filter((file) => existsSync(join(root, file)));
    if (here.length === 0) return;
    const result = planFor(here);
    if (expected === "everything") {
      expect(result.everything).not.toBeNull();
      return;
    }
    expect(result.everything).toBeNull();
    expect(result.tasks).toEqual(expected.runs);
    expect(result.size).toBe(expected.size ?? false);
    expect(result.checkPackages).toBe(expected.checkPackages ?? false);
    expect(result.browsers).toEqual(expected.browsers);

    // What the row says must run really runs, rather than replay a result
    // from before the change: its hash changed with it.
    const mustRun = [
      ...turboChecks.flatMap((check) => expected.runs[check]),
      ...(expected.size === true ? ["//#size"] : []),
      ...(expected.checkPackages === true ? ["//#check:packages"] : []),
    ].sort();
    expect(
      mustRun.filter((id) => !result.rehashed.includes(id)),
      "would replay from the cache",
    ).toEqual([]);
    // And nothing whose hash changed is left out: Turborepo's hashing and its
    // answer about what is affected read the same map, and agree.
    const planned = [
      ...turboChecks.flatMap((check) => result.tasks[check]),
      ...(result.size ? ["//#size"] : []),
      ...(result.checkPackages ? ["//#check:packages"] : []),
    ];
    expect(
      result.rehashed.filter((id) => !planned.includes(id)),
      "changed but not run",
    ).toEqual([]);
  });

  test("a PR whose base isn't in its history runs everything", () => {
    const result = plan({ cwd: worktree, base: "0".repeat(40), head: "HEAD" });
    expect(result.everything).not.toBeNull();
  });

  test("our private repo's weekly run leaves out the benchmark's test, and nothing else", () => {
    const tasksOf = (check: TurboCheck, args: string) => {
      const dry = execFileSync(process.execPath, [turbo, "run", ...args.split(" "), "--dry=json"], {
        cwd: worktree,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
      const { tasks } = JSON.parse(dry) as { tasks: { taskId: string; command: string }[] };
      return tasks
        .filter((task) => task.command !== "<NONEXISTENT>" && task.taskId.endsWith(`#${check}`))
        .map((task) => task.taskId)
        .sort();
    };
    const all = outputs(everything("a run with every check"));
    const weekly = outputs(everything("the weekly run", ["@odux/benchmark"]));
    expect(tasksOf("test", weekly.test ?? "")).toEqual(
      tasksOf("test", all.test ?? "").filter((id) => id !== "@odux/benchmark#test"),
    );
    expect({ ...weekly, test: all.test }).toEqual(all);
  });
});

describe("the map declares everything a check reads", () => {
  /** A workspace and every workspace it depends on, transitively. */
  function reach(name: string, seen = new Set<string>()): Set<string> {
    if (seen.has(name)) return seen;
    seen.add(name);
    for (const dep of byName.get(name)?.uses ?? []) reach(dep, seen);
    return seen;
  }

  test("each workspace with tests says which browsers they need", () => {
    const tested = workspaces.filter((w) => "test" in w.scripts).map((w) => w.name);
    expect(tested.filter((name) => !(name in browsersFor))).toEqual([]);
    expect(
      Object.keys(browsersFor).filter((name) => byName.has(name) && !tested.includes(name)),
    ).toEqual([]);
  });

  test("check:packages depends on every published package and no other", () => {
    const changesets = JSON.parse(readFileSync(join(root, ".changeset/config.json"), "utf8")) as {
      fixed: string[][];
    };
    const turbo = ts.parseConfigFileTextToJson(
      "turbo.json",
      readFileSync(join(root, "turbo.json"), "utf8"),
    ).config as { tasks: Record<string, { dependsOn?: string[] }> };
    const published = (changesets.fixed[0] ?? []).map((name) => `${name}#transit`).sort();
    expect([...(turbo.tasks["//#check:packages"]?.dependsOn ?? [])].sort()).toEqual(published);
  });

  test("each bundle the size check measures is in a workspace it depends on", () => {
    const turbo = ts.parseConfigFileTextToJson(
      "turbo.json",
      readFileSync(join(root, "turbo.json"), "utf8"),
    ).config as { tasks: Record<string, { dependsOn?: string[] }> };
    const reads = new Set(
      (turbo.tasks["//#size"]?.dependsOn ?? []).flatMap((id) => [...reach(id.split("#")[0] ?? "")]),
    );
    for (const path of sizeLimit.flatMap((check) => check.path ?? [])) {
      const owner = workspaces.find((w) => path.startsWith(`${w.dir}/`));
      expect(
        owner !== undefined && reads.has(owner.name),
        `${path} isn't in a workspace size reads`,
      ).toBe(true);
    }
  });

  test("a workspace that imports the Tailwind theme runs every check when it changes", () => {
    // packages/config passes everything on to its dependents but the theme
    // (packages/config/turbo.json), so each reader has to declare it.
    const readers = workspaces.filter(
      (w) =>
        w.name !== short("config") &&
        list(root, "ls-files", w.dir).some((file) =>
          /@odux\/config\/tailwind|packages\/config\/tailwind/.test(
            readFileSync(join(root, file), "latin1"),
          ),
        ),
    );
    if (!existsSync(join(root, "packages/config/tailwind"))) return;
    const result = planFor(["packages/config/tailwind/theme.css"]);
    for (const reader of readers) {
      const expected = checksOf(reader.name.slice("@odux/".length));
      for (const check of turboChecks) {
        expect(result.tasks[check]).toEqual(expect.arrayContaining(expected[check]));
      }
    }
  });

  test("a workspace reads another workspace's folder only if it depends on it", () => {
    // A path into another workspace, such as the benchmark's
    // "../../../../packages/engine-core/fixtures/tokens/": the map passes on a
    // dependency's every file, so a read from one is declared, and a read
    // from any other workspace isn't.
    const dirs = new Map(workspaces.map((w) => [w.dir, w.name]));
    const into = /(?:(?:\.\.\/)+|["'`])((?:apps|packages)\/[\w-]+)/g;
    const problems: string[] = [];
    for (const workspace of workspaces) {
      const reads = reach(workspace.name);
      for (const file of list(root, "ls-files", workspace.dir)) {
        if (!/\.(ts|tsx|js|mjs|json|jsonc|css)$/.test(file)) continue;
        for (const [, dir] of readFileSync(join(root, file), "utf8").matchAll(into)) {
          const other = dirs.get(dir ?? "");
          if (other !== undefined && !reads.has(other)) problems.push(`${file} reads ${dir}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });
});
