import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import type { RunCommit } from "../results.ts";

/** The repo's root, from here: apps/benchmark/src. */
const root = new URL("../../../../", import.meta.url);

/**
 * The commit the repo is checked out at, and whether the working tree has
 * changes it doesn't, so a run names what reproduces it. Null where git
 * can't say, as in a copy of the code with no history.
 */
export function currentCommit(): RunCommit | null {
  const git = (...args: string[]): string =>
    execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  try {
    return {
      sha: git("rev-parse", "HEAD"),
      date: git("show", "-s", "--format=%cI", "HEAD"),
      uncommitted: git("status", "--porcelain").length > 0,
    };
  } catch {
    return null;
  }
}

/** The engine packages' version, which they share: engine-web's, as its package.json has it. */
export function engineVersion(): string {
  const manifest: unknown = JSON.parse(
    readFileSync(new URL("packages/engine-web/package.json", root), "utf8"),
  );
  if (
    typeof manifest !== "object" ||
    manifest === null ||
    !("version" in manifest) ||
    typeof manifest.version !== "string"
  ) {
    throw new Error("packages/engine-web/package.json has no version.");
  }
  return manifest.version;
}
