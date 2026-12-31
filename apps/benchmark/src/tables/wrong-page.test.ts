import type { Followed } from "@odux/engine-core";
import { describe, expect, it } from "vitest";
import type { ShownOnAnotherPage } from "./known-breaks.ts";
import type { ElementSummary, ResultRow, Verdict } from "../results.ts";
import { checkWrongPages, findWrongPages, wrongPageProblems } from "./wrong-page.ts";

const button = (name: string, step: string | null = null): ElementSummary => ({
  step,
  tag: "button",
  role: "button",
  name,
});

/**
 * The engine's row for one step of the settings app, looked for after the
 * app was opened at `page`. Only what the check reads is filled in.
 */
function look(
  step: string,
  page: string,
  verdict: Verdict,
  followed: Followed | null = null,
  expected: ElementSummary | null = null,
): ResultRow {
  return {
    fixture: "hash-no-slash",
    mutation: "another-page",
    change: { type: "page", step: null, page },
    engine: "fingerprint",
    step,
    expected,
    verdict,
    tier: verdict === "nothing" ? "abstain" : "healed",
    reason: verdict === "nothing" ? "no_candidates" : null,
    followed,
    chosenBy: null,
    found: verdict === "nothing" ? null : button("Save changes"),
    closest: [],
  };
}

const billing = "#settings/billing";
const projects = "#projects";
const flag: Followed = { selector: "css", failed: "ambiguous" };

// The settings app that routes in a hash with no slash, as the engine
// showed it while nothing stated that the hash is a route, so one route
// covered all its pages (the hash-no-slash case page before ODUX-127).
// Captured on General: Save changes shows on Billing's Save changes with no
// flag, Delete project on Cancel subscription by the recorded selector, and
// on Projects neither has anything to show on.
const rows = [
  look("save-changes", billing, "wrong"),
  look("delete-project", billing, "wrong", flag),
  look("save-changes", projects, "nothing"),
  look("delete-project", projects, "nothing"),
];

describe("findWrongPages", () => {
  it("finds each step shown on a page its element isn't on, and whether it was flagged", () => {
    expect(findWrongPages(rows)).toEqual([
      { key: `hash-no-slash · another-page (${billing}) · save-changes`, flagged: false },
      { key: `hash-no-slash · another-page (${billing}) · delete-project`, flagged: true },
    ]);
  });

  // A gallery with a photo open at #/photo/3 is the same page, and the
  // step's element is still on it. Missing it there is a parity break, and
  // pointing elsewhere would be one too, so the parity check has both.
  it("leaves out a look where the step's element is on the page", () => {
    const upload = button("Upload photo", "upload-photo");
    expect(
      findWrongPages([
        look("upload-photo", "#/photo/3", "nothing", null, upload),
        look("upload-photo", "#/photo/3", "wrong", null, upload),
      ]),
    ).toEqual([]);
  });

  // After a removal the right answer is nothing too, but the page changed.
  // The paired table counts those.
  it("leaves out a wrong element under any other mutation", () => {
    const removed: ResultRow = {
      ...look("save-changes", billing, "wrong"),
      mutation: "remove",
      change: { type: "removal", step: "save-changes", slot: "taken", stableId: false },
    };
    expect(findWrongPages([removed])).toEqual([]);
  });
});

describe("checkWrongPages", () => {
  const save = `hash-no-slash · another-page (${billing}) · save-changes`;
  const remove = `hash-no-slash · another-page (${billing}) · delete-project`;

  it("passes when the run shows steps on another page exactly where the list says", () => {
    const known: ShownOnAnotherPage = {
      unflagged: { [save]: ["ODUX-127"] },
      flagged: { [remove]: ["ODUX-127"] },
    };
    expect(wrongPageProblems(checkWrongPages(rows, known))).toEqual([]);
  });

  it("fails on a step shown on another page that the list doesn't have", () => {
    const known: ShownOnAnotherPage = { unflagged: {}, flagged: { [remove]: ["ODUX-127"] } };
    expect(wrongPageProblems(checkWrongPages(rows, known))).toEqual([
      `Newly shown on another page, fix it or list it with its ticket: ${save}: ` +
        "the engine shows it with no flag",
    ]);
  });

  // Listed as flagged, and now shown with no flag: still wrong, and nobody
  // is told any more, so it doesn't pass as known.
  it("fails on a step listed as flagged that now shows with no flag", () => {
    const known: ShownOnAnotherPage = {
      unflagged: {},
      flagged: { [save]: ["ODUX-127"], [remove]: ["ODUX-127"] },
    };
    expect(wrongPageProblems(checkWrongPages(rows, known))).toEqual([
      `Listed under the other outcome, move it: ${save}: the engine shows it with no flag`,
    ]);
  });

  // Since the route in a hash counts, a step of the hash-routed app shows
  // nothing on its other pages, so an entry for it would hide a regression.
  it("fails on a listed step no longer shown on another page, so the list only shrinks", () => {
    const fixed = "hash-route · another-page (#/settings/billing) · save-changes";
    const known: ShownOnAnotherPage = {
      unflagged: { [save]: ["ODUX-127"], [fixed]: ["ODUX-126"] },
      flagged: { [remove]: ["ODUX-127"] },
    };
    expect(wrongPageProblems(checkWrongPages(rows, known))).toEqual([
      `No longer shown on another page, take it off the list: ${fixed}`,
    ]);
  });
});
