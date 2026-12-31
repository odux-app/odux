import { resolve, type CandidateProvider, type ResolveOutcome } from "@odux/engine-core";
import type { Fingerprint } from "@odux/flow-schema";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { the } from "../../test/anchoring.ts";
import { invoicesApp } from "../../test/invoices-app.ts";
import { mount, render } from "../../test/render.ts";
import { domCandidateProvider } from "./candidates.ts";
import { captureFingerprint } from "../capture/capture.ts";
import { nearestStatedRoute } from "../route/route-attribute.ts";

// Real pages, walked. Each fixture marks the elements it cares about with
// data-name and lists the ones that must come back as candidates, in order.
// Unnamed elements, such as a fixture's wrappers, are ignored either way.

interface Fixture {
  /** The real-world situation it covers. */
  case: string;
  html: string;
  candidates: string[];
}

const provider = domCandidateProvider(document);

/** The data-name of every candidate inside `container`, including its shadow roots and iframes. */
function namedCandidates(container: Element): string[] {
  return Array.from(provider.candidates())
    .filter(({ handle }) => isInside(container, handle))
    .flatMap(({ handle }) => handle.getAttribute("data-name") ?? []);
}

/** Whether `element` sits inside `container`, climbing out of shadow roots and iframes. */
function isInside(container: Element, element: Element): boolean {
  for (let node: Node | null = element; node; node = above(node)) {
    if (node === container) return true;
  }
  return false;
}

function above(node: Node): Node | null {
  const parent = node.parentNode;
  if (parent?.nodeType === 11) return (parent as ShadowRoot).host;
  if (parent?.nodeType === 9) return (parent as Document).defaultView?.frameElement ?? null;
  return parent;
}

function check(fixtures: Fixture[]) {
  for (const fixture of fixtures) {
    it(fixture.case, async () => {
      const container = await mount(fixture.html);
      expect(namedCandidates(container)).toEqual(fixture.candidates);
    });
  }
}

function verdict(outcome: ResolveOutcome<Element>): string | null {
  return outcome.status === "resolved"
    ? outcome.match.candidate.handle.getAttribute("data-name")
    : outcome.reason;
}

const rendering: Fixture[] = [
  {
    case: "includes every element that renders, whatever its role",
    html: `<div data-name="row"><span data-name="label">Total</span><button data-name="pay">Pay now</button></div>`,
    candidates: ["row", "label", "pay"],
  },
  {
    case: "leaves out the hidden copy of a responsive navigation",
    html: `
      <nav data-name="desktop nav"><a href="/settings" data-name="desktop link">Settings</a></nav>
      <nav style="display: none" data-name="mobile nav"><a href="/settings" data-name="mobile link">Settings</a></nav>`,
    candidates: ["desktop nav", "desktop link"],
  },
  {
    case: "leaves out a panel hidden with the hidden attribute",
    html: `<div hidden data-name="panel"><button data-name="save">Save</button></div>`,
    candidates: [],
  },
  {
    case: "leaves out a closed dialog, and includes it once open",
    html: `
      <dialog data-name="closed"><button data-name="closed button">Close</button></dialog>
      <dialog open data-name="open"><button data-name="open button">Close</button></dialog>`,
    candidates: ["open", "open button"],
  },
  {
    case: "leaves out what a closed <details> folds away",
    html: `<details data-name="details"><summary data-name="summary">More</summary><button data-name="archive">Archive</button></details>`,
    candidates: ["details", "summary"],
  },
  {
    case: "leaves out a visibility: hidden tooltip, but not a child made visible again",
    html: `<div style="visibility: hidden" data-name="tooltip"><span data-name="hint">Hint</span><button style="visibility: visible" data-name="shown">Shown</button></div>`,
    candidates: ["shown"],
  },
  {
    case: "leaves out a display: contents wrapper, but not its children",
    html: `<div style="display: contents" data-name="wrapper"><button data-name="edit">Edit</button></div>`,
    candidates: ["edit"],
  },
  {
    case: "includes the transparent input behind a custom checkbox",
    html: `<label data-name="label"><input type="checkbox" style="opacity: 0; position: absolute" data-name="input"><span data-name="box"></span>Remember me</label>`,
    candidates: ["label", "input", "box"],
  },
  {
    case: "leaves out template, style and script contents",
    html: `<template><button data-name="template button">Add</button></template><style data-name="style">p {}</style><script type="text/plain" data-name="script">{}</script>`,
    candidates: [],
  },
];

describe("what counts as a candidate", () => {
  check(rendering);
});

describe("what counts as a candidate without checkVisibility, as in Safari before 17.4", () => {
  // Removed from this window's prototype only; iframes have their own.
  const original = Object.getOwnPropertyDescriptor(Element.prototype, "checkVisibility");
  beforeEach(() => {
    Object.defineProperty(Element.prototype, "checkVisibility", {
      value: undefined,
      configurable: true,
    });
  });
  afterEach(() => {
    if (original) Object.defineProperty(Element.prototype, "checkVisibility", original);
  });
  check(rendering);
});

