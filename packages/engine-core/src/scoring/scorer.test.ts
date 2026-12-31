import type { Fingerprint, Signals } from "@odux/flow-schema";
import { describe, expect, it, vi } from "vitest";
import type { Candidate } from "../signals/candidate.ts";
import { routeMatches } from "../signals/route.ts";
import type { CandidateScore } from "./score.ts";
import { scoreCandidates, scoreContenders } from "./scorer.ts";

// The route check runs as it is written, and its calls are counted: how
// often a look checks a route decides what it costs on a big page.
vi.mock(import("../signals/route.ts"), { spy: true });

// Whole pages, scored: a fingerprint, the candidates a provider would hand
// over, and what the scores must say about them. Each case is a situation
// real apps put a guide through.

const candidate = (handle: string, signals: Signals): Candidate<string> => ({ handle, signals });

const handles = (scores: readonly CandidateScore<string>[]) =>
  scores.map((score) => score.candidate.handle);

/** A copy of the signals with one left out. */
function without(signals: Signals, name: keyof Signals): Signals {
  const copy = { ...signals };
  delete copy[name];
  return copy;
}

function scoreOf(
  scores: readonly CandidateScore<string>[],
  handle: string,
): CandidateScore<string> {
  const found = scores.find((score) => score.candidate.handle === handle);
  if (!found) throw new Error(`${handle} wasn't scored`);
  return found;
}

/** The checkout button from flow-schema's web-checkout-button fixture. */
const payNow: Fingerprint = {
  signals: {
    stableIds: [
      { attribute: "data-testid", value: "checkout-submit" },
      { attribute: "id", value: "pay-now" },
    ],
    role: "button",
    accessibleName: "Pay now",
    containerChain: [{ role: "form", name: "Payment details" }, { role: "main" }],
    textNormalized: "pay now",
    classTokens: ["btn", "btn-primary"],
    routePattern: "/checkout/:cartId",
  },
  locale: "en-US",
};

/** The same button as rendered on the page: its signals with the route the provider read. */
const payNowOnPage: Signals = { ...payNow.signals, routePattern: "/checkout/c_91" };

/** A plain "Save" button, with no stable ids to lean on. */
const save: Fingerprint = {
  signals: {
    role: "button",
    accessibleName: "Save",
    containerChain: [{ role: "form", name: "Billing details" }, { role: "main" }],
    textNormalized: "save",
    classTokens: ["btn", "btn-primary"],
  },
  locale: "en-US",
};

const saveAsDraft: Signals = {
  role: "button",
  accessibleName: "Save as draft",
  containerChain: [{ role: "form", name: "Billing details" }, { role: "main" }],
  textNormalized: "save as draft",
  classTokens: ["btn", "btn-secondary"],
};

