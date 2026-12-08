import type { TextChange } from "../fixtures.ts";
import { marker } from "../results.ts";
import { stepElement } from "./dom.ts";

/**
 * The attributes a browser names an element by: `aria-label`, an image's
 * `alt`, a field's `placeholder` and a `title`. A submit button's `value` is
 * its label too, but a text field's `value` is what the user typed, so it is
 * left alone (see isButtonInput).
 */
export const namingAttributes = ["aria-label", "alt", "placeholder", "title"] as const;

/**
 * Rewords the step's label as a release does, replacing `from` with `to`
 * wherever the label comes from: the element's text, hidden text included,
 * the attributes that name it or the images inside it, and the `<label>` or
 * `aria-labelledby` elements that name a field. Its classes, place and
 * marker stay as they are.
 *
 * A release rewords a template, not one element, so the lookalikes the
 * selector finds are reworded with it: the same checkbox on every row.
 *
 * `from` must be in each label, and the change must show in each element's
 * accessible name or its text. Otherwise the page.ts declares a rewrite no
 * user would read, which would make the mutation look harmless.
 */
export function rewordLabel(step: string, change: TextChange, lookalikes?: string): void {
  for (const element of withLookalikes(step, lookalikes)) reword(element, change, step);
}

/**
 * Swaps classes on the step's element and its lookalikes, as a redesign
 * does: Bootstrap's `btn-outline-secondary` becomes `btn-secondary`. Each
 * class must be on each element.
 */
export function swapClasses(
  step: string,
  changes: readonly TextChange[],
  lookalikes?: string,
): void {
  for (const element of withLookalikes(step, lookalikes)) {
    for (const { from, to } of changes) {
      if (!element.classList.replace(from, to)) {
        throw new Error(`${describe(element, step)} has no class "${from}" to swap.`);
      }
    }
  }
}

function reword(element: Element, { from, to }: TextChange, step: string): void {
  const before = readLabel(element);

  // Collected first, since a field inside its own <label> is reached twice,
  // and "Save" → "Save changes" applied twice reads "Save changes changes".
  const texts = new Set<Text>();
  const attributes = new Set<Attr>();
  for (const root of labelRoots(element)) {
    // A step inside an iframe is no instance of this window's classes, so
    // nodes here are told by their type and elements by their tag.
    const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (isText(node) && node.data.includes(from)) texts.add(node);
    }
    for (const named of [root, ...Array.from(root.querySelectorAll("*"))]) {
      const names = isButtonInput(named) ? [...namingAttributes, "value"] : namingAttributes;
      for (const name of names) {
        const attribute = named.getAttributeNode(name);
        if (attribute?.value.includes(from)) attributes.add(attribute);
      }
    }
  }
  if (texts.size === 0 && attributes.size === 0) {
    throw new Error(
      `"${from}" isn't in the label of ${describe(element, step)}, so there's nothing to reword.`,
    );
  }
  for (const text of texts) text.data = text.data.split(from).join(to);
  for (const attribute of attributes) attribute.value = attribute.value.split(from).join(to);

  if (readLabel(element) === before) {
    throw new Error(
      `Rewording "${from}" as "${to}" changed neither the name nor the text of ` +
        `${describe(element, step)}, so no user would see the rewrite.`,
    );
  }
}

/**
 * The step's element, then the other elements the selector finds, which
 * must be at least one.
 */
function withLookalikes(step: string, lookalikes: string | undefined): Element[] {
  const element = stepElement(step);
  if (lookalikes === undefined) return [element];
  const found = element.ownerDocument.querySelectorAll(lookalikes);
  const others = Array.from(found).filter((e) => e !== element);
  if (others.length === 0) {
    throw new Error(`"${lookalikes}" finds no lookalike of step "${step}".`);
  }
  return [element, ...others];
}

function describe(element: Element, step: string): string {
  return element.getAttribute(marker) === step ? `step "${step}"` : `a lookalike of step "${step}"`;
}

/** The element and every element that labels it. */
function labelRoots(element: Element): Element[] {
  const labels = labelable.includes(element.localName)
    ? Array.from((element as HTMLInputElement).labels ?? [])
    : [];
  const root = element.getRootNode();
  const ids = (element.getAttribute("aria-labelledby") ?? "").split(/\s+/).filter(Boolean);
  const labelledBy = ids.flatMap((id) => {
    // A document (9) or a shadow root (11): a detached element's root is neither.
    if (root.nodeType !== 9 && root.nodeType !== 11) return [];
    const target = (root as Document | ShadowRoot).getElementById(id);
    return target ? [target] : [];
  });
  return [element, ...labels, ...labelledBy];
}

/** The form controls a `<label>` can name. */
const labelable = ["input", "select", "textarea", "button"];

/** An `<input>` drawn as a button, whose `value` is its label. */
export function isButtonInput(element: Element): boolean {
  return (
    element.localName === "input" &&
    ["submit", "button", "reset"].includes((element as HTMLInputElement).type)
  );
}

function isText(node: Node): node is Text {
  return node.nodeType === 3;
}

/** What a user reads of the element: its accessible name and its text. */
export function readLabel(element: Element): string {
  const name = window.dapEngine.computeAccessibleName(element) ?? "";
  return `${name}\n${element.textContent}`;
}
