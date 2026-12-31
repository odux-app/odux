import { resolve, signature, type ResolveOutcome } from "@odux/engine-core";
import type { Fingerprint } from "@odux/flow-schema";
import { describe, expect, it } from "vitest";
import { the, verdict } from "../../test/anchoring.ts";
import { mount } from "../../test/render.ts";
import { domCandidateProvider } from "./candidates.ts";
import { captureFingerprint } from "../capture/capture.ts";
import { findThroughWrapper, throughWrapper } from "./recorded-selectors.ts";

// A redesign that rewords a step's label and wraps the element in a new one,
// a tooltip trigger, leaves the engine nothing to settle the step on but the
// selectors recorded at capture, and the wrapper breaks all three as
// recorded. On the benchmark's fixtures the engine showed nothing on 28
// such looks, where Playwright's, Selenium IDE's or Cypress's locator found
// 17 (ODUX-51). The CSS selector is now read through the wrapper (ODUX-165),
// and what that reading would find once the step is gone is remembered at
// capture, so it is never followed. Each page is cut from one of the
// fixtures.

/** What the engine shows, and whether it's flagged for the author. */
function shown(outcome: ResolveOutcome<Element>): string {
  if (outcome.status !== "resolved") return outcome.reason;
  const flag = outcome.followed ? `, flagged by ${outcome.followed.selector}` : "";
  return `${verdict(outcome) ?? "an element with no data-name"}${flag}`;
}

const look = (fingerprint: Fingerprint) => resolve(fingerprint, domCandidateProvider(document));
const lookOf = (element: Element) => signature(captureFingerprint(element).signals);

/** The element wrapped in a tooltip trigger, as a redesign wraps it. */
function wrap(element: Element): void {
  const wrapper = document.createElement("span");
  wrapper.className = "tooltip-trigger";
  element.replaceWith(wrapper);
  wrapper.append(element);
}

describe("Bootstrap's dashboard sidebar", () => {
  // The main links, then the saved reports, each a link in a list item.
  // Orders' CSS selector names its list item by its place, since every item
  // looks alike: `li.nav-item:nth-child(2) > a.nav-link…`.
  const item = (name: string, dataName: string) =>
    `<li class="nav-item"><a class="nav-link d-flex align-items-center gap-2" href="#${dataName}" data-name="${dataName}">${name}</a></li>`;
  const sidebar = `
    <nav class="sidebar" aria-label="Sidebar">
      <ul class="nav flex-column">
        ${item("Dashboard", "dashboard")}${item("Orders", "orders")}${item("Products", "products")}${item("Customers", "customers")}
      </ul>
      <h6 class="sidebar-heading">Saved reports</h6>
      <ul class="nav flex-column mb-auto">
        ${item("Current month", "current-month")}${item("Last quarter", "last-quarter")}
      </ul>
    </nav>`;

  const capture = async () => {
    const container = await mount(sidebar);
    const orders = the("[data-name=orders]", container);
    const fingerprint = captureFingerprint(orders);
    expect(fingerprint.signals.recordedSelectors?.css).toBe(
      "li.nav-item:nth-child(2) > a.nav-link.d-flex.align-items-center.gap-2",
    );
    return { container, orders, fingerprint };
  };

  it("shows Orders, reworded Order history and wrapped, by its CSS selector read through the wrapper, flagged", async () => {
    const { container, orders, fingerprint } = await capture();
    orders.textContent = "Order history";
    wrap(orders);
    // As recorded, the selector now finds Last quarter, the second item of
    // the saved reports, which capture remembered, and both paths count the
    // level the wrapper added. The engine before this showed nothing.
    const css = fingerprint.signals.recordedSelectors?.css ?? "";
    expect(the(css, container).getAttribute("data-name")).toBe("last-quarter");
    expect(shown(look(fingerprint))).toBe("orders, flagged by css");
  });

  it("shows Orders wrapped and not reworded on its score, with no flag, as before", async () => {
    // A wrapper on its own costs nothing: no selector is asked.
    const { orders, fingerprint } = await capture();
    wrap(orders);
    expect(shown(look(fingerprint))).toBe("orders");
  });
});

