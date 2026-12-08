import type { RewriteKind } from "../results.ts";

/**
 * What a rewrite does to a label's words (see RewriteKind), from the text it
 * replaces and its replacement. Each word of the old text must turn up in
 * the new one for the rewrite to keep or add words.
 *
 * Written apart from the engine's own word comparison, so the report's kinds
 * don't move when the engine's notion of a word does.
 */
export function rewriteKind(from: string, to: string): RewriteKind {
  const left = words(to);
  for (const word of words(from)) {
    const i = left.findIndex((other) => sameWord(word, other));
    if (i === -1) return "swaps_words";
    left.splice(i, 1);
  }
  return left.length === 0 ? "keeps_words" : "adds_words";
}

/** The label's words, lower-cased, with punctuation and symbols dropped. */
function words(label: string): string[] {
  return label
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== "");
}

/** The same word, or one with a plural ending the other lacks: member and members. */
function sameWord(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return long === short || long === `${short}s` || long === `${short}es`;
}
