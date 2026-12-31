import type { CandidateScore, ScoredSignalName } from "./score.ts";
import { scoredSignals } from "./scorer.ts";

/**
 * The signals that count towards a score and no longer match the fingerprint
 * exactly, in the order flow-schema lists them. Empty when nothing changed.
 *
 * A signal that weighs nothing can't drift, as when a deployment sets a
 * class's weight to 0. Nor can a signal that wasn't compared: the text on a
 * page in another language has been translated, not changed.
 */
export function driftedSignals<Handle>({ breakdown }: CandidateScore<Handle>): ScoredSignalName[] {
  return scoredSignals.filter((name) => {
    const score = breakdown[name];
    return score !== undefined && score.weight > 0 && score.similarity < 1;
  });
}