describe("Django's changelist search", () => {
  // The search box is named Search by the image in its label, and the
  // Search button beside it is an input with no class, so its CSS selector
  // is its place: `input:nth-child(3)`. Wrapped, the wrapper takes that
  // place and the button is inside it.
  const toolbar = `
    <div id="toolbar"><form id="changelist-search" method="get">
      <div>
        <label for="searchbar"><img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16'/%3E" alt="Search"></label>
        <input type="text" size="40" name="q" id="searchbar" data-name="search-box">
        <input type="submit" value="Search" data-name="search">
      </div>
    </form></div>`;
  // A filter form beside the content, each field's input in a div of its
  // own: the third field's checkbox is alone in the form's third child.
  const filters = `
    <aside>
      <form class="filters" aria-label="Filter invoices">
        <div class="field"><input type="text" name="customer" aria-label="Customer"></div>
        <div class="field"><input type="text" name="number" aria-label="Invoice number"></div>
        <div class="field"><input type="checkbox" name="paid" aria-label="Paid only" data-name="paid-only"></div>
        <button type="submit" data-name="apply">Apply filters</button>
      </form>
    </aside>`;
  const page = (aside = "") => `
    <main>
      <div id="content"><div id="content-main">
        <a href="#add" class="addlink" data-name="add">Add invoice</a>
        ${toolbar}
      </div></div>
      ${aside}
    </main>`;

  it("shows Search, reworded Find and wrapped, by the place the wrapper holds, flagged", async () => {
    const container = await mount(page());
    const button = the("[data-name=search]", container);
    const fingerprint = captureFingerprint(button);
    expect(fingerprint.signals.recordedSelectors?.css).toBe("input:nth-child(3)");
    button.setAttribute("value", "Find");
    wrap(button);
    expect(container.querySelector("input:nth-child(3)")).toBeNull();
    expect(shown(look(fingerprint))).toBe("search, flagged by css");
  });

  it("shows nothing once Search is removed, never the checkbox the wrapper's place would find", async () => {
    // Read through a wrapper, the selector is `:nth-child(3) >
    // input:only-child`, which the filter form's third field matches. It
    // sits beside the content, so it isn't among the elements around the
    // step that capture remembers, and a checkbox scores far from a button.
    // Capture remembers it as what that reading finds once the step is
    // gone, so it isn't followed.
    const container = await mount(page(filters));
    const paidOnly = the("[data-name=paid-only]", container);
    const fingerprint = captureFingerprint(the("[data-name=search]", container));
    expect(fingerprint.lookalikes).toContain(lookOf(paidOnly));
    the("[data-name=search]", container).remove();
    expect(findThroughWrapper(document, "input:nth-child(3)")).toBe(paidOnly);
    expect(look(fingerprint).status).toBe("abstained");
    // Captured without it remembered, the step would show there, flagged:
    // the cost the remembering designs out.
    const older: Fingerprint = {
      ...fingerprint,
      lookalikes: fingerprint.lookalikes?.filter((one) => one !== lookOf(paidOnly)) ?? [],
    };
    expect(shown(look(older))).toBe("paid-only, flagged by css");
  });

  it("shows nothing once Search is removed, never a second form's input that reading matches", async () => {
    // Two forms below each put their third field's input alone in a div, so
    // the reading matches both, and capture remembers only the first. The
    // engine follows that reading past its first match only to its own best
    // candidate, which neither input is (ODUX-228). Walking on to the first
    // match it may take showed the second form's checkbox, flagged.
    const exportForm = filters
      .replace("Filter invoices", "Export options")
      .replace(/name="customer"[^>]*>/, 'name="from" aria-label="From">')
      .replace(/name="number"[^>]*>/, 'name="to" aria-label="To">')
      .replace(/data-name="paid-only"/, 'data-name="with-totals"')
      .replace(/aria-label="Paid only"/, 'aria-label="With totals"')
      .replace(/data-name="apply"/, 'data-name="export"');
    const container = await mount(page(`${filters}${exportForm}`));
    const fingerprint = captureFingerprint(the("[data-name=search]", container));
    expect(fingerprint.lookalikes).not.toContain(lookOf(the("[data-name=with-totals]", container)));
    the("[data-name=search]", container).remove();
    expect(look(fingerprint).status).toBe("abstained");
  });
});

