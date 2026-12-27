import { captureVersion, fingerprintFor } from "@odux/engine-web";
import type { Fingerprint, Flow, Platform, Step } from "@odux/flow-schema";

// One guide plays on the web and in the mobile apps, and on engines of more
// than one version. Its words, its order and its rules are written once,
// and a step with an element holds that element as each platform's capture
// recorded it, and as each version of that capture did where clients of
// more than one are in use: its `target`, and its `alternates` beside it
// (step.ts in flow-schema). This runtime plays the web's, by the one made
// for its own engine, and leaves the rest alone.

/** The platform this runtime plays on. */
export const platform: Platform = "web";

/** The fingerprint a step is played by, and where the step holds it: `target`, or `alternates[1]`. */
export interface Own {
  readonly fingerprint: Fingerprint;
  readonly at: string;
}

/**
 * The fingerprint this runtime plays a step by, of the step's `target` and
 * its `alternates`: one made on the web, and of those the one made for
 * this engine's version of the capture rules, as the engine's own rule
 * picks it (fingerprintFor in engine-core). Undefined for a step captured
 * only on other platforms.
 *
 * A fingerprint that names no platform was made on the web, as every one
 * captured before platforms were named. One that names any other is
 * another platform's, a platform this runtime has never heard of included.
 * It describes another app's screen, and a button named Save is on both,
 * so looking for it here could point at the wrong element.
 *
 * Wherever the flows came from, the pick is made here: the API puts each
 * client's own first, and a flow a customer serves from a file of their
 * own, or one the browser kept from an answer to an older engine, is in
 * the order it was written.
 *
 * The step is read as it comes: what a flow holds was checked where it was
 * published, not here (refuse.ts).
 */
export function ownTarget(step: {
  readonly target?: unknown;
  readonly alternates?: unknown;
}): Own | undefined {
  const others: readonly unknown[] = Array.isArray(step.alternates) ? step.alternates : [];
  const own = fingerprintFor([step.target, ...others], platform, captureVersion);
  return (
    own && {
      fingerprint: own.fingerprint as Fingerprint,
      at: own.index === 0 ? "target" : `alternates[${String(own.index - 1)}]`,
    }
  );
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
