// Holds the release check to the changes it must tell apart: each case is a
// change a real PR makes, and whether it may merge. A merge publishes what it
// changes in a published package, so a case let through wrongly is either a
// change npm never gets or a version nobody wrote a changelog for.
//
// The patterns are the repo's own (.changeset/config.json), so a pattern
// added or dropped there shows here as a case that changed sides.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import {
  catalogOf,
  problemsOf,
  reaches,
  readChange,
  type Change,
  type Published,
} from "./check-release.ts";

const root = join(import.meta.dirname, "..");
const config = readFileSync(join(root, ".changeset/config.json"), "utf8");
const { changedFilePatterns: patterns } = JSON.parse(config) as { changedFilePatterns: string[] };

const published = ["flow-schema", "engine-core", "engine-web"];

/** A changelog with a section for each version, newest first. */
const changelog = (name: string, versions: string[]) =>
  [`# @odux/${name}`, ...versions.map((version) => `## ${version}\n\n- What changed.`)].join(
    "\n\n",
  );

/**
 * The three packages going from one version to another, with a changelog
 * section for `logged`: the new version's, unless a case says otherwise.
 */
function packages(before: string | null, after: string, logged = after): Published[] {
  return published.map((name) => ({
    name: `@odux/${name}`,
    dir: `packages/${name}`,
    before,
    after,
    changelog: changelog(name, before === null ? [logged] : [logged, before]),
  }));
}

const change = (partial: Partial<Change>): Change => ({
  files: [],
  packages: packages("0.3.0", "0.3.0"),
  patterns,
  pending: [],
  fromCatalog: [{ usedBy: "@odux/flow-schema", name: "zod", before: "4.6.7", after: "4.6.7" }],
  ...partial,
});

describe("what npm gets from a package", () => {
  const cases: [file: string, gets: boolean, why: string][] = [
    ["packages/engine-web/src/anchor/anchor.ts", true, "its source, which dist is built from"],
    ["packages/engine-core/src/scoring/weights.ts", true, "its source, at any depth"],
    ["packages/engine-web/package.json", true, "what npm reads the package from"],
    ["packages/engine-web/tsconfig.build.json", true, "how dist is built"],
    ["packages/engine-web/README.md", true, "npm shows it as the package's page"],
    ["packages/engine-web/LICENSE", true, "the terms each version is published under"],
    ["packages/engine-web/src/dom/own-host.test.ts", false, "a test, which dist leaves out"],
    ["packages/flow-schema/src/__snapshots__/schema.test.ts.snap", false, "a test's snapshot"],
    ["packages/engine-web/test/render.ts", false, "a test helper, outside src"],
    ["packages/engine-web/vitest.config.ts", false, "how its tests run"],
    ["packages/engine-core/fixtures/tokens/angular.json", false, "a test's fixture"],
    // Written by the version step itself, so it never changes without a version.
    ["packages/engine-web/CHANGELOG.md", false, "the changelog"],
  ];
  test.each(cases)("%s: %s (%s)", (file, gets) => {
    const dir = file.split("/").slice(0, 2).join("/");
    expect(reaches(file, dir, patterns)).toBe(gets);
  });

  test("a file belongs to the package whose folder it is in, and to no other", () => {
    expect(
      reaches("packages/engine-web/src/anchor/anchor.ts", "packages/engine-core", patterns),
    ).toBe(false);
    // A folder whose name only starts the same, where the rest of the path
    // would read as a file in the package's source.
    expect(reaches("packages/engine-web-src/anchor.ts", "packages/engine-web", patterns)).toBe(
      false,
    );
  });
});

