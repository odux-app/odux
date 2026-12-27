// The flows a page plays: asked of odux's API each time the snippet loads,
// and kept in the browser so that they still play when it can't be asked.
import type { Flow } from "@odux/flow-schema";
import { schemaVersion } from "@odux/flow-schema/values";
import { browserStoreOf } from "./completed.ts";
import { refusalOf } from "./refuse.ts";

/** What a page's flows are asked with. */
export interface Install {
  /**
   * The page's install key, which stands for the customer's app in one
   * environment, such as its staging. It is no secret: it is in the page of
   * every visitor.
   */
  readonly key: string;
  /**
   * Where odux's API is: its address up to its own paths, with no slash at
   * the end, as `https://flows.example`. A customer who serves the API from
   * their own site gives that address instead.
   */
  readonly api: string;
}

/** As much of the browser's storage as the flows need. */
export type FlowStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** The one entry the flows are kept under, apart from the guide's place and the completed flows. */
export const flowsKey = "odux:flows";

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

/** What is kept: the API's last answer, for which key, and when it gave it. */
interface Kept {
  readonly key: string;
  /** When the API gave them, in milliseconds since 1970. */
  readonly at: number;
  readonly flows: readonly unknown[];
}

/**
 * The flows for this page: the API's answer, or the last one it gave where
 * it can't be asked now.
 *
 * This is the one place that says how long a page goes on with flows it was
 * given before:
 *
 * - **The API is asked every time, and what it answers plays.** So a flow
 *   taken down, or one changed, is gone or changed on the user's next page
 *   load. Its answer takes the place of what was kept, whole: an empty list
 *   empties it.
 * - **Only while the API can't be asked do the kept flows play,** however
 *   long ago they were kept. A guide that never loads is the quietest
 *   breakage there is, and a user behind an ad blocker, or with no
 *   connection, would otherwise have no guide at all. The cost is that such
 *   a user keeps a flow its author has since taken down, until a request
 *   gets through. When each answer was given is kept with it, for a rule on
 *   its age.
 *
 * "Can't be asked" is any request that doesn't end in the API's list: one
 * that fails, as it does offline and when an extension blocks it, which a
 * script can't tell apart; an answer whose status is an error's; and a body
 * that isn't the list, as a hotel network's sign-in page isn't. A refusal
 * from the API itself, such as a key it doesn't know, counts too: nothing
 * was kept under a key that was never right, and what was kept under one
 * the API has stopped knowing plays on.
 *
 * The request is a plain GET with the key and the highest `schemaVersion`
 * this runtime understands in its address, so the API sends only flows it
 * can play. No cookie goes with it, and the browser's own cache neither
 * answers it nor keeps its answer: a proxy that drops the API's `no-store`
 * would otherwise let a taken-down flow play on.
 *
 * The flows are kept under the install key. A page whose key changes, as a
 * developer's localhost does between staging's and production's, never plays
 * the other's: one answer is kept at a time, and it is read only by its own
 * key.
 *
 * A flow this runtime can't play is left out, whether it was fetched or
 * kept (refuse.ts). What is kept is the customer's own flows and nothing of
 * the user. A browser that refuses storage, or has no room left for the
 * list, plays what the API answers and keeps nothing: an older list is taken
 * out then, since the API has just said it is out of date.
 *
 * Nothing here throws or rejects: a page with the snippet on it is the
 * customer's, and no request of ours may break it.
 */
export async function loadFlows(
  view: Window,
  install: Install,
  options?: LoadOptions,
): Promise<Loaded> {
  const given = options?.store;
  const store = given === undefined ? browserStoreOf(view) : (given ?? undefined);

  const answered = await ask(view, install);
  if (answered) {
    keep(store, { key: install.key, at: Date.now(), flows: answered });
    return { flows: playable(answered), from: "api" };
  }
  return { flows: playable(keptFor(store, install.key)), from: "kept" };
}

const playable = (flows: readonly unknown[]): readonly Flow[] =>
  flows.filter((flow): flow is Flow => refusalOf(flow) === undefined);

/** The API's list, or undefined where the request didn't end in one. */
async function ask(view: Window, { api, key }: Install): Promise<readonly unknown[] | undefined> {
  try {
    const response = await view.fetch(
      `${api}/v1/flows?key=${encodeURIComponent(key)}&schema=${String(schemaVersion)}`,
      { credentials: "omit", cache: "no-store" },
    );
    if (!response.ok) {
      // An answer nobody reads keeps its request open, and the page's
      // network never goes quiet.
      await response.body?.cancel();
      return undefined;
    }
    const answer: unknown = await response.json();
    // Reading this off a body that is null throws, as a body that isn't JSON does.
    const { flows } = answer as { flows?: unknown };
    return Array.isArray(flows) ? (flows as readonly unknown[]) : undefined;
  } catch {
    return undefined;
  }
}

/** The flows kept for this key, or none where nothing odux can read is kept for it. */
function keptFor(store: FlowStore | undefined, key: string): readonly unknown[] {
  try {
    const kept: unknown = JSON.parse(store?.getItem(flowsKey) ?? "null");
    // Nothing kept yet is null, and reading these off null throws, as text that isn't JSON does.
    const { key: of, flows } = kept as { key?: unknown; flows?: unknown };
    return of === key && Array.isArray(flows) ? (flows as readonly unknown[]) : [];
  } catch {
    return [];
  }
}

function keep(store: FlowStore | undefined, kept: Kept): void {
  try {
    store?.setItem(flowsKey, JSON.stringify(kept));
  } catch {
    // No room for the list, or no leave to write. What was kept before is
    // older than what the API has just answered, and may hold a flow that
    // has been taken down since.
    try {
      store?.removeItem(flowsKey);
    } catch {
      // Nothing to do: the answer plays on this page all the same.
    }
  }
}
