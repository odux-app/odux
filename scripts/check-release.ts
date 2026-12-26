// Checks that a change to a published package comes with its release.
// `pnpm check:release` runs it, and CI on every PR (.github/workflows/ci.yml).
//
// A merge is what publishes (decided 26 Dec 2026). The release workflow
// publishes each version npm doesn't have yet, and nothing for a commit that
// raises no version (.github/workflows/release.yml). The public copy of the
// repo shows every merge at once, so a change merged with no new version
// leaves the public source ahead of what npm serves: after one such merge
// engine-web's README there described an export, `hostTag`, that the version
// on npm didn't have, until a second PR raised the version three days later.
//
// So a PR that changes what npm gets from a published package:
// - raises the packages' version above the base branch's, and
// - has a section for that version in each package's changelog.
// `pnpm changeset` and then `pnpm version-packages` write both
// (.changeset/README.md). And no PR leaves a changeset behind in .changeset,
// since no later step would release it.
//
// What npm gets changes in two ways:
// - a file of the package changes. Which files count is decided the way
//   Changesets decides which packages a change touches: `changedFilePatterns`
//   in .changeset/config.json, matched against the file's path inside its
//   package;
// - pnpm's catalog gives a new version to something the package depends on
//   when installed, as flow-schema depends on Zod. pnpm writes the catalog's
//   version into the package it packs, so a bump there publishes nothing
//   until the version is raised, though no file of the package changed.
//
// Run it locally, before or after committing:
//   node scripts/check-release.ts            # against origin/master
//   node scripts/check-release.ts <commit>   # against any commit or branch
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, matchesGlob } from "node:path";

/** A published package, before the change and with it. */
export interface Published {
  name: string;
  /** Its folder from the repo's root, as in "packages/engine-web". */
  dir: string;
  /** Its version on the base branch, or null for a package the change adds. */
  before: string | null;
  /** Its version with the change. */
  after: string;
  /** Its CHANGELOG.md with the change, or "" where it has none. */
  changelog: string;
}

/** Something a published package depends on when installed, at the catalog's version. */
export interface FromCatalog {
  /** The published package that depends on it. */
  usedBy: string;
  name: string;
  /** The catalog's version where the branch left the base, or null if it had none. */
  before: string | null;
  /** The catalog's version with the change. */
  after: string;
}

export interface Change {
  /** Every file the change adds, edits or deletes, from the repo's root. */
  files: string[];
  packages: Published[];
  /** `changedFilePatterns` of .changeset/config.json. */
  patterns: string[];
  /** The changesets in .changeset with the change, from the repo's root. */
  pending: string[];
  fromCatalog: FromCatalog[];
}

/**
 * Whether a file is part of what npm gets from the package in `dir`: its path
 * inside the package matches one of the patterns and none that starts with
 * `!`, which is how Changesets reads the same list.
 */
export function reaches(file: string, dir: string, patterns: readonly string[]): boolean {
  if (!file.startsWith(`${dir}/`)) return false;
  const inside = file.slice(dir.length + 1);
  const matches = (pattern: string) => matchesGlob(inside, pattern);
  return (
    patterns.filter((pattern) => !pattern.startsWith("!")).some(matches) &&
    !patterns
      .filter((pattern) => pattern.startsWith("!"))
      .map((pattern) => pattern.slice(1))
      .some(matches)
  );
}

/**
 * Why the change is due a release: the first thing in it that changes what
 * npm gets, as the start of a sentence. Undefined when nothing does.
 */
export function causeOf(change: Change): string | undefined {
  const file = change.files.find((each) =>
    change.packages.some((published) => reaches(each, published.dir, change.patterns)),
  );
  if (file !== undefined) return `${file} changes what npm gets`;
  const bumped = change.fromCatalog.find(
    (each) => each.before !== null && each.before !== each.after,
  );
  if (bumped === undefined) return undefined;
  return (
    `pnpm-workspace.yaml takes ${bumped.name}, which ${bumped.usedBy} depends on, ` +
    `from ${bumped.before ?? ""} to ${bumped.after}, which changes what npm gets`
  );
}

