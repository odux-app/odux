# Changesets

Three packages are published to npm: `@odux/flow-schema`, `@odux/engine-core` and `@odux/engine-web`. `runtime` joins them when it is built. Their public APIs are contracts with people outside this repo, so every change to what npm gets says what it changes and how big it is. [Changesets](https://changesets.dev) keeps those notes here, one file per change, and turns them into version numbers and changelogs at release time.

Nothing else in the workspace is published. `config.json` ignores every workspace but these, and `pnpm check:packages` fails if one of the others stops being private.

## When a PR needs a changeset

When it changes what npm gets from one of the three: a file in `src` that isn't a test, `package.json`, a `tsconfig`, the README or the licence. CI fails a PR that changes one of those and adds no changeset.

A PR that changes only tests, fixtures, the benchmark or docs needs none.

```
pnpm changeset
```

It asks which packages changed and how, then writes a file here. Commit it with the change.

- **patch**: a fix or an improvement that asks nothing of the people who use the package.
- **minor**: a new export or option. While the packages are at 0.x, also a breaking change: something removed or renamed, a changed default, a fingerprint an older version can't read. Say in the text what breaks and what to change.
- **major**: not while the packages are at 0.x. It would take all three to 1.0.0, and that is a decision, not a side effect of one PR.

The text goes into the changelog as written, so write it for someone who uses the package and has never seen this repo: what changed for them, in a sentence or two, with no ticket numbers.

If the files changed but nothing a user could notice did, such as a comment or a dev dependency, say so with `pnpm changeset --empty`.

## One version for all three

The packages always share a version number (`fixed` in `config.json`), and each depends on the exact version of the others, never a range. pnpm writes that version in place of `workspace:*` when it packs.

Capture in `engine-web`, scoring in `engine-core` and the fingerprint in `flow-schema` only work as a set. A range would let npm pair an `engine-web` with an `engine-core` it was never tested with, and the result of that is a guide on the wrong element. With one number, "use the same version of each" is the whole rule.

The cost: a fix to one package publishes all three, two of them with nothing new.

## What npm gets

In the repo every workspace reads the packages from `src`. npm gets `dist`, which `tsconfig.build.json` builds in each package, under the `exports` that `publishConfig` swaps in when pnpm packs. The package's `README.md`, `LICENSE` and `CHANGELOG.md` go with it. `pnpm check:packages` packs each one, unpacks it into an empty project outside the repo, imports every entry point in Node and type-checks against it. CI runs it on every PR that changes one of them or what the check reads, and on `master` after each merge.

Always publish with pnpm, through `pnpm release`. `npm publish` would leave `workspace:*`, `catalog:` and the `src` exports in the published package.

## Releasing

The first release is 0.1.0 (ODUX-138): as `@odux/*`, under the Business Source License 1.1 (both decided 8 Dec 2026).

`pnpm check:packages` fails a published package that:

- names no `license`, or has no `LICENSE` file;
- has a `LICENSE` that differs from the repo's anywhere but in its Licensed Work, which names the package. The licence forbids any change to its text, and a copy that fell behind the repo's would publish terms nobody chose;
- doesn't name the public copy of this repo, `odux-app/odux`, as its `repository` and `homepage`. npm links there from the package's page.

Each package has a `README.md`, which npm shows as that page. It is written for someone who has never seen this repo.

A release is two steps:

1. `pnpm version-packages` on a branch. It deletes the changesets, writes them into each package's `CHANGELOG.md` and bumps the versions. Read the changelogs, then open the PR. CI skips the changeset check on a PR that deletes changesets.
2. After it merges, `pnpm release` on `master`. It runs `pnpm check:packages`, publishes every version npm doesn't have yet, and tags each one. Push the tags with `git push --follow-tags`.

The second step is run by hand, by an owner of the `odux` organisation on npm, signed in there. What it publishes is public at once, and npm lets no published version be changed: a mistake is fixed by the next version.

The first release's changelogs were cut down by hand to what the release holds, since nobody had installed anything a change could be told against. From 0.1.0 on, the changelog is the changesets as written.
