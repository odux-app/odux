# Changesets

Three packages are published to npm: `@odux/flow-schema`, `@odux/engine-core` and `@odux/engine-web`. `runtime` joins them when it is built. Their public APIs are contracts with people outside this repo, so every change to what npm gets says what it changes and how big it is, and is published by the merge that makes it. [Changesets](https://changesets.dev) turns what the PR says into the version number and the changelogs, inside the same PR.

Nothing else in the workspace is published. `config.json` ignores every workspace but these, and `pnpm check:packages` fails if one of the others stops being private.

## When a PR raises the version

When it changes what npm gets from one of the three: a file in `src` that isn't a test, `package.json`, a `tsconfig`, the README or the licence, or the version in pnpm's catalog of something a package depends on when installed, as `flow-schema` depends on Zod. Merging that PR publishes it, so the PR raises the version itself, and CI fails one that doesn't (`scripts/check-release.ts`).

A PR that changes only tests, fixtures, the benchmark or docs raises nothing, and its merge publishes nothing.

```
pnpm changeset          # asks which packages changed and how, and writes a file here
pnpm version-packages   # writes that file into each CHANGELOG.md, raises the versions and deletes it
pnpm check:release      # what CI will say
```

Run the first two before committing, and commit what they changed with the change. A changeset that was committed first gets its commit named in the changelog, and after the PR is squashed that commit exists nowhere.

- **patch**: a fix or an improvement that asks nothing of the people who use the package. Also a change nobody will notice, such as a comment or a dev dependency: it is published like any other, so what npm serves never waits on a judgement of what can be noticed.
- **minor**: a new export or option. While the packages are at 0.x, also a breaking change: something removed or renamed, a changed default, a fingerprint an older version can't read. Say in the text what breaks and what to change.
- **major**: not while the packages are at 0.x. It would take all three to 1.0.0, and that is a decision, not a side effect of one PR.

The text goes into the changelog as written, so write it for someone who uses the package and has never seen this repo: what changed for them, in a sentence or two, with no ticket numbers.

Two PRs open at once that each raise the version both take the same one, so the second can't merge: its changelogs conflict with the first's, and CI fails a version the base branch already has. In the second, take the base branch's versions and changelogs, then run the two commands again with the same text.

## One version for all three

The packages always share a version number (`fixed` in `config.json`), and each depends on the exact version of the others, never a range. pnpm writes that version in place of `workspace:*` when it packs.

Capture in `engine-web`, scoring in `engine-core` and the fingerprint in `flow-schema` only work as a set. A range would let npm pair an `engine-web` with an `engine-core` it was never tested with, and the result of that is a guide on the wrong element. With one number, "use the same version of each" is the whole rule.

The cost: a fix to one package publishes all three, two of them with nothing new.

## What npm gets

In the repo every workspace reads the packages from `src`. npm gets `dist`, which `tsconfig.build.json` builds in each package, under the `exports` that `publishConfig` swaps in when pnpm packs. The package's `README.md`, `LICENSE` and `CHANGELOG.md` go with it. `pnpm check:packages` packs each one, unpacks it into an empty project outside the repo, imports every entry point in Node and type-checks against it. CI runs it on every PR that changes one of them or what the check reads, and on `master` after each merge.

Always pack with pnpm. `npm publish` in a package's folder would leave `workspace:*`, `catalog:` and the `src` exports in the published package, so a release publishes the tarballs `pnpm check:packages --keep` packed and checked.

## Releasing

The first release is 0.1.0 (ODUX-138): as `@odux/*`, under the Business Source License 1.1 (both decided 8 Dec 2026).

`pnpm check:packages` fails a published package that:

- names no `license`, or has no `LICENSE` file;
- has a `LICENSE` that differs from the repo's anywhere but in its Licensed Work, which names the package. The licence forbids any change to its text, and a copy that fell behind the repo's would publish terms nobody chose;
- doesn't name the public copy of this repo, `odux-app/odux`, as its `repository` and `homepage`. npm links there from the package's page.

Each package has a `README.md`, which npm shows as that page. It is written for someone who has never seen this repo.

A merge is what publishes (decided 26 Dec 2026). The public copy shows every merge at once, so a change that waited for a release of its own left the public repo describing what npm didn't serve yet: for three days its README for `engine-web` listed an export that 0.2.0 lacked. So the PR that changes what npm gets raises the version, and its merge is the go-ahead: reviewing it is reviewing a release.

Once CI has passed on the commit that carries the merge to the public repo, `odux-app/odux`, `.github/workflows/release.yml` runs there. It finds the versions npm doesn't have yet, runs `pnpm check:packages --keep`, and publishes the tarballs that checked, each package after the ones it depends on. Then it checks them as npm serves them with `pnpm check:packages --from-npm --wait`, which asks again while npm doesn't serve a version yet, and tags the commit with each version, as in `@odux/engine-web@0.1.1`. A commit that raises no version publishes nothing, and so does a second run on the same commit.

Every run ends by tagging each version npm serves that has no tag, on the commit npm records it as built from. So a run that fails after it has published is put right by the next run, whatever that one releases. The one tag a run can't make is on an earlier commit whose workflow files aren't `master`'s any more, which GitHub refuses a workflow. The run warns of it, on every run until the tag exists, with the command that makes it, and someone with push rights to the public repo runs that.

npm trusts that workflow, and only that one, through the trusted publisher set on each package's settings page on npm. So no npm token is stored anywhere, and each version's page on npm shows where it was built. What a release publishes is public at once, and npm lets no published version be changed: a mistake is fixed by the next version.

By hand, only on a day CI can't release: `pnpm release` on `master`, by an owner of the `odux` organisation on npm, signed in there, then `git push --follow-tags`. It runs `pnpm check:packages`, publishes every version npm doesn't have yet, and tags each one.

The first release's changelogs were cut down by hand to what the release holds, since nobody had installed anything a change could be told against. From 0.1.0 on, the changelog is the changesets as written.
