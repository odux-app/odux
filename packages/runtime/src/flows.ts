// The flows a page plays: asked of odux's API each time the snippet loads,
// and kept in the browser so that they still play when it can't be asked
// (answer.ts), with the ones this runtime can't play left out.
import type { Flow } from "@odux/flow-schema";
import { answerFor, type FlowStore, type Install } from "./answer.ts";
import { refusalOf } from "./refuse.ts";

export { flowsKey, type FlowStore, type Install } from "./answer.ts";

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
 * Nothing here throws or rejects: a page with the snippet on it is the
 * customer's, and no request of ours may break it.
 */
export async function loadFlows(
  view: Window,
  install: Install,
  options?: LoadOptions,
): Promise<Loaded> {
  const { flows, from } = await answerFor(view, install, options);
  return { flows: playable(flows), from };
}
