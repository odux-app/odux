/**
 * The ids a framework numbers in the order it renders, as the renumber-ids
 * mutation finds them in an attribute's value, and the same value with each
 * number moved on, as the next release writes it once a component that
 * takes a number is added above.
 *
 * Each format is written from the framework's own source, never from the
 * engine's list of ids to reject. If the mutation moved only what the engine
 * already rejects, a format the engine keeps would never move, and the
 * benchmark could never show what that costs.
 */

/** The frameworks whose numbered ids are moved. */
export type NumberingFramework = "react" | "angular_material" | "element_plus";

/**
 * React's `useId`, rendered in the browser: `mountId` in react-dom writes
 * the root's `identifierPrefix`, `r` and a counter shared by every root on
 * the page, which goes up by one for each `useId` call as components mount.
 * The counter is written in base 32 (`toString(32)`, digits 0-9 and a-v).
 * Each release of React wraps it differently:
 *
 * - React 18 and 19.0: `:r5:`
 * - React 19.1: `«r5»`
 * - React 19.2 on: `_r_5_`
 *
 * Read from react-dom 18.3.1, 19.0.0, 19.1.0 and 19.2.0. Libraries put the
 * id into ids and attributes of their own, so it is found inside a value:
 * Radix's `radix-_r_5_`, MUI X Tree View's `_r_11_-1.4` and rc-menu's
 * `rc-menu-uuid-_r_1_-3`. Only the default prefix, none, is read; no
 * fixture's app sets one.
 *
 * The id React writes during hydration has a capital R and the place of the
 * component in the tree (`_R_1l6_`). It is no counter, so no amount moves it
 * as a release would, and no fixture has one.
 */
const react = /:r([0-9a-v]+):|«r([0-9a-v]+)»|_r_([0-9a-v]+)_/g;

/**
 * Angular Material's and the CDK's, from `@angular/cdk` 22.3.0. Each
 * component asks `_IdGenerator.getId(prefix)` for its id, which keeps a
 * counter for each prefix, from 0, and writes the prefix and the counter:
 * `mat-input-0`, `mat-mdc-checkbox-3`. Every prefix is `mat-` or `cdk-`
 * and words, and some components add a suffix of their own to the id they
 * get: `mat-mdc-checkbox-3-input`. So the counter is the first number. The
 * CDK's LiveAnnouncer keeps one of its own, `cdk-live-announcer-0`, in the
 * same shape.
 *
 * The CDK's AriaDescriber writes its service's id before its counter, from
 * the same counter, `cdk-describedby-message-ng-1-2`: the app's id (`ng`),
 * the service's number, made once as the app starts, and the message's. So
 * its counter is the last number.
 *
 * Read as a whole token, and only where an attribute holds ids: unlike
 * React's, these are shaped like class names, and Material's classes have
 * numbers too (`mat-shadow-2`).
 */
const ariaDescriber = /^(cdk-describedby-message-.+-\d+-)(\d+)$/;
const angularMaterial = /^((?:mat|cdk)(?:-[a-z]+)+-)(\d+)(\S*)$/;

/**
 * Element Plus's, from element-plus 2.14.9. Each component that needs an id
 * asks `useId` (packages/hooks/use-id), which writes the namespace, `id`, a
 * prefix and a counter the whole app shares, from 0: `el-id-1385-12`. The
 * counter goes up by one for each call as components render, so a release
 * that adds one above moves every later id on, as React's does.
 *
 * The prefix is `Math.floor(Math.random() * 10000)`, drawn once as the page
 * loads. So in a real app every one of these ids is another on the next
 * visit, release or not: the search field is `el-id-1385-13` now and
 * `el-id-7251-13` after a reload. Only an app rendered on the server gives
 * a prefix of its own, so that its ids hydrate. A fixture is one saved load,
 * so its unchanged page keeps the prefix, which is kind to a recorder that
 * saved such an id. Here the prefix moves on with the counter, below 10000,
 * as another load draws another.
 *
 * The element the poppers are put in has the prefix alone,
 * `el-popper-container-1385` (packages/hooks/use-popper-container), and
 * moves with them. Only the default namespace, `el`, is read, as a whole
 * token and only where an attribute holds ids: Element Plus numbers classes
 * too (`el-table_1_column_2`), by a counter of the table's own that no id
 * holds.
 */
const elementPlus = /^(el-id-)(\d+)-(\d+)$/;
const elementPlusPoppers = /^(el-popper-container-)(\d+)$/;

/** Element Plus draws its prefix below this. */
const elementPlusPrefixes = 10000;

/**
 * The attributes HTML and ARIA give an element's id in. An Angular Material
 * or Element Plus id is moved only in these; React's, in any attribute.
 */
export const idAttributes: ReadonlySet<string> = new Set([
  "id",
  "for",
  "form",
  "list",
  "headers",
  "popovertarget",
  "aria-activedescendant",
  "aria-controls",
  "aria-describedby",
  "aria-details",
  "aria-errormessage",
  "aria-flowto",
  "aria-labelledby",
  "aria-owns",
]);

/** An attribute's value with each numbered id moved on, and which ids moved. */
export interface Renumbered {
  readonly value: string;
  /**
   * Each id moved, as the framework numbered it before the move: React's
   * own part (`_r_5_`), Material's id as its generator wrote it, with no
   * suffix (`mat-mdc-checkbox-3`), and Element Plus's whole id
   * (`el-id-1385-12`). An id in several attributes is named in each, so the
   * caller counts each once.
   */
  readonly moved: readonly { readonly framework: NumberingFramework; readonly id: string }[];
}

/** Moves every id the frameworks numbered in an attribute's value on by `by`. */
export function renumber(attribute: string, value: string, by: number): Renumbered {
  const moved: { framework: NumberingFramework; id: string }[] = [];
  let renumbered = value.replace(react, (id, colons?: string, guillemets?: string) => {
    moved.push({ framework: "react", id });
    const next = (parseInt(colons ?? guillemets ?? id.slice(3, -1), 32) + by).toString(32);
    if (colons !== undefined) return `:r${next}:`;
    if (guillemets !== undefined) return `«r${next}»`;
    return `_r_${next}_`;
  });
  if (idAttributes.has(attribute)) {
    renumbered = renumbered
      .split(/(\s+)/)
      .map((token) => {
        const numbered = elementPlus.exec(token);
        if (numbered) {
          const [, before = "", prefix = "", count = ""] = numbered;
          moved.push({ framework: "element_plus", id: token });
          return `${before}${(Number(prefix) + by) % elementPlusPrefixes}-${Number(count) + by}`;
        }
        const poppers = elementPlusPoppers.exec(token);
        if (poppers) {
          const [, before = "", prefix = ""] = poppers;
          moved.push({ framework: "element_plus", id: token });
          return `${before}${(Number(prefix) + by) % elementPlusPrefixes}`;
        }
        const described = ariaDescriber.exec(token);
        if (described) {
          const [, before = "", count = ""] = described;
          moved.push({ framework: "angular_material", id: token });
          return `${before}${Number(count) + by}`;
        }
        const generated = angularMaterial.exec(token);
        if (!generated) return token;
        const [, prefix = "", count = "", suffix = ""] = generated;
        moved.push({ framework: "angular_material", id: `${prefix}${count}` });
        return `${prefix}${Number(count) + by}${suffix}`;
      })
      .join("");
  }
  return { value: renumbered, moved };
}
