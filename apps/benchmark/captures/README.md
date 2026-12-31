# Captures

What capture made of every step on every fixture and case page, with one folder for each capture version (`captureVersion` in `packages/engine-web/src/capture/capture.ts`). `src/harness/captures.test.ts` captures every page again and fails if the output differs from the current version's folder, so a change to capture can't land without a bump.

Never edit these files by hand. `pnpm --filter @odux/benchmark captures` writes a page's file when it has none under the current version, or when the page has changed since. It refuses to rewrite one whose page is unchanged: that means capture's output changed, which needs a bump. So a PR that changes a file here without changing its page needs a reason.

A page counts as changed when any file in its folder changes, its path or its content (`hashPage` in `src/harness/captures.ts`): a comment in a fixture's `page.ts` or `de.ts`, or a case page's markup, is enough. So after such an edit, run the command, then `pnpm exec prettier --write` from the repo root on each file it rewrote, since it writes them unformatted, and check that the diff changes only the `page` hash. Otherwise `src/harness/captures.test.ts` fails, and CI reports it only once the whole benchmark suite has run, near the end of its run.

Older versions' folders are kept as they are. They record what each version made of the same pages, to test the engine against fingerprints captured under older rules. Why it works this way is in `src/harness/captures.ts`.
