import type { Signals } from "@odux/flow-schema";
import {
  attribute,
  elementById,
  is,
  isElement,
  isText,
  renderedChildren,
  styleOf,
} from "../dom/dom.ts";
import { ariaRole } from "./role.ts";

// The accessible name a screen reader announces, following W3C accname 1.2
// (https://www.w3.org/TR/accname-1.2/) for the cases real apps hit. Comments
// name the step each rule comes from. Where browsers part from the spec, this
// follows Chromium, and the tests check every fixture against Chromium's own
// accessibility tree.
//
// Left out on purpose:
// - CSS generated content (::before, ::after). It costs a style lookup per
//   pseudo-element, and on icon fonts it yields private-use code points.
// - aria-describedby, which feeds the description, not the name.

/** Roles that take their name from their content when nothing else names them. */
const nameFromContent = new Set(
  (
    "button cell checkbox columnheader gridcell heading link menuitem menuitemcheckbox " +
    "menuitemradio option radio rowheader switch tab term tooltip treeitem"
  ).split(" "),
);

/** Roles a title never names, though aria-label still does. */
const noTitleName = new Set(
  (
    "caption code deletion emphasis generic insertion mark none paragraph presentation " +
    "strong subscript superscript term time"
  ).split(" "),
);

/** Range roles, whose value stands in for them inside another element's name. */
const rangeRoles = new Set(["meter", "progressbar", "scrollbar", "slider", "spinbutton"]);

/** HTML elements named by a child: a <fieldset> by its <legend>, a <table> by its <caption>. */
const captionedBy: Partial<Record<string, string>> = { fieldset: "legend", table: "caption" };

/** Where the computation is, beyond which element it's on. */
interface Context {
  /**
   * Reached through another element: its content, its <label> or its
   * aria-labelledby. False only for the element whose name is asked for.
   */
  readonly recursing: boolean;
  /** Inside an aria-labelledby traversal, which never follows aria-labelledby again (2B). */
  readonly inLabelledBy: boolean;
  /** The traversal started at a hidden aria-labelledby target, so hidden content counts (2A). */
  readonly includeHidden: boolean;
}

/**
 * The element's accessible name with whitespace collapsed, or undefined when
 * it has none. Case is kept: how names compare is the scorer's business.
 *
 * Whether the element itself is visible is the caller's question. This
 * returns the name it has, hidden or not.
 */
