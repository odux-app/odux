import { server } from "vitest/browser";

// engine-web's tests run in Chromium, WebKit and Firefox, since the snippet
// runs in all three (vitest.config.ts). The checks below run in Chromium
// only, for one reason: each talks to the browser over the DevTools protocol,
// which Playwright offers in Chromium alone. Each is a test of its own,
// skipped elsewhere, so a run in WebKit or Firefox reports it as skipped by
// name rather than leaving it out unseen.
//
// - "as Chromium's accessibility tree has it", in role.test.ts and
//   accessible-name.test.ts: each fixture's role or name compared with the
//   one Chromium gives the same element (test/chromium.ts). The extractors'
//   own answer for each fixture is checked in all three.
// - "budget > still resolves a change it had to wait for, though nothing
//   changes after", in anchor.test.ts: it throttles the CPU, as for a slow
//   phone.
//
// Nothing else is left out of WebKit or Firefox. A new check that needs the
// protocol adds its line here.

/** Whether the tests are running in Chromium, the one browser the checks above can run in. */
export const inChromium = server.browser === "chromium";
