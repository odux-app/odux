import { fnv1a } from "@odux/engine-core";
import type { Signals } from "@odux/flow-schema";
import { readClassTokens, type ClassTokenCache } from "./classes.ts";
import { attribute, is, renders } from "../dom/dom.ts";
import { drawnFrom, drawnPart, shapeLimit, svgImageIcon } from "./icon-image.ts";

/**
 * What may be an icon:
 * - an inline SVG;
 * - an icon font's empty `<i>`, which Font Awesome, Bootstrap Icons, Remix
 *   Icon and Semantic UI all write. An `<i>` with text in it is italics, or
 *   a ligature font's icon, such as Material Icons'
 *   `<i class="material-icons">delete</i>`, which its text already names;
 * - an image, which is one only where it is an SVG (svgImageIcon);
 * - an empty `<span>`, which is one only where it draws an icon font's
 *   glyph, as Bootstrap 3's `glyphicon` does, or an SVG background or mask;
 * - a custom element that draws an icon in its own shadow root, named for
 *   the icon it shows: Shoelace's `<sl-icon name="gear">`, Ionic's
 *   `<ion-icon name="heart">`, Iconify's `<iconify-icon icon="mdi:home">`.
 *   Its name has a hyphen and the word icon, and it says which icon in an
 *   attribute.
 */
const icons = "svg,i[class]:empty,img,span[class]:empty,[icon],[name],[src]";

/** A custom element's name that says it is an icon: `sl-icon`, `iconify-icon`. */
const iconElement = /^(?=[a-z][\w.]*-)(.*-)?icon(-.*)?$/;

/**
 * The roles of an element a guide points at that may draw its own icon,
 * with a background or mask, or on its `::before`, rather than hold one:
 * `<button class="btn-icon bell"></button>`. Not a checkbox, a radio or a
 * switch, which draw their state that way: a check mark only while
 * checked.
 */
const drawsOwn = new Set(["button", "link", "menuitem", "tab"]);

/** Whether an element of this role may draw its own icon (readIcon). */
export function drawsOwnIcon(role: string | undefined): boolean {
  return role !== undefined && drawsOwn.has(role);
}

/**
 * Each element's icon, by the element: what tells it, undefined where
 * nothing does, and false where the element isn't an icon at all. One walk
 * of the page works each out once.
 */
export type IconCache = Map<Element, string | undefined | false>;

/**
 * The one icon inside the element: the only one that renders. Undefined
 * when it holds none, or more than one, since no one of a toolbar's icons
 * says which toolbar it is. Flowbite's theme toggle holds a sun and a moon
 * and hides one, so only the one on screen counts.
 *
 * An icon has none itself: a guide points at the button, and were its
 * `<svg>` to show the same icon, the two would come within the margin of
 * each other whenever the button changed at all. The exception is an
 * element a guide points at that draws its icon itself, with a stylesheet
 * and nothing inside it: its own background or mask, or its `::before` or
 * `::after`, is its icon where it holds none. The caller says whether the
 * element may (`mayDrawOwn`, drawsOwnIcon above), since that needs its
 * role and that it shows no text, and each costs the browser a computed
 * style.
 *
 * Whether the icon is all the element shows is the caller's question
 * (signals.ts): an element with text is told by its text.
 */
export function readIcon(
  element: Element,
  known: IconCache = new Map(),
  classes?: ClassTokenCache,
  mayDrawOwn?: () => boolean,
): Signals["icon"] {
  let only: Element | undefined;
  for (const icon of Array.from(element.querySelectorAll(icons))) {
    if (!renders(icon) || !isIcon(icon, known, classes)) continue;
    if (only) return undefined;
    only = icon;
  }
  only ??= shadowIcon(element);
  if (only) return iconOf(only, known, classes) || undefined;
  // Read once per element, by the element alone, so not kept with the
  // icons the elements around it share.
  return mayDrawOwn?.() ? drawnIcon(element, classes) || undefined : undefined;
}

/**
 * The one custom element named for an icon that draws in an open shadow
 * root and has no attribute saying which icon, such as an app's own
 * `<app-icon>` or Spectrum's `<sp-icon-bell>`, where nothing else inside
 * the element is an icon. Looked for only then, since it takes a walk of
 * everything inside the element: the name of an element's tag can't be
 * matched by a selector.
 */
function shadowIcon(element: Element): Element | undefined {
  let only: Element | undefined;
  for (const host of Array.from(element.querySelectorAll("*"))) {
    if (!host.localName.includes("icon") || !host.shadowRoot || !iconElement.test(host.localName)) {
      continue;
    }
    if (!renders(host)) continue;
    if (only) return undefined;
    only = host;
  }
  return only;
}

/**
 * Whether an element that may be an icon is one. An SVG and an icon
 * font's `<i>` always are, so they are told only once one is found to be
 * the only icon: a toolbar's first two SVGs say it holds no one icon.
 */
function isIcon(icon: Element, known: IconCache, classes?: ClassTokenCache): boolean {
  const { localName } = icon;
  return localName === "svg" || localName === "i" || iconOf(icon, known, classes) !== false;
}

/** What tells an icon, worked out once: undefined where nothing does, false for no icon. */
function iconOf(
  icon: Element,
  known: IconCache,
  classes?: ClassTokenCache,
): string | undefined | false {
  if (!known.has(icon)) known.set(icon, identify(icon, classes));
  return known.get(icon);
}