describe("a change that may merge", () => {
  test("a fix to engine-web, with the version raised and the changelogs written", () => {
    expect(
      problemsOf(
        change({
          files: [
            "packages/engine-web/src/anchor/anchor.ts",
            "packages/engine-web/src/anchor/anchor.test.ts",
            ...published.flatMap((name) => [
              `packages/${name}/package.json`,
              `packages/${name}/CHANGELOG.md`,
            ]),
          ],
          packages: packages("0.3.0", "0.3.1"),
        }),
      ),
    ).toEqual([]);
  });

  test("tests, fixtures, the benchmark, the unpublished runtime and docs ask for no version", () => {
    expect(
      problemsOf(
        change({
          files: [
            "packages/engine-web/src/anchor/anchor.test.ts",
            "packages/engine-core/fixtures/tokens/angular.json",
            "apps/benchmark/src/harness/harness.ts",
            "packages/runtime/src/steps/tooltip.ts",
            "docs/project-context.md",
            ".changeset/README.md",
          ],
        }),
      ),
    ).toEqual([]);
  });

  test("a version raised with nothing else changed, as a release PR was", () => {
    expect(
      problemsOf(
        change({
          files: published.flatMap((name) => [
            `packages/${name}/package.json`,
            `packages/${name}/CHANGELOG.md`,
          ]),
          packages: packages("0.2.0", "0.3.0"),
        }),
      ),
    ).toEqual([]);
  });

  test("a new Zod for flow-schema from the catalog, with the version raised", () => {
    expect(
      problemsOf(
        change({
          files: [
            "pnpm-workspace.yaml",
            "pnpm-lock.yaml",
            ...published.flatMap((name) => [
              `packages/${name}/package.json`,
              `packages/${name}/CHANGELOG.md`,
            ]),
          ],
          packages: packages("0.3.0", "0.3.1"),
          fromCatalog: [
            { usedBy: "@odux/flow-schema", name: "zod", before: "4.6.7", after: "4.7.0" },
          ],
        }),
      ),
    ).toEqual([]);
  });

  test("a later version is told by its numbers: 0.10.0 comes after 0.9.0, and 1.0.0 after 0.9.9", () => {
    const files = ["packages/engine-core/src/resolve/resolve.ts"];
    expect(problemsOf(change({ files, packages: packages("0.9.0", "0.10.0") }))).toEqual([]);
    expect(problemsOf(change({ files, packages: packages("0.9.9", "1.0.0") }))).toEqual([]);
    expect(problemsOf(change({ files, packages: packages("0.3.9", "0.4.0") }))).toEqual([]);
  });

  test("a package that joins the published ones, at the version they move to", () => {
    const joining: Published = {
      name: "@odux/runtime",
      dir: "packages/runtime",
      before: null,
      after: "0.4.0",
      changelog: changelog("runtime", ["0.4.0"]),
    };
    expect(
      problemsOf(
        change({
          files: ["packages/runtime/package.json", ".changeset/config.json"],
          packages: [...packages("0.3.0", "0.4.0"), joining],
        }),
      ),
    ).toEqual([]);
  });
});

