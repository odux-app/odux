import { classifyToken, fnv1a } from "@odux/engine-core";

/**
 * The attributes an SVG's shapes are drawn from: a path's `d`, a polygon's
 * `points`, a circle's centre and radius, a line's ends, a rectangle's
 * corner and sides, and any `transform`. Not `fill`, `stroke` or `class`,
 * which only colour and size the same icon.
 */
export const drawnFrom = /^(d|points|[cr]?[xy]|[xy][12]|r|width|height|transform)$/;

/**
 * At most this much of what an SVG is drawn from is hashed. An icon is a few
 * hundred characters. A chart or an illustration, which is an inline SVG
 * too, can be a hundred times that, and its first 2,000 still tell it from
 * another.
 */
export const shapeLimit = 2000;

/** One drawn attribute, as the shape's hash reads it: whitespace collapsed. */
export const drawnPart = (name: string, value: string) =>
  `${name}=${value.replace(/\s+/g, " ").trim()};`;

/**
 * Which icon an image shows, from its URL: an `<img>`'s `src`, or the `url()`
 * a stylesheet draws a button's background or mask from. False where the
 * image isn't an SVG, so isn't taken for an icon at all: a profile
 * button's avatar is `<img src="/avatars/8f3a9c.jpg">`, the viewer's own
 * picture, and its file name must never be stored in a flow. A PNG icon is
 * as often a photo, so none is read: a rule that keeps photos out waits for
 * a real app that draws its icons so (ODUX-158).
 * Undefined for an SVG nothing can tell by.
 *
 * - A file is told by its name, without its folder, query and extension,
 *   and without the parts a build generates: `bell.3f9a2c.svg` from
 *   webpack and `bell-BZ3x9a1F.svg` from Vite both read `bell`, as
 *   `/icons/bell.svg` does. A name that is all hash, as webpack's
 *   `[hash].svg`, tells nothing. A sprite's `icons.svg#bell` reads `bell`.
 * - A `data:` URI holds the SVG itself, so it is told by what its shapes
 *   are drawn from, as an inline SVG is: the same icon at any size and in
 *   any colour, so a dark theme that recolours it changes nothing, and the
 *   same as the icon drawn inline.
 */
export function svgImageIcon(url: string): string | undefined | false {
  const data = /^data:image\/svg\+xml([^,]*),/i.exec(url);
  if (data) return markupShape(decoded(url.slice(data[0].length), data[1] ?? ""));
  const at = url.search(/[?#]/);
  const path = at < 0 ? url : url.slice(0, at);
  const file = path.slice(path.lastIndexOf("/") + 1);
  if (!/\.svg$/i.test(file)) return false;
  const fragment = /#([^?#]+)/.exec(url.slice(path.length))?.[1];
  return builtName(fragment ?? file.slice(0, -4));
}

/** A name without the runs a build generates, or undefined when nothing else is left. */
function builtName(name: string): string | undefined {
  const kept = name
    .split(/[._-]+/)
    .filter((run) => run !== "" && classifyToken(run).kind === "stable");
  return kept.length === 0 ? undefined : kept.join("-").toLowerCase();
}

/** A `data:` URI's payload as text, percent-escaped or in base64. */
function decoded(payload: string, parameters: string): string {
  try {
    return /;base64/i.test(parameters) ? atob(payload) : decodeURIComponent(payload);
  } catch {
    return payload;
  }
}

/**
 * The hash of an SVG's shapes, read from its markup, as icon.ts reads an
 * inline SVG's from its elements: every element inside the root, in
 * order, each attribute it is drawn from in the order written. Read as
 * text, since parsing it as a document is refused on a page that enforces
 * Trusted Types.
 */
function markupShape(svg: string): string | undefined {
  let drawn = "";
  let root = true;
  for (const [, , attributes = ""] of svg.matchAll(/<([a-zA-Z][\w:.-]*)([^>]*)>/g)) {
    if (root) {
      root = false;
      continue;
    }
    if (drawn.length > shapeLimit) break;
    for (const [, name = "", , double, single] of attributes.matchAll(
      /([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g,
    )) {
      if (drawnFrom.test(name)) drawn += drawnPart(name, double ?? single ?? "");
    }
  }
  return drawn ? fnv1a(drawn.slice(0, shapeLimit)) : undefined;
}
