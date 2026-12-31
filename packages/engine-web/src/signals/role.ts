import type { Signals } from "@odux/flow-schema";
import { attribute, is, isHtml } from "../dom/dom.ts";

// The role a screen reader announces: the role attribute when it names a real
// role, otherwise the role HTML gives the element (HTML-AAM). Where the specs
// leave room, this follows Chromium's accessibility tree.

/**
 * The non-abstract ARIA 1.2 roles, plus the ARIA 1.3 ones Chromium already
 * exposes. Any other token in a role attribute is skipped, as browsers do.
 */
const ariaRoles = new Set(
  (
    "alert alertdialog application article banner blockquote button caption cell checkbox code " +
    "columnheader combobox complementary contentinfo definition deletion dialog document emphasis " +
    "feed figure form generic grid gridcell group heading img insertion link list listbox listitem " +
    "log main mark marquee math menu menubar menuitem menuitemcheckbox menuitemradio meter " +
    "navigation none note option paragraph presentation progressbar radio radiogroup region row " +
    "rowgroup rowheader scrollbar search searchbox sectionfooter sectionheader separator slider " +
    "spinbutton status strong subscript superscript switch tab table tablist tabpanel term " +
    "textbox time timer toolbar tooltip tree treegrid treeitem"
  ).split(" "),
);

/** HTML elements whose role doesn't depend on their attributes or where they sit. */
const tagRoles: Partial<Record<string, string>> = {
  address: "group",
  article: "article",
  b: "generic",
  bdi: "generic",
  bdo: "generic",
  blockquote: "blockquote",
  body: "generic",
  button: "button",
  caption: "caption",
  cite: "generic",
  code: "code",
  data: "generic",
  datalist: "listbox",
  dd: "definition",
  del: "deletion",
  details: "group",
  dfn: "term",
  dialog: "dialog",
  div: "generic",
  dt: "term",
  em: "emphasis",
  fieldset: "group",
  figure: "figure",
  form: "form",
  h1: "heading",
  h2: "heading",
  h3: "heading",
  h4: "heading",
  h5: "heading",
  h6: "heading",
  hgroup: "group",
  hr: "separator",
  i: "generic",
  ins: "insertion",
  kbd: "generic",
  li: "listitem",
  main: "main",
  mark: "mark",
  menu: "list",
  meter: "meter",
  nav: "navigation",
  ol: "list",
  optgroup: "group",
  option: "option",
  output: "status",
  p: "paragraph",
  pre: "generic",
  progress: "progressbar",
  q: "generic",
  s: "deletion",
  samp: "generic",
  search: "search",
  small: "generic",
  span: "generic",
  strong: "strong",
  sub: "subscript",
  sup: "superscript",
  table: "table",
  tbody: "rowgroup",
  textarea: "textbox",
  tfoot: "rowgroup",
  thead: "rowgroup",
  time: "time",
  tr: "row",
  u: "generic",
  ul: "list",
};

/**
 * A <header> or <footer> inside one of these belongs to that section, not to
 * the page: a sectionheader or sectionfooter, not a banner or contentinfo
 * landmark.
 */
const sectioning =
  "article,aside,main,nav,section," +
  "[role=article],[role=complementary],[role=main],[role=navigation],[role=region]";

/**
 * The element's ARIA role, or undefined when it has none worth matching on.
 *
 * generic, none and presentation come back as undefined. They say only that
 * the element means nothing by itself, and a stored "generic" would count as
 * a high-weight match with every <div> on the page.
 */
export function computeRole(element: Element): Signals["role"] {
  const role = ariaRole(element);
  return role === "generic" || role === "none" || role === "presentation" ? undefined : role;
}

/**
 * The role including generic and none, which the name computation needs:
 * those roles can't be named by a title. Undefined for elements ARIA has no
 * role for, such as <label> or <input type=date>.
 */
export function ariaRole(element: Element): string | undefined {
  return explicitRole(element) ?? implicitRole(element);
}

function explicitRole(element: Element): string | undefined {
  // A role attribute can list fallbacks ("switch checkbox"); the first role
  // the browser knows wins.
  const role = attribute(element, "role")
    ?.toLowerCase()
    .split(/\s+/)
    .find((token) => ariaRoles.has(token));
  // Browsers ignore none and presentation on an element the user can focus,
  // so keyboard users still hear what it is.
  if ((role === "none" || role === "presentation") && isFocusable(element)) return undefined;
  return role;
}

function implicitRole(element: Element): string | undefined {
  if (!isHtml(element)) return undefined;
  const tagRole = tagRoles[element.localName];
  if (tagRole) return tagRole;
  if (is(element, "a") || is(element, "area")) {
    return element.hasAttribute("href") ? "link" : "generic";
  }
  // alt="" marks an image as decoration.
  if (is(element, "img")) return element.getAttribute("alt") === "" ? "none" : "img";
  if (is(element, "input")) return inputRole(element);
  if (is(element, "select")) {
    return element.multiple || element.size > 1 ? "listbox" : "combobox";
  }
  if (is(element, "section")) return hasAuthorName(element) ? "region" : "generic";
  if (is(element, "aside")) {
    // An unnamed sidebar inside an article or section is part of it, not a
    // landmark of the page.
    const scoped = element.parentElement?.closest("article,aside,nav,section");
    return scoped && !hasAuthorName(element) ? "generic" : "complementary";
  }
  if (is(element, "header") || is(element, "footer")) {
    const scoped = element.parentElement?.closest(sectioning);
    if (is(element, "header")) return scoped ? "sectionheader" : "banner";
    return scoped ? "sectionfooter" : "contentinfo";
  }
  if (is(element, "td")) {
    const table = element.closest("table");
    const tableRole = table ? explicitRole(table) : undefined;
    return tableRole === "grid" || tableRole === "treegrid" ? "gridcell" : "cell";
  }
  if (is(element, "th")) {
    const scope = element.getAttribute("scope")?.toLowerCase();
    if (scope === "row" || scope === "rowgroup") return "rowheader";
    if (scope === "col" || scope === "colgroup") return "columnheader";
    // Without a scope, a header in a row of data cells labels that row.
    return element.parentElement?.querySelector(":scope > td") ? "rowheader" : "columnheader";
  }
  return undefined;
}

function inputRole(input: HTMLInputElement): string | undefined {
  // `type` is normalized: a missing or unknown type reads as "text".
  const suggestions = input.hasAttribute("list");
  switch (input.type) {
    case "button":
    case "image":
    case "reset":
    case "submit":
      return "button";
    case "checkbox":
      return "checkbox";
    case "radio":
      return "radio";
    case "range":
      return "slider";
    case "number":
      return "spinbutton";
    case "search":
      return suggestions ? "combobox" : "searchbox";
    case "email":
    case "password":
    case "tel":
    case "text":
    case "url":
      return suggestions ? "combobox" : "textbox";
    default:
      // color, date, file, hidden, time and the like have no ARIA role.
      return undefined;
  }
}

function hasAuthorName(element: Element): boolean {
  return Boolean(
    attribute(element, "aria-label") ??
    attribute(element, "aria-labelledby") ??
    attribute(element, "title"),
  );
}

function isFocusable(element: Element): boolean {
  if (element.hasAttribute("tabindex")) return true;
  if (is(element, "a") || is(element, "area")) return element.hasAttribute("href");
  if (is(element, "input")) return element.type !== "hidden" && !element.disabled;
  if (is(element, "button") || is(element, "select") || is(element, "textarea")) {
    return !element.disabled;
  }
  return false;
}
