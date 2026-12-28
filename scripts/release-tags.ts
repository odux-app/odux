// Which tags the public repo lacks: one for each version npm serves, on the
// commit that version was built from, named as Changesets names them
// (`@odux/engine-web@0.1.1`). The release workflow
// (.github/workflows/release.yml) runs it on every run and makes the tags it
// prints.
//
// A run tags what it published on its own commit. The rest is for a run that
// published and then failed before its tags, as the release of 0.15.0 did on
// 27 Dec 2026 (until-served.ts). The next run finds each version npm serves
// that has no tag, and tags it on the commit npm records it as built from:
// npm's trusted publishing keeps that commit with the release, as its
// provenance. For the 39 tags the repo had that day, 0.2.0 to 0.14.0 of each
// package, it named the commit the tag was on.
//
// Nothing is guessed. A version npm records no commit for gets no tag: 0.1.0
// and the placeholder before it are the two. Neither does one whose commit
// this repo doesn't have, or has with another version in the package's
// package.json.
//
//   node scripts/release-tags.ts [<name>@<version> ...]   # what this run published
//
// It prints `<tag> <commit>` for each tag to make, and why it makes none for
// the rest. It changes nothing.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export interface Tag {
  tag: string;
  commit: string;
}

export interface Untagged {
  tag: string;
  why: string;
}

export interface Known {
  /** Every `name@version` npm serves of the published packages. */
  served: readonly string[];
  /** The tags the repo has. */
  tagged: ReadonlySet<string>;
  /** What this run published, from `head`. npm may not list it yet. */
  published: readonly string[];
  /** The commit this run is on. */
  head: string;
  /** The commit npm records a version as built from, if it records one. */
  builtFrom: (spec: string) => string | undefined;
  /** The package's version at a commit, if the repo has the commit and the package in it. */
  versionAt: (name: string, commit: string) => string | undefined;
}

/** `@odux/engine-web@0.1.1` as its name and its version. */
export function partsOf(spec: string): { name: string; version: string } {
  const at = spec.lastIndexOf("@");
  return { name: spec.slice(0, at), version: spec.slice(at + 1) };
}

/** The tags to make, and each version that gets none with the reason. */
export function tagsToMake(known: Known): { tags: Tag[]; untagged: Untagged[] } {
  const tags: Tag[] = [];
  const untagged: Untagged[] = [];
  const specs = [...new Set([...known.published, ...known.served])];
  for (const spec of specs) {
    if (known.tagged.has(spec)) continue;
    const { name, version } = partsOf(spec);
    const commit = known.published.includes(spec) ? known.head : known.builtFrom(spec);
    if (commit === undefined) {
      untagged.push({ tag: spec, why: "npm records no commit it was built from" });
      continue;
    }
    const there = known.versionAt(name, commit);
    if (there === undefined) {
      untagged.push({
        tag: spec,
        why: `npm records it as built from ${commit}, which this repo doesn't have`,
      });
    } else if (there !== version) {
      untagged.push({
        tag: spec,
        why: `npm records it as built from ${commit}, where ${name} is at ${there}`,
      });
    } else {
      tags.push({ tag: spec, commit });
    }
  }
  return { tags, untagged };
}

/** `value[key]`, where `value` is an object or an array that has it. */
const at = (value: unknown, key: string | number): unknown =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>)[key] : undefined;

/**
 * The commit a release was built from, out of what npm's registry answers at
 * `/-/npm/v1/attestations/<name>@<version>`: the SLSA provenance among the
 * attestations, whose statement names the commit of the repo the workflow
 * ran on. Undefined where there is none, or it names no commit.
 */
export function commitOf(answer: unknown): string | undefined {
  const attestations = at(answer, "attestations");
  if (!Array.isArray(attestations)) return undefined;
  for (const attestation of attestations) {
    if (at(attestation, "predicateType") !== "https://slsa.dev/provenance/v1") continue;
    const payload = at(at(at(attestation, "bundle"), "dsseEnvelope"), "payload");
    if (typeof payload !== "string") continue;
    let statement: unknown;
    try {
      statement = JSON.parse(Buffer.from(payload, "base64").toString("utf8"));
    } catch {
      continue;
    }
    const sources = at(at(at(statement, "predicate"), "buildDefinition"), "resolvedDependencies");
    const commit = at(at(at(sources, 0), "digest"), "gitCommit");
    if (typeof commit === "string" && /^[0-9a-f]{40}$/.test(commit)) return commit;
  }
  return undefined;
}

async function main() {
  const root = join(import.meta.dirname, "..");
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const readJson = (text: string): unknown => JSON.parse(text);

  // The published packages, and the folder of each.
  const names = at(
    at(readJson(readFileSync(join(root, ".changeset/config.json"), "utf8")), "fixed"),
    0,
  );
  if (!Array.isArray(names)) throw new Error('.changeset/config.json has no "fixed" group.');
  const folders = new Map<string, string>();
  for (const folder of readdirSync(join(root, "packages"))) {
    const name = at(
      readJson(readFileSync(join(root, "packages", folder, "package.json"), "utf8")),
      "name",
    );
    if (typeof name === "string") folders.set(name, folder);
  }

  const published = process.argv.slice(2);
  const served: string[] = [];
  for (const name of names as unknown[]) {
    if (typeof name !== "string") continue;
    // One version prints as a string, more as a list.
    const listed = readJson(
      execFileSync("npm", ["view", name, "versions", "--json"], { cwd: root, encoding: "utf8" }),
    );
    for (const version of Array.isArray(listed) ? (listed as unknown[]) : [listed]) {
      if (typeof version === "string") served.push(`${name}@${version}`);
    }
  }

  // From the remote, so a tag this checkout didn't fetch still counts.
  const tagged = new Set(
    git("ls-remote", "--tags", "origin")
      .split("\n")
      .map((line) => /\trefs\/tags\/(.+?)(\^\{\})?$/.exec(line)?.[1])
      .filter((tag) => tag !== undefined),
  );

  const recorded = new Map<string, string>();
  for (const spec of served) {
    if (tagged.has(spec) || published.includes(spec)) continue;
    const { name, version } = partsOf(spec);
    const address = `https://registry.npmjs.org/-/npm/v1/attestations/${name.replace("/", "%2f")}@${version}`;
    const answer = await fetch(address);
    // 404 is npm's answer for a version with no provenance.
    if (answer.status === 404) continue;
    if (!answer.ok) throw new Error(`${address} answered ${String(answer.status)}.`);
    const commit = commitOf(await answer.json());
    if (commit !== undefined) recorded.set(spec, commit);
  }

  const { tags, untagged } = tagsToMake({
    served,
    tagged,
    published,
    head: git("rev-parse", "HEAD").trim(),
    builtFrom: (spec) => recorded.get(spec),
    versionAt: (name, commit) => {
      const folder = folders.get(name);
      if (folder === undefined) return undefined;
      try {
        const version = at(
          readJson(git("show", `${commit}:packages/${folder}/package.json`)),
          "version",
        );
        return typeof version === "string" ? version : undefined;
      } catch {
        return undefined;
      }
    },
  });
  for (const { tag, why } of untagged) console.error(`${tag} gets no tag: ${why}.`);
  for (const { tag, commit } of tags) console.log(`${tag} ${commit}`);
}

if (import.meta.main) await main();
