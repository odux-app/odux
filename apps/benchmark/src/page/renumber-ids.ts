import { renumber } from "../mutations/numbered-ids.ts";
import { marker } from "../results.ts";
import { everyElement } from "./dom.ts";

/**
 * Moves every id a framework numbered on by `by`, wherever an attribute
 * holds it, as the next release writes them once it adds a component that
 * takes a number above them: `radix-_r_5_` becomes `radix-_r_8_` for 3,
 * `mat-mdc-checkbox-3-input` becomes `mat-mdc-checkbox-6-input`, and
 * `el-id-1385-12` becomes `el-id-1388-15`. See
 * src/mutations/numbered-ids.ts for the formats.
 *
 * Each id moves in every attribute that holds it at once, so `aria-controls`,
 * `aria-labelledby`, `for`, `href="#…"` and `clip-path="url(#…)"` still
 * point at the element they did, and the page looks as it did. Every id
 * moves by the same amount, so no two end up the same.
 *
 * Returns how many ids moved, each counted once however many attributes
 * hold it: none on a page with no such id, which it leaves as it was.
 */
export function renumberIds(by: number): number {
  const moved = new Set<string>();
  const changes: (() => void)[] = [];
  for (const element of everyElement()) {
    for (const { name, value } of Array.from(element.attributes)) {
      if (name === marker) continue;
      const renumbered = renumber(name, value, by);
      for (const { framework, id } of renumbered.moved) moved.add(`${framework} ${id}`);
      if (renumbered.value !== value) {
        changes.push(() => element.setAttribute(name, renumbered.value));
      }
    }
  }
  // Read first and written after, so no value is moved twice.
  for (const change of changes) change();
  return moved.size;
}
