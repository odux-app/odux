import type { Fingerprint, Flow, Platform, Step } from "@odux/flow-schema";

// One guide plays on the web and in the mobile apps. Its words, its order
// and its rules are written once, and a step with an element holds that
// element as each platform's capture recorded it: its `target`, and its
// `alternates` beside it (step.ts in flow-schema). This runtime plays the
// web's and leaves the rest alone.

/** The platform this runtime plays on. */
export const platform: Platform = "web";

/**
 * Whether a fingerprint was made on the web. One that names no platform
 * was, as every fingerprint captured before platforms were named. One that
 * names any other is another platform's, a platform this runtime has never
 * heard of included. It describes another app's screen, and a button named
 * Save is on both, so looking for it here could point at the wrong element.
 */
function madeHere(fingerprint: unknown): fingerprint is Fingerprint {
  if (typeof fingerprint !== "object" || fingerprint === null) return false;
  const made: unknown = (fingerprint as { readonly platform?: unknown }).platform;
  return made === undefined || made === platform;
}

/** The fingerprint a step is played by, and where the step holds it: `target`, or `alternates[1]`. */
export interface Own {
  readonly fingerprint: Fingerprint;
  readonly at: string;
}

/**
 * The fingerprint this runtime plays a step by: the first made on the web,
 * of the step's `target` and then of its `alternates` in order. Undefined
 * for a step captured only on other platforms.
 *
 * The step is read as it comes: what a flow holds was checked where it was
 * published, not here (refuse.ts).
 */
export function ownTarget(step: {
  readonly target?: unknown;
  readonly alternates?: unknown;
}): Own | undefined {
  if (madeHere(step.target)) return { fingerprint: step.target, at: "target" };
  const others: readonly unknown[] = Array.isArray(step.alternates) ? step.alternates : [];
  for (const [index, other] of others.entries()) {
    if (madeHere(other)) return { fingerprint: other, at: `alternates[${String(index)}]` };
  }
  return undefined;
}

/**
 * A flow as this platform plays it. Each step with an element points by its
 * fingerprint made on the web, and one that has none is left out, so the
 * guide goes from the step before it to the step after it: a step on the
 * phone's camera has nothing to point at here.
 *
 * Undefined for a flow that isn't played here at all: one whose steps with
 * an element are all other platforms'. What is left of it, its modals and
 * banners, would be a guide with its body missing, such as a welcome to a
 * tour that then shows nothing.
 */
export function onThisPlatform(flow: Flow): Flow | undefined {
  let pointing = 0;
  let here = 0;
  const steps = flow.steps.flatMap((step): Step[] => {
    if (step.type !== "tooltip" && step.type !== "beacon") return [step];
    pointing += 1;
    const own = ownTarget(step);
    if (!own) return [];
    here += 1;
    return [{ ...step, target: own.fingerprint }];
  });
  return pointing > 0 && here === 0 ? undefined : { ...flow, steps };
}
