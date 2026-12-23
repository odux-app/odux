import type { Candidate, CandidateProvider, ServedTemplate } from "@odux/engine-core";
import { drawnControl } from "./component.ts";
import { is, isElement, renders, topDocument } from "./dom.ts";
import { isOwnHost } from "./own-host.ts";
import {
  findFrame,
  findInKeyedRow,
  findRecorded,
  findThroughWrapper,
  throughWrapperMatches,
} from "./recorded-selectors.ts";
import { nearestStatedRoute, statedIn } from "./route-attribute.ts";
import { routeFor, routeOf, templateFor, templateOf } from "./route.ts";
import { linkTarget, listAt, readRowAt, rowKeysAt } from "./row.ts";
import { iconOf, readSignals, sharedReads, type Around, type SharedReads } from "./signals.ts";

/**
 * The elements of a page, as engine-core sees them.
 *
 * Every element that renders is a candidate, including those in open shadow
 * roots and same-origin iframes. None is left out for not looking like what
 * the fingerprint describes, because the margin check needs the runner-up.
 * Elements that don't render are left out, because nobody can be pointed at
 * them. A responsive layout that renders its navigation twice, hiding one
 * copy with CSS, would otherwise make every link in it tie with its twin.
 *
 * A web component that stands for the one control it draws in its shadow
 * root reads as that control (drawnControl in component.ts), and the
 * control is no candidate of its own, or the two would read alike and
 * neither could be told from the other: Shoelace's `<sl-button>` and the
 * `<button>` it draws are one button on screen. A component that doesn't
 * render, drawn with `display: contents`, leaves its control a candidate.
 *
 * odux's own host is no candidate, nor is anything a guide draws in its
 * shadow root: they are no part of the customer's page (own-host.ts).
 *
 * Two places can't be read, so nothing inside them is ever a candidate:
 * - A closed shadow root. The page's own scripts can't read it either.
 *   Light-DOM children slotted into it can still be candidates.
 * - A cross-origin iframe. The browser keeps its document from us. A guide
 *   for an element inside one needs the snippet installed in that frame's app.
 *
 * A recorded selector is looked up as the recorder that saved it looks it
 * up: its first match in the document it was recorded in, outside shadow
 * roots, so the engine follows it to what a competitor's guide would show.
 * The CSS selector and the positional
 * path go through `querySelector`, and the XPath through
 * `document.evaluate` (findRecorded in recorded-selectors.ts). One that
 * doesn't render is no candidate, and one this browser can't parse finds
 * nothing, since a fingerprint is data and resolving never throws. Where
 * the engine asks for it, the CSS selector is read through a wrapper a
 * release added instead (throughWrapper in recorded-selectors.ts).
 *
 * That document is the page's own, unless the step was captured inside a
 * same-origin iframe. Capture then recorded how to find the iframe
 * (`frames`), and the selector is looked up inside it, as a DAP that
 * supports iframes does:
 * - A help desk's support widget is a `srcdoc` iframe, and its Send is
 *   `button.btn-primary`. So is Save on the page around it. Looked up in
 *   the page's document, as it was until ODUX-110, the selector found Save.
 *   A `srcdoc` frame has its page's route, so the route check didn't stop
 *   it: a reworded Send pointed at Save, flagged, or showed nothing where
 *   capture had remembered Save as a lookalike.
 * - A help article embedded from its own URL is on another route than the
 *   page, so whatever the selector found in the page was never followed,
 *   and the step showed nothing where a competitor showed its guide.
 * - Three identical icon buttons in a widget's header are told apart by
 *   the step's number among them, with no flag only where a recorded
 *   selector finds the same one (resolve in engine-core). Looked up in the
 *   page it found none, so the step was flagged on a page nobody changed.
 *
 * Where an iframe isn't found, isn't an iframe any more, doesn't render or
 * can't be read, nothing is followed: the page around it is never searched
 * instead. The element found gets the route of its frame, worked out on the
 * way down as the walk below does, so a frame that navigated elsewhere is
 * off the step's route.
 *
 * The frames lead from the top of the page, the topmost document its
 * scripts can reach, which is where capture counts them from
 * (recorded-selectors.ts). That is `document` wherever the snippet is
 * installed in the page itself. Where a customer's app is embedded in a
 * portal on its own origin, the snippet runs inside an iframe, and the
 * first frame recorded is the app's own. So the way down starts at the top
 * and must pass through `document`: a selector is never followed into a
 * frame beside it, whose elements are no candidates here. A step with no
 * frames was captured where the app was its own top, and is looked up in
 * `document`.
 *
 * A candidate's row is read only when the engine asks, at the depth the
 * step's own row was recorded at (readRowAt in row.ts). It asks for the
 * element a recorded selector found, and for each twin of a step that has
 * some, which can be every row of a long table. So each field of a row is
 * read on its own, as the engine reads it: its key, what it shows and its
 * parts cost nothing that grows with the list, while its place counts the
 * rows before it.
 */
