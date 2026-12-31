import type { Followed } from "@odux/engine-core";
import { describe, expect, it } from "vitest";
import { checkShownWhereGone, findShownWhereGone, shownWhereGoneProblems } from "./gone.ts";
import type { ElementSummary, ResultRow, StepChange, Verdict } from "../results.ts";
import type { ShownList } from "./shown.ts";

const approve: ElementSummary = { step: null, tag: "button", role: "button", name: "Approve" };

const replaced: StepChange = { type: "record", step: "approve", change: "replaced" };

/**
 * The engine's row for one step of Semantic UI's inbox, after `change`.
 * The step's element is gone unless `expected` says where it is. Only what
 * the check reads is filled in.
 */
function look(
  step: string,
  verdict: Verdict,
  followed: Followed | null = null,
  change: StepChange = replaced,
  expected: ElementSummary | null = null,
): ResultRow {
  return {
    fixture: "semantic-ui-inbox",
    mutation: "change-record",
    change,
    engine: "fingerprint",
    step,
    expected,
    verdict,
    tier: verdict === "nothing" ? "abstain" : "exact",
    reason: verdict === "nothing" ? "ambiguous" : null,
    followed,
    chosenBy: verdict === "nothing" ? null : "position",
    found: verdict === "nothing" ? null : approve,
    closest: [],
  };
}

const flag: Followed = { selector: "css", failed: "ambiguous" };

// Jenny's request replaced by a new one in its exact place: the new card's
// Approve and Decline are where hers were, and every selector finds them.
// Approve shows there with no flag, as the engine of 18 Nov 2026 showed it,
// and Decline shows flagged.
const rows = [look("approve", "wrong"), look("decline", "wrong", flag)];
const approveKey =
  "semantic-ui-inbox · change-record (approve: the record replaced by a new one) · approve";
const declineKey =
  "semantic-ui-inbox · change-record (approve: the record replaced by a new one) · decline";

describe("findShownWhereGone", () => {
  it("finds each step shown on another element once its own is gone, and whether it was flagged", () => {
    expect(findShownWhereGone(rows)).toEqual([
      { key: approveKey, flagged: false },
      { key: declineKey, flagged: true },
    ]);
  });

  it("leaves out a look that shows nothing, which is right where the element is gone", () => {
    expect(findShownWhereGone([look("approve", "nothing")])).toEqual([]);
  });

  // With the element on the page, a wrong element is a miss or a parity
  // break, and those checks have it.
  it("leaves out a look where the step's element is on the page", () => {
    expect(findShownWhereGone([look("approve", "wrong", null, replaced, approve)])).toEqual([]);
  });

  it("leaves out another page of the app, which the list of steps shown there has", () => {
    const onBilling: ResultRow = {
      ...look("approve", "wrong"),
      mutation: "another-page",
      change: { type: "page", step: null, page: "#settings/billing" },
    };
    expect(findShownWhereGone([onBilling])).toEqual([]);
  });

  it("finds one after a removal too, where a lookalike slid into the step's slot", () => {
    const removed: ResultRow = {
      ...look("approve", "wrong", flag),
      mutation: "remove",
      change: { type: "removal", step: "approve", slot: "taken", stableId: false },
    };
    expect(findShownWhereGone([removed])).toEqual([
      { key: "semantic-ui-inbox · remove (approve) · approve", flagged: true },
    ]);
  });
});

describe("checkShownWhereGone", () => {
  it("passes when the run shows steps where their element is gone exactly as the list says", () => {
    const known: ShownList = {
      unflagged: { [approveKey]: ["ODUX-147"] },
      flagged: { [declineKey]: ["ODUX-147"] },
    };
    expect(shownWhereGoneProblems(checkShownWhereGone(rows, known))).toEqual([]);
  });

  it("fails on a look the list doesn't have", () => {
    const known: ShownList = { unflagged: {}, flagged: { [declineKey]: ["ODUX-147"] } };
    expect(shownWhereGoneProblems(checkShownWhereGone(rows, known))).toEqual([
      `Newly shown where its element is gone, fix it or list it with its ticket: ${approveKey}: ` +
        "the engine shows it with no flag",
    ]);
  });

  // Listed as flagged, and now shown with no flag: still the wrong element,
  // and nobody is told any more, so it doesn't pass as known.
  it("fails on a look listed as flagged that now shows with no flag", () => {
    const known: ShownList = {
      unflagged: {},
      flagged: { [approveKey]: ["ODUX-147"], [declineKey]: ["ODUX-147"] },
    };
    expect(shownWhereGoneProblems(checkShownWhereGone(rows, known))).toEqual([
      `Listed under the other outcome, move it: ${approveKey}: the engine shows it with no flag`,
    ]);
  });

  // Once the bell's icon is read, settings in the bell's slot is no longer
  // its twin, so nothing is shown there, and an entry for it would hide the
  // engine taking settings again.
  it("fails on a listed look that no longer happens, so the list only shrinks", () => {
    const fixed = "header-twins · remove (notifications) · notifications";
    const known: ShownList = {
      unflagged: { [approveKey]: ["ODUX-147"] },
      flagged: { [declineKey]: ["ODUX-147"], [fixed]: ["ODUX-123"] },
    };
    expect(shownWhereGoneProblems(checkShownWhereGone(rows, known))).toEqual([
      `No longer shown where its element is gone, take it off the list: ${fixed}`,
    ]);
  });
});
