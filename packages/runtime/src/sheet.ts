// Styles for what odux draws in its shadow root, in the one way a strict
// Content Security Policy allows.

/** The CSS each root has adopted, so that asking twice adds one sheet. */
const adopted = new WeakMap<ShadowRoot, Set<string>>();

/** The sheets each root has adopted for an author's own CSS (css.ts). */
const authors = new WeakMap<ShadowRoot, Set<CSSStyleSheet>>();

/**
 * Adds this CSS to the root's styles, once however often it is asked for.
 *
 * It goes in as a stylesheet made in script and adopted by the root. A
 * policy without `unsafe-inline` refuses a `<style>` element and a `style`
 * attribute, and doesn't refuse this. It needs Chrome 73, Edge 79, Safari
 * 16.4 or Firefox 101.
 *
 * A root adopts only a sheet made for its own document, so the sheet comes
 * from that document's window, which isn't this script's when the page is
 * in a frame. A document with no window draws nothing and needs no styles.
 *
 * It goes in before any author's own CSS (adoptLast), whenever it comes:
 * each part of odux's UI adopts its styles when it is first drawn, which can
 * be after a flow's CSS is in.
 */
export function adopt(root: ShadowRoot, css: string): void {
  const view = root.ownerDocument.defaultView;
  if (!view) return;
  const had = adopted.get(root) ?? new Set<string>();
  if (had.has(css)) return;
  adopted.set(root, had.add(css));
  const sheet = new view.CSSStyleSheet();
  sheet.replaceSync(css);
  // A new list each time: Chrome before 99 gives one that can't be added to.
  const theirs = authors.get(root);
  const sheets = [...root.adoptedStyleSheets];
  root.adoptedStyleSheets = [
    ...sheets.filter((one) => !theirs?.has(one)),
    sheet,
    ...sheets.filter((one) => theirs?.has(one)),
  ];
}

/**
 * Has the root adopt a stylesheet of an author's own CSS, after every sheet
 * of odux's own, those adopted later too. Between two rules as specific as
 * each other the later one wins, so the author's rule for an element wins
 * over odux's.
 */
export function adoptLast(root: ShadowRoot, sheet: CSSStyleSheet): void {
  authors.set(root, (authors.get(root) ?? new Set<CSSStyleSheet>()).add(sheet));
  root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
}
