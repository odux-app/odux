// Checks the packages that are published to npm, as a customer gets them.
// `pnpm check:packages` runs it, CI on every PR that changes what it reads
// (turbo.json) and on master after each merge, and the release workflow
// (.github/workflows/release.yml) before and after it publishes.
//
// In the repo every workspace reads these packages from `src` (the `exports`
// in each package.json), so the tests never touch what npm gets: `dist`,
// under the `exports` that `publishConfig` swaps in when pnpm packs. A wrong
// path there, a subpath left out or a file missing from the tarball would
// pass every other check and break the first `npm install`. So this packs
// each package as `pnpm publish` would, unpacks the tarballs into an empty
// project outside the repo, and there:
//
// - imports every entry point in plain Node, and compares what it exports
//   with what the same entry point exports from `src`;
// - type-checks a file that imports every entry point, with the libraries'
//   own declarations checked too, so a declaration that fails to resolve is
//   an error and not a silent `any`.
//
// It also holds what the release depends on: which workspaces can be
// published at all, and that one never goes out without the repo's licence
// and the address of its code in the public copy of this repo.
//
// Two options, for the release (ODUX-230):
// - `--keep <folder>` keeps the tarballs it checked there, named so that
//   their order is the order to publish them in, each package after the ones
//   it depends on. The release publishes those files, so what goes to npm is
//   exactly what was checked.
// - `--from-npm` checks npm's tarballs of the versions in the repo in place
//   of packing them: after a release, that what npm serves is what was
//   checked, installs from outside the repo and imports with every export.
//   With `--wait` it asks for up to 15 minutes while npm doesn't serve a
//   version yet, as it doesn't for the first minutes after a release
//   (until-served.ts).
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import ts from "typescript";
import { sleep, untilServed } from "./until-served.ts";

interface PublishedEntry {
  types: string;
  default: string;
}

interface Manifest {
  name: string;
  version: string;
  private?: boolean;
  license?: string;
  homepage?: string;
  repository?: { type?: string; url?: string; directory?: string };
  exports?: Record<string, string>;
  publishConfig?: { exports?: Record<string, PublishedEntry> };
  dependencies?: Record<string, string>;
}

interface ChangesetConfig {
  fixed: string[][];
  ignore: string[];
}

interface Workspace {
  name: string;
  path: string;
  private?: boolean;
}

