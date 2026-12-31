// The author's own CSS (flow-schema's `Theme.css`): rules of their own for
// what a theme's values don't cover, such as a shadow, a width or the space
// around a title. odux draws in a shadow root, where the app's stylesheets
// can't reach, so the CSS comes with the flow and the root adopts it.
//
// A theme's values are never read as CSS (theme.ts). This is CSS, so it is
// held to three rules before the root adopts it:
//
// - **It loads nothing.** A declaration that names a file to load is left
//   out, as one with `url()` or `image-set()` is, and so is every at-rule but
//   `@media` and `@supports`: `@font-face` and `@import` load files, and
//   `@keyframes`, `@layer` and `@property` name things for the whole root.
//   So a guide's CSS can't make a user's browser ask a host that the
//   customer's Content Security Policy never allowed, or tell that host who
//   is looking at the guide.
// - **It styles only what its own flow draws.** Everything odux draws is in
//   one root, a guide beside another flow's banner. Each rule is kept to the
//   elements drawn for a flow that carries this CSS, so a second flow with
//   other CSS, or with none, looks as its own author left it. A shadow
//   root's stylesheet reaches nothing on the page, and the host, which is an
//   element of the page, is no flow's to style.
// - **It comes after odux's own styles** (sheet.ts), so the author's rule
//   wins over odux's rule for the same element where the two are as specific
//   as each other.
//
// What the browser can't read of it is left out, as in any stylesheet: a
// rule with a mistake in it isn't applied, and the rest is.
import { adoptLast } from "./sheet.ts";

/** The longest CSS a flow carries, in characters (flow-schema's `Theme.css`). */
const longest = 20_000;

/**
 * Whether a declaration's value names a file to load, as the browser writes
 * the value back.
 *
 * Chrome, Safari and Firefox write every value that names one with `url()`
 * in it: `image-set("a.png" 1x)` comes back as `image-set(url("a.png") 1x)`.
 * `src()` and `image()` name a file too. No browser reads them yet, so each
 * drops them with the declaration, and they are named here for the day one
 * does.
 */
export function namesAFile(value: string): boolean {
  return /(?:url|src|image)\(/i.test(value);
}

/** The mark of each CSS a root has adopted, by its text. */
const marks = new WeakMap<ShadowRoot, Map<string, string>>();

/** What keeps a selector to the elements a mark is on, and to what is inside them. */
const within = (mark: string) => `:where([data-css="${mark}"], [data-css="${mark}"] *)`;

/**
 * A rule's selectors, each kept to what is marked: the element it styles has
 * to be one the mark is on, or inside one.
 *
 * `:where()` goes at the end of each selector, which is on the element the
 * rule styles, and before a pseudo-element, which nothing can follow. It
 * adds nothing to how specific the selector is. The list is split at the
 * commas that are outside brackets and strings.
 *
 * The selectors are read as the browser writes them back, where a
 * pseudo-element always has two colons: `.next:before` comes back as
 * `.next::before`.
 */
export function keptTo(selectors: string, mark: string): string {
  const kept: string[] = [];
  let depth = 0;
  let quote = "";
  let start = 0;
  let pseudo = -1;
  const close = (end: number) => {
    const at = pseudo === -1 ? end : pseudo;
    kept.push(selectors.slice(start, at) + within(mark) + selectors.slice(at, end));
    start = end + 1;
    pseudo = -1;
  };
  for (let index = 0; index < selectors.length; index++) {
    const char = selectors.charAt(index);
    if (char === "\\") index++;
    else if (quote) quote = char === quote ? "" : quote;
    else if (char === '"' || char === "'") quote = char;
    else if (char === "(" || char === "[") depth++;
    else if (char === ")" || char === "]") depth--;
    else if (depth > 0) continue;
    else if (char === ",") close(index);
    else if (pseudo === -1 && char === ":" && selectors.charAt(index + 1) === ":") pseudo = index;
  }
  close(selectors.length);
  return kept.join(",");
}

/** Rules that hold rules: a stylesheet, or a rule such as `@media`. */
interface Rules {
  readonly cssRules: CSSRuleList;
  deleteRule(index: number): void;
}

/** Takes out of a rule every declaration that names a file to load. */
function unload(style: CSSStyleDeclaration): void {
  for (let index = style.length - 1; index >= 0; index--) {
    const name = style.item(index);
    if (namesAFile(style.getPropertyValue(name))) style.removeProperty(name);
  }
}

/**
 * Holds these rules to the three rules above: each style rule is kept to
 * what is marked and loads nothing, `@media` and `@supports` are gone
 * through, and every other rule is taken out.
 *
 * A selector the browser won't take with the mark on it leaves the rule as
 * it was, which would style every flow's elements. So a rule whose selector
 * didn't change is taken out too.
 */
function hold(view: Window & typeof globalThis, rules: Rules, mark: string): void {
  for (let index = rules.cssRules.length - 1; index >= 0; index--) {
    const rule = rules.cssRules.item(index);
    if (rule instanceof view.CSSStyleRule) {
      const written = rule.selectorText;
      rule.selectorText = keptTo(written, mark);
      if (rule.selectorText === written) {
        rules.deleteRule(index);
        continue;
      }
      unload(rule.style);
      // Rules nested in this one, where the browser reads nesting.
      const nested = (rule as { cssRules?: CSSRuleList }).cssRules;
      if (nested && nested.length > 0) hold(view, rule, mark);
    } else if (rule instanceof view.CSSMediaRule || rule instanceof view.CSSSupportsRule) {
      hold(view, rule, mark);
    } else {
      rules.deleteRule(index);
    }
  }
}

/**
 * Draws this element, and everything in it, with its flow's own CSS, where
 * the flow carries any that is usable: a string of at most 20,000
 * characters. Anything else is no CSS, and never a reason to refuse the
 * flow.
 *
 * The root adopts each CSS once, however many flows carry it and however
 * many elements they draw, and the element is marked as one that CSS is
 * for. Under a strict Content Security Policy the CSS goes in as a
 * stylesheet made in script (sheet.ts), which the policy doesn't refuse.
 */
export function wear(root: ShadowRoot, element: HTMLElement, css: unknown): void {
  if (typeof css !== "string" || css.trim() === "" || css.length > longest) return;
  const view = root.ownerDocument.defaultView;
  if (!view) return;
  const adopted = marks.get(root) ?? new Map<string, string>();
  marks.set(root, adopted);
  let mark = adopted.get(css);
  if (mark === undefined) {
    mark = String(adopted.size + 1);
    adopted.set(css, mark);
    const sheet = new view.CSSStyleSheet();
    try {
      sheet.replaceSync(css);
      hold(view, sheet, mark);
      adoptLast(root, sheet);
    } catch {
      // CSS the browser refuses whole is no CSS.
    }
  }
  element.dataset.css = mark;
}
