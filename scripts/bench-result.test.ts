// Holds the hand-over of the benchmark's result to what CI relies on: it
// finds a result only under the hash it was made for, byte for byte, and
// finds nothing where there is none. The repos here are real ones in a
// temporary folder: one that stands for GitHub's, the clone of whoever ran
// the benchmark, and CI's.
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { belongsTo, handOver, isHandedOver, refOf, take } from "./bench-result.ts";

const hash = "ae4991f6554aaf51";
/** The same files after one more edit. */
const edited = "03c63486fda98c60";

let folder = "";
let clone = "";
let ci = "";
let cache = "";

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "bench-result-"));
  const github = join(folder, "github.git");
  git(folder, "init", "--quiet", "--bare", "-b", "master", github);
  [clone, ci] = ["clone", "ci"].map((name) => {
    const at = join(folder, name);
    git(folder, "clone", "--quiet", github, at);
    git(at, "config", "user.name", "test");
    git(at, "config", "user.email", "test@example.com");
    return at;
  }) as [string, string];
  cache = join(clone, ".turbo/cache");
  mkdirSync(cache, { recursive: true });
});

afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});

/** What Turborepo keeps for a result, with bytes no text encoding survives. */
function keep(under: string) {
  writeFileSync(join(cache, `${under}.tar.zst`), Buffer.from([0x28, 0xb5, 0x2f, 0xfd, 0, 255, 13]));
  writeFileSync(join(cache, `${under}-meta.json`), `{"hash":"${under}","duration":416166}`);
  writeFileSync(join(cache, `${under}-manifest.json`), "{}");
}

describe("the benchmark's result reaches CI", () => {
  test("CI gets every file of it as Turborepo kept it", () => {
    keep(hash);
    expect(handOver({ cwd: clone, hash, caches: [cache] })).toBe(true);

    const taken = join(ci, ".turbo/cache");
    expect(take({ cwd: ci, hash, cache: taken })).toBe(true);
    expect(readdirSync(taken).sort()).toEqual(readdirSync(cache).sort());
    for (const name of readdirSync(cache))
      expect(readFileSync(join(taken, name))).toEqual(readFileSync(join(cache, name)));
  });

  test("a result made before the last edit isn't found for the files as they are now", () => {
    keep(hash);
    handOver({ cwd: clone, hash, caches: [cache] });
    expect(isHandedOver({ cwd: ci, hash: edited })).toBe(false);
    const taken = join(ci, ".turbo/cache");
    expect(take({ cwd: ci, hash: edited, cache: taken })).toBe(false);
    expect(existsSync(taken)).toBe(false);
  });

  test("only that result is handed over, and none of the others the cache holds", () => {
    keep(hash);
    keep(edited);
    handOver({ cwd: clone, hash, caches: [cache] });
    take({ cwd: ci, hash, cache: join(ci, ".turbo/cache") });
    expect(readdirSync(join(ci, ".turbo/cache")).every((name) => name.startsWith(hash))).toBe(true);
  });

  test("a benchmark that failed has no result, so nothing is handed over", () => {
    expect(handOver({ cwd: clone, hash, caches: [cache] })).toBe(false);
    expect(isHandedOver({ cwd: clone, hash })).toBe(false);
  });

  test("a linked worktree's result is found in the main one's folder", () => {
    keep(hash);
    const own = join(folder, "worktree/.turbo/cache");
    expect(handOver({ cwd: clone, hash, caches: [own, cache] })).toBe(true);
    expect(isHandedOver({ cwd: ci, hash })).toBe(true);
  });

  test("a clone doesn't fetch the results", () => {
    keep(hash);
    handOver({ cwd: clone, hash, caches: [cache] });
    git(ci, "fetch", "--quiet", "origin");
    expect(git(ci, "for-each-ref")).toBe("");
  });

  test("a ref that holds anything else is refused, and nothing of it is written", () => {
    const blob = execFileSync("git", ["hash-object", "-w", "--stdin"], {
      cwd: clone,
      input: "planted",
      encoding: "utf8",
    }).trim();
    const tree = execFileSync("git", ["mktree"], {
      cwd: clone,
      input: `100644 blob ${blob}\t${edited}.tar.zst\n`,
      encoding: "utf8",
    }).trim();
    git(
      clone,
      "push",
      "--quiet",
      "origin",
      `${git(clone, "commit-tree", tree, "-m", "planted")}:${refOf(hash)}`,
    );
    const taken = join(ci, ".turbo/cache");
    expect(() => take({ cwd: ci, hash, cache: taken })).toThrow(`${edited}.tar.zst`);
    expect(existsSync(taken)).toBe(false);
  });
});

test("a file belongs to a result by its hash, and is a file's name alone", () => {
  for (const name of [`${hash}.tar.zst`, `${hash}-meta.json`, `${hash}-manifest.json`])
    expect(belongsTo(hash, name)).toBe(true);
  for (const name of [`${edited}.tar.zst`, `${hash}`, `${hash}-/../../ci.yml`, `${hash}0.tar.zst`])
    expect(belongsTo(hash, name)).toBe(false);
  expect(belongsTo("", "ci.yml")).toBe(false);
});