describe("Shadow DOM", () => {
  check([
    {
      case: "walks an open shadow root, as in a design-system button",
      html: `<ds-button data-name="host"><template shadowrootmode="open"><button data-name="button">Save</button></template></ds-button>`,
      candidates: ["host", "button"],
    },
    {
      case: "walks shadow roots nested inside shadow roots",
      html: `
        <ds-dialog data-name="dialog host"><template shadowrootmode="open">
          <div role="dialog" data-name="dialog"><ds-button data-name="button host"><template shadowrootmode="open">
            <button data-name="button">Confirm</button>
          </template></ds-button></div>
        </template></ds-dialog>`,
      candidates: ["dialog host", "dialog", "button host", "button"],
    },
    {
      case: "counts a slotted element once, where it sits in the page",
      html: `<ds-card data-name="card"><template shadowrootmode="open"><div data-name="frame"><slot></slot></div></template><button data-name="edit">Edit</button></ds-card>`,
      candidates: ["card", "frame", "edit"],
    },
    {
      case: "leaves out a light child the shadow root doesn't slot",
      html: `<ds-icon data-name="icon"><template shadowrootmode="open"><span data-name="glyph">★</span></template><span data-name="fallback">star</span></ds-icon>`,
      candidates: ["icon", "glyph"],
    },
    {
      case: "can't see into a closed shadow root, though what it slots is still on the page",
      html: `<ds-secret data-name="host"><template shadowrootmode="closed"><button data-name="hidden">Hidden from us</button><slot></slot></template><a href="/help" data-name="slotted">Help</a></ds-secret>`,
      candidates: ["host", "slotted"],
    },
  ]);
});

describe("iframes", () => {
  check([
    {
      case: "walks a srcdoc iframe, as a rich-text editor uses",
      html: `<iframe data-name="editor" srcdoc="<p data-name='paragraph'>Hello</p>"></iframe>`,
      candidates: ["editor", "paragraph"],
    },
    {
      case: "walks a same-origin iframe with a page of its own",
      html: `<iframe data-name="help" src="/test/help-article.html"></iframe>`,
      candidates: ["help", "help button"],
    },
    {
      case: "can't see into a cross-origin iframe",
      html: `<iframe data-name="widget" src="data:text/html,<button data-name='pay'>Pay now</button>"></iframe>`,
      candidates: ["widget"],
    },
    {
      case: "leaves out the document of an iframe that doesn't render",
      html: `<iframe style="display: none" data-name="frame" srcdoc="<button data-name='button'>Go</button>"></iframe>`,
      candidates: [],
    },
  ]);
});

describe("signals", () => {
  const signalsOf = (element: Element) => {
    const candidate = Array.from(provider.candidates()).find(({ handle }) => handle === element);
    if (!candidate) throw new Error("Not a candidate");
    return candidate.signals;
  };

  it("reads the role and accessible name through the extractors", async () => {
    const close = await render(`<button data-target aria-label="Close dialog">×</button>`);
    const signals = signalsOf(close);
    expect([signals.role, signals.accessibleName]).toEqual(["button", "Close dialog"]);
  });

  it("computes the accessible name when the scorer reads it, then keeps it", async () => {
    const button = await render(`<button data-target>Save</button>`);
    const signals = signalsOf(button);
    // Read after the page was walked, so it's computed on read...
    button.setAttribute("aria-label", "Save changes");
    expect(signals.accessibleName).toBe("Save changes");
    // ...and then kept, so a report shows what was scored.
    button.setAttribute("aria-label", "Discard");
    expect(signals.accessibleName).toBe("Save changes");
    expect(signalsOf(button).accessibleName).toBe("Discard");
  });

  // The test page's own URL has a query, which the route carries whole.
  it("gives a candidate the route of the page it's on, its path and its query", async () => {
    const button = await render(`<button data-target>Pay now</button>`);
    expect(signalsOf(button).routePattern).toBe(location.pathname + location.search);
  });

  it("gives a srcdoc iframe's elements the route of the page around it", async () => {
    const bold = await render(`<iframe srcdoc="<button data-target>Bold</button>"></iframe>`);
    expect(signalsOf(bold).routePattern).toBe(location.pathname + location.search);
  });

  it("gives a same-origin iframe's elements the iframe's own path", async () => {
    const container = await mount(`<iframe src="/test/help-article.html"></iframe>`);
    const button = container.querySelector("iframe")?.contentDocument?.querySelector("button");
    if (!button) throw new Error("The help article didn't load");
    expect(signalsOf(button).routePattern).toBe("/test/help-article.html");
  });

  // The walk keeps the routes stated around the element it is at, so that
  // a step that stores one doesn't ask the browser for each of a big
  // page's 5,000 candidates (statedIn in route-attribute.ts). What it
  // keeps must be what the browser finds for the element itself.
  it("gives each candidate the route stated nearest it, as the browser finds it for that element", async () => {
    const container = await mount(`
      <header><button>Search</button></header>
      <main data-odux-route="/projects/:slug">
        <form aria-label="Project"><button>Save</button></form>
        <section data-odux-route="/projects/:slug/members">
          <button>Invite</button>
          <div><span>Nested</span></div>
        </section>
        <button>After the members</button>
        <ds-card><template shadowrootmode="open"><button>In the card</button><p data-odux-route="/projects/new"><b>Stated inside</b></p><i>After it</i></template></ds-card>
        <ds-card data-odux-route="/projects/import"><template shadowrootmode="open"><button>In a card that states</button></template></ds-card>
        <iframe srcdoc="<button>In a frame</button>"></iframe>
      </main>
      <footer><button>Help</button></footer>`);
    const all = Array.from(provider.candidates());
    const byText = (text: string) =>
      all.find(({ handle }) => handle.textContent === text)?.signals.statedRoute;
    for (const { handle, signals } of all) {
      expect(signals.statedRoute, handle.outerHTML.slice(0, 60)).toBe(nearestStatedRoute(handle));
    }
    expect(all.length).toBeGreaterThan(20);
    expect(
      container.querySelector("iframe")?.contentDocument?.querySelector("button"),
    ).not.toBeNull();
    expect(byText("Search")).toBeUndefined();
    expect(byText("Save")).toBe("/projects/:slug");
    expect(byText("Nested")).toBe("/projects/:slug/members");
    expect(byText("After the members")).toBe("/projects/:slug");
    expect(byText("In the card")).toBe("/projects/:slug");
    expect(byText("Stated inside")).toBe("/projects/new");
    expect(byText("After it")).toBe("/projects/:slug");
    expect(byText("In a card that states")).toBe("/projects/import");
    expect(all.some(({ handle }) => handle.textContent === "In a frame")).toBe(true);
    expect(byText("In a frame")).toBeUndefined();
    expect(byText("Help")).toBeUndefined();
  });
});

