import type { TextChange } from "../fixtures.ts";

/**
 * The elements that make a named section: a landmark or a dialog, by its
 * tag or its role, as engine-web's containers.ts reads them. A <section>,
 * <form> or <aside> is one only with a name, which is what is renamed here.
 */
const sections =
  "nav,aside,section,form,main,header,footer,dialog,search," +
  "[role=navigation],[role=complementary],[role=region],[role=form],[role=main]," +
  "[role=banner],[role=contentinfo],[role=dialog],[role=alertdialog],[role=search]";

/**
 * Renames each section named `from` as a release rewords it: its
 * `aria-label`, or the text of the element its `aria-labelledby` points at,
 * such as a card's title or a dialog's heading. Nothing else on the page
 * changes, so every step's element is still there.
 *
 * A name that no section on the page has is a mistake in the page's
 * page.ts, and would make the mutation look harmless, so it throws.
 */
export function renameSection({ from, to }: TextChange): void {
  let renamed = 0;
  for (const section of Array.from(document.querySelectorAll(sections))) {
    if (section.getAttribute("aria-label")?.trim() === from) {
      section.setAttribute("aria-label", to);
      renamed++;
      continue;
    }
    const ids = section.getAttribute("aria-labelledby")?.split(/\s+/) ?? [];
    for (const id of ids) {
      const label = document.getElementById(id);
      if (label?.textContent?.trim() !== from) continue;
      replaceIn(label, from, to);
      renamed++;
    }
  }
  if (renamed === 0) {
    throw new Error(`No section on the page is named "${from}", so there's nothing to rename.`);
  }
}

function replaceIn(element: Element, from: string, to: string): void {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node instanceof Text && node.data.includes(from)) node.data = node.data.replace(from, to);
  }
}
