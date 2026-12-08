import { beforeEach } from "vitest";

// WebKit lets a tab call history.pushState and history.replaceState 100 times
// in 10 seconds, and throws a SecurityError after that: "Attempt to use
// history.replaceState() more than 100 times per 10 seconds". No app comes
// near it, but the route tests do. route.test.ts and route-template.test.ts
// each make about 250 calls in under a second, to put the page at the URL a
// test reads and back where it was, and to run the routers capture reads.
//
// The count is the tab's, not the document's. Measured with Playwright's
// WebKit on 26 Nov 2026: after 80 calls in one iframe, a new document in the
// same iframe, another iframe and the tab's own page could make 20 between
// them, and a second tab 80. Vitest runs each test file in a new document of
// one of its tabs, and on CI's two cores every file runs in the same tab, so
// a file starts with what the files before it used.
//
// So in WebKit a test waits before it starts while the calls already made in
// WebKit's current 10 seconds leave too few for it. The count is kept as
// WebKit keeps its own (History::stateObjectAdded in WebCore): a span starts
// at the first call made more than 10 seconds after the last span started,
// and every call from then on counts against it. It is kept on the tab's top
// window, which the test files' documents share, and timed by the wall clock,
// since each document's performance.now() starts at its own load.
//
// vitest.config.ts sets this file for WebKit alone. Firefox has a limit of its
// own, which the config turns off. WebKit has no setting for it.

const span = 10_000;
const limit = 100;
/** More calls than any one test makes, with its clean-up: 16 at most, on 26 Nov 2026. */
const oneTest = 30;
/** WebKit's clock and this one may read the span's start a moment apart. */
const slack = 100;

interface Span {
  start: number;
  calls: number;
}

const tab = (window.top ?? window) as Window & { dapHistorySpan?: Span };
const current = (tab.dapHistorySpan ??= { start: -Infinity, calls: 0 });

for (const method of ["pushState", "replaceState"] as const) {
  const call = history[method].bind(history);
  history[method] = (...args) => {
    const now = Date.now();
    if (now - current.start > span) {
      current.start = now;
      current.calls = 0;
    }
    current.calls++;
    call(...args);
  };
}

beforeEach(async () => {
  if (current.calls <= limit - oneTest) return;
  const wait = current.start + span + slack - Date.now();
  if (wait > 0) await new Promise((done) => setTimeout(done, wait));
}, span + 5_000);
