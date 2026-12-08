import { describe, expect, it } from "vitest";
import { foldText, overlap, textSimilarity } from "./similarity.ts";

// Each case is a change real labels, containers or layouts go through between
// releases, named for the situation it covers.

describe("foldText", () => {
  it.each([
    { case: "a label re-cased in a design refresh", text: "Save Changes", folded: "save changes" },
    { case: "whitespace from template formatting", text: "\n  Save\n  now ", folded: "save now" },
    { case: "a non-breaking space between words", text: "Save now", folded: "save now" },
  ])("$case", ({ text, folded }) => {
    expect(foldText(text)).toBe(folded);
  });
});

describe("textSimilarity", () => {
  it.each([
    { case: "the same label in another case", a: "Sign in", b: "SIGN IN", similarity: 1 },
    // A word with a new ending or a typo is still the same word, so only the
    // letters count the change.
    { case: "a label that became plural", a: "Add member", b: "Add members", similarity: 0.95 },
    { case: "a typo fixed in a label", a: "Adress book", b: "Address book", similarity: 0.95 },
    { case: "an unread count that changed", a: "Inbox 3", b: "Inbox 12", similarity: 0.77 },
    { case: "a label that became hyphenated", a: "Sign in", b: "Sign-in", similarity: 0.67 },
    {
      // A number isn't a word, so whether it's an id or a count stays the
      // letters' call. See "Strict, but usable".
      case: "per-row names that differ by an id",
      a: "More actions for INV-250",
      b: "More actions for INV-25",
      similarity: 0.98,
    },
    {
      case: "a label that gained a word, at the 0.5 name check",
      a: "Create project",
      b: "Create new project",
      similarity: 0.5,
    },
    { case: "a one-word label that gained a word", a: "Save", b: "Save changes", similarity: 0.33 },
    {
      case: "a one-word label that gained two",
      a: "Continue",
      b: "Continue to payment",
      similarity: 0.2,
    },
    {
      case: "a label rewritten with a synonym",
      a: "Delete invoice",
      b: "Remove invoice",
      similarity: 0.2,
    },
    {
      case: "a different button that starts the same",
      a: "Save",
      b: "Save as draft",
      similarity: 0.2,
    },
    {
      case: "neighbouring buttons that differ by a word",
      a: "Export invoices",
      b: "Import invoices",
      similarity: 0.2,
    },
    {
      case: "neighbouring rows that share a surname",
      a: "Kofi Brown",
      b: "Sofia Brown",
      similarity: 0.2,
    },
    {
      case: "a three-word label with one word swapped",
      a: "Download as PDF",
      b: "Download as CSV",
      similarity: 0.33,
    },
    {
      case: "a four-word label with one word swapped",
      a: "Export all paid invoices",
      b: "Import all paid invoices",
      similarity: 0.43,
    },
    { case: "a different word that looks alike", a: "Export", b: "Import", similarity: 0 },
    { case: "a different button altogether", a: "Save", b: "Cancel", similarity: 0 },
    {
      // Japanese has no spaces between words, so only the letters compare it.
      case: "a Japanese label that gained a verb ending",
      a: "保存",
      b: "保存する",
      similarity: 0.5,
    },
    { case: "a one-character icon label, unchanged", a: "×", b: "×", similarity: 1 },
    { case: "a one-character icon label, changed", a: "+", b: "×", similarity: 0 },
    { case: "a one-character label against a word", a: "+", b: "Add", similarity: 0 },
  ])("$case: $a vs $b", ({ a, b, similarity }) => {
    expect(textSimilarity(a, b)).toBeCloseTo(similarity, 2);
    expect(textSimilarity(b, a)).toBeCloseTo(similarity, 2);
  });

  it("ranks a reworded label above a different button that starts the same", () => {
    // The button was renamed from "Save" to "Save changes", and "Save as
    // draft" sits next to it. The two are close, which is the point: text
    // alone can't tell them apart, so the margin check needs other signals.
    expect(textSimilarity("Save", "Save changes")).toBeGreaterThan(
      textSimilarity("Save", "Save as draft"),
    );
  });
});

describe("overlap", () => {
  const same = (a: string, b: string) => a === b;
  it.each([
    {
      case: "the same class tokens",
      stored: ["btn", "btn-primary"],
      found: ["btn", "btn-primary"],
      overlap: 1,
    },
    {
      case: "a design system added a size class",
      stored: ["btn", "btn-primary"],
      found: ["btn", "btn-primary", "btn-lg"],
      overlap: 0.8,
    },
    {
      case: "a primary button restyled as secondary",
      stored: ["btn", "btn-primary"],
      found: ["btn", "btn-secondary"],
      overlap: 0.5,
    },
    { case: "a candidate with no classes", stored: ["btn"], found: [], overlap: 0 },
    {
      case: "a repeated token counts once per occurrence",
      stored: ["chip", "chip"],
      found: ["chip"],
      overlap: 2 / 3,
    },
  ])("$case", ({ stored, found, overlap: expected }) => {
    expect(overlap(stored, found, same)).toBeCloseTo(expected, 5);
  });
});
