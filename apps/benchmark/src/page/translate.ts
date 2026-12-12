import type { Translation } from "../fixtures.ts";
import { roots, stepElement } from "./dom.ts";
import { isButtonInput, namingAttributes, readLabel } from "./relabel.ts";

/** What translating the page changed. */
export interface Translated {
  /**
   * The steps whose accessible name and text read as they did, of those
   * asked about, leaving out those that hold a text the language writes
   * the same, such as Status in German.
   */
  readonly unchanged: readonly string[];
}

/**
 * Shows the page in another language, as a user who switches the app's
 * language sees it: each text the translation names is replaced by its
 * translation wherever the page shows it in full, in its text, hidden text
 * included, and in the attributes that name an element. What a user typed
 * or the app stores as data, such as a customer's name or an email's
 * subject, isn't in the translation, so it reads as it did. Classes,
 * places and markers stay as they are.
 *
 * With `lang`, the page's `<html lang>` says the new language, and so does
 * that of each same-origin iframe that declares its own, as an app that
 * switches its language properly does. Without it, the page keeps saying
 * the old one, as an app does that translates its strings and leaves the
 * attribute its template wrote.
 *
 * A text is matched in full, with its spaces gathered and trimmed, so
 * "Save" in "Save changes" is never translated alone. Each text the
 * translation names must be on the page, or the translation was written
 * for another version of it, and would make the mutation look harmless.
 * A text translated as itself is one the language writes the same: it
 * changes nothing, and says the translator kept it on purpose.
 *
 * `steps` are the steps whose label the translation must change, which the
 * caller checks against what comes back.
 *
 * `labelAttributes` are the attributes the page's web components take
 * their wording in, as its page.ts declares them. An app passes each the
 * translated text, and the component draws it in its shadow root, so both
 * the attribute and what was drawn from it are translated here.
 */
export function translatePage(
  { lang, text }: Translation,
  updateLang: boolean,
  steps: readonly string[],
  labelAttributes: readonly string[] = [],
): Translated {
  const before = new Map(steps.map((step) => [step, readLabel(stepElement(step))]));
  const translations = new Map(Object.entries(text));
  const used = new Set<string>();
  // The nodes that hold a text kept as it is, so a step's label that reads
  // as it did is told from one the translation missed.
  const kept = new Set<Node>();
  const translated = (value: string, node: Node): string | undefined => {
    const key = value.replace(/\s+/g, " ").trim();
    const to = translations.get(key);
    if (to !== undefined) used.add(key);
    if (to === key) kept.add(node);
    return to;
  };

  for (const root of roots()) {
    // Collected first, so no node is changed while the walker is on it.
    const texts: Text[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeType === 3) texts.push(node as Text);
    }
    for (const node of texts) {
      const to = translated(node.data, node);
      if (to === undefined) continue;
      const [lead = ""] = /^\s*/.exec(node.data) ?? [];
      const [trail = ""] = /\s*$/.exec(node.data) ?? [];
      node.data = `${lead}${to}${trail}`;
    }
    for (const element of Array.from(root.querySelectorAll("*"))) {
      const names = [
        ...namingAttributes,
        ...labelAttributes,
        ...(isButtonInput(element) ? ["value"] : []),
      ];
      for (const name of names) {
        const value = element.getAttribute(name);
        const to = value === null ? undefined : translated(value, element);
        if (to !== undefined) element.setAttribute(name, to);
      }
    }
    if (updateLang && root.nodeType === 9) {
      const html = (root as Document).documentElement;
      if (root === document || html.hasAttribute("lang")) html.setAttribute("lang", lang);
    }
  }

  const missing = [...translations.keys()].filter((key) => !used.has(key));
  if (missing.length > 0) {
    throw new Error(
      `The translation names texts the page doesn't show: "${missing.join('", "')}". ` +
        "Write it for the page as it is.",
    );
  }
  return {
    unchanged: steps.filter((step) => {
      const element = stepElement(step);
      if (readLabel(element) !== before.get(step)) return false;
      return ![...kept].some((node) => element.contains(node));
    }),
  };
}
