import type { Signals } from "@odux/flow-schema";
import { signalNames } from "@odux/flow-schema/values";
import type { CapturedStep } from "../results.ts";

/**
 * A part of every captured fingerprint a run can leave out, to measure what
 * the engine does without it: any signal by its name, `row.key`, a row's
 * record key alone, `twinRows`, the rows of the step's twins, or
 * `listRows`, the other rows of the list a step with no twins sits in.
 *
 * It is how a rule that reads an unscored signal is measured. Without
 * `row`, the engine follows a recorded selector as it did before rows were
 * read, so the difference from a full run is what the rule changes, on
 * every step and every mutation. Nothing in the engine is switched off to
 * get the comparison, so a run that is interrupted leaves nothing behind.
 * The baselines keep their selectors, which a captured step stores apart
 * from its fingerprint.
 */
export type LeftOut = (typeof leftOut)[number];

export const leftOut = [...signalNames, "row.key", "twinRows", "listRows"] as const;

export function isLeftOut(part: string): part is LeftOut {
  return leftOut.some((name) => name === part);
}

/** The step with those parts of its fingerprint left out. */
export function without(step: CapturedStep, parts: readonly LeftOut[]): CapturedStep {
  if (parts.length === 0) return step;
  const signals: Signals = { ...step.fingerprint.signals };
  const fingerprint = { ...step.fingerprint, signals };
  for (const part of parts) {
    if (part === "twinRows") delete fingerprint.twinRows;
    else if (part === "listRows") delete fingerprint.listRows;
    else if (part !== "row.key") delete signals[part];
    else if (signals.row) {
      const row = { ...signals.row };
      delete row.key;
      signals.row = row;
    }
  }
  return { ...step, fingerprint };
}