describe("resolving on a real page", () => {
  it("finds a design-system button inside a shadow root by its role and name", async () => {
    await mount(`
      <form aria-label="Billing details">
        <ds-button><template shadowrootmode="open"><button data-name="cancel">Cancel</button></template></ds-button>
        <ds-button><template shadowrootmode="open"><button data-name="save">Save</button></template></ds-button>
      </form>`);
    const save: Fingerprint = { signals: { role: "button", accessibleName: "Save" } };
    expect(verdict(resolve(save, provider))).toBe("save");
  });

  it("finds the link in a responsive navigation on screen, not its hidden twin", async () => {
    await mount(`
      <nav><a href="/settings" data-name="desktop">Settings</a></nav>
      <nav style="display: none"><a href="/settings" data-name="mobile">Settings</a></nav>`);
    const settings: Fingerprint = { signals: { role: "link", accessibleName: "Settings" } };
    expect(verdict(resolve(settings, provider))).toBe("desktop");
  });

  it("doesn't let the button in an embedded help article compete with the page's", async () => {
    // The help article has its own "Pay now" button, on its own route.
    await mount(`
      <button data-name="pay">Pay now</button>
      <iframe src="/test/help-article.html"></iframe>`);
    const payNow: Fingerprint = {
      signals: {
        role: "button",
        accessibleName: "Pay now",
        routePattern: location.pathname + location.search,
      },
    };
    expect(verdict(resolve(payNow, provider))).toBe("pay");
  });
});

