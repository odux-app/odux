// What a customer's app says to the snippet: who its signed-in user is.
import { isValue, type User } from "./targeting.ts";

/** The global the app's code and the snippet share. */
export const callsName = "odux";

/** What the snippet does with each thing the app says. */
export interface Calls {
  /** The app said who its user is: their attributes, or none for nobody. */
  identify(user: User): void;
}

/**
 * Takes what the customer's app says to the snippet, whichever of the two
 * loaded first. The app's own code says who its user is with one line,
 * wherever it knows it:
 *
 *     (window.odux ||= []).push(["identify", { name: "Dana Kim", plan: "pro" }]);
 *
 * - **Before the snippet has loaded,** `window.odux` is a plain list, and
 *   the line adds to it. The snippet loads with `async`, so it often comes
 *   second. When it starts it takes what the list holds, in order.
 * - **After,** `push` on that same list hands the call straight to the
 *   snippet. So the app's line is the same either way, and an app that
 *   signs its user in without loading a page says so again when it does.
 *
 * A function the app calls would only be there once the snippet has loaded,
 * so the app would need a stub of it in the page, and an inline script for
 * one is what a strict Content Security Policy refuses. A list needs none.
 *
 * What the app passes is taken whole each time, never added to what it
 * passed before: an attribute it leaves out is one the user no longer has,
 * and `{}` or nothing at all says nobody is signed in. Of an attribute only
 * text, a number or true and false is kept. A call the snippet doesn't
 * know, as a newer app's would be, is ignored, and nothing here throws into
 * the app's code.
 *
 * Returns a function that stops taking calls and leaves the list a plain
 * one.
 */
export function takeCalls(view: Window, calls: Calls): () => void {
  const globals = view as unknown as Record<string, unknown>;
  const said: unknown = globals[callsName];
  // Anything else under the name isn't the app's list: an element with that
  // id, which a window names too, has the list put in its place.
  const list: unknown[] = Array.isArray(said) ? (said as unknown[]) : [];
  try {
    globals[callsName] = list;
  } catch {
    // A page that made the name its own and read-only: nothing is heard
    // from it, and the snippet plays on for a user nobody named.
  }

  const take = (call: unknown): void => {
    if (!Array.isArray(call)) return;
    const [name, value] = call as unknown[];
    if (name === "identify") calls.identify(userOf(value));
  };
  for (const call of list.splice(0)) take(call);
  Object.defineProperty(list, "push", {
    configurable: true,
    value: (...more: unknown[]): number => {
      for (const call of more) take(call);
      return 0;
    },
  });
  return () => {
    // The list's own `push` goes, and the one every list has shows again.
    Reflect.deleteProperty(list, "push");
  };
}

/** The attributes in what the app passed: each one whose value an attribute can have. */
function userOf(passed: unknown): User {
  if (typeof passed !== "object" || passed === null) return {};
  return Object.fromEntries(
    Object.entries(passed).filter((entry): entry is [string, string | number | boolean] =>
      isValue(entry[1]),
    ),
  );
}
