// The oldest browsers the runtime runs in, and the check that keeps an older
// one out.

/**
 * Whether this window's browser is one the runtime runs in: Safari 16.4,
 * Firefox 101, Chrome 92 and Edge 92, or a later one.
 *
 * It reads the two things the runtime needs that came to browsers last, and
 * each is there from one of those versions on and in none before it:
 *
 * - **Stylesheets a document adopts** (`adoptedStyleSheets`): Safari from
 *   16.4, Firefox from 101, and Chrome and Edge long before. The host gets
 *   its styles into its shadow root that way (sheet.ts), the one way a
 *   strict Content Security Policy allows, and without it mounting the host
 *   throws.
 * - **`Array.prototype.at`:** Chrome and Edge from 92, and Safari and
 *   Firefox before the versions above. The engine calls it wherever it
 *   takes the last of a list, and without it finding a step's element
 *   throws.
 *
 * So a browser with both is at the floor or above it, and one that lacks
 * either is below. It asks what the browser has and never its name: a name
 * is whatever the user agent says, and says nothing of an embedded browser
 * built from an old engine.
 *
 * The loader asks this before anything else, and loads nothing where it is
 * false (loader.ts).
 */
export function atTheFloor(view: Window): boolean {
  return (
    !!(view.document as { adoptedStyleSheets?: unknown }).adoptedStyleSheets &&
    !!([] as { at?: unknown }).at
  );
}
