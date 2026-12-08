import type { ShownChange } from "../fixtures.ts";

/**
 * Replaces each change's text wherever it appears in the page's text, or
 * in the element its `within` selector finds. Attributes are left as they
 * are.
 *
 * Each change must appear at least once. One that doesn't is a mistake in
 * the page's page.ts, and would make the mutation look harmless.
 */
export function replaceText(changes: readonly ShownChange[]): void {
  for (const { from, to, within } of changes) {
    let found = false;
    const root = within === undefined ? document.body : document.querySelector(within);
    if (!root) throw new Error(`Nothing on the page matches "${within ?? ""}".`);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!(node instanceof Text) || !node.data.includes(from)) continue;
      node.data = node.data.split(from).join(to);
      found = true;
    }
    if (!found)
      throw new Error(`"${from}" isn't in the page's text, so there's nothing to replace.`);
  }
}