describe("following a recorded selector", () => {
  // The engine follows a selector recorded at capture only where it would
  // otherwise show nothing. The provider looks it up as a
  // competitor's recorder does: document.querySelector, first match and all,
  // or document.evaluate for an XPath.
  const follow = (selector: string) => {
    const found = provider.follow?.("css", selector);
    return found?.handle.getAttribute("data-name") ?? undefined;
  };

  it("finds the first element that matches, as a recorder's querySelector does", async () => {
    await mount(`
      <div class="toolbar">
        <button class="btn" data-name="export">Export invoices</button>
        <button class="btn" data-name="import">Import invoices</button>
      </div>`);
    expect(follow("div.toolbar > button.btn")).toBe("export");
    const found = provider.follow?.("css", "div.toolbar > button.btn:nth-child(2)");
    // Its signals are read as every candidate's are, route included.
    expect(found?.signals).toMatchObject({
      role: "button",
      accessibleName: "Import invoices",
      routePattern: location.pathname + location.search,
    });
  });

  it("finds nothing where nothing matches, nor where what matches doesn't render", async () => {
    // A hidden copy of the navigation for small screens matches first, but
    // nobody could be pointed at it.
    await mount(`
      <nav class="mobile" style="display: none"><a class="nav-link" data-name="hidden">Users</a></nav>`);
    expect(follow("button.btn-primary")).toBeUndefined();
    expect(follow("nav.mobile > a.nav-link")).toBeUndefined();
  });

  it("finds nothing for a selector this browser can't parse, rather than throwing", async () => {
    // A fingerprint is data from a published flow, and resolving never throws.
    await mount(`<button class="btn" data-name="save">Save</button>`);
    expect(() => document.querySelector("button:has-not(.btn)")).toThrow(/not a valid selector/);
    expect(follow("button:has-not(.btn)")).toBeUndefined();
  });

  it("looks an XPath up with the browser's own evaluate, and a positional path as a CSS selector", async () => {
    const container = await mount(`
      <div class="toolbar">
        <input placeholder="Filter tasks...">
        <button data-name="status">Status</button>
        <button data-name="priority">Priority</button>
        <button data-name="hidden" style="display: none">View</button>
      </div>`);
    const captured = captureFingerprint(the("[data-name=priority]", container));
    const { positionalPath, xpath } = captured.signals.recordedSelectors ?? {};
    if (positionalPath === undefined || xpath === undefined) throw new Error("Nothing recorded");
    expect(xpath).toMatch(/^\/html\/body\/div(\[\d+\])?\/div\/button\[2\]$/);
    const follow = (name: "positionalPath" | "xpath", selector: string) =>
      provider.follow?.(name, selector)?.handle.getAttribute("data-name") ?? undefined;
    expect(follow("positionalPath", positionalPath)).toBe("priority");
    expect(follow("xpath", xpath)).toBe("priority");
    // One that finds nothing, one that finds what doesn't render, and one
    // the browser can't parse all find nothing, and none throws.
    expect(follow("xpath", xpath.replace("button[2]", "button[9]"))).toBeUndefined();
    expect(follow("xpath", xpath.replace("button[2]", "button[3]"))).toBeUndefined();
    expect(() => document.evaluate("/html/body/div[", document, null, 9, null)).toThrow();
    expect(follow("xpath", "/html/body/div[")).toBeUndefined();
    // An XPath that finds text or an attribute finds no element.
    expect(follow("xpath", `${xpath}/text()`)).toBeUndefined();
  });

  it("looks only in the page's own document, as a recorder does, not in shadow roots", async () => {
    await mount(`
      <ds-button><template shadowrootmode="open"><button class="ds-button" data-name="save">Save</button></template></ds-button>`);
    expect(follow("button.ds-button")).toBeUndefined();
  });

  it("shows the relabel case page's Save renamed Save changes, flagged", async () => {
    // cases/relabel in the benchmark: Cancel and Save in the Profile form, no
    // stable ids. Renamed, Save no longer leads Cancel by the margin, and the
    // selector a competitor recorded, by tag and classes, still finds it.
    const form = (save: string) => `
      <main><form aria-label="Profile">
        <button class="btn btn-secondary" type="button" data-name="cancel">Cancel</button>
        <button class="btn btn-primary" type="submit" data-name="save">${save}</button>
      </form></main>`;
    const container = await mount(form("Save"));
    const captured = captureFingerprint(the("[data-name=save]", container));
    expect(captured.signals.recordedSelectors?.css).toBe("button.btn.btn-primary");
    container.setHTMLUnsafe(form("Save changes"));
    const outcome = resolve(captured, provider);
    expect(verdict(outcome)).toBe("save");
    expect(outcome).toMatchObject({
      tier: "healed",
      followed: { selector: "css", failed: "ambiguous" },
    });
  });

  it("shows Bootstrap's Send message reworded Send email and restyled, flagged, by its place", async () => {
    // The dialog of the benchmark's bootstrap-dashboard: a redesign rewords
    // the button and swaps btn-primary for btn-success. The selector
    // recorded by its classes finds nothing, and the renamed button no
    // longer leads Close. It is still the second button of the footer.
    const dialog = (send: string) => `
      <div class="modal" role="dialog" aria-label="Share this dashboard">
        <div class="modal-header"><button class="btn-close" aria-label="Close" data-name="x"></button></div>
        <div class="modal-footer">
          <button class="btn btn-secondary" data-name="close">Close</button>
          ${send}
        </div>
      </div>`;
    const container = await mount(
      dialog(`<button class="btn btn-primary" data-name="send">Send message</button>`),
    );
    const captured = captureFingerprint(the("[data-name=send]", container));
    const recorded = captured.signals.recordedSelectors;
    expect(recorded?.css).toBe("button.btn.btn-primary");
    expect(recorded?.positionalPath).toMatch(/ > div:nth-child\(2\) > button:nth-child\(2\)$/);
    expect(recorded?.xpath).toMatch(/\/div\/div\[2\]\/button\[2\]$/);
    container.setHTMLUnsafe(
      dialog(`<button class="btn btn-success" data-name="send">Send email</button>`),
    );
    expect(provider.follow?.("css", "button.btn.btn-primary")).toBeUndefined();
    const outcome = resolve(captured, provider);
    expect(verdict(outcome)).toBe("send");
    expect(outcome).toMatchObject({
      tier: "healed",
      followed: { selector: "positionalPath", failed: "ambiguous" },
    });
  });

  it("finds shadcn's Status filter by its XPath once the Filter tasks input before it is removed", async () => {
    // The Tasks toolbar: an input, then the Status and Priority filters,
    // and the table's Status column header, which has the filter's name.
    // The release that drops the input makes the filters a size taller, so
    // the Status filter is healed and must lead the header, which it
    // doesn't. Its CSS selector was recorded by h-8. Its positional path
    // counted the input, and now finds Priority. Its XPath counted the
    // buttons.
    const tasks = (toolbar: string) => `
      <div class="toolbar">${toolbar}</div>
      <table><thead><tr>
        <th><button class="inline-flex h-8 -ml-3" data-name="status header">Status</button></th>
        <th><button class="inline-flex h-8 -ml-3" data-name="priority header">Priority</button></th>
      </tr></thead></table>`;
    const filters = (height: string) => `
      <button class="inline-flex ${height} border-dashed px-3" data-name="status">Status</button>
      <button class="inline-flex ${height} border-dashed px-3" data-name="priority">Priority</button>`;
    const container = await mount(
      tasks(`<input placeholder="Filter tasks..." data-name="filter">${filters("h-8")}`),
    );
    const captured = captureFingerprint(the("[data-name=status]", container));
    const { positionalPath } = captured.signals.recordedSelectors ?? {};
    if (positionalPath === undefined) throw new Error("No positional path");
    container.setHTMLUnsafe(tasks(filters("h-9")));
    expect(provider.follow?.("positionalPath", positionalPath)?.handle).toBe(
      the("[data-name=priority]", container),
    );
    const outcome = resolve(captured, provider);
    expect(verdict(outcome)).toBe("status");
    expect(outcome).toMatchObject({
      tier: "healed",
      followed: { selector: "xpath", failed: "ambiguous" },
    });
  });

  it("won't follow the selector onto Import invoices once Export is removed", async () => {
    // The selector, button.btn:nth-child(1), now finds Import, which slid
    // into Export's slot. Import sat beside Export at capture and still looks
    // as it did, so it isn't Export, and the step shows nothing.
    const toolbar = (buttons: string) =>
      `<main><div class="toolbar">${buttons}</div><h1>Invoices</h1></main>`;
    const exportButton = `<button class="btn" data-name="export">Export invoices</button>`;
    const importButton = `<button class="btn" data-name="import">Import invoices</button>`;
    const container = await mount(toolbar(exportButton + importButton));
    const captured = captureFingerprint(the("[data-name=export]", container));
    expect(captured.signals.recordedSelectors?.css).toBe("button.btn:nth-child(1)");
    container.setHTMLUnsafe(toolbar(importButton));
    expect(follow("button.btn:nth-child(1)")).toBe("import");
    // Its positional path and its XPath find Import in the slot too.
    const { positionalPath = "", xpath = "" } = captured.signals.recordedSelectors ?? {};
    expect(provider.follow?.("positionalPath", positionalPath)?.handle).toBe(
      the("[data-name=import]", container),
    );
    expect(provider.follow?.("xpath", xpath)?.handle).toBe(the("[data-name=import]", container));
    expect(resolve(captured, provider).status).toBe("abstained");
  });

  it("reads the row above a candidate at the depth the engine asks, whichever list the page's shape suggests", async () => {
    // The step's own row was recorded two levels up, at its table row, so
    // every candidate's is read there: rows are only compared at the same
    // depth.
    const container = await mount(`
      <table><tbody>
        <tr data-row-key="order-70"><td>Order 70</td><td><button data-name="refund 70">Refund</button></td></tr>
        <tr data-row-key="order-71"><td>Order 71</td><td><button data-name="refund 71">Refund</button></td></tr>
      </tbody></table>`);
    const refund = Array.from(provider.candidates()).find(
      ({ handle }) => handle === the('[data-name="refund 71"]', container),
    );
    if (!refund) throw new Error("No candidate");
    expect(provider.row?.(refund, 2)).toMatchObject({
      depth: 2,
      place: 1,
      key: { attribute: "data-row-key", value: "order-71" },
    });
    expect(provider.row?.(refund, 1)).toMatchObject({ depth: 1, place: 1, key: undefined });
    expect(provider.row?.(refund, 30)).toBeUndefined();
  });
});