/** A version as its three numbers, or null for anything else. */
function numbers(version: string): [number, number, number] | null {
  const parts = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  return parts === null ? null : [Number(parts[1]), Number(parts[2]), Number(parts[3])];
}

/** Whether `version` is a later one than `than`. */
function above(version: [number, number, number], than: [number, number, number]): boolean {
  for (const part of [0, 1, 2] as const) {
    if (version[part] !== than[part]) return version[part] > than[part];
  }
  return false;
}

const listed = (names: readonly string[]) =>
  names.length < 2
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1] ?? ""}`;

/** What is wrong with the change, one sentence each. None when it can merge. */
export function problemsOf(change: Change): string[] {
  const problems = change.pending.map(
    (file) =>
      `${file} is a changeset that no version has taken, and nothing after the merge would release it. ` +
      "Run `pnpm version-packages`, which writes it into the changelogs and raises the version.",
  );

  const cause = causeOf(change);
  if (cause === undefined) return problems;

  const unread = change.packages.filter(
    (published) =>
      numbers(published.after) === null ||
      (published.before !== null && numbers(published.before) === null),
  );
  if (unread.length > 0) {
    return [
      ...problems,
      ...unread.map(
        (published) =>
          `${published.name}'s version, "${published.after}"${published.before === null ? "" : ` after "${published.before}"`}, ` +
          "isn't three numbers as in 0.3.1, so it can't be told whether it was raised.",
      ),
    ];
  }

  const notRaised = change.packages.filter((published) => {
    const after = numbers(published.after);
    const before = published.before === null ? null : numbers(published.before);
    return after !== null && before !== null && !above(after, before);
  });
  if (notRaised.length > 0) {
    const versions = [...new Set(notRaised.map((published) => published.after))];
    problems.push(
      `${cause}, and merging publishes only a version npm doesn't have: ` +
        `${listed(notRaised.map((published) => published.name))} ${notRaised.length === 1 ? "is" : "are"} at ` +
        `${listed(versions)}, no later than the base branch. ` +
        "Run `pnpm changeset`, then `pnpm version-packages` (.changeset/README.md). " +
        "If the base branch took that version after this branch did, take its versions and changelogs first.",
    );
  }

  for (const published of change.packages) {
    if (notRaised.includes(published)) continue;
    const heading = `## ${published.after}`;
    if (!published.changelog.split("\n").some((line) => line.trim() === heading)) {
      problems.push(
        `${published.name} is at ${published.after}, and ${published.dir}/CHANGELOG.md has no "${heading}". ` +
          "A version is raised by `pnpm version-packages`, never by hand, so that the changelog says what it holds.",
      );
    }
  }
  return problems;
}

/**
 * The versions in pnpm's catalog, by name: the entries under `catalog:` in
 * pnpm-workspace.yaml, each a name and a version on a line of its own.
 */