describe("totals", () => {
  it("gives an unchanged element 1, with every compared signal in its breakdown", () => {
    const [top] = scoreCandidates(payNow, [candidate("pay", payNowOnPage)]);
    expect(top?.total).toBe(1);
    expect(Object.keys(top?.breakdown ?? {}).sort()).toEqual(
      [
        "accessibleName",
        "classTokens",
        "containerChain",
        "role",
        "stableIds",
        "textNormalized",
      ].sort(),
    );
    expect(top?.breakdown.stableIds).toEqual({ similarity: 1, weight: 8 });
  });

  it("counts evidence in weight units, without dividing by what the fingerprint has", () => {
    // A fingerprint holding only a role matches any button in full, so the
    // total can't tell that thin match from a strong one. The evidence can.
    const [thin] = scoreCandidates({ signals: { role: "button" } }, [
      candidate("button", { role: "button" }),
    ]);
    const [strong] = scoreCandidates(payNow, [candidate("pay", payNowOnPage)]);
    expect([thin?.total, thin?.evidence]).toEqual([1, 4]);
    expect([strong?.total, strong?.evidence]).toEqual([1, 21]);
  });

  it("scores 0 on a signal the candidate lacks but the fingerprint has", () => {
    // The icon button lost its aria-label in a refactor.
    const [top] = scoreCandidates(payNow, [
      candidate("pay", without(payNowOnPage, "accessibleName")),
    ]);
    expect(top?.breakdown.accessibleName).toEqual({ similarity: 0, weight: 4 });
    expect(top?.total).toBeCloseTo(17 / 21, 5);
  });

  it("never reads a signal the fingerprint doesn't have", () => {
    // Providers may compute the accessible name lazily; a fingerprint that
    // has none mustn't make every candidate pay for it.
    let reads = 0;
    const lazy: Signals = {
      role: "button",
      get accessibleName() {
        reads++;
        return "Save";
      },
    };
    scoreCandidates({ signals: { role: "button" } }, [candidate("lazy", lazy)]);
    expect(reads).toBe(0);
  });

  it("gives every candidate 0 when the fingerprint has no signal the score counts", () => {
    // Only the selector a recorder saved, which the scorer never reads.
    const scores = scoreCandidates({ signals: { recordedSelectors: { css: "button.btn" } } }, [
      candidate("a", { role: "button" }),
      candidate("b", { role: "link" }),
    ]);
    expect(scores.map((score) => score.total)).toEqual([0, 0]);
  });
});

describe("telling elements apart", () => {
  it("finds the checkout button by its test id after a relabel and a restyle", () => {
    const scores = scoreCandidates(payNow, [
      candidate("back", {
        role: "button",
        accessibleName: "Back to cart",
        containerChain: payNow.signals.containerChain,
        textNormalized: "back to cart",
        classTokens: ["btn", "btn-secondary"],
        routePattern: "/checkout/c_91",
      }),
      candidate("pay", {
        ...payNowOnPage,
        accessibleName: "Complete purchase",
        textNormalized: "complete purchase",
        classTokens: ["button", "button--primary"],
      }),
    ]);
    expect(handles(scores)).toEqual(["pay", "back"]);
    expect(scoreOf(scores, "pay").total - scoreOf(scores, "back").total).toBeGreaterThan(0.25);
  });

  it("puts Save clear of Save as draft next to it", () => {
    const scores = scoreCandidates(save, [
      candidate("draft", saveAsDraft),
      candidate("save", save.signals),
    ]);
    expect(handles(scores)).toEqual(["save", "draft"]);
    // Clear of the 0.25 margin the resolution rules start with.
    expect(scoreOf(scores, "save").total - scoreOf(scores, "draft").total).toBeGreaterThan(0.25);
  });

  it("leaves a renamed Save changes too close to Save as draft to call", () => {
    // Without a stable id, text alone can't say which of the two is the old
    // Save button. The scores have to show that, so the margin check abstains.
    const scores = scoreCandidates(save, [
      candidate("draft", saveAsDraft),
      candidate("renamed", {
        ...save.signals,
        accessibleName: "Save changes",
        textNormalized: "save changes",
      }),
    ]);
    expect(handles(scores)).toEqual(["renamed", "draft"]);
    expect(scoreOf(scores, "renamed").total - scoreOf(scores, "draft").total).toBeLessThan(0.25);
  });

  it("leaves a test id on one button and the name on another too close to call", () => {
    // The test id moved to the coupon button in a refactor, while "Pay now"
    // kept its label but lost its ids. The evidence conflicts, so neither
    // may win by the margin.
    const scores = scoreCandidates(payNow, [
      candidate("coupon", {
        ...payNowOnPage,
        accessibleName: "Apply coupon",
        textNormalized: "apply coupon",
      }),
      candidate("pay", { ...payNowOnPage, stableIds: [{ attribute: "id", value: "pay" }] }),
    ]);
    const gap = Math.abs(scoreOf(scores, "coupon").total - scoreOf(scores, "pay").total);
    expect(gap).toBeLessThan(0.25);
  });

  it("lets a deployment weigh stable ids higher", () => {
    // A customer whose test ids are reliable can say so.
    const scores = scoreCandidates(
      payNow,
      [
        candidate("coupon", {
          ...payNowOnPage,
          accessibleName: "Apply coupon",
          textNormalized: "apply coupon",
        }),
        candidate("pay", { ...payNowOnPage, stableIds: [{ attribute: "id", value: "pay" }] }),
      ],
      { weights: { highest: 40 } },
    );
    expect(handles(scores)).toEqual(["coupon", "pay"]);
    expect(scoreOf(scores, "coupon").total - scoreOf(scores, "pay").total).toBeGreaterThan(0.25);
    expect(scoreOf(scores, "coupon").breakdown.role?.weight).toBe(4);
  });
});

