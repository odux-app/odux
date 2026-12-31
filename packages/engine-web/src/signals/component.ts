import { renders } from "../dom/dom.ts";
import { computeRole } from "./role.ts";

/**
 * The roles of the controls a person operates. A web component that draws
 * one of them inside its shadow root stands for it on the page.
 */
const controlRoles = new Set(
  (
    "button checkbox combobox link listbox menuitem menuitemcheckbox menuitemradio option " +
    "radio searchbox slider spinbutton switch tab textbox treeitem"
  ).split(" "),
);

/**
 * Each host's control, by the host: undefined where it draws none. One walk
 * of the page works each out once, since its signals and the walk both ask.
 */
export type ControlCache = Map<Element, Element | undefined>;

/**
 * The control a web component draws in its open shadow root to stand for
 * it, or undefined where it draws none.
 *
 * Shoelace writes `<sl-icon-button name="gear" label="Settings">` on the
 * page, and draws `<button part="base" aria-label="Settings">` with the
 * gear inside its shadow root. The component's own element is the one the
 * app's developer wrote, the one a click on the page lands on and so the
 * one a step is captured on, and it has no role, no name and no icon. On
 * Shoelace's article editor, the same Settings button on each of three
 * cards read as 41 other elements did, and the `<div>` round each card's
 * Preview read as the button did, so neither was told from the next card's
 * (ODUX-229). Read as the button it draws, each is a button with a name,
 * and its card tells it from the others.
 *
 * It is the control only where the component has no role of its own, as
 * Shoelace's tree item has, and draws exactly one: a pager that draws
 * Previous and Next stands for neither. And only where the component
 * exposes it as a part (`part="base"`), which marks an element the
 * component draws itself. A team that makes a part of its page a web
 * component moves its own markup into the shadow root, as the benchmark's
 * shadow-dom mutation does: an `<app-part>` round a Save button is no
 * button, and the Save inside it is still the step.
 */
export function drawnControl(host: Element, known: ControlCache = new Map()): Element | undefined {
  const root = host.shadowRoot;
  if (!root) return undefined;
  if (known.has(host)) return known.get(host);
  const control = computeRole(host) === undefined ? onlyControl(root) : undefined;
  known.set(host, control);
  return control;
}

/** The one element in the shadow root that renders with a control's role and is a part, if there is one. */
function onlyControl(root: ShadowRoot): Element | undefined {
  let only: Element | undefined;
  for (const element of Array.from(root.querySelectorAll("*"))) {
    const role = computeRole(element);
    if (role === undefined || !controlRoles.has(role) || !renders(element)) continue;
    if (only) return undefined;
    only = element;
  }
  return only?.hasAttribute("part") ? only : undefined;
}