export function computeAccessibleName(element: Element): Signals["accessibleName"] {
  // Elements whose label or content is being read right now. Meeting one
  // again means a loop, such as a <label> that contains its own control:
  // <label>Remind me every <input> days</label> names the input
  // "Remind me every days".
  const inProgress = new Set<Element>();

  const nameOf = (node: Element, context: Context): string => {
    const style = styleOf(node);
    // 2A: hidden content is skipped.
    if (context.recursing && !context.includeHidden) {
      if (style?.display === "none" || node.getAttribute("aria-hidden") === "true") return "";
      // visibility is inherited, but a child can make itself visible again.
      if (style?.visibility === "hidden" || style?.visibility === "collapse") {
        return contentOf(node, context, false);
      }
    }
    if (inProgress.has(node)) return "";

    // 2B: aria-labelledby wins over everything, in the order of its ids. A
    // hidden target still counts, hidden content and all: hiding a heading
    // that only exists to name a dialog is the usual way to do it.
    if (!context.inLabelledBy) {
      const ids = attribute(node, "aria-labelledby")?.split(/\s+/) ?? [];
      const text = ids
        .map((id) => elementById(node, id))
        .filter(isElement)
        .map((target) =>
          nameOf(target, {
            recursing: true,
            inLabelledBy: true,
            includeHidden: context.includeHidden || isHiddenInTree(target),
          }),
        )
        .join(" ");
      if (text.trim()) return text;
    }

    const role = ariaRole(node);
    // 2C: a control inside another element's name contributes its value:
    // "Show [25] per page".
    if (context.recursing) {
      const value = embeddedValue(node, role);
      if (value !== undefined) return value;
    }

    // 2D: aria-label
    const label = attribute(node, "aria-label");
    if (label) return label;

    inProgress.add(node);
    const text = fromHtmlOrContent(node, role, context);
    inProgress.delete(node);
    return text;
  };

  const fromHtmlOrContent = (node: Element, role: string | undefined, context: Context): string => {
    // 2E: what HTML itself provides: <label>, alt, a button's value,
    // <legend>, an svg's <title>.
    const native = nativeName(node, context);
    if (native.trim()) return native;

    // 2F and 2H: content, for roles that allow it and for anything reached
    // while reading another element's content or label.
    if (context.recursing || takesNameFromContent(node, role)) {
      const content = contentOf(node, context, true);
      if (content.trim()) return content;
    }

    // 2I: the tooltip is the last resort.
    return noTitleName.has(role ?? "") ? "" : (attribute(node, "title") ?? "");
  };

  const nativeName = (node: Element, context: Context): string => {
    // <label for> and wrapping labels both show up in `labels`, which only
    // labelable elements (input, select, textarea, button, …) have.
    const labels = (node as Partial<Pick<HTMLInputElement, "labels">>).labels;
    if (labels?.length) {
      const text = Array.from(labels, (label) => captionText(label, context)).join(" ");
      if (text.trim()) return text;
    }
    if (is(node, "input")) {
      switch (node.type) {
        case "button":
          return node.value;
        // The browser's default label is localized; this one isn't, so the
        // same button matches whatever language the browser speaks.
        case "submit":
          return node.value || "Submit";
        case "reset":
          return node.value || "Reset";
        case "image":
          return (
            attribute(node, "alt") ??
            attribute(node, "value") ??
            attribute(node, "title") ??
            "Submit"
          );
        default:
          return attribute(node, "title") ?? node.placeholder;
      }
    }
    if (is(node, "textarea")) return attribute(node, "title") ?? node.placeholder;
    if (is(node, "img") || is(node, "area")) return node.getAttribute("alt") ?? "";
    // An svg's <title> is never rendered, so it can't be skipped as hidden.
    if (node.localName === "svg") {
      return (
        Array.from(node.children).find((child) => child.localName === "title")?.textContent ?? ""
      );
    }
    const captionTag = captionedBy[node.localName];
    const caption = captionTag && Array.from(node.children).find((c) => c.localName === captionTag);
    return caption ? captionText(caption, context) : "";
  };

  /** A <label>, <legend> or <caption>. Unlike an aria-labelledby target, a hidden one doesn't count. */
  const captionText = (caption: Element, context: Context): string =>
    !context.includeHidden && isHiddenInTree(caption)
      ? ""
      : nameOf(caption, { ...context, recursing: true });

  const contentOf = (node: Element, context: Context, ownTextVisible: boolean): string => {
    let text = "";
    for (const child of Array.from(renderedChildren(node))) {
      if (isText(child)) {
        if (ownTextVisible) text += child.data;
      } else if (is(child, "br")) {
        text += " ";
      } else if (isElement(child)) {
        const name = nameOf(child, { ...context, recursing: true });
        // Anything but plain inline content is a separate word on screen:
        // <div>Save</div><div>draft</div> reads "Save draft", not
        // "Savedraft". That includes inline-block and display: contents,
        // which is what a <slot> is.
        text += styleOf(child)?.display === "inline" ? name : ` ${name} `;
      }
    }
    return text;
  };

  const name = nameOf(element, { recursing: false, inLabelledBy: false, includeHidden: false });
  return name.replace(/\s+/g, " ").trim() || undefined;
}

function takesNameFromContent(node: Element, role: string | undefined): boolean {
  // A row is named by its cells only in an interactive grid, where it can be
  // focused and selected. A row of a plain table has no name.
  if (role === "row") return node.closest("[role=grid],[role=treegrid]") !== null;
  // <summary> has no ARIA role, but browsers read its text as its name.
  return nameFromContent.has(role ?? "") || is(node, "summary");
}

/** The value a control contributes to the name of an element around it (2C), or undefined if it isn't one. */
function embeddedValue(node: Element, role: string | undefined): string | undefined {
  if (role === "textbox" || role === "searchbox" || role === "combobox" || role === "listbox") {
    if (is(node, "select")) {
      return Array.from(node.selectedOptions, (option) => option.text).join(" ");
    }
    return is(node, "input") || is(node, "textarea") ? node.value : undefined;
  }
  if (role && rangeRoles.has(role)) {
    return (
      attribute(node, "aria-valuetext") ??
      attribute(node, "aria-valuenow") ??
      (is(node, "input") ? node.value : undefined)
    );
  }
  return undefined;
}

/**
 * Hidden from everyone: no box because it or an ancestor is display: none,
 * visibility: hidden, or inside aria-hidden="true". Only asked about labels,
 * captions and aria-labelledby targets, so walking up costs little.
 */
function isHiddenInTree(element: Element): boolean {
  const visibility = styleOf(element)?.visibility;
  return (
    element.getClientRects().length === 0 ||
    visibility === "hidden" ||
    visibility === "collapse" ||
    element.closest('[aria-hidden="true"]') !== null
  );
}