describe("a big page", () => {
  /** The median of nine timed runs, after one to warm up. */
  const medianMs = (run: () => unknown) => {
    run();
    const times = Array.from({ length: 9 }, () => {
      const start = performance.now();
      run();
      return performance.now() - start;
    });
    return times.sort((a, b) => a - b)[4] ?? Infinity;
  };

  const exportInvoices: Fingerprint = {
    signals: { role: "button", accessibleName: "Export invoices" },
  };

  it("computes accessible names only for the elements that share the fingerprint's role", async () => {
    // Every other element scores 0.5 at most once its role is read, more
    // than the margin behind the export button, so its name can't matter.
    await mount(invoicesApp());
    let names = 0;
    const counting: CandidateProvider<Element> = {
      candidates: () =>
        Array.from(provider.candidates(), ({ handle, signals }) => ({
          handle,
          signals: new Proxy(signals, {
            get(target, key) {
              if (key === "accessibleName") names++;
              return Reflect.get(target, key) as unknown;
            },
          }),
        })),
    };
    const all = Array.from(provider.candidates());
    expect(all.length).toBeGreaterThan(5000);
    expect(verdict(resolve(exportInvoices, counting))).toBe("export");
    expect(names).toBe(all.filter(({ signals }) => signals.role === "button").length);
  });

  it("reads text and containers only for buttons whose names come close", async () => {
    // A captured fingerprint has every signal. Every button could come close
    // on its role, but once its name is read, none but Export can, so the
    // signals after the name are read for Export alone.
    const container = await mount(invoicesApp());
    const exportButton = container.querySelector("[data-name=export]");
    if (!exportButton) throw new Error("No export button");
    const captured = captureFingerprint(exportButton);
    const later = new Set(["containerChain", "textNormalized"]);
    const read = new Set<Element>();
    const counting: CandidateProvider<Element> = {
      candidates: () =>
        Array.from(provider.candidates(), ({ handle, signals }) => ({
          handle,
          signals: new Proxy(signals, {
            get(target, key) {
              if (typeof key === "string" && later.has(key)) read.add(handle);
              return Reflect.get(target, key) as unknown;
            },
          }),
        })),
    };
    expect(resolve(captured, counting).tier).toBe("exact");
    expect(Array.from(read, (element) => element.getAttribute("data-name"))).toEqual(["export"]);
  });

  it("resolves among 5,000+ elements in well under a frame on a laptop", async () => {
    // Measured on an M-series laptop with the CPU throttled six times, as
    // for a low-end phone (median of nine, after one to warm up):
    // - about 34 ms for a role and a name, of which walking the page is 19
    // - about 36 ms for the Export button's captured fingerprint, with every
    //   signal
    // - about 38 ms for one row's More actions button: its 400 lookalikes
    //   all come within the margin, so every signal of every row is read to
    //   find that they tie, and the recorded selector is then followed
    // - about 34 ms for a header's bell with no label, named by its icon:
    //   its role rules out all but the page's buttons before any icon is
    //   read
    // What the page's URL holds adds under 1 ms to any of these, since a
    // step's route pattern is checked once for a look, not once for each
    // candidate (engine-core's onRoute). Measured on 15 Nov 2026 with the
    // Export button's captured fingerprint (median of 15), in a run that
    // read about 5 ms above the figures here for the same code:
    // - about 40 ms with the route pattern taken out of the fingerprint
    // - about 40 ms with the page at
    //   /orders?status=open&sort=asc&page=3&utm_source=newsletter&utm_campaign=spring%20sale
    // - about 41 ms with the page at /app/#/projects/acme-website/settings
    // Checked once for each candidate, the last two took about 71 ms and
    // 56 ms.
    // Measured again on 17 Nov 2026, once a page's route carried a hash
    // with no slash and a pattern could end #/* (ODUX-127), with the same
    // fingerprint (median of 15), master and the branch in one run: 37 to
    // 41 ms on both, at /orders, at /docs#install, at
    // /mail/#settings/general with that route stated, and at
    // /gallery#/photo/3 with a pattern that ends #/*.
    // A fingerprint with no role or stable id isn't timed here, and is at or
    // over the budget, since nothing rules a candidate out before it is
    // read (ODUX-122): about 107 ms for a clickable <div> named by its text,
    // and about 51 ms for Semantic UI's Add users, a <div> named by its
    // icon, of which looking for every element's icon is 12 and checking
    // that those with one show no text is 7.
    // Following the positional path and the XPath adds nothing that shows
    // here: each is one lookup, under 0.05 ms on this page. Measured on
    // 16 Nov 2026, median of 15, twice each, against the engine before the
    // paths were followed, timed in the same session:
    // - 39 to 40 ms for the row's button unchanged, where the CSS selector
    //   finds an exact match and no path is asked, against 39 to 41 ms
    // - 38 to 40 ms once it is reworded, where all three are asked and find
    //   it, against 38 to 42 ms
    // - 40 ms once it is restyled too, where the positional path finds it,
    //   against 39 to 40 ms to show nothing
    // Finding a step's iframe before its selector adds nothing that shows
    // either (ODUX-110): one more lookup for each frame. Measured on 16 Nov
    // 2026, median of 15, four times each, against master in the same
    // session: 39 to 42 ms for the row's button, whose selector these tests
    // look up through the iframe Vitest runs them in, against 40 to 42 ms.
    // Comparing a step's name and text with the viewer's own data where
    // the author's sat, as well as with the label as captured, adds nothing
    // that shows either (ODUX-70): a look at the fingerprint before any
    // candidate is read, and for a step whose label holds the user's data,
    // a second comparison of the few candidates still in contention.
    // Measured on 20 Nov 2026, median of 15, master and the branch twice
    // each, interleaved, in a run that read about 7 ms above the figures
    // here: 41 to 47 ms for the Export button on the branch, with the
    // viewer's attributes or without, against 42 to 50 ms on master, and 44
    // to 51 ms for the row's button against 44 to 52 ms. An account menu
    // captured as Dana Kim, looked for on Kofi Mensah's page, took 43 to
    // 49 ms on the branch and 94 to 110 ms on master, where nothing matches
    // it exactly, as for a reworded button (ODUX-122).
    // A task over 50 ms is one the user can feel. Unthrottled, all three take
    // 6 to 10 ms. CI runners are slower and vary, so the bounds here only
    // catch a change that makes resolving several times slower.
    const container = await mount(invoicesApp());
    const exportButton = container.querySelector("[data-name=export]");
    const rowButton = container.querySelectorAll("button.icon-button")[200];
    if (!exportButton || !rowButton) throw new Error("No export or row button");
    expect(medianMs(() => resolve(exportInvoices, provider))).toBeLessThan(250);
    const captured = captureFingerprint(exportButton);
    expect(medianMs(() => resolve(captured, provider))).toBeLessThan(250);
    const row = captureFingerprint(rowButton);
    const outcome = resolve(row, provider);
    expect(outcome).toMatchObject({
      tier: "exact",
      followed: { selector: "css", failed: "ambiguous" },
    });
    expect(outcome.status === "resolved" && outcome.match.candidate.handle).toBe(rowButton);
    expect(medianMs(() => resolve(row, provider))).toBeLessThan(250);
    // Reworded and restyled, as a redesign leaves it: no CSS selector finds
    // it, and its place among the 400 rows still does.
    rowButton.setAttribute("aria-label", "Open menu for INV-200");
    rowButton.className = "icon-btn IconButton_base__k9Z1x";
    const redesigned = resolve(row, provider);
    expect(redesigned).toMatchObject({
      tier: "healed",
      followed: { selector: "positionalPath", failed: "ambiguous" },
    });
    expect(redesigned.status === "resolved" && redesigned.match.candidate.handle).toBe(rowButton);
    expect(medianMs(() => resolve(row, provider))).toBeLessThan(250);
  });

  it("tells a row's button from its 399 twins by its record, reading no row's place", async () => {
    // Every row's button is called More actions, as in most tables, so the
    // 400 match exactly and only their rows tell them apart. Each row is
    // asked for what it shows, which is its text hashed. None is asked
    // where it sits: a row's place counts the rows before it, and asked of
    // every row that is 80,000 rows counted, which took this step from
    // about 46 ms to about 140 ms with the CPU throttled six times.
    //
    // Measured on 15 Nov 2026, throttled six times, median of 15, twice
    // each: 40 and 41 ms by its record, and 37 and 39 ms where each row
    // also has a key. The engine before this rule, which followed the
    // recorded selector to the button, flagged, took 42 and 43 ms in the
    // same session, and the Export button 40 to 43 ms in the same runs.
    const container = await mount(
      invoicesApp().replaceAll(/More actions for INV-\d+/g, "More actions"),
    );
    const rowButton = container.querySelectorAll("button.icon-button")[200];
    if (!rowButton) throw new Error("No row button");
    const captured = captureFingerprint(rowButton);
    expect(captured.twins).toBe(399);
    expect(captured.signals.row).toMatchObject({ depth: 2, place: 200 });
    expect(captured.twinRows).toHaveLength(32);
    const asked = { rows: 0, places: 0, parts: 0 };
    const counting: CandidateProvider<Element> = {
      ...provider,
      row: (candidate, depth) => {
        asked.rows++;
        const row = provider.row?.(candidate, depth);
        return (
          row &&
          new Proxy(row, {
            get(target, key) {
              if (key === "place" || key === "index") asked.places++;
              if (key === "parts") asked.parts++;
              return Reflect.get(target, key) as unknown;
            },
          })
        );
      },
    };
    const outcome = resolve(captured, counting);
    expect(outcome).toMatchObject({ tier: "exact", chosenBy: "record" });
    expect(outcome.status === "resolved" && outcome.match.candidate.handle).toBe(rowButton);
    expect(outcome.status === "resolved" && outcome.followed).toBeUndefined();
    // Nor its parts, which are read only once no row shows what the step's did.
    expect(asked).toEqual({ rows: 400, places: 0, parts: 0 });
    expect(medianMs(() => resolve(captured, provider))).toBeLessThan(250);
  });

  it("finds a row's button among 400 by its parts once its invoice is edited and moved, counting no rows", async () => {
    // Invoice 200's number is corrected and the table sorted, so its row
    // goes to the bottom. No row shows what invoice 200's did, so each of
    // the 400 is asked for its parts, and the one that still shows Acme 200
    // and €200.00, two of its three, is invoice 200's. No row's place is
    // read. The engine before this rule read each row's content alone and
    // showed nothing.
    //
    // Measured on 18 Nov 2026, throttled six times, median of 15, against
    // the engine before it in the same session, twice each: 42 to 45 ms to
    // show it, where the engine before took 39 to 41 ms to show nothing, and
    // the same for the record edited in place, or removed. On the page
    // nobody changed no row's parts are read: 42 to 43 ms against 40 to 42,
    // where the Export button, which reads no row, took 36 to 40 against 36
    // to 37, so about 2 ms of each is the session's.
    const container = await mount(
      invoicesApp().replaceAll(/More actions for INV-\d+/g, "More actions"),
    );
    const rowButton = container.querySelectorAll("button.icon-button")[200];
    const row = rowButton?.closest("tr");
    const number = row?.querySelector("td");
    if (!rowButton || !row || !number) throw new Error("No row button");
    const captured = captureFingerprint(rowButton);
    expect(captured.signals.row?.parts).toHaveLength(3);
    number.textContent = "INV-200-A";
    row.parentElement?.append(row);
    const asked = { parts: 0, places: 0 };
    const counting: CandidateProvider<Element> = {
      ...provider,
      row: (candidate, depth) => {
        const read = provider.row?.(candidate, depth);
        return (
          read &&
          new Proxy(read, {
            get(target, key) {
              if (key === "parts") asked.parts++;
              if (key === "place" || key === "index") asked.places++;
              return Reflect.get(target, key) as unknown;
            },
          })
        );
      },
    };
    const outcome = resolve(captured, counting);
    expect(outcome).toMatchObject({ tier: "exact", chosenBy: "record" });
    expect(outcome.status === "resolved" && outcome.match.candidate.handle).toBe(rowButton);
    expect(outcome.status === "resolved" && outcome.followed).toBeUndefined();
    expect(asked).toEqual({ parts: 400, places: 0 });
    expect(medianMs(() => resolve(captured, provider))).toBeLessThan(250);
  });

  it("finds a row's button among 400 in its place on another customer's rows, once each row's button is wrapped", async () => {
    // A release puts each row's More actions in a tooltip trigger, and the
    // page shows another customer's invoices, none of which capture saw. The
    // element two levels above each button is now its cell, so each twin's
    // own row is looked for a level higher, every row is read through the
    // wrapper, and the button whose row sits where the step's sat is taken,
    // as the CSS selector takes it on the same rows unwrapped. The engine
    // before this showed nothing (ODUX-51).
    //
    // Measured on 23 Nov 2026, throttled six times, median of 15, two copies
    // of each engine taking turns, twice: 50 ms to show it, where the engine
    // before took 42 ms to show nothing. The budget is 50 ms. On the same
    // rows unwrapped both take 46 ms. With the step's record removed and
    // each button wrapped this one shows nothing in 49 ms, against 42. On
    // the author's rows unwrapped, and for the Export button, which reads no
    // row, both take 41. Of the 50 ms, the walk of the page is 21 and reading
    // each row's parts 3, so a cheaper read of the parts saves under 1 ms.
    //
    // Measured again on 25 Nov 2026, two copies of each engine, eight rounds
    // of 25 with the order rotated: 52.7 and 52.9 ms against 50.6 and 51.5
    // on master, and for the row's button by its record on the author's
    // rows, 42.2 and 44.1 against 41.2 and 42.5. The 1 to 2 ms is each of
    // the 400 twins' looks checked against the remembered lookalikes, since
    // one can match the fingerprint exactly (ODUX-174). The Export button,
    // which has no twins, took 39.8 and 40.3 against 39.4 and 40.2.
    const container = await mount(
      invoicesApp().replaceAll(/More actions for INV-\d+/g, "More actions"),
    );
    const rowButton = container.querySelectorAll("button.icon-button")[200];
    if (!rowButton) throw new Error("No row button");
    const captured = captureFingerprint(rowButton);
    container.querySelectorAll("tbody tr").forEach((row, r) => {
      const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
      let i = 0;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.nodeValue?.trim()) node.nodeValue = `Another customer ${r} ${i++}`;
      }
    });
    for (const button of container.querySelectorAll("tbody button.icon-button")) {
      const wrapper = document.createElement("div");
      wrapper.style.display = "contents";
      button.replaceWith(wrapper);
      wrapper.append(button);
    }
    const outcome = resolve(captured, provider);
    expect(outcome).toMatchObject({ tier: "exact", chosenBy: "position" });
    expect(outcome.status === "resolved" && outcome.match.candidate.handle).toBe(rowButton);
    expect(outcome.status === "resolved" && outcome.followed).toBeUndefined();
    expect(medianMs(() => resolve(captured, provider))).toBeLessThan(250);
  });
});