describe("named by its text", () => {
  // Semantic UI builds its buttons as <div>s and its menu items as <a>s with
  // no href. Neither has a role, so neither has an accessible name, and a
  // fingerprint of one holds its text and its classes and nothing else the
  // score counts.

  /** `<div class="ui basic green button">Approve</div>`, from Semantic UI's cards. */
  const approve: Fingerprint = {
    signals: { textNormalized: "approve", classTokens: ["ui", "basic", "green", "button"] },
    locale: "en",
  };

  /** The Decline beside it. */
  const decline: Signals = {
    textNormalized: "decline",
    classTokens: ["ui", "basic", "red", "button"],
  };

  it("counts Semantic UI's Approve <div> by its text twice, as a name and as text: 7, not 3", () => {
    // Under the evidence floor of 6 on its text and classes alone, on a page
    // nobody changed. A <button>Approve</button> scores its content as its
    // name and as its text, and so does the <div>.
    const [top] = scoreCandidates(approve, [candidate("approve", approve.signals)]);
    expect([top?.total, top?.evidence]).toEqual([1, 7]);
    expect(top?.breakdown).toEqual({
      accessibleName: { similarity: 1, weight: 4 },
      textNormalized: { similarity: 1, weight: 2 },
      classTokens: { similarity: 1, weight: 1 },
    });
  });

  it("reaches 9 for a clickable <div> inside a landmark", () => {
    const inMain: Signals = { ...approve.signals, containerChain: [{ role: "main" }] };
    const [top] = scoreCandidates({ ...approve, signals: inMain }, [candidate("approve", inMain)]);
    expect(top?.evidence).toBe(9);
  });

  it("keeps Decline as far from Approve as their names are, whatever classes they share", () => {
    // Three of four classes, and nothing else.
    const scores = scoreCandidates(approve, [
      candidate("decline", decline),
      candidate("approve", approve.signals),
    ]);
    expect(handles(scores)).toEqual(["approve", "decline"]);
    expect(scoreOf(scores, "decline").breakdown.accessibleName?.similarity).toBe(0);
    expect(scoreOf(scores, "decline").evidence).toBe(0.75);
  });

  it("compares a <button> that replaced the <div> by the name its content gives it", () => {
    // A release rebuilds the <div> as a real button. Its accessible name is
    // what the fingerprint's text stood in for, so nothing drifted: its role
    // is new, and the fingerprint never had one to compare.
    const rebuilt: Signals = { ...approve.signals, role: "button", accessibleName: "Approve" };
    const [top] = scoreCandidates(approve, [candidate("button", rebuilt)]);
    expect(top?.total).toBe(1);
  });

  it("takes a candidate's accessible name over its text where it has one", () => {
    // A button whose aria-label says something its content doesn't: the
    // label is its name, so its text counts as text alone.
    const relabelled: Signals = {
      role: "button",
      accessibleName: "Reject request",
      textNormalized: "approve",
    };
    const [top] = scoreCandidates(approve, [candidate("button", relabelled)]);
    expect(top?.breakdown.accessibleName?.similarity).toBe(0);
    expect(top?.breakdown.textNormalized?.similarity).toBe(1);
  });

  it("never reads the text of a candidate that has a name for its name", () => {
    // The name is the costlier of the two on web, and it is read first: the
    // text of a named candidate is read once, as text.
    let texts = 0;
    const named: Signals = {
      role: "button",
      accessibleName: "Approve",
      get textNormalized() {
        texts++;
        return "approve";
      },
    };
    scoreCandidates(approve, [candidate("button", named)]);
    expect(texts).toBe(1);
  });

  it("leaves a fingerprint that has a name as it was: a nameless candidate scores 0 on it", () => {
    // Save is a real button. A <div> that happens to say Save has no name
    // to compare, as before.
    const [top] = scoreCandidates(save, [candidate("div", { textNormalized: "save" })]);
    expect(top?.breakdown.accessibleName).toEqual({ similarity: 0, weight: 4 });
    expect(top?.breakdown.textNormalized).toEqual({ similarity: 1, weight: 2 });
  });

  it("names nothing by text on a page in another language, where text isn't compared", () => {
    const [top] = scoreCandidates(approve, [candidate("approve", approve.signals)], {
      locale: "de",
    });
    expect(Object.keys(top?.breakdown ?? {})).toEqual(["classTokens"]);
  });

  it("leaves the stored fingerprint without a name, as capture read it", () => {
    scoreCandidates(approve, [candidate("approve", approve.signals)]);
    expect(approve.signals).toEqual({
      textNormalized: "approve",
      classTokens: ["ui", "basic", "green", "button"],
    });
  });
});