describe("a change that may not merge", () => {
  test("the tooltip's PR as it merged on 23 Dec 2026: a new export, a changeset beside it, the version left for later", () => {
    const problems = problemsOf(
      change({
        files: [
          ".changeset/own-host-left-out.md",
          "packages/engine-web/src/dom/own-host.ts",
          "packages/engine-web/src/index.ts",
          "packages/engine-web/README.md",
        ],
        packages: packages("0.2.0", "0.2.0"),
        pending: [".changeset/own-host-left-out.md"],
      }),
    );
    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain(".changeset/own-host-left-out.md is a changeset");
    expect(problems[1]).toContain("packages/engine-web/src/dom/own-host.ts changes what npm gets");
    expect(problems[1]).toContain(
      "@odux/flow-schema, @odux/engine-core and @odux/engine-web are at 0.2.0",
    );
  });

  test("a package's README alone: npm would go on showing the old page", () => {
    const problems = problemsOf(change({ files: ["packages/engine-core/README.md"] }));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("packages/engine-core/README.md changes what npm gets");
  });

  test("a new Zod in the catalog alone: flow-schema's own files are untouched, and npm would keep the old Zod", () => {
    const problems = problemsOf(
      change({
        files: ["pnpm-workspace.yaml", "pnpm-lock.yaml"],
        fromCatalog: [
          { usedBy: "@odux/flow-schema", name: "zod", before: "4.6.7", after: "4.7.0" },
        ],
      }),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(
      "pnpm-workspace.yaml takes zod, which @odux/flow-schema depends on, from 4.6.7 to 4.7.0",
    );
  });

  test("a file deleted from a package's source", () => {
    expect(problemsOf(change({ files: ["packages/engine-web/src/legacy.ts"] }))).toHaveLength(1);
  });

  test("two PRs open at once: the base took the version this branch raised to", () => {
    // Both went from 0.3.0 to 0.3.1. The first merged, so 0.3.1 is on npm
    // with the first's change alone, and the release would publish nothing
    // for the second.
    const problems = problemsOf(
      change({
        files: ["packages/engine-core/src/resolve/resolve.ts"],
        packages: packages("0.3.1", "0.3.1"),
      }),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("no later than the base branch");
  });

  test("a version that goes back", () => {
    expect(
      problemsOf(
        change({
          files: ["packages/engine-core/src/resolve/resolve.ts"],
          packages: packages("0.3.1", "0.3.0"),
        }),
      ),
    ).toHaveLength(1);
  });

  test("a version raised by hand: no changelog says what it holds", () => {
    const problems = problemsOf(
      change({
        files: ["packages/engine-web/src/anchor/anchor.ts"],
        packages: packages("0.3.0", "0.3.1", "0.3.0"),
      }),
    );
    expect(problems).toHaveLength(3);
    expect(problems[2]).toContain('packages/engine-web/CHANGELOG.md has no "## 0.3.1"');
  });

  test("a changeset left behind by a PR that changes no package", () => {
    const problems = problemsOf(
      change({ files: [".changeset/later.md"], pending: [".changeset/later.md"] }),
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("pnpm version-packages");
  });

  test("a version that isn't three numbers, which can't be compared", () => {
    const problems = problemsOf(
      change({
        files: ["packages/engine-web/src/anchor/anchor.ts"],
        packages: packages("0.3.0", "0.4.0-next.1"),
      }),
    );
    expect(problems).toHaveLength(3);
    expect(problems[0]).toContain('"0.4.0-next.1" after "0.3.0"');
  });
});

describe("pnpm's catalog", () => {
  test("names quoted or not, aliases, comments, and the blocks around it", () => {
    const catalog = catalogOf(
      [
        "packages:",
        "  - packages/*",
        "",
        "catalog:",
        "  # A comment, with a colon: here.",
        '  "@eslint/js": 10.0.1',
        "  '@types/node': \"24.1.0\"",
        "# A comment at the margin.",
        "  vue2: npm:vue@2.7.16",
        "",
        "  zod: 4.6.7 # the newest",
        "peerDependencyRules:",
        "  allowedVersions:",
        "    react: 19",
      ].join("\n"),
    );
    expect([...catalog]).toEqual([
      ["@eslint/js", "10.0.1"],
      ["@types/node", "24.1.0"],
      ["vue2", "npm:vue@2.7.16"],
      ["zod", "4.6.7"],
    ]);
  });

  test("this repo's: everything a published package depends on from it is read", () => {
    const catalog = catalogOf(readFileSync(join(root, "pnpm-workspace.yaml"), "utf8"));
    const used = published.flatMap((name) => {
      const manifest = JSON.parse(
        readFileSync(join(root, `packages/${name}/package.json`), "utf8"),
      ) as Record<string, Record<string, string> | undefined>;
      return Object.entries({
        ...manifest.dependencies,
        ...manifest.peerDependencies,
        ...manifest.optionalDependencies,
      })
        .filter(([, range]) => range.startsWith("catalog:"))
        .map(([dependency]) => dependency);
    });
    // flow-schema validates with Zod, the one thing an install brings along.
    expect(used).toContain("zod");
    for (const dependency of used) expect(catalog.get(dependency)).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

describe("reading the change from git", () => {
  // No hook runs, and the commits need an author wherever this runs.
  const env = {
    ...process.env,
    GIT_AUTHOR_NAME: "check-release.test.ts",
    GIT_AUTHOR_EMAIL: "check-release@localhost",
    GIT_COMMITTER_NAME: "check-release.test.ts",
    GIT_COMMITTER_EMAIL: "check-release@localhost",
  };
  let repo = "";
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "core.hooksPath=/dev/null", ...args], {
      cwd: repo,
      env,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  const write = (file: string, text: string) => {
    mkdirSync(dirname(join(repo, file)), { recursive: true });
    writeFileSync(join(repo, file), text);
  };
  // As in the repo: flow-schema brings Zod along, at the catalog's version.
  const manifest = (name: string, version: string) =>
    `${JSON.stringify(
      {
        name: `@odux/${name}`,
        version,
        ...(name === "flow-schema" ? { dependencies: { zod: "catalog:" } } : {}),
        devDependencies: { typescript: "catalog:" },
      },
      null,
      2,
    )}\n`;
  const workspace = (zod: string, typescript: string) =>
    `packages:\n  - packages/*\n\ncatalog:\n  typescript: ${typescript}\n  zod: ${zod}\n`;
  const commit = (message: string) => {
    git("add", "-A");
    git("commit", "-q", "-m", message);
  };

  /** A repo with the three packages at 0.3.0 on master, and a branch from it. */
  function start() {
    repo = mkdtempSync(join(tmpdir(), "check-release-"));
    git("init", "-q", "-b", "master");
    write(".changeset/config.json", config);
    write(".changeset/README.md", "# Changesets\n");
    write("pnpm-workspace.yaml", workspace("4.6.7", "6.0.2"));
    for (const name of published) {
      write(`packages/${name}/package.json`, manifest(name, "0.3.0"));
      write(`packages/${name}/CHANGELOG.md`, changelog(name, ["0.3.0"]));
      write(`packages/${name}/src/index.ts`, "export {};\n");
    }
    write("packages/engine-web/src/dom/dom.ts", "export const dom = 1;\n");
    commit("the base");
    git("switch", "-q", "-c", "work");
  }

  afterEach(() => {
    if (repo !== "") rmSync(repo, { recursive: true, force: true });
    repo = "";
  });

  test("the branch's commits, what isn't committed, and files git doesn't track yet", () => {
    start();
    write("packages/engine-core/src/resolve/resolve.ts", "export const resolve = 1;\n");
    commit("a committed change");
    write("packages/engine-web/src/index.ts", "export const edited = 1;\n");
    write("packages/engine-web/src/dom/own-host.ts", "export const hostTag = 1;\n");
    write(".changeset/own-host-left-out.md", '---\n"@odux/engine-web": minor\n---\n\nText.\n');

    const read = readChange(repo, "master");
    expect([...read.files].sort()).toEqual([
      ".changeset/own-host-left-out.md",
      "packages/engine-core/src/resolve/resolve.ts",
      "packages/engine-web/src/dom/own-host.ts",
      "packages/engine-web/src/index.ts",
    ]);
    expect(read.pending).toEqual([".changeset/own-host-left-out.md"]);
    expect(read.patterns).toEqual(patterns);
    expect(read.packages.map(({ name, dir, before, after }) => [name, dir, before, after])).toEqual(
      published.map((name) => [`@odux/${name}`, `packages/${name}`, "0.3.0", "0.3.0"]),
    );
    expect(problemsOf(read)).toHaveLength(2);
  });

  test("a file deleted, and one moved out of a package, both leave what npm gets", () => {
    start();
    rmSync(join(repo, "packages/engine-web/src/dom/dom.ts"));
    mkdirSync(join(repo, "docs"));
    renameSync(join(repo, "packages/engine-core/src/index.ts"), join(repo, "docs/index.ts"));
    commit("a file deleted and a file moved");

    const read = readChange(repo, "master");
    expect([...read.files].sort()).toEqual([
      "docs/index.ts",
      "packages/engine-core/src/index.ts",
      "packages/engine-web/src/dom/dom.ts",
    ]);
    expect(problemsOf(read)).toHaveLength(1);
  });

  test("what the base gained meanwhile is not the branch's change, and its version is the one to beat", () => {
    start();
    // This branch fixes engine-web as 0.3.1.
    write("packages/engine-web/src/dom/dom.ts", "export const dom = 2;\n");
    for (const name of published) {
      write(`packages/${name}/package.json`, manifest(name, "0.3.1"));
      write(`packages/${name}/CHANGELOG.md`, changelog(name, ["0.3.1", "0.3.0"]));
    }
    commit("a fix, as 0.3.1");
    expect(problemsOf(readChange(repo, "master"))).toEqual([]);

    // Meanwhile another PR merges a fix to engine-core, as 0.3.1 too.
    git("switch", "-q", "master");
    write("packages/engine-core/src/resolve/resolve.ts", "export const resolve = 1;\n");
    for (const name of published) write(`packages/${name}/package.json`, manifest(name, "0.3.1"));
    commit("another fix, as 0.3.1");
    git("switch", "-q", "work");

    const read = readChange(repo, "master");
    expect(read.files).not.toContain("packages/engine-core/src/resolve/resolve.ts");
    expect(read.packages.map((each) => each.before)).toEqual(["0.3.1", "0.3.1", "0.3.1"]);
    const problems = problemsOf(read);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("no later than the base branch");
  });

  test("a branch behind the base that changes no package is asked for nothing", () => {
    start();
    write("docs/notes.md", "A note.\n");
    commit("a doc");
    git("switch", "-q", "master");
    write("packages/engine-core/src/resolve/resolve.ts", "export const resolve = 1;\n");
    for (const name of published) write(`packages/${name}/package.json`, manifest(name, "0.4.0"));
    commit("a release the branch doesn't have");
    git("switch", "-q", "work");

    const read = readChange(repo, "master");
    expect(read.files).toEqual(["docs/notes.md"]);
    expect(problemsOf(read)).toEqual([]);
  });

  test("a new Zod in the catalog is a change to flow-schema; a new TypeScript, which no install brings, is not", () => {
    start();
    write("pnpm-workspace.yaml", workspace("4.6.7", "6.1.0"));
    commit("a new TypeScript");
    const tools = readChange(repo, "master");
    expect(tools.fromCatalog).toEqual([
      { usedBy: "@odux/flow-schema", name: "zod", before: "4.6.7", after: "4.6.7" },
    ]);
    expect(problemsOf(tools)).toEqual([]);

    write("pnpm-workspace.yaml", workspace("4.7.0", "6.1.0"));
    const zod = readChange(repo, "master");
    expect(zod.fromCatalog).toEqual([
      { usedBy: "@odux/flow-schema", name: "zod", before: "4.6.7", after: "4.7.0" },
    ]);
    expect(problemsOf(zod)).toHaveLength(1);
  });

  test("a new Zod the base took meanwhile is not the branch's change", () => {
    start();
    write("docs/notes.md", "A note.\n");
    commit("a doc");
    git("switch", "-q", "master");
    write("pnpm-workspace.yaml", workspace("4.7.0", "6.0.2"));
    for (const name of published) write(`packages/${name}/package.json`, manifest(name, "0.3.1"));
    commit("a new Zod, as 0.3.1");
    git("switch", "-q", "work");

    const read = readChange(repo, "master");
    expect(read.fromCatalog).toEqual([
      { usedBy: "@odux/flow-schema", name: "zod", before: "4.6.7", after: "4.6.7" },
    ]);
    expect(problemsOf(read)).toEqual([]);
  });

  test("a package the change adds has no version on the base", () => {
    start();
    write("packages/runtime/package.json", manifest("runtime", "0.4.0"));
    write("packages/runtime/CHANGELOG.md", changelog("runtime", ["0.4.0"]));
    const joined = JSON.parse(config) as { fixed: string[][] };
    joined.fixed[0]?.push("@odux/runtime");
    write(".changeset/config.json", JSON.stringify(joined));
    for (const name of published) {
      write(`packages/${name}/package.json`, manifest(name, "0.4.0"));
      write(`packages/${name}/CHANGELOG.md`, changelog(name, ["0.4.0", "0.3.0"]));
    }

    const read = readChange(repo, "master");
    expect(read.packages.map((each) => [each.name, each.before])).toContainEqual([
      "@odux/runtime",
      null,
    ]);
    expect(problemsOf(read)).toEqual([]);
  });
});