export function domCandidateProvider(document: Document): CandidateProvider<Element> {
  // The document a recorded selector is looked up in, with its route and
  // its template, or undefined where a frame on the way isn't there. The
  // frames lead from the top of the page and must pass through `document`.
  const lookUpIn = (frames: readonly string[]) => {
    let within: Document | null = frames.length > 0 ? topDocument(document) : document;
    let route: string | undefined;
    let template = templateOf(document);
    let reached = false;
    for (let level = 0; ; level++) {
      if (within === document) {
        reached = true;
        route = routeOf(document);
        template = templateOf(document);
      } else if (reached) {
        route = routeOf(within, route);
        template = templateOf(within, template);
      }
      const frame = frames[level];
      if (frame === undefined) break;
      within = findFrame(within, frame);
      if (within === null) return undefined;
    }
    return reached ? { within, route, template } : undefined;
  };
  return {
    candidates() {
      const found: Candidate<Element>[] = [];
      walk(
        document,
        document,
        { route: routeOf(document), template: templateOf(document) },
        sharedReads(),
        found,
      );
      return found;
    },
    follow(name, selector, frames = [], throughWrapper = false, inRow) {
      const at = lookUpIn(frames);
      if (at === undefined) return undefined;
      const { within, route, template } = at;
      // Only the CSS selector is read through a wrapper or from the keyed
      // row: the two paths go by position from the top of the page, and the
      // engine never asks either of them.
      const element =
        name !== "css" && (throughWrapper || inRow !== undefined)
          ? null
          : inRow !== undefined
            ? findInKeyedRow(within, selector, inRow.key, inRow.depth)
            : throughWrapper
              ? findThroughWrapper(within, selector)
              : findRecorded(within, name, selector);
      if (element === null || !renders(element)) return undefined;
      const stated = nearestStatedRoute(element);
      return { handle: element, signals: readSignals(element, { route, stated }), template };
    },
    // Looked up as `follow` looks a selector up: in the document it was
    // recorded in, outside shadow roots.
    matchesThroughWrapper(selector, frames = [], { handle }) {
      const at = lookUpIn(frames);
      return (
        at !== undefined &&
        handle.getRootNode() === at.within &&
        throughWrapperMatches(handle, selector)
      );
    },
    icon: ({ handle }) => iconOf(handle, drawnControl(handle)),
    row: ({ handle }, depth) => readRowAt(handle, depth),
    rowList: ({ handle }, depth) => listAt(handle, depth),
    rowKeys: ({ handle }, depth, attribute) => rowKeysAt(handle, depth, attribute),
    target: ({ handle }) => linkTarget(handle),
  };
}

/**
 * The candidates in a part of the page that was just added: the element and
 * everything under it, in its shadow roots and its iframes included. The
 * anchoring checks whether any of them could rival the element it points at.
 */
export function candidatesIn(element: Element): Candidate<Element>[] {
  const found: Candidate<Element>[] = [];
  const document = element.ownerDocument;
  const page: Place = {
    route: routeFor(document),
    template: templateFor(document),
    stated: nearestStatedRoute(element),
  };
  const shared = sharedReads();
  add(document, element, page, shared, found);
  walk(document, element, page, shared, found);
  return found;
}

/**
 * Where the walk is: what readSignals reads of it (Around), and the read of
 * the template the page's router served it with, which every candidate of
 * the page shares (templateOf in route.ts).
 */
interface Place extends Around {
  readonly template: () => ServedTemplate | undefined;
}

/**
 * Adds the candidates below `root`, a document, shadow root or element in
 * `document`, all but `control`, the control a component stands for
 * (add). Each takes the route stated nearest it from the walk, which
 * keeps the routes stated around the element it is at (statedIn).
 */
function walk(
  document: Document,
  root: Document | ShadowRoot | Element,
  place: Place,
  shared: SharedReads,
  found: Candidate<Element>[],
  control?: Element,
): void {
  const states = statedIn(root);
  const open: { after: Element | null; place: Place }[] = [];
  let here = place;
  let next = 0;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    while (open.length > 0 && open[open.length - 1]?.after === node) {
      open.pop();
      here = open[open.length - 1]?.place ?? place;
    }
    const state = states[next];
    if (state !== undefined && state.element === node) {
      here = { ...here, stated: state.route };
      open.push({ after: state.after, place: here });
      next++;
    }
    if (isElement(node)) add(document, node, here, shared, found, node === control);
  }
}

/**
 * Adds the element if it renders, unless a component stands for it, then the
 * candidates in its shadow root and its iframe. Adds nothing for odux's own
 * host.
 */
function add(
  document: Document,
  element: Element,
  place: Place,
  shared: SharedReads,
  found: Candidate<Element>[],
  drawn = false,
): void {
  if (isOwnHost(element)) return;
  const rendered = renders(element);
  if (rendered && !drawn) {
    const signals = readSignals(element, place, shared);
    found.push({ handle: element, signals, template: place.template });
  }
  // A shadow tree renders in its host's place, so it's walked before the
  // host's light children, much as it reads on screen.
  if (element.shadowRoot) {
    const control = rendered ? drawnControl(element, shared.controls) : undefined;
    walk(document, element.shadowRoot, place, shared, found, control);
  }
  const inner = rendered && is(element, "iframe") ? element.contentDocument : null;
  if (inner) {
    const own = { route: routeOf(inner, place.route), template: templateOf(inner, place.template) };
    walk(inner, inner, own, shared, found);
  }
}