/**
 * What tells one icon from another, and stays the same at any size and in
 * any colour, or false where the element isn't an icon:
 * - For an icon font's `<i>`, its class names, which are all it has:
 *   `add icon` in Semantic UI, `fa-solid fa-trash` in Font Awesome. Sorted,
 *   and without generated ones, as the element's own classes are read. The
 *   same for an icon font on a `<span>`: `glyphicon glyphicon-search`.
 * - For an SVG that says which icon it is, that name: `data-icon`, which
 *   Font Awesome and Ant Design write (`trash`, `delete`), or the symbol it
 *   draws from a sprite with `<use href="#icon-trash">`, which holds no
 *   shape of its own.
 * - For any other SVG, a hash of what its shapes are drawn from.
 * - For an image, or a background or mask a stylesheet draws, what its SVG
 *   is told by: its file's name, or its shape (svgImageIcon).
 * - For a custom element, the icon its `icon` or `name` attribute names,
 *   its `src`'s, or else the shape of the SVG in its open shadow root.
 *
 * Class names don't name an SVG. Lucide writes `lucide lucide-trash-2`, but
 * beside the app's own `h-4 w-4`, and since it renamed that icon it writes
 * `lucide-trash lucide-trash-2`. Nor does MUI's `data-testid="DeleteIcon"`,
 * which only a development build writes: a step captured on staging would
 * look for a name that production never has. Both are told by their shape,
 * which is what the user sees. The cost is that a library upgrade that
 * redraws an icon changes it, as a relabel changes a name.
 */
function identify(icon: Element, classes?: ClassTokenCache): string | undefined | false {
  switch (icon.localName) {
    case "i":
      return classNames(icon, classes);
    case "svg":
      return svgIcon(icon);
    case "img": {
      const src = attribute(icon, "src") ?? (is(icon, "img") ? icon.currentSrc : "");
      return src ? svgImageIcon(src) : false;
    }
    case "span": {
      const drawn = drawnIcon(icon, classes);
      return drawn === false ? false : drawn;
    }
  }
  if (!iconElement.test(icon.localName)) return false;
  const named = attribute(icon, "icon") ?? attribute(icon, "name");
  if (named) return named;
  const src = attribute(icon, "src");
  const file = src && svgImageIcon(src);
  if (file) return file;
  // Spectrum's <sp-icon-bell> is named for its icon.
  if (/-icon-./.test(icon.localName)) return icon.localName;
  const svg = icon.shadowRoot?.querySelector("svg");
  return svg ? svgIcon(svg) : undefined;
}

/** An icon font's class names, sorted, without generated ones. */
function classNames(icon: Element, classes?: ClassTokenCache): string | undefined {
  const tokens = readClassTokens(icon, classes);
  return tokens && [...tokens].sort().join(" ");
}

/**
 * An SVG's name, where it says which icon it is, or a hash of what its
 * shapes are drawn from.
 */
function svgIcon(svg: Element): string | undefined {
  const use = svg.querySelector("use");
  const symbol = use && (attribute(use, "href") ?? attribute(use, "xlink:href"));
  const name = attribute(svg, "data-icon") ?? symbol?.replace(/^.*#/, "");
  if (name) return name;
  let drawn = "";
  for (const shape of Array.from(svg.querySelectorAll("*"))) {
    if (drawn.length > shapeLimit) break;
    for (const { name, value } of Array.from(shape.attributes)) {
      // Whitespace collapsed, so a path a formatter broke over two lines is
      // the same path.
      if (drawnFrom.test(name)) drawn += drawnPart(name, value);
    }
  }
  return drawn ? fnv1a(drawn.slice(0, shapeLimit)) : undefined;
}

/** The pseudo-elements a stylesheet draws an icon on. */
const pseudos = ["::before", "::after"] as const;

/**
 * The icon a stylesheet draws on an element, or false where it draws none:
 * - An SVG background or mask, on the element or on its `::before` or
 *   `::after`, told by the SVG (svgImageIcon), and by where it sits in a
 *   sprite where the stylesheet moves it: a sprite's icons share a file.
 *   Pictures that aren't SVGs are no icons.
 * - The glyph of an icon font on its `::before` or `::after`, told by the
 *   element's class names, as for an `<i>`. `content: ""`, as a badge's
 *   dot or a custom checkbox's box has, is no glyph.
 *
 * Read only for an empty `<span>` inside an element, and for an element a
 * guide points at that holds no icon (readIcon): each asks the browser for
 * computed styles.
 */
function drawnIcon(element: Element, classes?: ClassTokenCache): string | undefined | false {
  const view = element.ownerDocument.defaultView;
  if (!view) return false;
  let glyph = false;
  for (const pseudo of [undefined, ...pseudos]) {
    const style = view.getComputedStyle(element, pseudo);
    for (const [image, position] of [
      ["background-image", "background-position"],
      ["mask-image", "mask-position"],
      ["-webkit-mask-image", "-webkit-mask-position"],
      ["content", ""],
    ] as const) {
      const url = /url\((['"]?)(.+?)\1\)/.exec(style.getPropertyValue(image))?.[2];
      if (url === undefined) continue;
      const icon = svgImageIcon(url);
      if (icon === false) continue;
      if (icon === undefined) return undefined;
      // A sprite moves its file by pixels to show each icon. Centred, or at
      // its corner, an icon shows the whole file.
      const at = position ? style.getPropertyValue(position) : "";
      const moved = at.split(/\s+/).some((by) => by.endsWith("px") && parseFloat(by) !== 0);
      return moved ? `${icon} ${at}` : icon;
    }
    const content = pseudo && style.getPropertyValue("content");
    if (content && !/^(none|normal|""|'')$/.test(content)) glyph = true;
  }
  return glyph ? classNames(element, classes) : false;
}