describe("named by its icon", () => {
  // A control that shows an icon and nothing else, with no label for a
  // screen reader either. Its icon is all that tells it from the next one.

  /** `<div class="ui icon button"><i class="add icon"></i></div>`, Semantic UI's Add users. */
  const addUsers: Fingerprint = {
    signals: { icon: "add icon", classTokens: ["ui", "icon", "button"] },
    locale: "en",
  };

  /**
   * The bell in a page header, between a search and a settings button: a
   * `<button>` whose one class is emotion's hash, which capture drops. The
   * benchmark's icon-buttons case page.
   */
  const bell: Fingerprint = {
    signals: { role: "button", icon: "0dde8956", containerChain: [{ role: "banner" }] },
    locale: "en",
  };
  const search: Signals = { ...bell.signals, icon: "e898ed27" };
  const settings: Signals = { ...bell.signals, icon: "fd664370" };

  it("counts Semantic UI's icon <div> by its icon twice, as a name and as an icon: 9, not 5", () => {
    // No role and no landmark: its icon and classes alone come to 5, under
    // the evidence floor of 6, on a page nobody changed.
    const [top] = scoreCandidates(addUsers, [candidate("add users", addUsers.signals)]);
    expect([top?.total, top?.evidence]).toEqual([1, 9]);
    expect(top?.breakdown).toEqual({
      accessibleName: { similarity: 1, weight: 4 },
      icon: { similarity: 1, weight: 4 },
      classTokens: { similarity: 1, weight: 1 },
    });
  });

  it("puts the bell 8 of 14 clear of the search and settings buttons beside it", () => {
    // Without their icons the three tie on 6: a role and the header.
    const scores = scoreCandidates(bell, [
      candidate("search", search),
      candidate("bell", bell.signals),
      candidate("settings", settings),
    ]);
    expect(handles(scores)).toEqual(["bell", "search", "settings"]);
    expect(scores.map((score) => score.evidence)).toEqual([14, 6, 6]);
    expect(scoreOf(scores, "settings").breakdown.accessibleName).toEqual({
      similarity: 0,
      weight: 4,
    });
  });

  it("still matches a button that was given an aria-label after capture", () => {
    // An accessibility fix, which we ask for at pick time. The fingerprint
    // never had a name to compare, and the icon hasn't changed.
    const labelled: Signals = { ...bell.signals, accessibleName: "Notifications" };
    const [top] = scoreCandidates(bell, [candidate("bell", labelled)]);
    expect(top?.total).toBe(1);
  });

  it("compares the icon on a page in another language, as the name too", () => {
    // A translation changes text, not icons.
    const [top] = scoreCandidates(bell, [candidate("bell", bell.signals)], { locale: "de" });
    expect(Object.keys(top?.breakdown ?? {})).toEqual([
      "role",
      "accessibleName",
      "icon",
      "containerChain",
    ]);
  });

  it("names a fingerprint that has text by its text, and counts its icon once", () => {
    // No platform's capture stores both today. One that did would have the
    // text as the name, as for any nameless element.
    const both: Fingerprint = {
      signals: { ...addUsers.signals, textNormalized: "add users" },
      locale: "en",
    };
    const [top] = scoreCandidates(both, [candidate("renamed", { ...both.signals, icon: "plus" })]);
    expect(top?.breakdown.accessibleName?.similarity).toBe(1);
    expect(top?.breakdown.icon?.similarity).toBe(0);
  });

  it("counts the icon once for a fingerprint that has a name", () => {
    const named: Fingerprint = {
      signals: { ...bell.signals, accessibleName: "Notifications" },
      locale: "en",
    };
    const [top] = scoreCandidates(named, [candidate("bell", named.signals)]);
    expect(top?.evidence).toBe(14);
    const [redrawn] = scoreCandidates(named, [candidate("bell", { ...named.signals, icon: "x" })]);
    expect(redrawn?.breakdown.accessibleName?.similarity).toBe(1);
    expect(redrawn?.evidence).toBe(10);
  });

  it("leaves the stored fingerprint without a name, as capture read it", () => {
    scoreCandidates(addUsers, [candidate("add users", addUsers.signals)]);
    expect(addUsers.signals).toEqual({ icon: "add icon", classTokens: ["ui", "icon", "button"] });
  });
});