describe("Shoelace's article form", () => {
  // A web component's own element has no class, so Save's CSS selector is
  // its tag and its place, `sl-button:nth-child(2)`. The toolbar's Redo is
  // a button alone in its tooltip, the second in its group, so the reading
  // through a wrapper, `:nth-child(2) > sl-button:only-child`, finds it
  // before Save once a release wraps Save (the benchmark's
  // shoelace-articles, ODUX-228).
  const button = (content: string, mark = "") =>
    `<sl-button ${mark}><template shadowrootmode="open">` +
    `<button part="base" class="button" type="button" role="button">` +
    `<slot part="label"></slot></button></template>${content}</sl-button>`;
  const icon = (name: string, label: string) =>
    `<sl-icon name="${name}" label="${label}" role="img" aria-label="${label}">` +
    `<template shadowrootmode="open"><svg viewBox="0 0 16 16"><path d="M${label.length} 3h8"/></svg>` +
    `</template></sl-icon>`;
  const form = `
    <main>
      <sl-button-group label="History">
        <sl-tooltip content="Undo">${button(icon("arrow-counterclockwise", "Undo"))}</sl-tooltip>
        <sl-tooltip content="Redo">${button(icon("arrow-clockwise", "Redo"), 'data-name="redo"')}</sl-tooltip>
      </sl-button-group>
      <div class="actions">
        ${button("Discard changes", 'data-name="discard"')}
        ${button("Save changes", 'data-name="save"')}
      </div>
    </main>`;

  it("shows Save, reworded Save article and wrapped, flagged, as the best candidate the reading matches", async () => {
    const container = await mount(form);
    const save = the("[data-name=save]", container);
    const fingerprint = captureFingerprint(save);
    expect(fingerprint.signals.recordedSelectors?.css).toBe("sl-button:nth-child(2)");
    save.textContent = "Save article";
    wrap(save);
    // The reading finds Redo first, which capture remembered, so as before
    // the selector alone takes nothing.
    expect(findThroughWrapper(document, "sl-button:nth-child(2)")).toBe(
      the("[data-name=redo]", container),
    );
    expect(shown(look(fingerprint))).toBe("save, flagged by css");
  });

  it("shows nothing once Save is removed, never Redo, which the reading finds first", async () => {
    const container = await mount(form);
    const fingerprint = captureFingerprint(the("[data-name=save]", container));
    the("[data-name=save]", container).remove();
    expect(look(fingerprint).status).toBe("abstained");
  });
});

describe("Flowbite's users table pagination", () => {
  // Previous and Next look alike, so Next's CSS selector is its place
  // among them. The bar that holds them is the second child of the footer.
  const classes =
    "inline-flex items-center justify-center flex-1 px-3 py-2 text-sm font-medium text-white rounded-lg bg-primary-700";
  const footer = `
    <div class="sticky bottom-0 flex items-center justify-between p-4">
      <span class="text-sm">Showing 1-20 of 2290</span>
      <div class="flex items-center space-x-3">
        <a href="#previous" class="${classes}" data-name="previous">Previous</a>
        <a href="#next" class="${classes}" data-name="next">Next</a>
      </div>
    </div>`;

  it("shows Next, reworded Next page and wrapped, and never Previous, whose bar holds the wrapper's place too", async () => {
    const container = await mount(footer);
    const next = the("[data-name=next]", container);
    const fingerprint = captureFingerprint(next);
    const css = fingerprint.signals.recordedSelectors?.css ?? "";
    expect(css).toMatch(/:nth-child\(2\)$/);
    next.textContent = "Next page";
    wrap(next);
    // Read without `:only-child`, the place finds Previous first: its bar
    // is the footer's second child, and Previous a child of it.
    const placed = throughWrapper(css).at(-1);
    const loose = placed?.replace(":only-child", "") ?? "";
    expect(the(loose, container).getAttribute("data-name")).toBe("previous");
    expect(shown(look(fingerprint))).toBe("next, flagged by css");
  });
});
