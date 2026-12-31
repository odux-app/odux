import { resolve } from "@odux/engine-core";
import { describe, expect, it } from "vitest";
import { mount, render } from "../../test/render.ts";
import { domCandidateProvider } from "../candidates/candidates.ts";
import { captureFingerprint } from "../capture/capture.ts";
import { drawnControl } from "./component.ts";
import { readSignals } from "./signals.ts";

// Shoelace 2.20.1's components as a browser has them, written as
// declarative shadow DOM, their styles left out: what the benchmark's
// shoelace-articles page holds, from the docs' own examples. The element a
// PM picks is the component's own, `<sl-button>`, which is what a click on
// the page reports as its target, not the `<button>` it draws.

const gear = `<svg viewBox="0 0 16 16"><path d="M8 4.754a3.246 3.246 0 1 0 0 6.492"/></svg>`;
const arrow = `<svg viewBox="0 0 16 16"><path d="M8 3a5 5 0 1 1-4.546 2.914"/></svg>`;

/** `<sl-icon-button name="gear" label="Settings">`: its name and its icon are inside its shadow root. */
const iconButton = (label: string, extra = "") =>
  `<sl-icon-button name="gear" label="${label}" ${extra}><template shadowrootmode="open">` +
  `<button part="base" class="icon-button" type="button" role="button" aria-label="${label}">` +
  `<sl-icon class="icon-button__icon" aria-hidden="true" name="gear">` +
  `<template shadowrootmode="open">${gear}</template></sl-icon></button>` +
  `</template></sl-icon-button>`;

/** `<sl-button>Preview</sl-button>`: its label is in the page, slotted into the button it draws. */
const button = (content: string, extra = "") =>
  `<sl-button variant="primary" ${extra}><template shadowrootmode="open">` +
  `<button part="base" class="button button--primary" type="button" role="button">` +
  `<slot name="prefix" part="prefix"></slot><slot part="label"></slot>` +
  `<slot name="suffix" part="suffix"></slot></button></template>${content}</sl-button>`;

/** A card of the side column: a title and a Settings icon button above, a Preview button below. */
const card = (title: string, marks = { settings: "", preview: "" }) =>
  `<sl-card class="card-header card-footer"><template shadowrootmode="open">` +
  `<div part="base" class="card"><slot name="header"></slot><slot></slot>` +
  `<slot name="footer"></slot></div></template>` +
  `<div slot="header"><strong>${title}</strong>${iconButton("Settings", marks.settings)}</div>` +
  `<p>How ${title.toLowerCase()} work.</p>` +
  `<div slot="footer">${button("Preview", marks.preview)}</div></sl-card>`;

const sideColumn = (marked: number, mark: "settings" | "preview") =>
  `<aside>${["Refunds", "Invoices and receipts", "Payment methods"]
    .map((title, i) =>
      card(title, { settings: "", preview: "", [mark]: i === marked ? "data-target" : "" }),
    )
    .join("")}</aside>`;

