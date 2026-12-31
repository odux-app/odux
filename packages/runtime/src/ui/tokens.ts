// The look of a guide: the tokens of odux's design system that guides are
// drawn from, in its light theme, as custom properties on odux's host.
// Everything drawn in the host reads its colours, font, corners and shadow
// from these and writes none of its own, so a flow's theme has only these to
// set (theme.ts).
//
// The values are the design system's (docs/process.md, "The design
// system"): a change starts there and is copied here.

/**
 * The design system's font stack. odux loads no font onto a customer's page,
 * so DM Sans shows only where the page has it, and the system's own font
 * everywhere else.
 */
export const fontStack = `"DM Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;

/**
 * A page's own custom properties are inherited into the host's root,
 * hundreds of them on a page built with a design system, so each of odux's
 * has a name no page uses and a value of its own here. They are
 * `!important` for the reason the host's own styles are (host.ts): a rule of
 * the page's for `odux-root` would win otherwise.
 *
 * The scrim is the one colour here the design system doesn't have: what a
 * modal dims the page with. It is the design system's ink at half strength,
 * so the page stays readable behind the modal and plainly out of reach.
 */
export const tokens = `:host {
  --odux-bg: #ffffff !important;
  --odux-surface: #f3f4f6 !important;
  --odux-border: #d9dce3 !important;
  --odux-ink: #0b0f1a !important;
  --odux-ink-muted: #4b5563 !important;
  --odux-accent: #7c4dff !important;
  --odux-accent-hover: #6a3df0 !important;
  --odux-accent-soft: #efeaff !important;
  --odux-on-accent: #ffffff !important;
  --odux-focus: #7c4dff !important;
  --odux-scrim: rgba(11, 15, 26, 0.5) !important;
  --odux-font-sans: ${fontStack} !important;
  --odux-radius-sm: 6px !important;
  --odux-radius-md: 10px !important;
  --odux-radius-lg: 16px !important;
  --odux-radius-full: 999px !important;
  --odux-shadow-md: 0 8px 24px rgba(11, 15, 26, 0.14) !important;
}`;
