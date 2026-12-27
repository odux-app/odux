import { z } from "zod";

/** A colour: `#rrggbb`, or `#rrggbbaa` where the last two digits say how solid it is. */
const color = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/)
  .optional();

export const ThemeColors = z
  .object({
    background: color.describe(
      "What a guide's box is filled with, such as a tooltip's or a modal step's.",
    ),
    surface: color.describe(
      "What a control with no fill of its own is filled with under the pointer, such as the cross that closes a guide.",
    ),
    border: color.describe("The outline of a guide's box."),
    ink: color.describe("A guide's words."),
    inkMuted: color.describe(
      "A guide's secondary words, such as its body under a title, and its controls that carry no words.",
    ),
    accent: color.describe(
      "Whatever is filled in the brand's colour, such as the button that moves a guide on, and a beacon.",
    ),
    accentHover: color.describe("The fill of `accent` under the pointer and while pressed."),
    accentSoft: color.describe("A tinted ground, such as a banner's."),
    onAccent: color.describe("Words drawn on `accent` and `accentHover`."),
    focus: color.describe("The ring around whatever has keyboard focus."),
    scrim: color.describe(
      "What a modal step dims the app with. The one colour usually given with its last two digits, so that the app shows through.",
    ),
  })
  .describe(
    "A guide's colours, each as `#rrggbb` or `#rrggbbaa`. One left out keeps the client's own. Nothing here is worked out from another: a theme that changes `accent` and wants its button's words readable gives `onAccent` too.",
  )
  .meta({ id: "ThemeColors" });
export type ThemeColors = z.infer<typeof ThemeColors>;

/** A corner's radius, in CSS pixels on the web and in points or density-independent pixels in an app. */
const radius = z.number().min(0).max(32).optional();

export const ThemeCorners = z
  .object({
    small: radius.describe("A tooltip's corners, and those of the cross that closes a guide."),
    medium: radius.describe("The corners of the button that moves a guide on."),
    large: radius.describe("A modal step's corners."),
  })
  .describe(
    "How round a guide's corners are, each from 0, which is square, to 32. One left out keeps the client's own. A beacon stays round whatever is given.",
  )
  .meta({ id: "ThemeCorners" });
export type ThemeCorners = z.infer<typeof ThemeCorners>;

export const Theme = z
  .object({
    colors: ThemeColors.optional(),
    font: z
      .string()
      .max(64)
      .regex(/^[A-Za-z0-9][A-Za-z0-9 _.-]*$/)
      .optional()
      .describe(
        "The name of the font family a guide's words are set in, as the app names it: `Inter`. One name of letters, digits, spaces, dots, hyphens and underscores, never a list. A client loads no font: the name shows where the app has that font, and the client's own font shows everywhere else.",
      ),
    corners: ThemeCorners.optional(),
    css: z
      .string()
      .max(20000)
      .optional()
      .describe(
        "CSS of the author's own, for what the values beside it don't cover, on a client that draws with CSS: `.tooltip { box-shadow: 0 8px 24px #0f172a59 }`. At most 20,000 characters. It comes after the client's own styles, and it styles only what this flow draws. It loads nothing: a declaration that names a file to load, as one with `url()` does, is left out, and so is every at-rule but `@media` and `@supports`. What the client can't read of it is left out and the rest applies. A client that doesn't draw with CSS ignores it.",
      ),
  })
  .describe(
    "The look a flow's steps are drawn with, in place of the client's own: colours, a font and how round the corners are, and CSS of the author's own for the rest. A client takes each value only where it is usable, and draws the rest as its own. A client that doesn't know themes draws the flow in its own look, so a theme needs no newer `schemaVersion`.",
  )
  .meta({ id: "Theme" });
export type Theme = z.infer<typeof Theme>;
