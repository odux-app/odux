import type { Container, Signals, StableId } from "@odux/flow-schema";
import type { ScoredSignalName } from "./score.ts";
import { foldText, overlap, textSimilarity } from "../signals/similarity.ts";

// One comparison per scored signal: what the fingerprint stored against what
// the candidate has, from 0 to 1. A candidate without the signal scores 0 on
// it, because the fingerprint expected it there.

type Comparisons = {
  readonly [Name in ScoredSignalName]: (
    stored: NonNullable<Signals[Name]>,
    found: Signals[Name],
    sameLanguage: boolean,
  ) => number;
};

const comparisons: Comparisons = {
  // Exact. Any one stored id is enough: the fingerprint keeps every id the
  // element had so it survives one being renamed or removed.
  stableIds: (stored, found) => (found?.some((id) => stored.some((s) => sameId(s, id))) ? 1 : 0),
  role: (stored, found) => (stored === found ? 1 : 0),
  accessibleName: (stored, found) => (found === undefined ? 0 : textSimilarity(stored, found)),
  // Exact, like a role: an icon is one thing or another. Compared as text,
  // lucide-trash and lucide-trash-2 would be 0.9 alike, and two shape
  // hashes alike by chance.
  icon: (stored, found) => (stored === found ? 1 : 0),
  textNormalized: (stored, found) => (found === undefined ? 0 : textSimilarity(stored, found)),
  // A container's name is text, so in another language only its role counts.
  containerChain: (stored, found, sameLanguage) =>
    overlap(stored, found ?? [], (a, b) => sameContainer(a, b, sameLanguage)),
  classTokens: (stored, found) => overlap(stored, found ?? [], (a, b) => a === b),
};

/** How the candidate's value of one signal compares with the stored one, from 0 to 1. */
export function compareSignal<Name extends ScoredSignalName>(
  name: Name,
  stored: NonNullable<Signals[Name]>,
  found: Signals[Name],
  sameLanguage: boolean,
): number {
  return comparisons[name](stored, found, sameLanguage);
}

function sameId(a: StableId, b: StableId): boolean {
  return a.attribute === b.attribute && a.value === b.value;
}

/**
 * Whether a container a candidate sits in is one the step sat in: the same
 * role, and the same name where the step's had one, folded. In another
 * language only the role is compared, since the name is text.
 */
export function sameContainer(stored: Container, found: Container, sameLanguage: boolean): boolean {
  if (stored.role !== found.role) return false;
  if (!sameLanguage || stored.name === undefined) return true;
  return found.name !== undefined && foldText(stored.name) === foldText(found.name);
}
