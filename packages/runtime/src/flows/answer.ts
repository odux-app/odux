// The API's answer for a page's flows, or the last one it gave where it can't
// be asked now. This is all of asking and keeping, and none of the engine,
// the renderer or the check of what a runtime can play (refuse.ts): the
// loader asks with it, and loads the rest only where the answer holds a
// flow.
// One number of the engine's is read here, and none of its code: the
// version of the capture rules it reads, which the API is told.
import { captureVersion } from "@odux/engine-web";
import { schemaVersion } from "@odux/flow-schema/values";
import { browserStoreOf } from "../progress/ended.ts";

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

export interface AskOptions {
  /**
   * Where the flows are kept. The browser's own storage for the site when
   * left out, and nowhere when null: the flows then play only when the API
   * answers.
   */
  readonly store?: FlowStore | null;
  /**
   * The version of the engine that would play the answer, which the API is
   * told with the request. Left out by a caller that doesn't know it.
   */
  readonly engine?: string;
}

/**
 * What a page was given: the API's answer as it came, and when it came.
 * Nothing here has checked more of it than that its flows are a list.
 */
export interface Answer {
  /** In the order of their priority. Nothing has checked that this runtime can play them. */
  readonly flows: readonly unknown[];
  /** Whether they are the API's answer to this page, or what an earlier answer left in the browser. */
  readonly from: "api" | "kept";
  /**
   * The API's time as it answered, as it said it: milliseconds since 1970.
   * Left out where it gave none.
   */
  readonly now?: unknown;
  /**
   * The device's time when the API answered, in milliseconds since 1970.
   * Left out where the API was never asked with an answer. With `now` it
   * says how far the device's clock is from the API's (`aheadOf` in
   * flows.ts).
   */
  readonly at?: unknown;
  /**
   * What the API calls this list of flows, as it said it. It is kept with
   * the flows, and the next request says it (`have`).
   */
  readonly version?: unknown;
  /**
   * How long the API asks to be left before it is asked again, in
   * milliseconds, as it said it. Left out where it named no wait, and the
   * loader's own is then the wait (loader.ts).
   */
  readonly again?: unknown;
}

/** The API's answer, as far as it was read: a list of flows, and whatever came with it. */
interface Given {
  readonly flows: readonly unknown[];
  readonly version?: unknown;
}

/**
 * How long a request is given to answer, in milliseconds. The API answers
 * in a fraction of a second, and a connection that takes longer than this
 * for a few hundred bytes is as good as none.
 */
const limit = 5000;

/**
 * What gives a request up after this long, or null in a browser that has no
 * such timer: Chrome and Edge got theirs in mid-2022, with version 103.
 */
const givenUpAfter = (ms: number): AbortSignal | null =>
  (AbortSignal as { timeout?: (ms: number) => AbortSignal }).timeout?.(ms) ?? null;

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
 * - **The API is told which flows the page has, and sends none where they
 *   are still the ones.** It calls each list it sends by a name
 *   (`version`), which is kept with the flows. A request says the name of
 *   the list kept under its key (`have`), and where the API would send that
 *   list again it sends the name alone. The kept flows are then its answer,
 *   and nothing is written again. So asking costs about a hundred bytes
 *   however many flows an app has, on every page load and each time an open
 *   page asks again (loader.ts).
 * - **A request is given five seconds.** One that hasn't answered by then
 *   counts as one that failed, and the kept flows play. A network that
 *   swallows a request, as a firewall does that drops what it doesn't know,
 *   would otherwise hold the guide back for as long as the browser waits,
 *   which is minutes. A browser with no timer for a request waits as it
 *   did.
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
 * can play. It says the version of the capture rules this engine reads
 * (`capture`), so the API puts first, of the fingerprints a step holds, the
 * one made for this engine (platform.ts), and the engine's version where
 * the caller gives it. No cookie
 * goes with it, and the browser's own cache neither answers it nor keeps
 * its answer: a proxy that drops the API's `no-store` would otherwise let a
 * taken-down flow play on.
 *
 * **The time.** The API says what time it is with its answer (`now`), and
 * the device's time then is put beside it (`at`). Both are handed on and
 * kept with the flows, as they came: a flow with a start and a stop date is
 * held to the API's clock, since a laptop whose clock is a day ahead would
 * otherwise start a launch's guide a day early, and the kept flows are held
 * to it while the API can't be asked. What the two make of the time is the
 * runtime's to work out, not the loader's.
 *
 * The flows are kept under the install key. A page whose key changes, as a
 * developer's localhost does between staging's and production's, never plays
 * the other's: one answer is kept at a time, and it is read only by its own
 * key.
 *
 * What is kept is the customer's own flows and nothing of the user. A
 * browser that refuses storage, or has no room left for the list, plays what
 * the API answers and keeps nothing: an older list is taken out then, since
 * the API has just said it is out of date.
 *
 * Nothing here throws or rejects: a page with the snippet on it is the
 * customer's, and no request of ours may break it.
 */
export async function answerFor(
  view: Window,
  install: Install,
  options?: AskOptions,
): Promise<Answer> {
  const given = options?.store;
  const store = given === undefined ? browserStoreOf(view) : (given ?? undefined);

  const had = keptFor(store, install.key);
  const answered = await ask(view, install, options?.engine, had);
  if (!answered) return { ...had, from: "kept" };
  // Ours last: nothing the answer holds stands in for the key it is kept under.
  const kept = { ...answered, key: install.key, at: Date.now() };
  // The flows it has already are the ones kept: they aren't written again.
  if (answered.flows !== had.flows) keep(store, kept);
  return { ...kept, from: "api" };
}

/**
 * The API's answer, or undefined where the request didn't end in a list of
 * flows: the one it sent, or the one the page has, where it said that one is
 * still the list.
 */
async function ask(
  view: Window,
  { api, key }: Install,
  engine: string | undefined,
  had: Given,
): Promise<Given | undefined> {
  try {
    const response = await view.fetch(
      `${api}/v1/flows?key=${encodeURIComponent(key)}&schema=${String(schemaVersion)}` +
        `&capture=${String(captureVersion)}` +
        (engine === undefined ? "" : `&engine=${encodeURIComponent(engine)}`) +
        // Whatever is kept as the name is sent as text, and only the API's own name comes back as it.
        (had.version ? `&have=${encodeURIComponent(had.version as string)}` : ""),
      { credentials: "omit", cache: "no-store", signal: givenUpAfter(limit) },
    );
    if (!response.ok) {
      // An answer nobody reads keeps its request open, and the page's
      // network never goes quiet.
      await response.body?.cancel();
      return undefined;
    }
    // Reading this off a body that is null throws, as a body that isn't JSON does.
    const answer = (await response.json()) as { flows?: unknown; version?: unknown };
    if (Array.isArray(answer.flows)) return answer as Given;
    // No flows, under the name the page said it has: those are still the list.
    return had.version && answer.version === had.version
      ? { ...answer, flows: had.flows }
      : undefined;
  } catch {
    return undefined;
  }
}

/** What is kept for this key, or no flows where nothing odux can read is kept for it. */
function keptFor(store: FlowStore | undefined, key: string): Given {
  try {
    // Nothing kept yet is null, and reading these off null throws, as text that isn't JSON does.
    const kept = JSON.parse(store?.getItem(flowsKey) ?? "null") as {
      key?: unknown;
      flows?: unknown;
    };
    if (kept.key === key && Array.isArray(kept.flows)) return kept as Given;
  } catch {
    // Nothing odux can read.
  }
  return { flows: [] };
}

function keep(store: FlowStore | undefined, kept: Given): void {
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