export function catalogOf(workspaceYaml: string): Map<string, string> {
  const catalog = new Map<string, string>();
  let inside = false;
  for (const line of workspaceYaml.split("\n")) {
    // A comment at the margin ends no block.
    if (line.startsWith("#")) continue;
    if (/^\S/.test(line)) {
      inside = /^catalog:\s*(#.*)?$/.test(line);
      continue;
    }
    if (!inside) continue;
    const entry = /^\s+(?:"([^"]+)"|'([^']+)'|([^\s"'#:][^\s:]*)):\s+(\S.*?)\s*$/.exec(line);
    if (entry === null) continue;
    const name = entry[1] ?? entry[2] ?? entry[3] ?? "";
    const version = (entry[4] ?? "").replace(/\s+#.*$/, "").replace(/^(["'])(.*)\1$/, "$2");
    catalog.set(name, version);
  }
  return catalog;
}

/** The change this checkout makes to `base`, as a pull request would show it. */
export function readChange(root: string, base: string): Change {
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  // Separated by NUL, so git prints each path as it is, quoting none.
  const paths = (text: string) => text.split("\0").filter((path) => path !== "");
  const json = (text: string) => JSON.parse(text) as unknown;
  /** A file as a commit holds it, or null where it holds none. */
  const at = (commit: string, file: string) => {
    try {
      return git("show", `${commit}:${file}`);
    } catch {
      return null;
    }
  };

  // What the branch changed since it left the base, and not what the base
  // gained meanwhile. With what isn't committed yet and files git doesn't
  // track yet, so it answers before a commit too. A renamed file counts at
  // both paths: moved out of a package's `src`, it still leaves the package.
  const from = git("merge-base", base, "HEAD").trim();
  const files = [
    ...paths(git("diff", "--name-only", "--no-renames", "-z", from)),
    ...paths(git("ls-files", "--others", "--exclude-standard", "-z")),
  ];

  const config = json(readFileSync(join(root, ".changeset/config.json"), "utf8")) as {
    fixed: string[][];
    changedFilePatterns: string[];
  };
  interface Manifest {
    name: string;
    version: string;
    dependencies?: Record<string, string>;
    peerDependencies?: Record<string, string>;
    optionalDependencies?: Record<string, string>;
  }
  const manifests = new Map(
    readdirSync(join(root, "packages"))
      .map((folder) => `packages/${folder}`)
      .filter((dir) => existsSync(join(root, dir, "package.json")))
      .map((dir) => {
        const manifest = json(readFileSync(join(root, dir, "package.json"), "utf8")) as Manifest;
        return [manifest.name, { dir, manifest }];
      }),
  );
  const published = (config.fixed[0] ?? []).map((name) => {
    const found = manifests.get(name);
    if (found === undefined) throw new Error(`${name} is not in packages/.`);
    return found;
  });

  const packages = published.map(({ dir, manifest }): Published => {
    // The version on the base branch as it is now, not where this branch
    // left it: a branch that raised the version before the base took the
    // same one hasn't raised it any more.
    const onBase = at(base, `${dir}/package.json`);
    const changelog = join(root, dir, "CHANGELOG.md");
    return {
      name: manifest.name,
      dir,
      before: onBase === null ? null : (json(onBase) as Manifest).version,
      after: manifest.version,
      changelog: existsSync(changelog) ? readFileSync(changelog, "utf8") : "",
    };
  });

  // What each package depends on when installed and takes from the catalog.
  // Not its devDependencies: nobody who installs the package gets those.
  const catalog = catalogOf(readFileSync(join(root, "pnpm-workspace.yaml"), "utf8"));
  const catalogBefore = catalogOf(at(from, "pnpm-workspace.yaml") ?? "");
  const fromCatalog = published.flatMap(({ manifest }) =>
    Object.entries({
      ...manifest.dependencies,
      ...manifest.peerDependencies,
      ...manifest.optionalDependencies,
    })
      .filter(([, range]) => range.startsWith("catalog:"))
      .map(([name, range]): FromCatalog => {
        const after = catalog.get(name);
        if (range !== "catalog:" || after === undefined) {
          throw new Error(
            `${manifest.name} depends on ${name} as "${range}", which isn't in the catalog of pnpm-workspace.yaml as this check reads it.`,
          );
        }
        return { usedBy: manifest.name, name, before: catalogBefore.get(name) ?? null, after };
      }),
  );

  const pending = readdirSync(join(root, ".changeset"))
    .filter((file) => file.endsWith(".md") && file !== "README.md")
    .map((file) => `.changeset/${file}`)
    .sort();

  return { files, packages, patterns: config.changedFilePatterns, pending, fromCatalog };
}

function main() {
  const root = join(import.meta.dirname, "..");
  const base = process.argv[2] ?? "origin/master";
  const change = readChange(root, base);
  const problems = problemsOf(change);
  if (problems.length > 0) {
    for (const problem of problems) console.error(`✗ ${problem}`);
    process.exit(1);
  }
  const versions = listed([...new Set(change.packages.map((published) => published.after))]);
  console.log(
    causeOf(change) === undefined
      ? "This change leaves what npm gets as it is: merging it publishes nothing."
      : `This change raises the published packages to ${versions}: merging it publishes that version.`,
  );
}

if (import.meta.main) main();