describe("an id capture would leave out today", () => {
  // Larkspur's Save item, captured before capture left the framework's
  // counter ids out (ODUX-143). resolve.test.ts has the page.
  const saveItem: Fingerprint = {
    signals: {
      stableIds: [{ attribute: "id", value: "__button0" }],
      role: "button",
      accessibleName: "Save item",
      textNormalized: "save item",
    },
  };

  it("scores the element out of what the step would store today: 10 points, not 18", () => {
    const [top] = scoreCandidates(saveItem, [
      candidate("save", without(saveItem.signals, "stableIds")),
    ]);
    expect(top?.total).toBe(1);
    expect(top?.evidence).toBe(10);
    expect(top?.breakdown.stableIds).toBeUndefined();
  });

  it("leaves the stored fingerprint with its id, as capture stored it", () => {
    scoreCandidates(saveItem, [candidate("save", saveItem.signals)]);
    expect(saveItem.signals.stableIds).toEqual([{ attribute: "id", value: "__button0" }]);
  });
});

describe("locale", () => {
  it("skips text on a page in another language instead of counting it against", () => {
    // Captured in English, shown to a German user. The ids, role, container
    // roles and classes still match.
    const [top] = scoreCandidates(
      payNow,
      [
        candidate("pay", {
          ...payNowOnPage,
          accessibleName: "Jetzt bezahlen",
          textNormalized: "jetzt bezahlen",
          containerChain: [{ role: "form", name: "Zahlungsdaten" }, { role: "main" }],
        }),
      ],
      { locale: "de-DE" },
    );
    expect(top?.total).toBe(1);
    expect(top?.breakdown.accessibleName).toBeUndefined();
    expect(top?.breakdown.textNormalized).toBeUndefined();
  });

  it("doesn't let an untranslated label elsewhere beat the translated button", () => {
    // A half-translated page: the checkout form is in German, but a
    // third-party widget in the sidebar still says "Pay now". Counting text
    // that happens to agree would hand the widget the match.
    const fingerprint: Fingerprint = {
      signals: {
        role: "button",
        accessibleName: "Pay now",
        containerChain: [{ role: "form", name: "Payment details" }, { role: "main" }],
        classTokens: ["btn", "btn-primary"],
      },
      locale: "en-US",
    };
    const scores = scoreCandidates(
      fingerprint,
      [
        candidate("widget", {
          role: "button",
          accessibleName: "Pay now",
          containerChain: [{ role: "complementary" }],
          classTokens: ["widget-cta"],
        }),
        candidate("pay", {
          role: "button",
          accessibleName: "Jetzt bezahlen",
          containerChain: [{ role: "form", name: "Zahlungsdaten" }, { role: "main" }],
          classTokens: ["btn", "btn-primary"],
        }),
      ],
      { locale: "de-DE" },
    );
    expect(handles(scores)).toEqual(["pay", "widget"]);
  });

  it("compares text when the page doesn't declare a language", () => {
    const [top] = scoreCandidates(payNow, [candidate("pay", payNowOnPage)], { locale: undefined });
    expect(top?.breakdown.accessibleName).toEqual({ similarity: 1, weight: 4 });
  });
});

