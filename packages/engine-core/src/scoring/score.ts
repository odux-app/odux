import type { SignalName, signalWeightClasses } from "@odux/flow-schema";
import type { Candidate } from "../signals/candidate.ts";
import type { UnscoredWeightClass } from "./weights.ts";

/**
 * The signals that count towards a score: all but the route, which decides
 * which candidates are scored, and the recorded selectors and the row, which
 * only the resolution rules that follow a selector read.
 */
export type ScoredSignalName = {
  [Name in SignalName]: (typeof signalWeightClasses)[Name] extends UnscoredWeightClass
    ? never
    : Name;
}[SignalName];

/** How one signal contributed to a candidate's score. */
export interface SignalScore {
  /** 0 when the candidate's value doesn't match the target's at all, 1 when it matches exactly. */
  readonly similarity: number;
  /** The weight the scorer gives this signal's class. */
  readonly weight: number;
}

/**
 * A candidate's score against one fingerprint, with the reasons. The
 * breakdown is what lets the authoring tool say which signals carried a match
 * and lets telemetry say which ones stopped matching when a step breaks.
 */
export interface CandidateScore<Handle> {
  readonly candidate: Candidate<Handle>;
  /** From 0 to 1, where 1 means every compared signal matched exactly. */
  readonly total: number;
  /**
   * How much matched, in the units of the weights: each compared signal's
   * weight times its similarity, summed. Unlike `total` it isn't divided by
   * what the fingerprint has, so it tells a thin match from a strong one. A
   * fingerprint holding only a role gives a button a `total` of 1 but an
   * `evidence` of 4, the weight of a role alone.
   */
  readonly evidence: number;
  /**
   * One entry per signal the scorer compared. A signal the fingerprint
   * doesn't have is not compared, so it has no entry.
   */
  readonly breakdown: Partial<Record<ScoredSignalName, SignalScore>>;
}
