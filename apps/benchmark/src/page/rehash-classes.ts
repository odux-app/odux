import { parseHashedClass, type HashedClass } from "../mutations/hashed-classes.ts";
import { seededRandom } from "../mutations/random.ts";
import { everyElement, fromAnotherOrigin, roots } from "./dom.ts";

/**
 * Gives every CSS-module and emotion class on the page a new hash, as the
 * next build does when the styles or the build setup change:
 * `Button_primary__VIPCG` becomes `Button_primary__X7K2Q`, and `css-1x2y3z`
 * becomes `css-9a8b7c`.
 *
 * It renames as a rebuild does. A class gets the same new name on every
 * element and in every stylesheet rule, and classes that shared a hash, as
 * every class from one file does under Vite and Turbopack, still share one.
 * The rules are renamed with their classes, so the page looks as it did: a
 * class renamed without its styles would change what's visible, and with it
 * signals that have nothing to do with class names.
 *
 * Rules are renamed in the CSSOM, which the page renders from, so linked,
 * inline and constructed stylesheets are all covered. A `<style>` element's
 * text keeps the old names; nothing reads it, the engine included.
 *
 * Returns false, having changed nothing, when no element on the page has
 * such a class.
 */
export function rehashClasses(seed: number): boolean {
  const found = new Map<string, HashedClass>();
  for (const name of classesOnPage()) {
    if (found.has(name)) continue;
    const parsed = parseHashedClass(name);
    if (parsed) found.set(name, parsed);
  }
  if (found.size === 0) return false;
  // A stylesheet can hold a name shaped like a hashed class that no build
  // hashed: Element Plus's `el-image-viewer__actions__inner` reads as
  // css-loader's `[file]_[local]__[hash]`. Where no element has such a
  // class, a rebuild changes nothing a selector or the engine reads, and a
  // run would only repeat the unchanged page's rows under this name.
  const onAnElement = Array.from(everyElement()).some((element) =>
    Array.from(element.classList).some((name) => found.has(name)),
  );
  if (!onAnElement) return false;

  const renames = newNames(found, seededRandom(seed));
  for (const element of everyElement()) {
    for (const name of Array.from(element.classList)) {
      const renamed = renames.get(name);
      if (renamed !== undefined) element.classList.replace(name, renamed);
    }
  }
  for (const rule of styleRules()) {
    const renamed = renameClasses(rule.selectorText, renames);
    if (renamed !== rule.selectorText) rule.selectorText = renamed;
  }

  // A selector the browser refused to take, or a rule out of reach, would
  // leave a style on its old class, and the page would no longer look the same.
  const left = classesOnPage().find((name) => renames.has(name));
  if (left !== undefined) throw new Error(`"${left}" is still on the page after the rehash.`);
  return true;
}

/**
 * A new name for each class. Each hash is replaced once, by one that no
 * class of its format has, so no two classes end up with the same name.
 */
function newNames(
  found: ReadonlyMap<string, HashedClass>,
  random: () => number,
): Map<string, string> {
  const key = (format: string, hash: string) => `${format} ${hash}`;
  const taken = new Set(Array.from(found.values(), ({ format, hash }) => key(format, hash)));
  const hashes = new Map<string, string>();
  const renames = new Map<string, string>();
  for (const [name, parsed] of found) {
    const old = key(parsed.format, parsed.hash);
    let hash = hashes.get(old);
    if (hash === undefined) {
      do {
        hash = parsed.newHash(random);
      } while (taken.has(key(parsed.format, hash)));
      taken.add(key(parsed.format, hash));
      hashes.set(old, hash);
    }
    renames.set(name, parsed.withHash(hash));
  }
  return renames;
}

/** Every class on an element or in a selector, in page order, then stylesheet order. */
function classesOnPage(): string[] {
  const names: string[] = [];
  for (const element of everyElement()) names.push(...Array.from(element.classList));
  for (const rule of styleRules()) names.push(...classesIn(rule.selectorText));
  return names;
}

/**
 * Every style rule in every stylesheet of every root, at any depth: inside
 * @media, @supports, @layer and @container, nested rules, and imported
 * sheets. Checked by shape rather than with instanceof, which fails for a
 * rule from an iframe's window.
 *
 * A sheet loaded from another origin is left out: a rebuild of the app
 * renames none of a product's classes.
 */
function* styleRules(): Generator<CSSStyleRule> {
  for (const root of roots()) {
    for (const sheet of [...Array.from(root.styleSheets), ...root.adoptedStyleSheets]) {
      if (!fromAnotherOrigin(sheet)) yield* rulesIn(sheet.cssRules);
    }
  }
}

function* rulesIn(rules: CSSRuleList): Generator<CSSStyleRule> {
  for (const rule of Array.from(rules)) {
    if (isStyleRule(rule)) yield rule;
    if (isImportRule(rule) && rule.styleSheet) yield* rulesIn(rule.styleSheet.cssRules);
    if (isGroupingRule(rule)) yield* rulesIn(rule.cssRules);
  }
}

const isStyleRule = (rule: CSSRule): rule is CSSStyleRule => "selectorText" in rule;
const isImportRule = (rule: CSSRule): rule is CSSImportRule => "styleSheet" in rule;
const isGroupingRule = (rule: CSSRule): rule is CSSGroupingRule => "cssRules" in rule;

/**
 * A class selector: a dot and an identifier, which may hold escapes, as the
 * `+` in a Create React App hash needs: `.Checkout_submit__VICu\+`. A dot in
 * an attribute value matches too, but only a class being renamed is changed.
 */
const classSelector = /\.((?:[\w-]|\P{ASCII}|\\[0-9a-fA-F]{1,6}\s?|\\[^\n0-9a-fA-F])+)/gu;

function classesIn(selector: string): string[] {
  return Array.from(selector.matchAll(classSelector), ([, ident = ""]) => unescape(ident));
}

function renameClasses(selector: string, renames: ReadonlyMap<string, string>): string {
  return selector.replace(classSelector, (match, ident: string) => {
    const renamed = renames.get(unescape(ident));
    return renamed === undefined ? match : `.${CSS.escape(renamed)}`;
  });
}

function unescape(ident: string): string {
  return ident.replace(/\\(?:([0-9a-fA-F]{1,6})\s?|(.))/gu, (_, hex?: string, char?: string) =>
    hex === undefined ? (char ?? "") : String.fromCodePoint(parseInt(hex, 16)),
  );
}