describe("routes", () => {
  it("leaves out a candidate on another route, such as an embedded help iframe", () => {
    const scores = scoreCandidates(payNow, [
      candidate("pay", payNowOnPage),
      candidate("help", { ...payNowOnPage, routePattern: "/help/articles/payments" }),
    ]);
    expect(handles(scores)).toEqual(["pay"]);
  });

  it("keeps a candidate the provider couldn't place on a route", () => {
    const unplaced = without(payNowOnPage, "routePattern");
    expect(handles(scoreCandidates(payNow, [candidate("pay", unplaced)]))).toEqual(["pay"]);
  });

  it("checks a page's route once, not once for each of its 5,000 elements", () => {
    // A checkout page of 5,000 elements with a help widget in an iframe.
    // Every element of the page has the page's route and the widget's have
    // the iframe's, so the look has two routes to check. Checked for each
    // candidate, the same URL was read 5,000 times, which on a URL with
    // five query parameters took resolving a step from 43 ms to about 70 ms
    // on a low-end phone, over the 50 ms a look may take. Counted, not
    // timed: CI runners are too slow and uneven to hold to that budget.
    const page = [
      candidate("pay", payNowOnPage),
      ...Array.from({ length: 5000 }, (_, index) => {
        return candidate(`row ${index}`, { role: "row", routePattern: "/checkout/c_91" });
      }),
      candidate("help", { ...payNowOnPage, routePattern: "/help/articles/payments" }),
      candidate("search help", { role: "searchbox", routePattern: "/help/articles/payments" }),
    ];
    // What a look runs, and what capture runs to find a step's lookalikes.
    for (const score of [
      () => scoreContenders(payNow, page, 0.1),
      () => scoreCandidates(payNow, page),
    ]) {
      vi.mocked(routeMatches).mockClear();
      const found = handles(score());
      expect(found[0]).toBe("pay");
      expect(found).not.toContain("help");
      expect(routeMatches).toHaveBeenCalledTimes(2);
    }
  });
});

