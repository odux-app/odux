// The look of a guide: the tokens of odux's design system that guides are
// drawn from, in its light theme, as custom properties on odux's host.
// Everything drawn in the host reads its colours, font, corners and shadow
// from these and writes none of its own, so a theme has only these to set.
//
// The values are the design system's (docs/process.md, "The design
// system"): a change starts there and is copied here.

/**
 * A page's own custom properties are inherited into the host's root,
 * hundreds of them on a page built with a design system, so each of odux's
 * has a name no page uses and a value of its own here. They are
 * `!important` for the reason the host's own styles are (host.ts): a rule of
 * the page's for `odux-root` would win otherwise.
 *
 * The font is the design system's stack. odux loads no font onto a
 * customer's page, so DM Sans shows only where the page has it, and the
 * system's own font everywhere else.
 */
export const tokens = `:host {
  --odux-bg: #ffffff !important;
  --odux-border: #d9dce3 !important;
  --odux-ink: #0b0f1a !important;
  --odux-ink-muted: #4b5563 !important;
  --odux-font-sans: "DM Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif !important;
  --odux-radius-sm: 6px !important;
  --odux-shadow-md: 0 8px 24px rgba(11, 15, 26, 0.14) !important;
}`;