const root = join(import.meta.dirname, "..");
const readJson = (file: string): unknown => JSON.parse(readFileSync(file, "utf8"));
const run = (command: string, args: string[], cwd: string) =>
  execFileSync(command, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const args = process.argv.slice(2);
const keepIndex = args.indexOf("--keep");
const keep = keepIndex === -1 ? undefined : args[keepIndex + 1];
const fromNpm = args.includes("--from-npm");
const wait = args.includes("--wait");
if (
  (keepIndex !== -1 && keep === undefined) ||
  (keep !== undefined && fromNpm) ||
  (wait && !fromNpm)
) {
  throw new Error("Usage: node scripts/check-packages.ts [--keep <folder> | --from-npm [--wait]]");
}

/** The read-only public copy of this repo, where a published package's code can be read. */
const publicRepo = "https://github.com/odux-app/odux";

/**
 * What is wrong with the LICENSE a package's tarball holds, or undefined.
 * The Business Source License forbids any change to its text, so each
 * package's file is the repo's own LICENSE with one parameter of its own:
 * the Licensed Work, which names the package. A copy that drifted from the
 * repo's, or one copied from another package, would publish terms nobody
 * chose.
 */
function licenceProblem(name: string, text: string): string | undefined {
  const parts = (licence: string) => {
    const from = licence.indexOf("\nLicensed Work:");
    const to = licence.indexOf("\nAdditional Use Grant:");
    if (from === -1 || to < from) return undefined;
    return { rest: licence.slice(0, from) + licence.slice(to), work: licence.slice(from, to) };
  };
  const ours = parts(readFileSync(join(root, "LICENSE"), "utf8"));
  const theirs = parts(text);
  if (ours === undefined || theirs === undefined) {
    return `${name}: its LICENSE or the repo's has no Licensed Work parameter.`;
  }
  if (theirs.rest !== ours.rest) {
    return `${name}: its LICENSE differs from the repo's outside the Licensed Work.`;
  }
  if (!theirs.work.includes(` ${name},`)) {
    return `${name}: its LICENSE names another Licensed Work:${theirs.work}`;
  }
  return undefined;
}

const problems: string[] = [];

// The packages on npm are the one group .changeset/config.json versions
// together. Everything else in the workspace is ignored there and private,
// so a new app or package can't be published by leaving a line out.
const config = readJson(join(root, ".changeset/config.json")) as ChangesetConfig;
const published = config.fixed[0] ?? [];
const ignoreAllButPublished = ["**", ...published.map((name) => `!${name}`)];
if (!same(config.ignore, ignoreAllButPublished)) {
  problems.push(
    `.changeset/config.json: "ignore" must be ${JSON.stringify(ignoreAllButPublished)}, ` +
      `every workspace but the ones in "fixed". It is ${JSON.stringify(config.ignore)}.`,
  );
}

const workspaces = JSON.parse(
  run("pnpm", ["ls", "-r", "--depth", "-1", "--json"], root),
) as Workspace[];
for (const { name, private: isPrivate } of workspaces) {
  if (!published.includes(name) && !isPrivate) {
    problems.push(
      `${name} is not private. Only ${published.join(", ")} are published: ` +
        `add "private": true to its package.json.`,
    );
  }
}

// An empty project outside the repo, so nothing resolves through the
// workspace's node_modules.
const project = realpathSync(mkdtempSync(join(tmpdir(), "check-packages-")));
const entryPoints: { specifier: string; source: string }[] = [];

try {
  writeFileSync(join(project, "package.json"), JSON.stringify({ private: true, type: "module" }));

  for (const name of published) {
    const dir = workspaces.find((workspace) => workspace.name === name)?.path;
    if (dir === undefined) {
      problems.push(`.changeset/config.json: "fixed" names ${name}, which is not a workspace.`);
      continue;
    }
    const manifest = readJson(join(dir, "package.json")) as Manifest;

    // The repo reads `exports`, npm gets `publishConfig.exports`. Each entry
    // point has to be in both, src/x.ts beside dist/x.js and dist/x.d.ts.
    const sourceEntries = manifest.exports ?? {};
    const publishedEntries: Record<string, PublishedEntry> = {};
    for (const [subpath, source] of Object.entries(sourceEntries)) {
      const file = /^\.\/src\/(.+)\.ts$/.exec(source)?.[1];
      if (file === undefined) {
        problems.push(`${name}: export "${subpath}" is ${source}, not a .ts file in ./src.`);
        continue;
      }
      publishedEntries[subpath] = { types: `./dist/${file}.d.ts`, default: `./dist/${file}.js` };
      entryPoints.push({ specifier: join(name, subpath), source: join(dir, source) });
    }
    if (!same(manifest.publishConfig?.exports, publishedEntries)) {
      problems.push(
        `${name}: "publishConfig.exports" must be ${JSON.stringify(publishedEntries)}, ` +
          `one entry for each of "exports". It is ${JSON.stringify(manifest.publishConfig?.exports)}.`,
      );
    }

    // `prepack` builds dist first, so this is always a fresh build. From
    // npm, the tarball is the one npm serves for this version.
    const tarball = join(project, `${published.indexOf(name)}.tgz`);
    if (fromNpm) {
      const spec = `${name}@${manifest.version}`;
      // `npm pack` reads the document an install reads, then the tarball.
      const fetched = JSON.parse(
        untilServed(
          () => run("npm", ["pack", spec, "--json", "--pack-destination", project], project),
          {
            tries: wait ? 60 : 1,
            pause: () => {
              console.log(`npm doesn't serve ${spec} yet: asking again in 15 seconds.`);
              sleep(15_000);
            },
          },
        ),
      ) as { filename: string }[];
      const filename = fetched[0]?.filename;
      if (filename === undefined) throw new Error(`npm pack ${spec} named no file.`);
      renameSync(join(project, filename), tarball);
    } else {
      run("pnpm", ["pack", "--out", tarball], dir);
    }
    if (keep !== undefined) {
      mkdirSync(keep, { recursive: true });
      const file = `${String(published.indexOf(name) + 1)}-${name.replace(/^@/, "").replace("/", "-")}-${manifest.version}.tgz`;
      copyFileSync(tarball, join(keep, file));
    }
    const files = run("tar", ["-tzf", tarball], project).trim().split("\n");

    const strays = files.filter(
      (file) =>
        !/^package\/(package\.json|README\.md|LICENSE|CHANGELOG\.md|dist\/.+)$/.test(file) ||
        /\.test\./.test(file),
    );
    if (strays.length > 0) {
      problems.push(`${name}: the tarball holds files that aren't the build: ${strays.join(", ")}`);
    }
    for (const entry of Object.values(publishedEntries)) {
      for (const target of [entry.types, entry.default]) {
        if (!files.includes(join("package", target))) {
          problems.push(`${name}: the tarball has no ${target}, which its exports name.`);
        }
      }
    }

    // While a package is private, pnpm and Changesets refuse to publish it.
    // Once that line goes, it needs a licence: without one, nobody may use
    // what we publish. And it says where its code is, in the public copy of
    // this repo: npm links there from the package's page, and npm's trusted
    // publishing accepts a release only where `repository.url` matches the
    // repo it was built in (its docs, read 12 Dec 2026).
    if (!manifest.private) {
      if (manifest.license === undefined) {
        problems.push(`${name}: it is not private and its package.json names no "license".`);
      }
      if (!files.includes("package/LICENSE")) {
        problems.push(`${name}: it is not private and its tarball has no LICENSE file.`);
      }
      const directory = relative(realpathSync(root), realpathSync(dir));
      const repository = { type: "git", url: `git+${publicRepo}.git`, directory };
      if (!same(manifest.repository, repository)) {
        problems.push(
          `${name}: "repository" must be ${JSON.stringify(repository)}, the public copy of this ` +
            `repo. It is ${JSON.stringify(manifest.repository)}.`,
        );
      }
      const homepage = `${publicRepo}/tree/master/${directory}#readme`;
      if (manifest.homepage !== homepage) {
        problems.push(`${name}: "homepage" must be ${homepage}. It is ${manifest.homepage}.`);
      }
    }

    const installed = join(project, "node_modules", name);
    mkdirSync(installed, { recursive: true });
    run("tar", ["-xzf", tarball, "-C", installed, "--strip-components=1"], project);
    if (!manifest.private && existsSync(join(installed, "LICENSE"))) {
      const problem = licenceProblem(name, readFileSync(join(installed, "LICENSE"), "utf8"));
      if (problem !== undefined) problems.push(problem);
    }

    // Its dependencies, as npm would install them beside it. One of ours is
    // the tarball this loop unpacks. pnpm writes the exact version in place
    // of `workspace:*`, so each release only ever runs with the versions it
    // was tested with. Any other comes from this package's node_modules.
    const packed = readJson(join(installed, "package.json")) as Manifest;
    for (const [dependency, range] of Object.entries(packed.dependencies ?? {})) {
      if (published.includes(dependency)) {
        if (range !== manifest.version) {
          problems.push(
            `${name}: depends on ${dependency} "${range}", not on exactly ${manifest.version}.`,
          );
        }
        continue;
      }
      const link = join(project, "node_modules", dependency);
      if (existsSync(link)) continue;
      mkdirSync(dirname(link), { recursive: true });
      symlinkSync(realpathSync(join(dir, "node_modules", dependency)), link);
    }
  }

  // Each entry point, imported in Node from the project, exports the same
  // names as its source does in the repo.
  const exportNames = "console.log(JSON.stringify(Object.keys(await import(process.argv[1]))))";
  for (const { specifier, source } of entryPoints) {
    const fromSource = Object.keys((await import(source)) as object).sort();
    let fromTarball: string[];
    try {
      const printed = run("node", ["--input-type=module", "-e", exportNames, specifier], project);
      fromTarball = (JSON.parse(printed) as string[]).sort();
    } catch (error) {
      problems.push(`${specifier}: Node can't import it.\n${String(error)}`);
      continue;
    }
    if (!same(fromSource, fromTarball)) {
      problems.push(
        `${specifier}: the tarball exports ${JSON.stringify(fromTarball)}, ` +
          `and its source exports ${JSON.stringify(fromSource)}.`,
      );
    }
  }

  // A customer's TypeScript resolves every entry point and finds no error in
  // its declarations. The DOM is here because engine-web's types name it.
  const consumer = join(project, "consumer.ts");
  writeFileSync(
    consumer,
    entryPoints
      .map(({ specifier }, index) => `export * as entry${index} from "${specifier}";`)
      .join("\n"),
  );
  const program = ts.createProgram([consumer], {
    module: ts.ModuleKind.NodeNext,
    target: ts.ScriptTarget.ES2023,
    lib: ["lib.es2023.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"],
    types: [],
    strict: true,
    noEmit: true,
    skipLibCheck: false,
  });
  const diagnostics = ts.getPreEmitDiagnostics(program);
  if (diagnostics.length > 0) {
    problems.push(
      "TypeScript finds errors in a project that imports the tarballs:\n" +
        ts.formatDiagnostics(diagnostics, {
          getCanonicalFileName: (file) => file,
          getCurrentDirectory: () => project,
          getNewLine: () => "\n",
        }),
    );
  }
} finally {
  rmSync(project, { recursive: true, force: true });
}

if (problems.length > 0) {
  console.error(problems.join("\n\n"));
  process.exit(1);
}
console.log(
  `${published.join(", ")}: each ${fromNpm ? "downloads from npm" : "packs"}, imports in Node with the exports of its source, ` +
    `and type-checks from outside the repo (${entryPoints.length} entry points).` +
    (keep === undefined ? "" : ` The tarballs are in ${keep}.`),
);