describe("recorded selectors", () => {
  it("add nothing to a score, and are never read from a candidate", () => {
    // MUI's pagination, from flow-schema's
    // web-mui-next-page-button-with-recorded-selectors fixture: the selector
    // a competitor's recorder saves for Go to next page keeps emotion's
    // hashed class, which classTokens leaves out. The selectors carry no
    // weight, so recording them changes no score; only the
    // resolution rules that follow them may use them.
    const classTokens = [
      "MuiButtonBase-root",
      "MuiIconButton-root",
      "MuiIconButton-colorInherit",
      "MuiIconButton-sizeMedium",
    ];
    const nextPage: Fingerprint = {
      signals: {
        role: "button",
        accessibleName: "Go to next page",
        classTokens,
        recordedSelectors: {
          css: "button.MuiButtonBase-root.MuiIconButton-root.MuiIconButton-colorInherit.MuiIconButton-sizeMedium.css-1t8huei:nth-child(2)",
          positionalPath:
            "body > div:nth-child(1) > div:nth-child(1) > main:nth-child(3) > div:nth-child(1) > div:nth-child(2) > div:nth-child(4) > div:nth-child(1) > div:nth-child(1) > div:nth-child(1) > div:nth-child(2) > div:nth-child(2) > div:nth-child(1) > div:nth-child(5) > button:nth-child(2)",
        },
      },
    };
    let reads = 0;
    const onPage = (name: string): Signals => ({
      role: "button",
      accessibleName: name,
      classTokens,
      get recordedSelectors() {
        reads++;
        return nextPage.signals.recordedSelectors;
      },
    });
    const candidates = [
      candidate("next", onPage("Go to next page")),
      candidate("previous", onPage("Go to previous page")),
    ];
    const totals = (fingerprint: Fingerprint) =>
      scoreCandidates(fingerprint, candidates).map(({ candidate, total, breakdown }) => ({
        handle: candidate.handle,
        total,
        signals: Object.keys(breakdown).sort(),
      }));

    const recorded = totals(nextPage);
    expect(reads).toBe(0);
    expect(recorded).toEqual(totals({ signals: without(nextPage.signals, "recordedSelectors") }));
    expect(recorded[0]?.signals).toEqual(["accessibleName", "classTokens", "role"]);
  });
});

describe("ties", () => {
  it("keep identical rows in the page's order, each with the same total", () => {
    // Every row of an invoices table has the same "More actions" button.
    // Nothing orders them but the page: every row scores the same, so the
    // margin check sees four equal candidates and picks none.
    const moreActions: Fingerprint = {
      signals: { role: "button", accessibleName: "More actions" },
    };
    const row = (n: number) =>
      candidate(`row ${n}`, { role: "button", accessibleName: "More actions" });
    const scores = scoreCandidates(moreActions, [row(0), row(1), row(2), row(3)]);
    expect(handles(scores)).toEqual(["row 0", "row 1", "row 2", "row 3"]);
    expect(new Set(scores.map((score) => score.total))).toEqual(new Set([1]));
  });

  it("match every button alike for an icon button stripped down to its role", () => {
    // flow-schema's web-icon-button-after-hash-stripping fixture: once the
    // hashed classes are gone, only the role is left, so every button on the
    // page scores as high as the step's own.
    const icon: Fingerprint = { signals: { role: "button", routePattern: "/projects/:id" } };
    const scores = scoreCandidates(icon, [
      candidate("elsewhere", { role: "button" }),
      candidate("in place", { role: "button" }),
      candidate("link in place", { role: "link" }),
    ]);
    expect(handles(scores)).toEqual(["elsewhere", "in place", "link in place"]);
    expect(scoreOf(scores, "in place").total).toBe(scoreOf(scores, "elsewhere").total);
    expect(scoreOf(scores, "link in place").total).toBe(0);
  });
});