describe("a web component read as the control it draws", () => {
  it("reads Shoelace's icon button as the button it draws, named and with its icon", async () => {
    const settings = await render(`<main>${iconButton("Settings", "data-target")}</main>`);
    const signals = readSignals(settings, {});
    expect(signals.role).toBe("button");
    expect(signals.accessibleName).toBe("Settings");
    expect(signals.icon).toBe("gear");
    // Named, so the icon is kept beside the name, never scored.
    expect(captureFingerprint(settings)).toMatchObject({
      signals: { role: "button", accessibleName: "Settings" },
      labelledIcon: "gear",
    });
  });

  it("reads a Shoelace button by the label slotted into the button it draws", async () => {
    const preview = await render(`<main>${button("Preview", "data-target")}</main>`);
    const signals = readSignals(preview, {});
    expect(signals.role).toBe("button");
    expect(signals.accessibleName).toBe("Preview");
    expect(signals.textNormalized).toBe("preview");
  });

  it("keeps the icon slotted into a toolbar's button, which the button it draws holds only a slot for", async () => {
    // Shoelace's toolbar example: Undo is an <sl-icon label="Undo"> in an
    // <sl-button>, so the button it draws is named by the icon it shows
    // through its slot, and the icon is the component's own content.
    const undo = await render(
      `<main>${button(
        `<sl-icon name="arrow-counterclockwise" label="Undo" role="img" aria-label="Undo">` +
          `<template shadowrootmode="open">${arrow}</template></sl-icon>`,
        "data-target",
      )}</main>`,
    );
    expect(captureFingerprint(undo)).toMatchObject({
      signals: { role: "button", accessibleName: "Undo" },
      labelledIcon: "arrow-counterclockwise",
    });
  });

  it("leaves the button a component draws out of the candidates, so the two never read as twins", async () => {
    const container = await mount(`<main>${button("Preview")}</main>`);
    const host = container.querySelector("sl-button");
    const drawn = host?.shadowRoot?.querySelector("button");
    const handles = Array.from(domCandidateProvider(document).candidates(), ({ handle }) => handle);
    expect(handles).toContain(host);
    expect(handles).not.toContain(drawn);
  });

  it("tells one card's Settings from the next card's by its card, and finds it once the card moves", async () => {
    // Each card's Settings read as nothing: no role, name, text or icon. So
    // 41 elements of Shoelace's article editor were its twins, the step
    // showed only by following its CSS selector, and once the card moved,
    // the selector led to another card's.
    const settings = await render(sideColumn(1, "settings"));
    const captured = captureFingerprint(settings);
    expect(captured.twins).toBe(2);
    // The card is its record, by what it shows.
    expect(captured.signals.row?.content).toBeDefined();
    const ownCard = settings.closest("sl-card");
    ownCard?.parentElement?.append(ownCard);
    const outcome = resolve(captured, domCandidateProvider(document));
    expect(outcome).toMatchObject({ status: "resolved", tier: "exact" });
    expect(outcome.status === "resolved" && outcome.match.candidate.handle).toBe(settings);
    expect(outcome.status === "resolved" && outcome.followed).toBeUndefined();
  });

  it("no longer takes the footer round a Preview button for its twin", async () => {
    // The footer's <div> showed Preview too and had no role either, so it
    // read as the button did, and the button was its own record: every
    // card's showed the same one. Read as a button, the twins are the other
    // cards' buttons, and the card is the record.
    const preview = await render(sideColumn(1, "preview"));
    const captured = captureFingerprint(preview);
    expect(captured.twins).toBe(2);
    expect(captured.signals.row?.depth).toBeGreaterThan(0);
    const ownCard = preview.closest("sl-card");
    ownCard?.parentElement?.prepend(ownCard);
    const outcome = resolve(captured, domCandidateProvider(document));
    expect(outcome.status === "resolved" && outcome.match.candidate.handle).toBe(preview);
    expect(outcome.status === "resolved" && outcome.followed).toBeUndefined();
  });
});

describe("a web component that stands for no control", () => {
  it("keeps a role of its own", async () => {
    const tab = await render(
      `<my-tab role="tab" data-target><template shadowrootmode="open">` +
        `<button part="base">General</button></template></my-tab>`,
    );
    expect(drawnControl(tab)).toBeUndefined();
    expect(readSignals(tab, {}).role).toBe("tab");
  });

  it("stands for neither of two controls it draws, as a pager draws Previous and Next", async () => {
    const pager = await render(
      `<my-pager data-target><template shadowrootmode="open">` +
        `<button part="previous">Previous</button><button part="next">Next</button>` +
        `</template></my-pager>`,
    );
    expect(drawnControl(pager)).toBeUndefined();
    expect(readSignals(pager, {}).role).toBeUndefined();
  });

  it("is no button where a team moved its own button into a component", async () => {
    // A team that makes a part of its page a web component moves its own
    // markup into the shadow root, as the benchmark's shadow-dom mutation
    // does. The Save it moved is still the step, and has no part: a part is
    // what a component draws itself and lets the page style.
    const container = await mount(`<form><button class="btn btn-primary">Save</button></form>`);
    const save = container.querySelector("button");
    if (!save) throw new Error("No Save button");
    const captured = captureFingerprint(save);
    const host = document.createElement("app-part");
    host.style.display = "block";
    save.replaceWith(host);
    host.attachShadow({ mode: "open" }).append(save);
    expect(drawnControl(host)).toBeUndefined();
    const outcome = resolve(captured, domCandidateProvider(document));
    expect(outcome.status === "resolved" && outcome.match.candidate.handle).toBe(save);
  });

  it("leaves its control a candidate where it draws no box of its own", async () => {
    // With display: contents, the component isn't a candidate, so the button
    // it draws is the one on screen to point at.
    const container = await mount(`<main>${button("Preview", `style="display: contents"`)}</main>`);
    const drawn = container.querySelector("sl-button")?.shadowRoot?.querySelector("button");
    const handles = Array.from(domCandidateProvider(document).candidates(), ({ handle }) => handle);
    expect(handles).toContain(drawn);
  });
});
