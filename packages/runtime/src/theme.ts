// A flow's own look: the colours, font and corners its author chose, in
// place of odux's (flow-schema's Theme). Everything odux draws reads its look
// from the custom properties in tokens.ts, so a theme is those properties
// given other values on what its flow draws, and nothing else.
import type { Theme, ThemeColors, ThemeCorners } from "@odux/flow-schema";
import { wear } from "./css.ts";
import { fontStack } from "./tokens.ts";

/** What anything odux draws takes, to be drawn in its flow's look. */
export interface Themed {
  /**
   * The look to draw it in. odux's own when left out, and for every value
   * of it that isn't usable (lookOf).
   */
  readonly theme?: Theme | undefined;
}

/** The custom properties a theme sets, each with the value it gives it. */
export type Look = readonly (readonly [property: string, value: string])[];

/** The token each of a theme's colours is, by its name in tokens.ts. */
const colors: Readonly<Record<keyof ThemeColors, string>> = {
  background: "bg",
  surface: "surface",
  border: "border",
  ink: "ink",
  inkMuted: "ink-muted",
  accent: "accent",
  accentHover: "accent-hover",
  accentSoft: "accent-soft",
  onAccent: "on-accent",
  focus: "focus",
  scrim: "scrim",
};

/** The token each of a theme's corners is. A beacon's, `radius-full`, is no theme's to set. */
const corners: Readonly<Record<keyof ThemeCorners, string>> = {
  small: "radius-sm",
  medium: "radius-md",
  large: "radius-lg",
};

/** The roundest corner a theme gives, in pixels. */
const roundest = 32;

/** The values of this part of a theme that are of this kind, by name. */
function given<T>(
  part: unknown,
  usable: (value: unknown) => value is T,
): Readonly<Record<string, T>> {
  if (typeof part !== "object" || part === null) return {};
  return Object.fromEntries(
    Object.entries(part).filter((entry): entry is [string, T] => usable(entry[1])),
  );
}

const isColor = (value: unknown): value is string =>
  typeof value === "string" && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value);
const isRadius = (value: unknown): value is number =>
  typeof value === "number" && value >= 0 && value <= roundest;
const isFont = (value: unknown): value is string =>
  typeof value === "string" && value.length <= 64 && /^[a-z0-9][a-z0-9 _.-]*$/i.test(value);

/**
 * What a theme sets: each of odux's custom properties it gives a usable
 * value for. Nothing for a flow with no theme.
 *
 * A theme comes with its flow from odux's API, which checked it when the
 * flow was published. It is read here as a stranger's all the same, value by
 * value: a colour is taken only as `#rrggbb` or `#rrggbbaa`, a corner only
 * as a number from 0 to 32, a font only as one name of letters, digits,
 * spaces, dots, hyphens and underscores. So nothing a theme holds is ever
 * read as CSS: no `url()` that would load a file onto the customer's page,
 * and nothing that could close a rule and open another. A value that isn't
 * usable is left out, and what it was for is drawn as odux's own. It is
 * never a reason to refuse the flow: a guide in odux's colours is better
 * than no guide.
 *
 * The font is a name, put in front of odux's own stack. odux loads no font,
 * so the name shows where the page has that font and the stack shows
 * everywhere else.
 */
export function lookOf(theme: unknown): Look {
  if (typeof theme !== "object" || theme === null) return [];
  const { colors: hues, corners: radii, font } = theme as Readonly<Record<string, unknown>>;
  const look: [string, string][] = [];
  const shades = given(hues, isColor);
  for (const [name, token] of Object.entries(colors)) {
    const value = shades[name];
    if (value !== undefined) look.push([`--odux-${token}`, value]);
  }
  if (isFont(font)) look.push(["--odux-font-sans", `"${font}", ${fontStack}`]);
  const rounded = given(radii, isRadius);
  for (const [name, token] of Object.entries(corners)) {
    const value = rounded[name];
    if (value !== undefined) look.push([`--odux-${token}`, `${String(value)}px`]);
  }
  return look;
}

/**
 * Draws this element of the root, and everything in it, in a theme's look:
 * the values it sets, then the author's own CSS where it carries any
 * (css.ts).
 *
 * The properties are set on the element itself, where they take the place of
 * the ones it inherits from the host. So two flows on the page at once, a
 * guide and a hotspot beside it, each keep their own look, and a flow with
 * no theme keeps odux's. The page's CSS reaches no element in the host's
 * shadow root, so it can change none of them.
 *
 * Under a strict Content Security Policy they are set through the element's
 * `style` object, which the policy doesn't refuse, as a bubble is moved
 * (bubble.ts).
 */
export function dress(root: ShadowRoot, element: HTMLElement, theme: unknown): void {
  for (const [property, value] of lookOf(theme)) element.style.setProperty(property, value);
  if (typeof theme === "object" && theme !== null) {
    wear(root, element, (theme as Readonly<Record<string, unknown>>).css);
  }
}
