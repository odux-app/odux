// The flows a page plays: asked of odux's API each time the snippet loads,
// and kept in the browser so that they still play when it can't be asked
// (answer.ts), with the ones this runtime can't play left out.
import type { Flow } from "@odux/flow-schema";
import { answerFor, type Answer, type FlowStore } from "./answer.ts";
import { flowsAddress } from "./hosts.ts";
import { refusalOf } from "./refuse.ts";

export { flowsKey, type FlowStore } from "./answer.ts";

/** What a page that bundles the runtime says of its install. */
export interface Install {
  /**
   * The page's install key, which stands for the customer's app in one
   * environment, such as its staging. It is no secret: it is in the page of
   * every visitor.
   */
  readonly key: string;
  /**
   * Where the API is, for a customer who serves it from their own site: its
   * address up to the API's own paths, with no slash at the end, as
   * `https://app.example/odux`. Left out, odux's own is asked (hosts.ts).
   */
  readonly api?: string;
}

export interface LoadOptions {
  /**
   * Where the flows are kept. The browser's own storage for the site when
   * left out, and nowhere when null: the flows then play only when the API
   * answers.
   */
  readonly store?: FlowStore | null;
}

/** The flows a page has to play. */
export interface Loaded {
  /** The ones this runtime can play, in the order of their priority. */
  readonly flows: readonly Flow[];
  /** Whether they are the API's answer to this page, or what an earlier answer left in the browser. */
  readonly from: "api" | "kept";
  /**
   * How far the API's clock was ahead of this device's when it answered, in
   * milliseconds: what to add to the device's time for the time it is. Left
   * out where the API gave no time, and the device's clock is all there is.
   */
  readonly ahead?: number;
}

/**
 * How far the API's clock was ahead of the device's when it gave this
 * answer, or undefined where it gave no time, or what it gave or what was
 * kept of it is no number: `null` would otherwise count as 1970.
 *
 * It is behind the API's by as long as the answer took to arrive.
 */
export function aheadOf({ now, at }: Pick<Answer, "now" | "at">): number | undefined {
  return Number.isFinite(now) && Number.isFinite(at) ? (now as number) - (at as number) : undefined;
}

/** What a runtime has to play of an answer: its flows that this runtime can play, and its time. */
export function loadedFrom(answer: Answer): Loaded {
  const ahead = aheadOf(answer);
  return {
    flows: playable(answer.flows),
    from: answer.from,
    ...(ahead === undefined ? {} : { ahead }),
  };
}

/** The flows of these that this runtime can play (refuse.ts). */
export const playable = (flows: readonly unknown[]): readonly Flow[] =>
  flows.filter((flow): flow is Flow => refusalOf(flow) === undefined);

/**
 * The flows for this page that this runtime can play: of the API's answer,
 * or of the last one it gave where it can't be asked now. When the API is
 * asked, what is kept and for how long is `answerFor`'s to say (answer.ts).
 *
 * A flow this runtime can't play is left out, whether it was fetched or
 * kept (refuse.ts). What is kept is the answer as it came.
 *
 * The API is asked at odux's own address unless the page gives another
 * (`api`), as a customer does who serves the API from their own site, where
 * no block list's rule for odux's host can match it.
 *
 * Nothing here throws or rejects: a page with the snippet on it is the
 * customer's, and no request of ours may break it.
 */
export async function loadFlows(
  view: Window,
  install: Install,
  options?: LoadOptions,
): Promise<Loaded> {
  const asked = { key: install.key, api: install.api ?? flowsAddress };
  return loadedFrom(await answerFor(view, asked, options));
}
