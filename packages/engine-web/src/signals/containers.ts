import type { Container } from "@odux/flow-schema";
import { computeAccessibleName } from "./accessible-name.ts";
import { frameOf, renderedParent } from "../dom/dom.ts";
import { computeRole } from "./role.ts";

/** Landmarks and dialogs: the containers a screen reader lets the user jump between. */
const containerRoles = new Set([
  "alertdialog",
  "banner",
  "complementary",
  "contentinfo",
  "dialog",
  "form",
  "main",
  "navigation",
  "region",
  "search",
]);

/**
 * The containers at an element and above it, nearest first, by element.
 * Candidates share their ancestors: every row of a table sits in the same
 * main, so a walk of the page keeps one of these and reads each ancestor once.
 */
export type ContainerCache = Map<Element, readonly Container[]>;

/**
 * The landmarks and dialogs the element sits in, nearest first, each with its
 * accessible name when it has one. The chain climbs out of shadow roots, and
 * out of same-origin iframes into the page around them: a rich-text editor's
 * iframe inside a form is part of that form.
 */
export function readContainerChain(
  element: Element,
  known: ContainerCache = new Map(),
): Container[] | undefined {
  const parent = containerParent(element);
  const chain = parent ? containersFrom(parent, known) : [];
  return chain.length > 0 ? [...chain] : undefined;
}

/** The containers at `node` and above it, nearest first. */
function containersFrom(node: Element, known: ContainerCache): readonly Container[] {
  const cached = known.get(node);
  if (cached) return cached;
  const parent = containerParent(node);
  const above = parent ? containersFrom(parent, known) : [];
  const role = computeRole(node);
  let chain = above;
  if (role !== undefined && containerRoles.has(role)) {
    const name = computeAccessibleName(node);
    chain = [name === undefined ? { role } : { role, name }, ...above];
  }
  known.set(node, chain);
  return chain;
}

function containerParent(element: Element): Element | null {
  return renderedParent(element) ?? frameOf(element.ownerDocument);
}
