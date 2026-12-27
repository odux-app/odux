// The flows a user has completed, kept in the browser, so that a rule on
// one holds in every tab and on a later visit.
import type { Store } from "./progress.ts";

/** The one entry odux keeps in the browser's storage. */
export const completedKey = "odux:completed";

/**
 * The browser's own storage for the customer's site (`localStorage`), which
 * outlasts the tab: a guide that waits on another being completed has to
 * know of it tomorrow, in another tab. It holds ids of the customer's flows
 * and nothing of the user, and none of it is sent anywhere.
 *
 * It is the browser's, so a flow completed on one device isn't completed on
 * another, and two people who share a browser profile share what is
 * completed.
 *
 * Undefined where the browser refuses storage, as it does in a frame the
 * page has sandboxed, or with site data blocked. A completed flow is then
 * known until the page is left.
 */
export function browserStoreOf(view: Window): Storage | undefined {
  try {
    return view.localStorage;
  } catch {
    return undefined;
  }
}

/** The flows the store holds as completed, or none where it holds nothing odux can read. */
export function readCompleted(store: Store | undefined): readonly string[] {
  if (!store) return [];
  try {
    const kept: unknown = JSON.parse(store.getItem(completedKey) ?? "null");
    return Array.isArray(kept) ? kept.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/**
 * Adds a flow to the ones the store holds as completed. What is there is
 * read again first, since another tab may have added to it. A store that is
 * full or refuses the write keeps what it had.
 */
export function addCompleted(store: Store | undefined, flow: string): void {
  const completed = readCompleted(store);
  if (completed.includes(flow)) return;
  try {
    store?.setItem(completedKey, JSON.stringify([...completed, flow]));
  } catch {
    // Nothing to do: the flow counts as completed until the page is left.
  }
}
