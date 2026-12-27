// The flows a user has ended for good, kept in the browser, so that it holds
// in every tab and on a later visit: the ones they completed, and the ones
// they dismissed. Neither starts by itself for them again, and another
// flow's rule can ask for either.
import type { Store } from "./progress.ts";

/** The one entry they are kept under, apart from the guide's place and the page's flows. */
export const endedKey = "odux:ended";

/** How a user ended a flow: by moving on from its last step, or by closing it before that. */
export type How = "completed" | "dismissed";

/** The flows a user has ended, by id. */
export type Ended = Readonly<Record<How, readonly string[]>>;

/**
 * The browser's own storage for the customer's site (`localStorage`), which
 * outlasts the tab: a guide the user closed has to stay closed tomorrow, in
 * another tab, and a guide that waits on another being completed has to
 * know of it there too. What odux keeps in it holds ids of the customer's
 * flows and nothing of the user, and none of it is sent anywhere.
 *
 * It is the browser's, so a flow ended on one device isn't ended on another,
 * and two people who share a browser profile share what is ended.
 *
 * Undefined where the browser refuses storage, as it does in a frame the
 * page has sandboxed, or with site data blocked. An ended flow is then known
 * to the tab alone (progress.ts).
 */
export function browserStoreOf(view: Window): Storage | undefined {
  try {
    return view.localStorage;
  } catch {
    return undefined;
  }
}

const idsIn = (list: unknown): readonly string[] =>
  Array.isArray(list) ? list.filter((id) => typeof id === "string") : [];

/** The flows the store holds as ended, or none where it holds nothing odux can read. */
export function readEnded(store: Store | undefined): Ended {
  try {
    const kept: unknown = JSON.parse(store?.getItem(endedKey) ?? "null");
    // Nothing kept yet is null, and reading these off null throws, as text that isn't JSON does.
    const { completed, dismissed } = kept as { completed?: unknown; dismissed?: unknown };
    return { completed: idsIn(completed), dismissed: idsIn(dismissed) };
  } catch {
    return { completed: [], dismissed: [] };
  }
}

/**
 * Adds a flow to the ones the store holds as ended, by how it ended. What is
 * there is read again first, since another tab may have added to it. A store
 * that is full or refuses the write keeps what it had.
 *
 * A flow can end twice now that a checklist starts a guide again for a user
 * who has ended it (checklist.ts). Completed counts for good: a guide its
 * user closed, and then did to its end from the checklist, is completed and
 * no longer dismissed, and one they did and later closed half way through a
 * second look is still completed.
 */
export function addEnded(store: Store | undefined, flow: string, how: How): void {
  const ended = readEnded(store);
  if (ended.completed.includes(flow) || ended[how].includes(flow)) return;
  const next: Ended =
    how === "completed"
      ? {
          completed: [...ended.completed, flow],
          dismissed: ended.dismissed.filter((id) => id !== flow),
        }
      : { ...ended, dismissed: [...ended.dismissed, flow] };
  try {
    store?.setItem(endedKey, JSON.stringify(next));
  } catch {
    // Nothing to do: the flow counts as ended for as long as the tab knows it.
  }
}
