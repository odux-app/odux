import { classifyToken } from "@odux/engine-core";

/**
 * The element's class names as the scorer compares them, in order and
 * without repeats. Generated classes are left out, and so are classes that
 * say what state the element is in, which change while the element stays the
 * same. A CSS Modules class keeps only its name from the stylesheet.
 */
export function readClassTokens(
  element: Element,
  known: ClassTokenCache = new Map(),
): string[] | undefined {
  const value = element.getAttribute("class");
  if (!value) return undefined;
  if (known.has(value)) return known.get(value);
  const tokens = new Set<string>();
  // Split as classList splits, on ASCII whitespace.
  for (const token of value.split(/[\t\n\f\r ]+/)) {
    if (token === "") continue;
    const origin = classifyToken(token);
    const kept =
      origin.kind === "stable"
        ? token
        : origin.kind === "partly_generated"
          ? origin.stablePart
          : undefined;
    if (kept !== undefined && !isUiState(kept)) tokens.add(kept);
  }
  const result = tokens.size > 0 ? Array.from(tokens) : undefined;
  known.set(value, result);
  return result;
}

/**
 * Class tokens by class attribute. Most of a page's elements share a handful
 * of class strings (every table cell is "cell"), so a walk of the page keeps
 * one of these and classifies each string once.
 */
export type ClassTokenCache = Map<string, string[] | undefined>;

/**
 * Words that name a state an element passes through, from the libraries that
 * write them as classes: plain words (active, is-open), BEM modifiers
 * (tab--active), MUI (Mui-selected, Mui-focusVisible), Bootstrap (show,
 * collapsed), Angular forms (ng-touched, ng-invalid), react-transition-group
 * (fade-enter-active) and Vue Router (router-link-active).
 */
const stateWords = new Set(
  (
    "active appear busy checked closed collapsed collapsing completed current dirty disabled " +
    "done dragging empty enter entered entering error exit exited exiting expanded focus " +
    "focused hidden highlighted hover hovered invalid loading open opened pressed pristine " +
    "selected show showing shown touched unchecked untouched valid visible"
  ).split(" "),
);

/**
 * Whether a class says what state the element is in: its last word is a
 * state word. A tab captured while it was active would otherwise match every
 * other time as drifted, whenever another tab is active, and real drift
 * would be lost among those reports.
 *
 * A class that does no more than style, such as visually-hidden, can end in
 * a state word too. Dropping it costs a low-weight signal on both sides of
 * the comparison, never a mismatch.
 */
function isUiState(token: string): boolean {
  const words = token
    // Split camelCase (focusVisible) without a lookbehind, which Safari
    // before 16.4 can't parse.
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[\s_:-]+/);
  return stateWords.has(words.at(-1)?.toLowerCase() ?? "");
}
