import type { Signals } from "@odux/flow-schema";
import { computeAccessibleName } from "./accessible-name.ts";
import { readClassTokens, type ClassTokenCache } from "./classes.ts";
import { drawnControl, type ControlCache } from "./component.ts";
import { readContainerChain, type ContainerCache } from "./containers.ts";
import { drawsOwnIcon, readIcon, type IconCache } from "./icon.ts";
import { computeRole } from "./role.ts";
import { readStableIds } from "./stable-ids.ts";
import { readText } from "./text.ts";

/**
 * One element's signals, as a candidate hands them to the scorer.
 *
 * Each is computed the first time it's read, then kept. The scorer reads
 * stable ids, role and classes from every candidate, and the rest only from
 * those that could still win, so on a page of 5,000 elements the text and
 * containers of most are never computed. And a report that reads a
 * signal after scoring sees the value that was scored, even if the page has
 * changed since.
 *
 * Capture reads its fingerprint through this same function, so a fingerprint
 * and a candidate compare like for like. A signal read only at capture would
 * be missing from every candidate, which would all score 0 on it, the
 * captured element included.
 *
 * The candidates of one walk of the page share `shared`, so what they have in
 * common is read once.
 */
export function readSignals(
  element: Element,
  around: Around,
  shared: SharedReads = sharedReads(),
): Signals {
  const stableIds = once(() => readStableIds(element));
  // A web component with no role of its own reads as the control it draws
  // in its shadow root (component.ts): the control's role, and its name
  // where the component has none of its own. Asked of every candidate with
  // no role, but only one with a shadow root has a control.
  const control = once(() => drawnControl(element, shared.controls));
  const role = once(() => {
    const own = computeRole(element);
    const drawn = own === undefined ? control() : undefined;
    return drawn ? computeRole(drawn) : own;
  });
  const accessibleName = once(() => {
    const drawn = control();
    return computeAccessibleName(element) ?? (drawn && computeAccessibleName(drawn));
  });
  const containerChain = once(() => readContainerChain(element, shared.containers));
  const textNormalized = once(() => readText(element));
  // An icon stands for an element only when it is all the element shows.
  // One with text is told by its text, and its icon is as often its state:
  // the arrow on a sorted column's header, the chevron of an open tree
  // item. On the benchmark's fixtures 54 steps hold one icon. Counted on
  // all of them, an icon that changed sent 15 from resolved to flagged, and
  // a column of Semantic UI's inbox, holding the Add users button and two
  // cards of text, matched that button's fingerprint on 8 points of 9.
  //
  // The icon is looked for first: few elements hold exactly one, and only
  // those are then asked for the first character of their text.
  //
  // A button that holds no icon may draw its own, with a stylesheet, which
  // costs a computed style, so it is asked only of a button with nothing
  // inside it, and only once nothing inside it is an icon (icon.ts). Its
  // text is tested first, since a button with text, as most are, is told
  // by it: asked whether 250 text buttons show it, the CPU throttled six
  // times, resolving an icon button took about 5 ms longer.
  //
  // Whether the element shows text is read inside, so a candidate whose
  // icon is never asked for allocates nothing for it.
  //
  // A web component's icon is the one in its own content where it holds
  // one, as the icon slotted into Shoelace's toolbar buttons is, and
  // otherwise the one its control holds in its shadow root, as Shoelace's
  // icon button draws its gear (iconOf).
  const icon = once(() => {
    let text: boolean | undefined;
    const shows = () => (text ??= readText(element, 1) !== undefined);
    const own = () => drawsOwnIcon(role()) && !/\S/.test(element.textContent) && !shows();
    const shown = iconOf(element, control(), shared, own);
    return shown !== undefined && !shows() ? shown : undefined;
  });
  const classTokens = once(() => readClassTokens(element, shared.classTokens));
  return {
    get stableIds() {
      return stableIds();
    },
    get role() {
      return role();
    },
    get accessibleName() {
      return accessibleName();
    },
    get icon() {
      return icon();
    },
    get containerChain() {
      return containerChain();
    },
    get textNormalized() {
      return textNormalized();
    },
    get classTokens() {
      return classTokens();
    },
    // The row isn't read here. A fingerprint's row is compared with the row
    // at the same depth above a candidate, which only the fingerprint
    // knows, so the engine asks the provider for it (candidates.ts), and
    // capture reads the step's own (capture.ts).
    // The template the page was served with isn't read here, but by the
    // candidate's own `template`, which the engine calls only for a step
    // that has one (candidates.ts).
    routePattern: around.route,
    statedRoute: around.stated,
  };
}

/**
 * Where an element is, which many elements share and so is read once for
 * them: its page's route, and the route stated nearest it (statedIn in
 * route-attribute.ts). The engine compares them with a step's (onRoute in
 * engine-core). Capture makes the step's own of the route instead.
 */
export interface Around {
  readonly route?: string | undefined;
  readonly stated?: string | undefined;
}

/** What the candidates of one walk of the page read once between them. */
export interface SharedReads {
  readonly classTokens: ClassTokenCache;
  readonly containers: ContainerCache;
  readonly controls: ControlCache;
  readonly icons: IconCache;
}

export function sharedReads(): SharedReads {
  return { classTokens: new Map(), containers: new Map(), controls: new Map(), icons: new Map() };
}

/**
 * The one icon an element holds (readIcon), and for a web component that
 * holds none in its own content, the one its control holds in its shadow
 * root (drawnControl in component.ts). Shoelace's `<sl-button>` around an
 * `<sl-icon>` holds it in its content, slotted into the button it draws;
 * its `<sl-icon-button>` draws its icon inside that button. Capture keeps
 * the icon beside the name it reads the same way (labelledIcon), and so
 * does the candidate provider.
 */
export function iconOf(
  element: Element,
  control: Element | undefined,
  shared: SharedReads = sharedReads(),
  mayDrawOwn?: () => boolean,
): Signals["icon"] {
  return (
    readIcon(element, shared.icons, shared.classTokens, control ? undefined : mayDrawOwn) ??
    (control && readIcon(control, shared.icons, shared.classTokens, mayDrawOwn))
  );
}

/** A function that computes its value on the first call and returns the same value after. */
function once<T>(compute: () => T): () => T {
  let cached: { readonly value: T } | undefined;
  return () => (cached ??= { value: compute() }).value;
}
