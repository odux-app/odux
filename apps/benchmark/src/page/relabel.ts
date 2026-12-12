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
 *
 * A web component words itself in an attribute of its own and draws that
 * inside its shadow root: `<sl-input label="Title">` holds a `<label>` that
 * reads Title. A release that rewords the attribute changes both, and the
 * page here is saved HTML with no component to draw it again, so both are
 * reworded: `labelAttributes` are those attributes, as the page.ts declares
 * them, read on the element, on what is inside it and on a wrapper that
 * words it, as a tooltip around a button does. The text and the naming
 * attributes inside each one's shadow roots are reworded with them.
 */
export function rewordLabel(
  step: string,
  change: TextChange,
  lookalikes?: string,
  labelAttributes: readonly string[] = [],
): void {
  for (const element of withLookalikes(step, lookalikes)) {
    reword(element, change, step, labelAttributes);
  }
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

function reword(
  element: Element,
  { from, to }: TextChange,
  step: string,
  labelAttributes: readonly string[],
): void {
  const before = readLabel(element);

  // Collected first, since a field inside its own <label> is reached twice,
  // and "Save" → "Save changes" applied twice reads "Save changes changes".
  const texts = new Set<Text>();
  const attributes = new Set<Attr>();
  for (const root of labelRoots(element, labelAttributes).flatMap(withShadowTrees)) {
    for (const node of textsIn(root)) {
      if (node.data.includes(from)) texts.add(node);
    }
    const inside = Array.from(root.querySelectorAll("*"));
    // A shadow root (11) has no attributes of its own.
    for (const named of root.nodeType === 1 ? [root as Element, ...inside] : inside) {
      const names = [
        ...namingAttributes,
        ...labelAttributes,
        ...(isButtonInput(named) ? ["value"] : []),
      ];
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

/**
 * The element and every element that labels it. On a page whose components
 * take their wording in attributes of their own, that includes a wrapper
 * around the element alone that has one, as Shoelace's tooltip around a
 * toolbar button: `<sl-tooltip content="Undo">` words the button inside it,
 * and a release that rewords the button rewords its tooltip.
 */
function labelRoots(element: Element, labelAttributes: readonly string[]): Element[] {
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
  const wrappers: Element[] = [];
  for (
    let wrapper = element.parentElement;
    wrapper?.children.length === 1;
    wrapper = wrapper.parentElement
  ) {
    if (labelAttributes.some((name) => wrapper.hasAttribute(name))) wrappers.push(wrapper);
  }
  return [element, ...labels, ...labelledBy, ...wrappers];
}

/**
 * The element, then every open shadow root under it, its own and those of
 * the components inside it or inside their shadow roots: where a web
 * component draws its label.
 */
function withShadowTrees(element: Element): (Element | ShadowRoot)[] {
  const trees: (Element | ShadowRoot)[] = [element];
  const walk = (tree: Element | ShadowRoot) => {
    const hosts = tree.nodeType === 1 ? [tree as Element] : [];
    for (const host of [...hosts, ...Array.from(tree.querySelectorAll("*"))]) {
      if (!host.shadowRoot) continue;
      trees.push(host.shadowRoot);
      walk(host.shadowRoot);
    }
  };
  walk(element);
  return trees;
}

/**
 * The text nodes under the root that a user reads: none of a `<style>`'s or
 * a `<script>`'s, which a component's shadow root starts with.
 */
function textsIn(root: Element | ShadowRoot): Text[] {
  // A step inside an iframe is no instance of this window's classes, so
  // nodes here are told by their type and elements by their tag.
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const inside = node.parentElement?.localName;
    if (isText(node) && inside !== "style" && inside !== "script") texts.push(node);
  }
  return texts;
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

/**
 * What a user reads of the element: its accessible name and its text. Of a
 * web component, which has no role to take a name by, also what it draws:
 * the text and the naming attributes inside its shadow roots, and the names
 * of what is put into it. `<sl-input label="Title">` has no name and no
 * text of its own, its label is a `<label>` in its shadow root, and
 * `<sl-button>` around an icon named Undo draws a button that the icon
 * names.
 */
export function readLabel(element: Element): string {
  const name = window.dapEngine.computeAccessibleName(element) ?? "";
  if (!element.shadowRoot) return `${name}\n${element.textContent}`;
  const names = (tree: Element | ShadowRoot) =>
    Array.from(tree.querySelectorAll("*")).flatMap((named) =>
      namingAttributes.flatMap((attribute) => named.getAttribute(attribute) ?? []),
    );
  const [, ...shadowTrees] = withShadowTrees(element);
  const drawn = shadowTrees.flatMap((tree) => [
    ...textsIn(tree).map((text) => text.data),
    ...names(tree),
  ]);
  return [name, element.textContent, ...names(element), ...drawn].join("\n");
}