describe("contenders", () => {
  // resolve scores in full only the best candidate and its rivals within the
  // margin. Its answer has to be the one scoring every candidate gives.

  const margin = 0.25;

  /** The best score and every one within the margin of it, as handle and total. */
  const decisive = (scores: readonly CandidateScore<string>[]) => {
    const [best] = scores;
    return scores
      .filter((score) => best !== undefined && best.total - score.total < margin)
      .map((score) => [score.candidate.handle, score.total]);
  };

  const row = (n: number) =>
    candidate(`row ${n}`, { role: "button", accessibleName: "More actions" });

  const pages: [string, Fingerprint, Candidate<string>[]][] = [
    [
      "the checkout button after a relabel",
      payNow,
      [
        candidate("back", { ...payNowOnPage, stableIds: [], accessibleName: "Back to cart" }),
        candidate("pay", { ...payNowOnPage, accessibleName: "Complete purchase" }),
        candidate("help", { role: "link", accessibleName: "Help" }),
      ],
    ],
    [
      "Save next to Save as draft",
      save,
      [candidate("draft", saveAsDraft), candidate("save", save.signals)],
    ],
    [
      "a renamed Save next to Save as draft",
      save,
      [
        candidate("draft", saveAsDraft),
        candidate("renamed", { ...save.signals, accessibleName: "Save changes" }),
      ],
    ],
    [
      "identical rows",
      { signals: { role: "button", accessibleName: "More actions" } },
      [
        row(0),
        row(1),
        row(2),
        row(3),
        candidate("export", { role: "button", accessibleName: "Export" }),
      ],
    ],
    [
      "Semantic UI's clickable <div>s, named by their text",
      { signals: { textNormalized: "approve", classTokens: ["ui", "button"] } },
      [
        candidate("decline", { textNormalized: "decline", classTokens: ["ui", "button"] }),
        candidate("approve", { textNormalized: "approve", classTokens: ["ui", "button"] }),
        candidate("approved", { textNormalized: "approved", classTokens: ["ui", "label"] }),
        candidate("card", { textNormalized: "elliot fu approve decline", classTokens: ["card"] }),
      ],
    ],
    [
      "a page with no button at all",
      { signals: { role: "button", accessibleName: "Save" } },
      [
        candidate("home", { role: "link", accessibleName: "Home" }),
        candidate("saved", { role: "link", accessibleName: "Saved" }),
      ],
    ],
  ];

  for (const [name, fingerprint, candidates] of pages) {
    it(`finds the same best and rivals as scoring every candidate: ${name}`, () => {
      const all = scoreCandidates(fingerprint, candidates);
      const contenders = scoreContenders(fingerprint, candidates, margin);
      expect(decisive(contenders)).toEqual(decisive(all));
    });
  }

  it("computes a costly signal only for candidates that could come within the margin", () => {
    // Two buttons and fifty links. The links can't score above 0.5 once their
    // role is known, which leaves them more than the margin behind Save.
    // Cancel could still catch up until its name is read, and then finishes
    // more than the margin behind, so it is left out too.
    let reads = 0;
    const counted = (handle: string, role: string, name: string) =>
      candidate(handle, {
        role,
        get accessibleName() {
          reads++;
          return name;
        },
      });
    const candidates = [
      counted("save", "button", "Save"),
      counted("cancel", "button", "Cancel"),
      ...Array.from({ length: 50 }, (_, i) => counted(`link ${i}`, "link", `Settings ${i}`)),
    ];
    const contenders = scoreContenders(
      { signals: { role: "button", accessibleName: "Save" } },
      candidates,
      margin,
    );
    expect(handles(contenders)).toEqual(["save"]);
    expect(reads).toBe(2);
  });

  it("stops reading a candidate's signals once it can't come within the margin", () => {
    // A captured Export button has its text as well as its role and name.
    // Every button on the page could still come close on its role alone, but
    // once its name is read, Filter can't: its text is never read. Export
    // comes first on the page, so it is the best scored when Filter's turn
    // comes.
    let texts = 0;
    const counted = (handle: string, name: string) =>
      candidate(handle, {
        role: "button",
        accessibleName: name,
        get textNormalized() {
          texts++;
          return name.toLowerCase();
        },
      });
    const contenders = scoreContenders(
      { signals: { role: "button", accessibleName: "Export", textNormalized: "export" } },
      [counted("export", "Export"), counted("filter", "Filter"), counted("exports", "Exports")],
      margin,
    );
    expect(handles(contenders)).toEqual(["export", "exports"]);
    expect(texts).toBe(2);
  });

  it("scores every candidate that ties the best, in the order scoring them all gives", () => {
    const fingerprint: Fingerprint = {
      signals: { role: "button", accessibleName: "More actions" },
    };
    const rows = [row(0), row(1), row(2), row(3)];
    expect(handles(scoreContenders(fingerprint, rows, margin))).toEqual(
      handles(scoreCandidates(fingerprint, rows)),
    );
  });
});
