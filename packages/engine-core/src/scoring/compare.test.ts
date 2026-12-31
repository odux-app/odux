import { describe, expect, it } from "vitest";
import { compareSignal } from "./compare.ts";

// The per-signal rules, each with the real-world change it has to survive or
// catch. Text, class and box similarity have their own cases in
// similarity.test.ts.

describe("stableIds", () => {
  const stored = [
    { attribute: "data-testid", value: "checkout-submit" },
    { attribute: "id", value: "pay-now" },
  ];
  it.each([
    { case: "the same ids", found: stored, similarity: 1 },
    {
      case: "the test id survived, the id was renamed",
      found: [
        { attribute: "data-testid", value: "checkout-submit" },
        { attribute: "id", value: "pay-now-v2" },
      ],
      similarity: 1,
    },
    {
      case: "the test id was removed, the id survived",
      found: [{ attribute: "id", value: "pay-now" }],
      similarity: 1,
    },
    {
      case: "the same value under another attribute is a different id",
      found: [{ attribute: "name", value: "checkout-submit" }],
      similarity: 0,
    },
    {
      case: "another element's ids",
      found: [{ attribute: "id", value: "apply-coupon" }],
      similarity: 0,
    },
    { case: "a candidate without ids", found: undefined, similarity: 0 },
  ])("$case", ({ found, similarity }) => {
    expect(compareSignal("stableIds", stored, found, true)).toBe(similarity);
  });
});

describe("role", () => {
  it.each([
    { case: "still a button", found: "button", similarity: 1 },
    { case: "a button turned into a link", found: "link", similarity: 0 },
    { case: "a button turned into a plain div", found: undefined, similarity: 0 },
  ])("$case", ({ found, similarity }) => {
    expect(compareSignal("role", "button", found, true)).toBe(similarity);
  });
});

describe("accessibleName and textNormalized", () => {
  it("score 0 when the candidate has none", () => {
    // An icon button that lost its aria-label.
    expect(compareSignal("accessibleName", "Archive", undefined, true)).toBe(0);
    expect(compareSignal("textNormalized", "archive", undefined, true)).toBe(0);
  });
});

describe("containerChain", () => {
  const stored = [{ role: "dialog", name: "Invite teammates" }, { role: "main" }];
  it.each([
    { case: "the same dialog", found: stored, sameLanguage: true, similarity: 1 },
    {
      case: "the same dialog title in another case",
      found: [{ role: "dialog", name: "Invite Teammates" }, { role: "main" }],
      sameLanguage: true,
      similarity: 1,
    },
    {
      case: "a different dialog over the same page",
      found: [{ role: "dialog", name: "Delete project" }, { role: "main" }],
      sameLanguage: true,
      similarity: 0.5,
    },
    {
      case: "the dialog's title translated, on a page in another language",
      found: [{ role: "dialog", name: "Teammitglieder einladen" }, { role: "main" }],
      sameLanguage: false,
      similarity: 1,
    },
    {
      case: "a new region wrapped around the dialog's content",
      found: [
        { role: "region", name: "Seats" },
        { role: "dialog", name: "Invite teammates" },
        { role: "main" },
      ],
      sameLanguage: true,
      similarity: 0.8,
    },
    {
      case: "the same button outside the dialog",
      found: [{ role: "main" }],
      sameLanguage: true,
      similarity: 2 / 3,
    },
    {
      case: "a candidate outside any container",
      found: undefined,
      sameLanguage: true,
      similarity: 0,
    },
  ])("$case", ({ found, sameLanguage, similarity }) => {
    expect(compareSignal("containerChain", stored, found, sameLanguage)).toBeCloseTo(similarity, 5);
  });

  it("matches an unnamed stored container by role alone", () => {
    // Capture found no name for the form, so any form will do.
    expect(
      compareSignal(
        "containerChain",
        [{ role: "form" }],
        [{ role: "form", name: "Billing" }],
        true,
      ),
    ).toBe(1);
  });

  it("doesn't match a named stored container to an unnamed one", () => {
    // The named dialog may be gone, and this an unrelated one.
    expect(
      compareSignal(
        "containerChain",
        [{ role: "dialog", name: "Invite teammates" }],
        [{ role: "dialog" }],
        true,
      ),
    ).toBe(0);
  });
});

describe("icon", () => {
  // As engine-web reads them: a name where the icon says which it is, the
  // hash of its shape where it doesn't.
  it.each([
    { case: "the same shape", stored: "0dde8956", found: "0dde8956", similarity: 1 },
    {
      case: "another shape, however alike the two hashes read",
      stored: "0dde8956",
      found: "0dde8957",
      similarity: 0,
    },
    {
      case: "Font Awesome's trash beside its trash-can, a word apart and two icons",
      stored: "trash",
      found: "trash-can",
      similarity: 0,
    },
    {
      case: "Semantic UI's add beside its add user",
      stored: "add icon",
      found: "add icon user",
      similarity: 0,
    },
    { case: "a candidate that shows no icon", stored: "trash", found: undefined, similarity: 0 },
  ])("$case", ({ stored, found, similarity }) => {
    expect(compareSignal("icon", stored, found, true)).toBe(similarity);
  });
});
