import {
  fnv1a,
  resolve,
  signature,
  type ResolveOutcome,
  type UserAttributes,
} from "@odux/engine-core";
import { Fingerprint, type SignalName, type Signals } from "@odux/flow-schema";
import { signalNames } from "@odux/flow-schema/values";
import { createElement as h } from "react";
import { describe, expect, it, onTestFinished } from "vitest";
import { renderReact, settled, the, verdict } from "../../test/anchoring.ts";
import { CustomerList, customersBySurname, rowHeight } from "../../test/customer-list.ts";
import { mount, render } from "../../test/render.ts";
import { domCandidateProvider } from "../candidates/candidates.ts";
import { captureFingerprint, captureVersion } from "./capture.ts";
import { findRecorded } from "../candidates/recorded-selectors.ts";
import { parameterizeRoute } from "../route/route.ts";

// Real markup, with the element a PM picked marked data-target. Each fixture
// names its case and the value capture should store for one signal.

interface Fixture<Name extends SignalName> {
  /** The real-world situation it covers. */
  case: string;
  html: string;
  stored: Signals[Name];
}

function check<Name extends SignalName>(name: Name, fixtures: Fixture<Name>[]) {
  for (const fixture of fixtures) {
    it(fixture.case, async () => {
      const target = await render(fixture.html);
      expect(captureFingerprint(target).signals[name]).toEqual(fixture.stored);
    });
  }
}

describe("stable ids", () => {
  check("stableIds", [
    {
      case: "keeps every id a developer wrote, ours first",
      html: `<button data-odux-id="checkout-submit" data-testid="pay-button" id="pay" name="pay" data-target>Pay now</button>`,
      stored: [
        { attribute: "data-odux-id", value: "checkout-submit" },
        { attribute: "data-testid", value: "pay-button" },
        { attribute: "id", value: "pay" },
        { attribute: "name", value: "pay" },
      ],
    },
    {
      case: "leaves out the id React's useId gave a field, keeping its name",
      html: `<label for=":r1:">Email</label><input id=":r1:" name="email" data-target>`,
      stored: [{ attribute: "name", value: "email" }],
    },
    {
      case: "leaves out Angular Material's counter id, which moves when a field is added above",
      html: `<input id="mat-input-0" class="mat-mdc-input-element" data-target>`,
      stored: undefined,
    },
    {
      case: "leaves out the counter id Larkspur's UI framework gave a button, which moves to another button once one is created before it",
      html: `<button id="__button0" data-target><span id="__button0-inner"><bdi id="__button0-BDI-content">Save</bdi></span></button>`,
      stored: undefined,
    },
    {
      case: "leaves out a developer's id inside a view that framework numbered, which moves with the order a user opens views in",
      html: `<button id="__xmlview1--saveButton" data-target>Save</button>`,
      stored: undefined,
    },
    {
      case: "keeps the id a developer gave a field in an app Larkspur's launchpad runs",
      html: `<input id="application-PurchaseOrder-manage-component---detail--party-inner" aria-label="Supplier" data-target>`,
      stored: [
        {
          attribute: "id",
          value: "application-PurchaseOrder-manage-component---detail--party-inner",
        },
      ],
    },
    {
      case: "leaves out the UUID an app gave a draft in a list",
      html: `<li id="a5adc8d7-9bfd-4590-9bfb-390b9734bcc1" data-target>Untitled draft</li>`,
      stored: undefined,
    },
    {
      case: "leaves out the name a radio shares with the rest of its group",
      html: `
        <label><input type="radio" name="plan" id="plan-starter"> Starter</label>
        <label><input type="radio" name="plan" id="plan-pro" data-target> Pro</label>`,
      stored: [{ attribute: "id", value: "plan-pro" }],
    },
    {
      case: "leaves out name=commit, which Rails gives every submit button",
      html: `
        <form aria-label="New invoice">
          <input type="submit" name="commit" value="Save" data-target>
          <input type="submit" name="commit" value="Save and add another">
        </form>`,
      stored: undefined,
    },
    {
      case: "leaves out a test id every row of a table repeats",
      html: `
        <table><tbody>
          <tr data-testid="invoice-row" data-target><td>INV-1</td></tr>
          <tr data-testid="invoice-row"><td>INV-2</td></tr>
        </tbody></table>`,
      stored: undefined,
    },
    {
      case: "leaves out an id that's unique in each design-system field's shadow root, but on every field",
      html: `
        <ds-field><template shadowrootmode="open"><label for="input">Name</label><input id="input" data-target></template></ds-field>
        <ds-field><template shadowrootmode="open"><label for="input">Email</label><input id="input"></template></ds-field>`,
      stored: undefined,
    },
  ]);
});

describe("role and accessible name", () => {
  it("reads both through the same extractors as the candidates", async () => {
    const close = await render(`<button aria-label="Close dialog" data-target>×</button>`);
    const { role, accessibleName } = captureFingerprint(close).signals;
    expect([role, accessibleName]).toEqual(["button", "Close dialog"]);
  });
});

describe("container chain", () => {
  check("containerChain", [
    {
      case: "a dialog inside the main landmark, nearest first, with the dialog's title as its name",
      html: `
        <main><div role="dialog" aria-labelledby="title">
          <h2 id="title">Delete project</h2><button data-target>Delete</button>
        </div></main>`,
      stored: [{ role: "dialog", name: "Delete project" }, { role: "main" }],
    },
    {
      case: "a named navigation in the page header",
      html: `<header><nav aria-label="Main"><a href="/settings" data-target>Settings</a></nav></header>`,
      stored: [{ role: "navigation", name: "Main" }, { role: "banner" }],
    },
    {
      case: "a form named by its heading",
      html: `
        <form aria-labelledby="billing"><h2 id="billing">Billing details</h2>
          <input aria-label="Card number" data-target>
        </form>`,
      stored: [{ role: "form", name: "Billing details" }],
    },
    {
      case: "a button slotted into a design-system dialog, whose dialog role is in its shadow root",
      html: `
        <ds-dialog><template shadowrootmode="open">
          <div role="dialog" aria-label="Invite people"><slot></slot></div>
        </template><button data-target>Send invite</button></ds-dialog>`,
      stored: [{ role: "dialog", name: "Invite people" }],
    },
    {
      case: "a paragraph in a rich-text editor's iframe, inside the form around it",
      html: `<form aria-label="New post"><iframe srcdoc="<p data-target>Hello</p>"></iframe></form>`,
      stored: [{ role: "form", name: "New post" }],
    },
    {
      case: "leaves out containers that aren't landmarks, such as a toolbar",
      html: `<div role="toolbar"><button data-target>Bold</button></div>`,
      stored: undefined,
    },
  ]);
});

describe("text", () => {
  check("textNormalized", [
    {
      case: "collapses whitespace and folds case",
      html: `<button data-target>
        Save
        Changes
      </button>`,
      stored: "save changes",
    },
    {
      case: "reads the text a design-system button slots in",
      html: `<ds-button><template shadowrootmode="open"><button data-target><slot></slot></button></template>Save</ds-button>`,
      stored: "save",
    },
    {
      case: "leaves out text hidden from everyone",
      html: `<button data-target>Export<span hidden> (beta)</span><span style="visibility: hidden"> as CSV</span></button>`,
      stored: "export",
    },
    {
      case: "keeps a card's heading and first line apart",
      html: `<article data-target><h3>Project 12</h3><p>Updated 3 days ago</p></article>`,
      stored: "project 12 updated 3 days ago",
    },
    {
      case: "leaves out what the user typed into a textarea",
      html: `<label data-target>Notes <textarea>a private note</textarea></label>`,
      stored: "notes",
    },
    {
      case: "nothing for an icon button with no text",
      html: `<button aria-label="Close" data-target><svg viewBox="0 0 16 16"><path d="M2 2l12 12"></path></svg></button>`,
      stored: undefined,
    },
  ]);

  it("keeps the first 200 characters of a long card", async () => {
    const card = await render(
      `<article data-target><p>${"Lorem ipsum dolor sit amet. ".repeat(20)}</p></article>`,
    );
    const text = captureFingerprint(card).signals.textNormalized;
    expect(text).toHaveLength(200);
    expect(text?.startsWith("lorem ipsum dolor sit amet. lorem")).toBe(true);
  });

  it("isn't cut short by the indentation of a deeply nested card", async () => {
    const indent = (depth: number) => `\n${" ".repeat(4 * depth)}`;
    const nested = Array.from({ length: 30 }, (_, i) => `${indent(i)}<div>`).join("");
    const card = await render(
      `<article data-target>${nested}${indent(30)}Quarterly report${"</div>".repeat(30)}</article>`,
    );
    expect(captureFingerprint(card).signals.textNormalized).toBe("quarterly report");
  });
});

describe("class tokens", () => {
  it("filters classes the way the candidates do", async () => {
    const tab = await render(
      `<button role="tab" class="MuiTab-root Mui-selected css-1q2w3e Tabs_tab__x3Jk9" data-target>Members</button>`,
    );
    expect(captureFingerprint(tab).signals.classTokens).toEqual(["MuiTab-root", "tab"]);
  });
});

/** Three icons, drawn as the benchmark's icon-buttons case page draws them. */
const searchIcon = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6" fill="none" stroke="currentColor"/><path d="M15 15l6 6" stroke="currentColor"/></svg>`;
const bellIcon = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 17V11a6 6 0 0 1 12 0v6l2 2H4z" fill="currentColor"/><circle cx="12" cy="21" r="2" fill="currentColor"/></svg>`;
const gearIcon = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4" stroke="currentColor"/></svg>`;
/** The first element of some markup, made apart from the page. */
const made = (html: string, selector: string) => {
  const holder = document.createElement("div");
  holder.setHTMLUnsafe(html);
  return the(selector, holder);
};

/** A PNG of one pixel, as a data: URI, so no request is made for it. */
const onePixelPng =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

describe("icon", () => {
  check("icon", [
    {
      case: "the shape of an icon button's SVG, when the button has no label at all",
      html: `<button class="css-1yxmbwk" data-target>${bellIcon}</button>`,
      stored: "0dde8956",
    },
    {
      case: "Semantic UI's Add users, a <div> around an icon font's <i>",
      html: `<div class="ui icon button" data-tooltip="Add users to your feed" data-target><i class="add icon"></i></div>`,
      stored: "add icon",
    },
    {
      case: "nothing for MUI's Go to next page, a chevron its aria-label already names",
      html: `<button aria-label="Go to next page" data-target><svg viewBox="0 0 24 24"><path d="M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z"/></svg></button>`,
      stored: undefined,
    },
    {
      case: "nothing for a button with text beside its icon",
      html: `<button data-target>${bellIcon} Notifications</button>`,
      stored: undefined,
    },
    {
      case: "nothing for a split button's two icons, neither of which says which button it is",
      html: `<button data-target>${gearIcon}<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button>`,
      stored: undefined,
    },
  ]);
});

describe("a labelled element's icon", () => {
  // Flowbite's header, as Flowbite ships it: the bell and the apps button
  // each hold an SVG beside a label only a screen reader gets, and the apps
  // button's label is View notifications too.
  const flowbiteHeader = `
    <nav>
      <button type="button" class="p-2 text-gray-500 rounded-lg" data-name="notifications">
        <span class="sr-only">View notifications</span>
        <svg class="w-6 h-6" fill="currentColor" viewBox="0 0 20 20"><path d="M10 2a6 6 0 00-6 6v3.586l-.707.707A1 1 0 004 14h12a1 1 0 00.707-1.707L16 11.586V8a6 6 0 00-6-6zM10 18a3 3 0 01-3-3h6a3 3 0 01-3 3z"></path></svg>
      </button>
      <button type="button" class="hidden p-2 text-gray-500 rounded-lg sm:flex" data-name="apps">
        <span class="sr-only">View notifications</span>
        <svg class="w-6 h-6" fill="currentColor" viewBox="0 0 20 20"><path d="M5 3a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2V5a2 2 0 00-2-2H5zM5 11a2 2 0 00-2 2v2a2 2 0 002 2h2a2 2 0 002-2v-2a2 2 0 00-2-2H5zM11 5a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V5zM11 13a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z"></path></svg>
      </button>
    </nav>`;

  /** What the engine shows, with `, flagged` where it only followed a recorded selector. */
  const shownNow = (fingerprint: Fingerprint) => {
    const outcome = resolve(fingerprint, domCandidateProvider(document));
    const flagged = outcome.status === "resolved" && outcome.followed ? ", flagged" : "";
    return `${outcome.tier} ${verdict(outcome) ?? "?"}${flagged}`;
  };

  it("keeps a labelled button's icon apart from its signals, never scored", async () => {
    const container = await mount(flowbiteHeader);
    const fingerprint = captureFingerprint(the("[data-name=apps]", container));
    expect(fingerprint.signals.accessibleName).toBe("View notifications");
    expect(fingerprint.signals.icon).toBeUndefined();
    expect(fingerprint.labelledIcon).toMatch(/^[0-9a-f]{8}$/);
  });

  it("keeps none for an unlabelled button, whose icon is its name, nor for one with two", async () => {
    const unlabelled = await render(`<button class="css-1yxmbwk" data-target>${bellIcon}</button>`);
    expect(captureFingerprint(unlabelled)).toMatchObject({ signals: { icon: "0dde8956" } });
    expect(captureFingerprint(unlabelled).labelledIcon).toBeUndefined();
    const split = await render(
      `<button aria-label="More options" data-target>${gearIcon}<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button>`,
    );
    expect(captureFingerprint(split).labelledIcon).toBeUndefined();
  });

  it("tells the apps button from the bell once the bell is reworded close to its label", async () => {
    // View all notifications comes within the margin of View notifications,
    // so the apps button showed only flagged. Their icons still differ.
    const container = await mount(flowbiteHeader);
    const fingerprint = captureFingerprint(the("[data-name=apps]", container));
    expect(shownNow(fingerprint)).toBe("exact apps");
    const label = the("[data-name=notifications] .sr-only", container);
    label.textContent = "View all notifications";
    expect(shownNow(fingerprint)).toBe("exact apps");
  });

  it("finds the reworded bell itself, beside the apps button that holds another icon", async () => {
    const container = await mount(flowbiteHeader);
    const fingerprint = captureFingerprint(the("[data-name=notifications]", container));
    the("[data-name=notifications] .sr-only", container).textContent = "View all notifications";
    expect(shownNow(fingerprint)).toBe("healed notifications");
  });

  it("asks the author, as before, where the bell's icon changed with its state", async () => {
    // A bell that rings for unread mail draws another icon. Its own icon no
    // longer matches, so the apps button counts again, and the engine follows
    // the recorded selector, flagged, as it did before icons were kept.
    const container = await mount(flowbiteHeader);
    const fingerprint = captureFingerprint(the("[data-name=notifications]", container));
    the("[data-name=notifications] .sr-only", container).textContent = "View all notifications";
    the("[data-name=notifications] path", container).setAttribute("d", "M3 3h14v14H3z");
    expect(shownNow(fingerprint)).toBe("healed notifications, flagged");
  });
});

describe("route and locale", () => {
  it("stores the page's path as a pattern", async () => {
    const button = await render(`<button data-target>Save</button>`);
    expect(captureFingerprint(button).signals.routePattern).toBe(
      parameterizeRoute(location.pathname),
    );
  });

  it("gives a srcdoc iframe's element the route of the page around it", async () => {
    const bold = await render(`<iframe srcdoc="<button data-target>Bold</button>"></iframe>`);
    expect(captureFingerprint(bold).signals.routePattern).toBe(
      parameterizeRoute(location.pathname),
    );
  });

  it("gives a same-origin iframe's element the iframe's own path", async () => {
    const container = await mount(`<iframe src="/test/help-article.html"></iframe>`);
    const button = container.querySelector("iframe")?.contentDocument?.querySelector("button");
    if (!button) throw new Error("The help article didn't load");
    expect(captureFingerprint(button).signals.routePattern).toBe("/test/help-article.html");
  });

  it("stores the language the page declares", async () => {
    setPageLanguage("de-DE");
    const button = await render(`<button data-target>Speichern</button>`);
    expect(captureFingerprint(button).locale).toBe("de-DE");
  });

  it("stores no locale when the page declares none", () => {
    // Parsed rather than mounted: these tests run in an iframe of Vitest's
    // own page, which declares a language this one would inherit.
    const page = new DOMParser().parseFromString(`<button>Save</button>`, "text/html");
    const button = page.querySelector("button");
    if (!button) throw new Error("No button");
    expect(captureFingerprint(button)).not.toHaveProperty("locale");
  });

  it("gives an iframe that declares no language the page's", async () => {
    setPageLanguage("fr");
    const bold = await render(`<iframe srcdoc="<button data-target>Gras</button>"></iframe>`);
    expect(captureFingerprint(bold).locale).toBe("fr");
  });

  it("prefers an iframe's own language to the page's", async () => {
    setPageLanguage("en");
    const bold = await render(
      `<iframe srcdoc="<html lang='de'><button data-target>Fett</button>"></iframe>`,
    );
    expect(captureFingerprint(bold).locale).toBe("de");
  });

  /** Sets <html lang> for one test. */
  function setPageLanguage(lang: string) {
    const html = document.documentElement;
    const original = html.getAttribute("lang");
    html.setAttribute("lang", lang);
    onTestFinished(() => {
      if (original === null) html.removeAttribute("lang");
      else html.setAttribute("lang", original);
    });
  }
});

/**
 * A team-settings page from a typical SaaS app: a navigation, tabs with the
 * active one marked by class, a form whose fields use useId, a radio group,
 * Rails-style submit buttons, a design-system button in a shadow root,
 * CSS Modules and Emotion classes, and an open confirmation dialog.
 */
const settingsPage = `
  <header><nav aria-label="Main">
    <a href="/home" class="nav-link" data-name="home">Home</a>
    <a href="/settings" class="nav-link active" data-name="settings link">Settings</a>
  </nav></header>
  <main>
    <div role="tablist">
      <button role="tab" class="tab tab--active Tabs_tab__x3Jk9" data-name="general tab">General</button>
      <button role="tab" class="tab Tabs_tab__x3Jk9" data-name="members tab">Members</button>
      <button role="tab" class="tab Tabs_tab__x3Jk9" data-name="billing tab">Billing</button>
    </div>
    <form aria-label="Team details">
      <label for=":r1:">Team name</label>
      <input id=":r1:" name="team_name" class="css-1q2w3e" data-name="team name">
      <label for=":r2:">Billing email</label>
      <input id=":r2:" name="billing_email" class="css-1q2w3e" data-name="billing email">
      <fieldset><legend>Plan</legend>
        <label><input type="radio" name="plan" value="starter" data-name="starter"> Starter</label>
        <label><input type="radio" name="plan" value="pro" checked data-name="pro"> Pro</label>
      </fieldset>
      <input type="submit" name="commit" value="Save" data-name="save">
      <input type="submit" name="commit" value="Save and invite" data-name="save and invite">
      <ds-button data-testid="delete-team"><template shadowrootmode="open">
        <button class="ds-button ds-button--danger" data-name="delete"><slot></slot></button>
      </template>Delete team</ds-button>
    </form>
    <div role="dialog" aria-labelledby="confirm-title">
      <h2 id="confirm-title">Delete this team?</h2>
      <button class="Button_secondary__a1B2c" data-name="cancel">Cancel</button>
      <button class="Button_danger__d3E4f" data-name="confirm">Delete</button>
    </div>
  </main>`;

/** The elements of the settings page marked data-name, by name, in or out of shadow roots. */
async function mountSettingsPage(): Promise<Map<string, Element>> {
  const container = await mount(settingsPage);
  const named = new Map<string, Element>();
  const collect = (root: ParentNode) => {
    for (const element of Array.from(root.querySelectorAll("*"))) {
      const name = element.getAttribute("data-name");
      if (name) named.set(name, element);
      if (element.shadowRoot) collect(element.shadowRoot);
    }
  };
  collect(container);
  return named;
}

describe("a captured fingerprint", () => {
  it("parses with flow-schema, and survives a trip through JSON", async () => {
    for (const element of (await mountSettingsPage()).values()) {
      const fingerprint = captureFingerprint(element);
      expect(Fingerprint.parse(fingerprint)).toEqual(fingerprint);
      expect(JSON.parse(JSON.stringify(fingerprint))).toEqual(fingerprint);
    }
  });

  // A flow stored today is compared for years, against candidates read by
  // whatever capture rules are current then.
  it("says which version of the capture rules made it", async () => {
    for (const element of (await mountSettingsPage()).values()) {
      expect(captureFingerprint(element).captureVersion).toBe(captureVersion);
    }
  });

  it("has every signal the element has", async () => {
    const save = (await mountSettingsPage()).get("confirm");
    if (!save) throw new Error("No confirm button");
    const { signals } = captureFingerprint(save);
    // A delete button with no stable id, and text, which an icon would
    // only stand in for, on a page with no router that names the template
    // it served, and no stated route: every signal but those four, and the
    // two no capture writes since version 24.
    expect(signalNames.filter((name) => signals[name] === undefined)).toEqual([
      "stableIds",
      "icon",
      "excludedRoutes",
      "routeTemplate",
      "routeSample",
      "statedRoute",
    ]);
  });

  it("is plain data, read once, which a later change to the page doesn't touch", async () => {
    const button = await render(`<button aria-label="Save" data-target>Save</button>`);
    const fingerprint = captureFingerprint(button);
    button.setAttribute("aria-label", "Discard");
    expect(fingerprint.signals.accessibleName).toBe("Save");
    expect(Object.getOwnPropertyDescriptor(fingerprint.signals, "accessibleName")).toHaveProperty(
      "value",
    );
  });
});

/**
 * The benchmark's icon-buttons case page: a page header whose search,
 * notifications and settings buttons are icons with no label, and share the
 * one class emotion gave them.
 */
const iconHeader = `
  <header>
    <span>Reports</span>
    <button class="css-1yxmbwk" type="button" data-name="search">${searchIcon}</button>
    <button class="css-1yxmbwk" type="button" data-name="bell">${bellIcon}</button>
    <button class="css-1yxmbwk" type="button" data-name="settings">${gearIcon}</button>
  </header>`;

describe("lookalikes", () => {
  /** The look capture remembers for an element, as resolving reads it from a candidate. */
  const lookOf = (element: Element) => signature(captureFingerprint(element).signals);

  /** Bootstrap's modal: the × and the footer button are both named Close. */
  const bootstrapModal = `
    <div role="dialog" aria-label="Share this dashboard" class="modal-content">
      <div class="modal-header">
        <h5 class="modal-title">Share this dashboard</h5>
        <button type="button" class="btn-close" aria-label="Close" data-name="x"></button>
      </div>
      <div class="modal-body"><p>Anyone with the link can view it.</p></div>
      <div class="modal-footer">
        <button type="button" class="btn btn-secondary" data-name="close">Close</button>
        <button type="button" class="btn btn-primary" data-name="share">Share</button>
      </div>
    </div>`;

  it("remembers the × named Close beside Bootstrap's footer Close", async () => {
    const container = await mount(bootstrapModal);
    const { lookalikes } = captureFingerprint(the("[data-name=close]", container));
    expect(lookalikes).toContain(lookOf(the("[data-name=x]", container)));
    expect(lookalikes).toContain(lookOf(the("[data-name=share]", container)));
  });

  it("remembers every element within four levels, however little it resembles the step", async () => {
    // A hint beside Export shares nothing with it, but a release could put it
    // where Export was. The Help link sits further off and scores under half
    // of Export, so it isn't remembered.
    const container = await mount(`
      <main>
        <section><div><div><div role="toolbar" class="toolbar">
          <button class="btn" data-target>Export invoices</button>
          <span class="hint" data-name="near">Last synced 2 minutes ago</span>
        </div></div></div></section>
        <footer><a href="/help" data-name="far">Help</a></footer>
      </main>`);
    const { lookalikes } = captureFingerprint(the("[data-target]", container));
    expect(lookalikes).toContain(lookOf(the("[data-name=near]", container)));
    expect(lookalikes).not.toContain(lookOf(the("[data-name=far]", container)));
  });

  it("never remembers the look the step shares with identical rows, which position tells apart", async () => {
    const rows = Array.from(
      { length: 5 },
      (_, i) =>
        `<tr><td>INV-${i}</td><td><button class="icon-button" aria-label="More actions" data-name="row-${i}">⋯</button></td></tr>`,
    );
    const container = await mount(`<table><tbody>${rows.join("")}</tbody></table>`);
    const fingerprint = captureFingerprint(the("[data-name=row-2]", container));
    expect(fingerprint.lookalikes?.length).toBeGreaterThan(0);
    expect(fingerprint.lookalikes).not.toContain(signature(fingerprint.signals));
  });

  it("remembers Import beside Export, clickable <div>s that share their one class", async () => {
    // Neither has a role, so neither has an accessible name. Named by their
    // text, they look different. With no name in the look, Import had the
    // step's own look and was never remembered.
    const container = await mount(`
      <main><div class="toolbar">
        <div class="tb-item" data-name="export">Export</div>
        <div class="tb-item" data-name="import">Import</div>
      </div></main>`);
    const fingerprint = captureFingerprint(the("[data-name=export]", container));
    expect(fingerprint.lookalikes).toContain(lookOf(the("[data-name=import]", container)));
    expect(fingerprint.twins).toBeUndefined();
  });

  it("remembers the search and settings buttons beside a page header's bell", async () => {
    // Icons with no label, all with one emotion class. Without their icons
    // in their looks, the three shared one look, the step's own.
    const container = await mount(iconHeader);
    const fingerprint = captureFingerprint(the("[data-name=bell]", container));
    expect(fingerprint.lookalikes).toContain(lookOf(the("[data-name=search]", container)));
    expect(fingerprint.lookalikes).toContain(lookOf(the("[data-name=settings]", container)));
  });

  it("remembers the 32 most alike, on top of what slides into the step's place", async () => {
    // Fifty rows, each with a button named after its invoice. They come
    // closest to the step's own, ahead of every cell and row around it.
    // What would slide into its place once it or its row is gone, such as
    // the next row's cell and button, is remembered first, and no longer
    // takes the place of one of the 32 (ODUX-156).
    const rows = Array.from(
      { length: 50 },
      (_, i) =>
        `<tr><td>INV-${1000 + i}</td><td><button class="icon-button" aria-label="More actions for INV-${1000 + i}" data-name="row-${i}">⋯</button></td></tr>`,
    );
    const container = await mount(`<table><tbody>${rows.join("")}</tbody></table>`);
    const step = the("[data-name=row-20]", container);
    const { lookalikes = [] } = captureFingerprint(step);
    const buttons = new Set(
      Array.from(container.querySelectorAll("button"))
        .filter((button) => button !== step)
        .map(lookOf),
    );
    // The rows above and below slide into its slot once it is gone; 32 of
    // the other 47 come next by score. Before, the two took 2 of the 32.
    const beside = ["row-19", "row-21"].map((name) =>
      lookOf(the(`[data-name=${name}]`, container)),
    );
    expect(lookalikes).toEqual(expect.arrayContaining(beside));
    expect(lookalikes.filter((look) => buttons.has(look))).toHaveLength(34);
    expect(lookalikes.length).toBeLessThanOrEqual(43);
  });

  /** Whether the engine shows nothing for a fingerprint on the page as it is now. */
  const showsNothing = (fingerprint: Fingerprint) =>
    resolve(fingerprint, domCandidateProvider(document)).status === "abstained";

  /** Whether the engine shows the element, exactly and with no flag. */
  const showsExactly = (fingerprint: Fingerprint, element: Element) => {
    const outcome = resolve(fingerprint, domCandidateProvider(document));
    return (
      outcome.status === "resolved" &&
      outcome.tier === "exact" &&
      outcome.followed === undefined &&
      outcome.match.candidate.handle === element
    );
  };

  it("remembers the email below the step first, though forty others come closer to it", async () => {
    // shadcn's inbox: Sofia Brown's email, and Lars Andersen's below it,
    // which shares no word with it. Forty more of Sofia's emails further
    // down come closer, so by score alone Lars's isn't among the 32 looks.
    // Delete Sofia's, and Lars's slides into the slot her selector counts:
    // before, the step showed on it, flagged (ODUX-114).
    const email = (name: string, sender: string, subject: string) =>
      `<a href="#" class="mail-item flex flex-col p-4" data-name="${name}">${sender} ${subject}</a>`;
    const others = Array.from({ length: 40 }, (_, i) =>
      email(`sofia-${i}`, "Sofia Brown", `Budget line ${i} for Q${(i % 4) + 1}`),
    );
    const container = await mount(
      `<main><nav aria-label="Inbox">${[
        email("first", "Mei Chen", "Draft: release notes for 4.2"),
        email("sofia", "Sofia Brown", "Quarterly report draft"),
        email("lars", "Lars Andersen", "Interview loop: Senior Product Designer"),
        ...others,
      ].join("")}</nav></main>`,
    );
    const sofia = the("[data-name=sofia]", container);
    const fingerprint = captureFingerprint(sofia);
    expect(fingerprint.lookalikes).toContain(lookOf(the("[data-name=lars]", container)));
    const css = fingerprint.signals.recordedSelectors?.css ?? "";
    sofia.remove();
    expect(document.querySelector(css)?.getAttribute("data-name")).toBe("lars");
    expect(showsNothing(fingerprint)).toBe(true);
  });

  it("remembers the next row's checkbox by its id, where every row's checkbox has the step's look", async () => {
    // Flowbite's users table gives each row's checkbox an id, checkbox-3 on
    // the step's row and checkbox-4 on the next, and nothing else tells them
    // apart. The id sets the step's apart from the rest, so they aren't its
    // twins, and their look is its own, so no look remembered them. Delete
    // the step's user, and the next row slides into the slot its nth-child
    // path counts: the step showed on that row's checkbox, flagged.
    const rows = Array.from(
      { length: 6 },
      (_, i) =>
        `<tr><td class="w-4 p-4"><div class="flex items-center"><input id="checkbox-${i + 1}" type="checkbox" class="w-4 h-4 rounded"><label for="checkbox-${i + 1}" class="sr-only">checkbox</label></div></td><td>User ${i + 1}</td></tr>`,
    );
    const container = await mount(`<main><table><tbody>${rows.join("")}</tbody></table></main>`);
    const step = the("#checkbox-3", container);
    const fingerprint = captureFingerprint(step);
    expect(fingerprint.twins).toBeUndefined();
    expect(showsExactly(fingerprint, step)).toBe(true);
    step.closest("tr")?.remove();
    const path = fingerprint.signals.recordedSelectors?.positionalPath ?? "";
    expect(document.querySelector(path)?.id).toBe("checkbox-4");
    expect(showsNothing(fingerprint)).toBe(true);
  });

  it("remembers what the header checkbox's selector finds once it is gone: the first row's", async () => {
    // MUI's grid draws Select all rows in its header and Select row on each
    // row from one component with the same classes, so the header's CSS
    // selector matches every row's checkbox too, after its own. The rows sit
    // more than four levels off and score under half of it, so nothing
    // remembered them. Remove the header's, and the selector finds the first
    // row's: the step showed on it, flagged.
    const checkbox = (name: string, label: string) =>
      `<span class="MuiCheckbox-root"><input type="checkbox" name="${name}" aria-label="${label}" class="PrivateSwitchBase-input css-j8yymo"></span>`;
    const rows = Array.from(
      { length: 5 },
      (_, i) =>
        `<div role="row" aria-rowindex="${i + 2}" data-id="${i + 1}"><div role="gridcell">${checkbox("select_row", "Select row")}</div><div role="gridcell">Customer ${i + 1}</div></div>`,
    );
    const container = await mount(`
      <main><div role="grid">
        <div class="MuiDataGrid-columnHeaders"><div role="row" aria-rowindex="1">
          <div role="columnheader"><div class="MuiDataGrid-columnHeaderTitleContainer">${checkbox("select_all_rows", "Select all rows")}</div></div>
          <div role="columnheader">Customer</div>
        </div></div>
        <div class="MuiDataGrid-virtualScroller"><div class="MuiDataGrid-virtualScrollerContent"><div class="MuiDataGrid-virtualScrollerRenderZone">${rows.join("")}</div></div></div>
      </div></main>`);
    const header = the("[name=select_all_rows]", container);
    const fingerprint = captureFingerprint(header);
    const css = fingerprint.signals.recordedSelectors?.css ?? "";
    expect(showsExactly(fingerprint, header)).toBe(true);
    header.remove();
    expect(document.querySelector(css)?.getAttribute("name")).toBe("select_row");
    expect(showsNothing(fingerprint)).toBe(true);
  });
});

/**
 * Two of Semantic UI's cards, as its docs build them: each request has an
 * Approve and a Decline, <div>s with no role, identical from card to card.
 */
const requestCards = (...people: string[]) =>
  `<div class="ui cards">${people
    .map(
      (person) => `
        <div class="card" data-name="${person}'s card">
          <div class="content">
            <div class="header">${person}</div>
            <div class="meta">New member</div>
          </div>
          <div class="extra content"><div class="ui two buttons">
            <div class="ui basic green button" data-name="${person}'s approve">Approve</div>
            <div class="ui basic red button" data-name="${person}'s decline">Decline</div>
          </div></div>
        </div>`,
    )
    .join("")}</div>`;

describe("twins", () => {
  it("counts the identical Approve on the other card as the step's twin", async () => {
    const container = await mount(requestCards("Elliot", "Jenny"));
    const fingerprint = captureFingerprint(the('[data-name="Jenny\'s approve"]', container));
    expect(fingerprint.twins).toBe(1);
    // No look can tell them apart, so the twin isn't among the lookalikes.
    expect(fingerprint.lookalikes).not.toContain(signature(fingerprint.signals));
    expect(Fingerprint.safeParse(fingerprint).success).toBe(true);
  });

  it("records the card that holds Jenny's Approve and not Elliot's, and what each card shows", async () => {
    // Three levels up. The list of cards above it holds Elliot's Approve
    // too, and the shape of the list alone would take Approve and Decline,
    // two <div>s side by side, for a list of two.
    const container = await mount(requestCards("Elliot", "Jenny"));
    const fingerprint = captureFingerprint(the('[data-name="Jenny\'s approve"]', container));
    expect(fingerprint.signals.row).toEqual({
      depth: 3,
      place: 1,
      content: fnv1a("jennynewmemberapprovedecline"),
      // Elliot's card shows New Member, Approve and Decline too.
      parts: [fnv1a("jenny")],
    });
    expect(fingerprint.twinRows).toEqual([fnv1a("elliotnewmemberapprovedecline")]);
    expect(Fingerprint.safeParse(fingerprint).success).toBe(true);
  });

  /** MUI X's data grid: a Select row checkbox on every record's row, which the grid keys and numbers. */
  const grid = (ids: readonly string[]) =>
    `<div role="grid"><div role="rowgroup">${ids
      .map(
        (id, i) => `
          <div role="row" data-id="${id}" aria-rowindex="${i + 2}">
            <div role="gridcell"><span><input type="checkbox" aria-label="Select row" data-name="record ${id}"></span></div>
            <div role="gridcell">Page ${id}</div>
          </div>`,
      )
      .join("")}</div></div>`;

  it("records a grid row's key, and the other rows' keys in place of what they show", async () => {
    const container = await mount(grid(["1", "2", "3", "4", "5"]));
    const fingerprint = captureFingerprint(the('[data-name="record 3"]', container));
    expect(fingerprint.signals.row).toEqual({
      depth: 3,
      place: 2,
      index: { kind: "aria_rowindex", value: 4 },
      key: { attribute: "data-id", value: "3" },
    });
    // Nearest first, and of two as near, the row below: remove a row, and
    // the one below slides into its slot.
    expect(fingerprint.twinRows).toEqual(["4", "2", "5", "1"].map(fnv1a));
    expect(Fingerprint.safeParse(fingerprint).success).toBe(true);
  });

  it("remembers the 32 rows nearest the step, of a grid of 80", async () => {
    const ids = Array.from({ length: 80 }, (_, i) => String(i + 1));
    const container = await mount(grid(ids));
    const fingerprint = captureFingerprint(the('[data-name="record 40"]', container));
    expect(fingerprint.twins).toBe(79);
    const nearest = Array.from({ length: 16 }, (_, i) => [String(41 + i), String(39 - i)]).flat();
    expect(fingerprint.twinRows).toEqual(nearest.map(fnv1a));
  });

  it("asks the author once a keyed grid's row is replaced by a new record in its place", async () => {
    // MUI's grid keys its rows. Record 3 is deleted and record 9 added in
    // its slot: 9 is a key nobody saw, and rows 2 and 4 still carry the
    // keys they had at capture.
    const container = await mount(grid(["1", "2", "3", "4", "5"]));
    const fingerprint = captureFingerprint(the('[data-name="record 3"]', container));
    const fresh = made(grid(["9"]), "[role=row]");
    fresh.setAttribute("aria-rowindex", "4");
    the('[data-id="3"]', container).replaceWith(fresh);
    const outcome = resolve(fingerprint, domCandidateProvider(document));
    expect(verdict(outcome)).toBe("record 9");
    expect(outcome).toMatchObject({
      tier: "exact",
      chosenBy: "position",
      followed: { selector: "css", failed: "ambiguous" },
    });
  });

  it("shows another customer's grid with no flag, where no row carries a key capture saw", async () => {
    // Every row is one nobody saw, so the step's place is all there is to go
    // by, as a selector-based DAP goes by it.
    const container = await mount(grid(["1", "2", "3", "4", "5"]));
    const fingerprint = captureFingerprint(the('[data-name="record 3"]', container));
    the("[role=rowgroup]", container).replaceWith(
      made(grid(["81", "82", "83", "84", "85"]), "[role=rowgroup]"),
    );
    const outcome = resolve(fingerprint, domCandidateProvider(document));
    expect(verdict(outcome)).toBe("record 83");
    expect(outcome).toMatchObject({ tier: "exact", chosenBy: "position" });
    expect(outcome.status === "resolved" && outcome.followed).toBeUndefined();
  });

  it("remembers what a row shows as a twin's too where another row reads exactly alike", async () => {
    // Two rows that read Neil Sims, as a list can show two "Untitled"
    // documents. What the step's row shows holds for both, so it is
    // remembered among the twins' rows too, and no row is taken for the
    // step's record by it alone: edit the step's row, and the other would
    // be the one row left showing it. The recorded selector picks between
    // them (ODUX-158).
    const users = ["Neil Sims", "Michael Gough", "Neil Sims", "Roberta Casas"];
    const rows = users.map(
      (user, i) =>
        `<tr><td>${user}</td><td><button class="edit" data-name="edit ${i}">Edit user</button></td></tr>`,
    );
    const container = await mount(`<table><tbody>${rows.join("")}</tbody></table>`);
    const twice = captureFingerprint(the('[data-name="edit 0"]', container));
    expect(twice.signals.row).toEqual({ depth: 2, place: 0, content: fnv1a("neilsimsedituser") });
    expect(twice.twinRows).toEqual([
      fnv1a("michaelgoughedituser"),
      fnv1a("neilsimsedituser"),
      fnv1a("robertacasasedituser"),
    ]);
    const once = captureFingerprint(the('[data-name="edit 1"]', container));
    expect(once.signals.row).toEqual({
      depth: 2,
      place: 1,
      content: fnv1a("michaelgoughedituser"),
      parts: [fnv1a("michaelgough")],
    });
    expect(once.twinRows).toEqual([fnv1a("neilsimsedituser"), fnv1a("robertacasasedituser")]);
  });

  it("never takes a twin's own data-id for its record's key, since it names the control", async () => {
    // Two identical buttons side by side: nothing above either holds one
    // and not the other, so each is its own row, known by its place and
    // what it shows, never by the data-id on the button. Both show the
    // same, so that is remembered as a twin's row too.
    const container = await mount(
      `<div><button class="page" data-id="p2" data-name="first">…</button><span>4</span><button class="page" data-id="p9" data-name="second">…</button></div>`,
    );
    const fingerprint = captureFingerprint(the("[data-name=second]", container));
    expect(fingerprint.twins).toBe(1);
    expect(fingerprint.signals.row).toMatchObject({ depth: 0, place: 1 });
    expect(fingerprint.signals.row?.key).toBeUndefined();
    expect(fingerprint.twinRows).toEqual([fnv1a("…")]);
  });

  it("counts every other row's More actions, and none for a step with nothing like it", async () => {
    const rows = Array.from(
      { length: 5 },
      (_, i) =>
        `<tr><td>INV-${i}</td><td><button class="icon-button" aria-label="More actions" data-name="row-${i}">⋯</button></td></tr>`,
    );
    const container = await mount(
      `<button data-name="export">Export</button><table><tbody>${rows.join("")}</tbody></table>`,
    );
    expect(captureFingerprint(the("[data-name=row-2]", container)).twins).toBe(4);
    expect(captureFingerprint(the("[data-name=export]", container)).twins).toBeUndefined();
  });

  it("counts no twin for the bell among a page header's icon buttons, which their icons tell apart", async () => {
    // Capture counted the search and settings buttons as its twins, so the
    // bell was never taken on its score, even on the page as captured.
    const container = await mount(iconHeader);
    expect(captureFingerprint(the("[data-name=bell]", container)).twins).toBeUndefined();
  });

  it("still counts the same trash icon on every other row", async () => {
    // One icon, five rows: the icon tells none of them from the next.
    const trash = `<svg viewBox="0 0 24 24"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6zM19 4h-3.5l-1-1h-5l-1 1H5v2h14z"/></svg>`;
    const rows = Array.from(
      { length: 5 },
      (_, i) =>
        `<tr><td>INV-${i}</td><td><button class="icon-button" data-name="row-${i}">${trash}</button></td></tr>`,
    );
    const container = await mount(`<table><tbody>${rows.join("")}</tbody></table>`);
    expect(captureFingerprint(the("[data-name=row-2]", container)).twins).toBe(4);
  });

  it("doesn't count a Save that a test id tells from the step's own", async () => {
    // The form has Save at the top and at the bottom. The step's carries a
    // test id, which the other falls short of by more than the margin.
    const container = await mount(`
      <form aria-label="Profile">
        <button class="btn" data-testid="save-top" data-name="top">Save</button>
        <input aria-label="Name">
        <button class="btn" data-name="bottom">Save</button>
      </form>`);
    expect(captureFingerprint(the("[data-name=top]", container)).twins).toBeUndefined();
    // The other way round, the Save with the test id matches everything the
    // bottom one's fingerprint has.
    expect(captureFingerprint(the("[data-name=bottom]", container)).twins).toBe(1);
  });
});

describe("a step with no twins, on a grid that keys its rows", () => {
  // The probe of 15 Nov 2026 (ODUX-132): a grid of invoices that keys each
  // row with its record's id, as MUI X, AG Grid and Ant Design do, with a
  // menu on each row named after its invoice. The step is INV-252's menu,
  // on the third row.
  const invoices = (ids: readonly number[]) =>
    `<div role="grid"><div role="row" class="row" aria-rowindex="1"><span>Invoice</span><span>Actions</span></div>${ids
      .map(
        (id, i) => `
          <div role="row" class="row" aria-rowindex="${i + 2}" data-id="${id}">
            <span>INV-${id}</span>
            <span><button class="menu" aria-label="More actions for INV-${id}" data-name="INV-${id}">⋯</button></span>
          </div>`,
      )
      .join("")}</div>`;

  /** What a resolved outcome says it followed, or undefined when it resolved on its score or abstained. */
  const followed = (outcome: ResolveOutcome<Element>) =>
    outcome.status === "resolved" ? outcome.followed : undefined;

  it("remembers the keys of the other rows of its grid, nearest first", async () => {
    const container = await mount(invoices([250, 251, 252, 253]));
    const fingerprint = captureFingerprint(the('[data-name="INV-252"]', container));
    expect(fingerprint.twins).toBeUndefined();
    expect(fingerprint.signals.row).toEqual({
      depth: 2,
      place: 3,
      index: { kind: "aria_rowindex", value: 4 },
      key: { attribute: "data-id", value: "252" },
    });
    // Of two as near, the row below: delete INV-252, and INV-253 slides
    // into its slot.
    expect(fingerprint.listRows).toEqual(["253", "251", "250"].map(fnv1a));
    expect(fingerprint.twinRows).toBeUndefined();
    expect(Fingerprint.safeParse(fingerprint).success).toBe(true);
  });

  it("remembers the 32 rows nearest the step's, of a grid of 80", async () => {
    const container = await mount(invoices(Array.from({ length: 80 }, (_, i) => 1001 + i)));
    const fingerprint = captureFingerprint(the('[data-name="INV-1040"]', container));
    const nearest = Array.from({ length: 16 }, (_, i) => [String(1041 + i), String(1039 - i)]);
    expect(fingerprint.listRows).toEqual(nearest.flat().map(fnv1a));
  });

  it("shows the step on another customer's invoices where the selector finds it, flagged", async () => {
    // No menu has the step's name, so the score can't settle it, and no row
    // has a key capture saw. The CSS selector finds INV-902's menu, where a
    // selector-based DAP shows its guide: for "open a row's menu", the right
    // element. Before capture remembered the grid's other rows, INV-902's
    // key read as another record's, and the step showed nothing.
    const container = await mount(invoices([250, 251, 252, 253]));
    const fingerprint = captureFingerprint(the('[data-name="INV-252"]', container));
    the("[role=grid]", container).replaceWith(made(invoices([900, 901, 902, 903]), "[role=grid]"));
    const outcome = resolve(fingerprint, domCandidateProvider(document));
    expect(verdict(outcome)).toBe("INV-902");
    expect(followed(outcome)).toEqual({ selector: "css", failed: "ambiguous" });
  });

  it("never follows the selector into a row whose key was there at capture", async () => {
    // INV-252 deleted: INV-253 slides into its slot, and is another record.
    const container = await mount(invoices([250, 251, 252, 253]));
    const fingerprint = captureFingerprint(the('[data-name="INV-252"]', container));
    the('[data-id="252"]', container).remove();
    expect(resolve(fingerprint, domCandidateProvider(document)).status).toBe("abstained");
  });

  it("shows nothing on the author's own invoices, once a new one replaces the step's in its row", async () => {
    // INV-252 deleted, and the new INV-260 in its row. INV-251 and INV-253
    // still sit around it, so the list is the author's, and INV-260 a new
    // record in the step's place. Every selector shows the guide on its
    // menu with no flag. A step with twins shows there, flagged (ODUX-147);
    // one with none shows nothing (decided 23 Nov 2026).
    const container = await mount(invoices([250, 251, 252, 253]));
    const fingerprint = captureFingerprint(the('[data-name="INV-252"]', container));
    const fresh = made(invoices([260]), "[data-id]");
    fresh.setAttribute("aria-rowindex", "4");
    the('[data-id="252"]', container).replaceWith(fresh);
    expect(resolve(fingerprint, domCandidateProvider(document))).toMatchObject({
      status: "abstained",
      reason: "ambiguous",
    });
  });

  it("shows a far row's menu, flagged, on the author's own grid filtered to rows it never remembered", async () => {
    // The cost, as for a step's twins: capture remembers the 32 rows nearest
    // the step's. Filter a grid of 80 down to INV-1060 to INV-1063, and no
    // row on the page has a key it remembered, as on another customer's
    // grid, so the selector is followed to the third row, flagged, where
    // every selector shows it with no flag. Filtered to rows it remembered,
    // the step shows nothing, as before.
    const container = await mount(invoices(Array.from({ length: 80 }, (_, i) => 1001 + i)));
    const fingerprint = captureFingerprint(the('[data-name="INV-1003"]', container));
    the("[role=grid]", container).replaceWith(
      made(invoices([1060, 1061, 1062, 1063]), "[role=grid]"),
    );
    const far = resolve(fingerprint, domCandidateProvider(document));
    expect(verdict(far)).toBe("INV-1062");
    expect(followed(far)).toEqual({ selector: "css", failed: "ambiguous" });
    the("[role=grid]", container).replaceWith(
      made(invoices([1010, 1011, 1012, 1013]), "[role=grid]"),
    );
    expect(resolve(fingerprint, domCandidateProvider(document)).status).toBe("abstained");
  });

  it("takes any other key for another record's in a step captured before the grid's rows were remembered", async () => {
    // Capture version 26 and earlier kept no list rows. An older step keeps
    // showing nothing on another customer's invoices, as it did.
    const container = await mount(invoices([250, 251, 252, 253]));
    const { listRows, ...older } = captureFingerprint(the('[data-name="INV-252"]', container));
    expect(listRows).toBeDefined();
    the("[role=grid]", container).replaceWith(made(invoices([900, 901, 902, 903]), "[role=grid]"));
    expect(resolve(older, domCandidateProvider(document)).status).toBe("abstained");
  });
});

// MUI X Tree View up to v8 numbers each tree in the order trees render, and
// names each item after its tree and its own id: `mui-tree-view-1-2`. The
// markup is v8.29.3's, with its classes cut down to MUI's own.
describe("MUI X Tree View's counter ids", () => {
  const tree = (n: number, items: [string, string][]) => `
    <ul role="tree" class="MuiRichTreeView-root" id="mui-tree-view-${String(n)}">
      ${items
        .map(
          ([id, label]) =>
            `<li role="treeitem" tabindex="-1" id="mui-tree-view-${String(n)}-${id}" class="MuiTreeItem-root" data-name="${label}"><div class="MuiTreeItem-content"><div class="MuiTreeItem-iconContainer"></div><div class="MuiTreeItem-label">${label}</div></div></li>`,
        )
        .join("")}
    </ul>`;
  const myFiles = (n: number) =>
    tree(n, [
      ["1", "Invoices"],
      ["2", "Contracts"],
      ["3", "Trash"],
    ]);

  it("still shows Contracts once a release renders another tree before it, whose second item takes its old id", async () => {
    // Items numbered from the app's database, as in the docs' file explorer.
    // The new Shared with me tree renders first, so it is tree 1 and its
    // Budget is `mui-tree-view-1-2`, the id capture saw on Contracts. Before,
    // kept as a stable id, it showed the step on Budget, flagged.
    const page = await mount("");
    page.setHTMLUnsafe(`<nav aria-label="Files"><h2>My files</h2>${myFiles(1)}</nav>`);
    const contracts = captureFingerprint(the("[data-name=Contracts]", page));
    expect(contracts.signals.stableIds).toBeUndefined();
    page.setHTMLUnsafe(`
      <nav aria-label="Files">
        <h2>Shared with me</h2>${tree(1, [
          ["1", "Roadmap"],
          ["2", "Budget"],
        ])}
        <h2>My files</h2>${myFiles(2)}
      </nav>`);
    const outcome = resolve(contracts, domCandidateProvider(document));
    expect(verdict(outcome)).toBe("Contracts");
    expect(outcome).not.toHaveProperty("followed");
  });

  it("keeps the ids of a tree its app named", async () => {
    const page = await mount(`
      <ul role="tree" id="files"><li role="treeitem" id="files-grid" data-target>Data Grid</li></ul>`);
    expect(captureFingerprint(the("[data-target]", page)).signals.stableIds).toEqual([
      { attribute: "id", value: "files-grid" },
    ]);
  });
});

// Larkspur's UI framework (a codename) gives each control with no id of its own a counter id, in the order the
// controls are created: `__button0`, `__button1`. The markup below is the
// framework's, as its open-source edition renders a button, with its
// classes left out. The steps were measured in Larkspur's launchpad, run
// privately (ODUX-143).
describe("the counter ids of Larkspur's UI framework", () => {
  const button = (id: string, name: string, text: string) =>
    `<button id="${id}" data-name="${name}"><span id="${id}-inner"><span id="${id}-content"><bdi id="${id}-BDI-content">${text}</bdi></span></span></button>`;

  function shown(step: Fingerprint): string {
    const outcome = resolve(step, domCandidateProvider(document));
    const flagged = outcome.status === "resolved" && outcome.followed ? ", flagged" : "";
    return `${verdict(outcome) ?? "?"}${flagged}`;
  }

  it("still shows Save on its own score once a release adds a button before it", async () => {
    // A purchase order's page, then the next release, which adds Approve to
    // the header. Approve is created first, so it takes `__button0`, which
    // capture saw on Save. Before, the step took Save's old id for a stable
    // one and showed on Approve, flagged, and Delete, whose `__button1` Save
    // took, showed only flagged.
    const page = await mount("");
    const order = (header: string, footer: string[]) => `
      <div id="app---detail">
        <header><h2>Purchase order 4500000001</h2>${header}</header>
        <label for="app---detail--party-inner">Supplier</label><input id="app---detail--party-inner">
        <footer>${footer.join("")}</footer>
      </div>`;
    page.setHTMLUnsafe(
      order("", [button("__button0", "save", "Save"), button("__button1", "delete", "Delete")]),
    );
    const save = captureFingerprint(the("[data-name=save]", page));
    const remove = captureFingerprint(the("[data-name=delete]", page));
    page.setHTMLUnsafe(
      order(button("__button0", "approve", "Approve"), [
        button("__button1", "save", "Save"),
        button("__button2", "delete", "Delete"),
      ]),
    );
    expect([shown(save), shown(remove)]).toEqual(["save", "delete"]);
    expect(save.signals.stableIds).toBeUndefined();
  });

  it("still shows the list's Delete on its own score once the user came back from a purchase order", async () => {
    // The framework numbers controls in the order a user opens pages. Opened
    // fresh, the list's buttons are 0 to 2. Opened after a purchase order,
    // the order's Save and Delete took 0 and 1, and stay on the page, hidden,
    // so the list's Delete is `__button4` and `__button2` is its Create.
    // Before, Delete showed only flagged here, and nothing in the launchpad.
    const page = await mount("");
    const list = (first: number) => `
      <div id="app---list">
        <h2>Purchase orders</h2>
        ${button(`__button${String(first)}`, "create", "Create")}
        ${button(`__button${String(first + 1)}`, "export", "Export")}
        ${button(`__button${String(first + 2)}`, "delete", "Delete")}
      </div>`;
    page.setHTMLUnsafe(list(0));
    const steps = ["create", "export", "delete"].map((name) =>
      captureFingerprint(the(`[data-name=${name}]`, page)),
    );
    page.setHTMLUnsafe(`
      <div id="app---detail" hidden>
        <h2>Purchase order 4500000001</h2>
        ${button("__button0", "order-save", "Save")}${button("__button1", "order-delete", "Delete")}
      </div>
      ${list(2)}`);
    expect(steps.map(shown)).toEqual(["create", "export", "delete"]);
  });
});

describe("capturing, then resolving on the page as it is", () => {
  // An abstain on an unchanged page is an engine bug: the element was right
  // there. So every control on the page resolves to itself, and as exact,
  // since nothing changed. Anything less would report drift that isn't there.
  it("finds every element of the settings page as itself, exactly", async () => {
    const named = await mountSettingsPage();
    const provider = domCandidateProvider(document);
    const results = Array.from(named, ([name, element]) => {
      const outcome = resolve(captureFingerprint(element), provider);
      const found =
        outcome.status === "resolved"
          ? outcome.match.candidate.handle.getAttribute("data-name")
          : outcome.reason;
      return `${name}: ${outcome.tier} ${found ?? "?"}`;
    });
    expect(results).toEqual(Array.from(named.keys(), (name) => `${name}: exact ${name}`));
  });

  it("finds Export invoices and Import invoices side by side, each as itself", async () => {
    // Neither has a stable id, and their names differ by one word. By letters
    // alone the names are 0.86 alike, too close for either to lead by the
    // margin.
    const container = await mount(`
      <main><div role="toolbar" class="toolbar">
        <button class="btn btn-primary" data-name="export">Export invoices</button>
        <button class="btn" data-name="import">Import invoices</button>
      </div></main>`);
    const provider = domCandidateProvider(document);
    for (const name of ["export", "import"]) {
      const outcome = resolve(captureFingerprint(the(`[data-name=${name}]`, container)), provider);
      expect(`${outcome.tier} ${verdict(outcome) ?? "?"}`).toBe(`exact ${name}`);
    }
  });

  it("finds each row of a customer list sorted by surname as itself, with its row on screen", async () => {
    // Each row shares its surname with the rows around it, as Kofi Brown
    // does with Sofia Brown. By letters alone those two are 0.74 alike, close
    // enough that nearly every row would abstain. Scrolled a screenful at a
    // time, so every row is checked once it is on screen.
    const { container } = await renderReact(
      h("main", null, h(CustomerList, { names: customersBySurname })),
    );
    await settled();
    const list = the("section", container);
    const provider = domCandidateProvider(document);
    const missed: string[] = [];
    for (let top = 0; top < customersBySurname.length; top += 10) {
      list.scrollTop = top * rowHeight;
      await settled();
      const rows = customersBySurname.slice(top, top + 10).map((_, i) => top + i);
      for (const row of rows) {
        const link = the(`[data-name=row-${row}]`, container);
        const outcome = resolve(captureFingerprint(link), provider);
        const found = `${outcome.tier} ${verdict(outcome) ?? "?"}`;
        if (found !== `exact row-${row}`) missed.push(`${link.textContent}: ${found}`);
      }
    }
    expect(missed).toEqual([]);
  });

  it("finds Bootstrap's footer Close as exact, beside the × also named Close", async () => {
    // The footer button leads the × only by its text and classes, under the
    // margin. The × was remembered at capture, so it isn't a rival.
    const container = await mount(`
      <div role="dialog" aria-label="Share this dashboard" class="modal-content">
        <div class="modal-header">
          <h5 class="modal-title">Share this dashboard</h5>
          <button type="button" class="btn-close" aria-label="Close"></button>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-name="close">Close</button>
        </div>
      </div>`);
    const outcome = resolve(
      captureFingerprint(the("[data-name=close]", container)),
      domCandidateProvider(document),
    );
    expect(`${outcome.tier} ${verdict(outcome) ?? "?"}`).toBe("exact close");
  });

  it("won't take shadcn's Status column header for the Status filter once the filter is deleted", async () => {
    // Same role, name and text, and most of the same classes: the header
    // took the step, silently, before capture remembered it.
    const button = (classes: string, name: string) =>
      `<button class="inline-flex h-8 ${classes}" data-name="${name}">Status</button>`;
    const container = await mount(`
      <main>
        <div class="toolbar">${button("border-dashed px-3", "filter")}</div>
        <table><thead><tr><th>${button("-ml-3", "header")}</th></tr></thead></table>
      </main>`);
    const filter = the("[data-name=filter]", container);
    const { lookalikes, ...forgetful } = captureFingerprint(filter);
    filter.remove();
    const provider = domCandidateProvider(document);
    expect(verdict(resolve(forgetful, provider))).toBe("header");
    expect(resolve({ ...forgetful, lookalikes }, provider).status).toBe("abstained");
  });

  it("finds each item of Semantic UI's menu, <a>s with no href, as itself", async () => {
    // No role, so no accessible name: text and one shared class were all the
    // score had, 3 points on a page with no landmark, under the floor of 6.
    const container = await mount(`
      <div class="ui menu">
        <a class="item" data-name="browse">Browse</a>
        <a class="item" data-name="submit">Submit</a>
        <div class="right menu"><a class="item" data-name="help">Help</a></div>
      </div>`);
    const provider = domCandidateProvider(document);
    for (const name of ["browse", "submit", "help"]) {
      const outcome = resolve(captureFingerprint(the(`[data-name=${name}]`, container)), provider);
      expect(`${outcome.tier} ${verdict(outcome) ?? "?"}`).toBe(`exact ${name}`);
      expect(outcome.status === "resolved" && outcome.followed).toBeUndefined();
    }
  });

  it("finds a clickable <div> whose text sits in a <span>, in a cell that shows nothing else", async () => {
    // The cell around the button and the span inside it show the same text,
    // so each is named by it too and scores 6 to the button's 7, within the
    // margin. Both were remembered at capture, as elements around the step
    // that don't look like it, so neither is a rival to an exact match.
    const container = await mount(`
      <table><tbody><tr>
        <td>Supplier agreement</td>
        <td><div class="ui button" data-name="approve"><span>Approve</span></div></td>
        <td><div class="ui button" data-name="decline"><span>Decline</span></div></td>
      </tr></tbody></table>`);
    const provider = domCandidateProvider(document);
    for (const name of ["approve", "decline"]) {
      const outcome = resolve(captureFingerprint(the(`[data-name=${name}]`, container)), provider);
      expect(`${outcome.tier} ${verdict(outcome) ?? "?"}`).toBe(`exact ${name}`);
      expect(outcome.status === "resolved" && outcome.followed).toBeUndefined();
    }
  });

  it("finds Semantic UI's animated button, whose text sits in one of its two children", async () => {
    const container = await mount(`
      <div class="ui animated button" tabindex="0" data-name="next">
        <div class="visible content">Next</div>
        <div class="hidden content" style="display: none"><i class="right arrow icon"></i></div>
      </div>
      <div class="ui button" data-name="back">Back</div>`);
    const outcome = resolve(
      captureFingerprint(the("[data-name=next]", container)),
      domCandidateProvider(document),
    );
    expect(`${outcome.tier} ${verdict(outcome) ?? "?"}`).toBe("exact next");
    expect(outcome.status === "resolved" && outcome.followed).toBeUndefined();
  });

  it("won't follow the selector onto Import once the Export <div> is removed", async () => {
    // Import slides into Export's slot, where div.tb-item:nth-child(1) and
    // every competitor's selector find it. It still reads Import, as it did
    // beside Export at capture.
    const container = await mount(`
      <main><div class="toolbar">
        <div class="tb-item" data-name="export">Export</div>
        <div class="tb-item" data-name="import">Import</div>
        <div class="tb-item" data-name="archive">Archive</div>
      </div></main>`);
    const step = the("[data-name=export]", container);
    const fingerprint = captureFingerprint(step);
    const css = fingerprint.signals.recordedSelectors?.css ?? "";
    step.remove();
    expect(document.querySelector(css)?.getAttribute("data-name")).toBe("import");
    expect(resolve(fingerprint, domCandidateProvider(document)).status).toBe("abstained");
  });

  // Jenny's Approve has a twin on Elliot's card, and the step is hers. Each
  // case is a release, then what the engine shows and what told it from
  // its twin, beside what the CSS selector recorded for the step finds,
  // which is what a selector-based DAP shows. ODUX-72 has the table.
  const card = (person: string, cards: ParentNode) => the(`[data-name="${person}'s card"]`, cards);
  const approveOf = (person: string, cards: ParentNode) =>
    the(`[data-name="${person}'s approve"]`, cards);
  const releases: [string, (cards: ParentNode) => void, string, string | null][] = [
    ["nothing", () => undefined, "Jenny's approve, by record", "Jenny's approve"],
    ["Jenny's Approve removed", (cards) => approveOf("Jenny", cards).remove(), "ambiguous", null],
    // The one Approve left is Elliot's, alone on the page and matching
    // exactly. His card still reads as it did beside hers.
    ["Jenny's card removed", (cards) => card("Jenny", cards).remove(), "ambiguous", null],
    [
      "Elliot's Approve removed",
      (cards) => approveOf("Elliot", cards).remove(),
      "Jenny's approve, by record",
      "Jenny's approve",
    ],
    [
      // Her card moves into the first slot, where no selector recorded on
      // the second looks. This showed nothing: a miss no baseline found
      // either.
      "Elliot's card removed",
      (cards) => card("Elliot", cards).remove(),
      "Jenny's approve, by record",
      null,
    ],
    [
      // A selector-based DAP moves the guide to Elliot's request, silently.
      "the cards swapped",
      (cards) => card("Elliot", cards).before(card("Jenny", cards)),
      "Jenny's approve, by record",
      "Elliot's approve",
    ],
    [
      // Her card no longer shows all it did, and it still shows her name,
      // the one part of it that Elliot's card doesn't show.
      "Jenny's card gaining a line",
      (cards) => card("Jenny", cards).querySelector(".meta")?.append(" · 2 mutual friends"),
      "Jenny's approve, by record",
      "Jenny's approve",
    ],
    [
      // Another user's requests, in the same two slots: nobody saw either
      // card at capture, so the second one is all there is to go by.
      "both cards showing another user's requests",
      (cards) => {
        for (const [person, other] of [
          ["Elliot", "Stevie"],
          ["Jenny", "Veronika"],
        ] as const) {
          const header = card(person, cards).querySelector(".header");
          if (header) header.textContent = other;
        }
      },
      "Jenny's approve, by position",
      "Jenny's approve",
    ],
    [
      // Edited and moved, her card no longer shows all it did, and Elliot's
      // is in its slot, where the selector looks. It still shows her name,
      // so her button is found. Before a row was known by its parts, the
      // step showed nothing, though her button was on the page (ODUX-131).
      "Jenny's card gaining a line, then the cards swapped",
      (cards) => {
        card("Jenny", cards).querySelector(".meta")?.append(" · 2 mutual friends");
        card("Elliot", cards).before(card("Jenny", cards));
      },
      "Jenny's approve, by record",
      "Elliot's approve",
    ],
  ];
  for (const [release, change, shown, selectorFinds] of releases) {
    it(`tells Jenny's Approve from its twin. After ${release}: ${shown}`, async () => {
      const container = await mount(requestCards("Elliot", "Jenny"));
      const fingerprint = captureFingerprint(approveOf("Jenny", container));
      change(container);
      const outcome = resolve(fingerprint, domCandidateProvider(document));
      expect(outcome.status === "resolved" && outcome.followed).toBeFalsy();
      const by = outcome.tier === "exact" && outcome.chosenBy ? `, by ${outcome.chosenBy}` : "";
      expect(`${verdict(outcome) ?? "?"}${by}`).toBe(shown);
      const css = fingerprint.signals.recordedSelectors?.css ?? "";
      expect(document.querySelector(css)?.getAttribute("data-name") ?? null).toBe(selectorFinds);
    });
  }

  describe("a task edited, then sorted elsewhere", () => {
    // Shadcn's tasks table writes no key on its rows. The step is task
    // 4113's Select row: the row is known by what it shows, and by its own
    // parts, its id and its title. Task 4102 shows the same label, status
    // and priority, so those say nothing of whose row is whose.
    const tasks = [
      ["TASK-4127", "Bug", "Invoice PDFs round totals down", "In Progress", "High"],
      ["TASK-4119", "Feature", "Export the audit log", "Todo", "Medium"],
      ["TASK-4113", "Documentation", "Document the SCIM provisioning endpoints", "Backlog", "Low"],
      ["TASK-4108", "Bug", "Seat count ignores deactivated users", "Todo", "High"],
      ["TASK-4102", "Documentation", "Add a Danish translation", "Backlog", "Low"],
    ] as const;
    const table = `<table><tbody>${tasks
      .map(
        ([id, label, title, status, priority]) => `
          <tr data-name="${id}">
            <td><button role="checkbox" aria-label="Select row" class="peer size-4" data-name="${id}'s checkbox"></button></td>
            <td>${id}</td>
            <td><span class="badge">${label}</span><span class="title">${title}</span></td>
            <td>${status}</td>
            <td>${priority}</td>
          </tr>`,
      )
      .join("")}</tbody></table>`;
    const capture = async () => {
      const container = await mount(table);
      const fingerprint = captureFingerprint(the('[data-name="TASK-4113\'s checkbox"]', container));
      const row = (id: string) => the(`[data-name="${id}"]`, container);
      const body = the("tbody", container);
      return { fingerprint, row, body };
    };
    const look = (fingerprint: Fingerprint) => {
      const outcome = resolve(fingerprint, domCandidateProvider(document));
      const by = outcome.tier === "exact" && outcome.chosenBy ? `, by ${outcome.chosenBy}` : "";
      const flag = outcome.status === "resolved" && outcome.followed ? ", flagged" : "";
      const css = fingerprint.signals.recordedSelectors?.css ?? "";
      const selector = document.querySelector(css)?.getAttribute("data-name") ?? null;
      return { shown: `${verdict(outcome) ?? "?"}${by}${flag}`, selector };
    };

    it("keeps the id and the title as the row's own parts, and not what other tasks show", async () => {
      const { fingerprint } = await capture();
      expect(fingerprint.signals.row?.parts).toEqual([
        fnv1a("task-4113"),
        fnv1a("documentthescimprovisioningendpoints"),
      ]);
      expect(Fingerprint.safeParse(fingerprint).success).toBe(true);
    });

    it("finds task 4113 renamed and sorted to the bottom, where the selector finds task 4108", async () => {
      // A selector-based DAP shows the guide on task 4108's checkbox. This
      // showed nothing, though task 4113's was on the page.
      const { fingerprint, row, body } = await capture();
      the(".title", row("TASK-4113")).textContent = "Document the SCIM and SAML endpoints";
      body.append(row("TASK-4113"));
      expect(look(fingerprint)).toEqual({
        shown: "TASK-4113's checkbox, by record",
        selector: "TASK-4108's checkbox",
      });
    });

    it("finds it by its title once its id is changed and it is sorted to the top", async () => {
      const { fingerprint, row, body } = await capture();
      const task = row("TASK-4113");
      const id = task.children[1];
      if (id) id.textContent = "TASK-4113-A";
      body.prepend(task);
      expect(look(fingerprint).shown).toBe("TASK-4113's checkbox, by record");
    });

    it("never takes task 4102, which shows all but task 4113's id and title, once 4113 is removed", async () => {
      // Edited, task 4102's row no longer reads as a twin's did, and four of
      // its five parts are on task 4113's row too. None of 4113's own is.
      const { fingerprint, row } = await capture();
      row("TASK-4113").remove();
      the(".title", row("TASK-4102")).textContent = "Add Danish and Swedish translations";
      expect(look(fingerprint).shown).toBe("ambiguous");
    });
  });

  it("shows nothing once Jenny's card is removed and Matt's, below it, slides into its slot", async () => {
    // Three requests, the step on the second. The selector finds the second
    // card's Approve, Matt's now, and a selector-based DAP shows the guide
    // there, silently. Matt's card reads as it did below hers at capture.
    const container = await mount(requestCards("Elliot", "Jenny", "Matt"));
    const fingerprint = captureFingerprint(approveOf("Jenny", container));
    card("Jenny", container).remove();
    const css = fingerprint.signals.recordedSelectors?.css ?? "";
    expect(document.querySelector(css)?.getAttribute("data-name")).toBe("Matt's approve");
    const outcome = resolve(fingerprint, domCandidateProvider(document));
    expect(`${outcome.tier} ${verdict(outcome) ?? "?"}`).toBe("abstain ambiguous");
  });

  it("asks the author once Jenny's card is replaced by a new request in its place", async () => {
    // Her request is approved and drops out, and Matt's new one takes its
    // exact place. Every selector shows the guide on Matt's Approve, with
    // no flag, and the engine took it by its place the same way. Elliot's
    // card still reads as it did beside hers, so this is the author's own
    // list and her record has left it: the engine shows Matt's Approve,
    // flagged for the author (ODUX-147, decided 18 Nov 2026).
    const container = await mount(requestCards("Elliot", "Jenny"));
    const fingerprint = captureFingerprint(approveOf("Jenny", container));
    card("Jenny", container).replaceWith(made(requestCards("Matt"), ".card"));
    const outcome = resolve(fingerprint, domCandidateProvider(document));
    expect(verdict(outcome)).toBe("Matt's approve");
    expect(outcome).toMatchObject({
      tier: "exact",
      chosenBy: "position",
      followed: { selector: "css", failed: "ambiguous" },
    });
  });

  /**
   * What a look came to, and what each recorded selector finds on the page,
   * as "css / positional path / XPath": where a DAP that records that
   * selector shows its guide. The engine's part says what told the step
   * from its twins, and the flag with the selector followed, if any.
   */
  const lookAfter = (fingerprint: Fingerprint) => {
    const outcome = resolve(fingerprint, domCandidateProvider(document));
    const by = outcome.tier === "exact" && outcome.chosenBy ? `, by ${outcome.chosenBy}` : "";
    const followed = outcome.status === "resolved" ? outcome.followed : undefined;
    const flag = followed ? `, flagged${followed.selector ? ` (${followed.selector})` : ""}` : "";
    const recorded = fingerprint.signals.recordedSelectors ?? {};
    const finds = (["css", "positionalPath", "xpath"] as const).map((name) => {
      const selector = recorded[name];
      const found = selector === undefined ? null : findRecorded(document, name, selector);
      return found?.getAttribute("data-name") ?? "nothing";
    });
    return { engine: `${verdict(outcome) ?? "?"}${by}${flag}`, selectors: finds.join(" / ") };
  };

  // A header whose three buttons draw their icons with PNG images, which
  // the engine doesn't read, since a PNG is as often a photo (ODUX-123). Reading
  // them waits for a real app that draws icons so (ODUX-158). They sit in no rows and show no text, so no
  // record tells the bell from its two twins, and only the recorded
  // selector's place does, while all three are on the page.
  const imageIcon = (name: string) =>
    `<button class="icon-btn" type="button" data-name="${name}"><img src="${onePixelPng}" alt=""></button>`;
  const imageIconHeader = `
    <header>
      <span>Reports</span>
      ${["search", "bell", "settings"].map(imageIcon).join("")}
    </header>`;

  // A users table that lists each user twice, as Flowbite's demo did. The
  // step is Edit user on the first row that reads Michael Gough. What its
  // row shows holds for both rows that read so, so capture keeps it among
  // the twins' rows too, and the recorded selector picks between them, as a
  // selector-based DAP does. Real lists rarely show the same row twice, so
  // nothing more is done for it (ODUX-158). On the unchanged table the step
  // shows with no flag: where capture kept nothing of its row, it was
  // flagged as a record that had left the list.
  const users = ["Neil Sims", "Michael Gough", "Bonnie Green"];
  const userRow = (name: string, which: string) =>
    `<tr><td>${name}</td><td>Admin</td><td><button class="edit" type="button" data-name="${name.split(" ")[0]?.toLowerCase() ?? ""}-${which}">Edit user</button></td></tr>`;
  const doubledTable = () =>
    `<table><tbody>${[...users.map((name) => userRow(name, "first")), ...users.map((name) => userRow(name, "double"))].join("")}</tbody></table>`;

  it("leaves two rows that read exactly alike to the recorded selector", async () => {
    const container = await mount(doubledTable());
    const step = the("[data-name=michael-first]", container);
    const fingerprint = captureFingerprint(step);
    expect(fingerprint.twins).toBe(5);
    expect(fingerprint.alikeTwins).toBeUndefined();
    expect(fingerprint.signals.row?.content).toBeDefined();
    const outcome = resolve(fingerprint, domCandidateProvider(document));
    expect(outcome).toMatchObject({ status: "resolved", chosenBy: "position" });
    if (outcome.status !== "resolved") return;
    expect(outcome.match.candidate.handle).toBe(step);
    expect(outcome.followed).toBeUndefined();
  });

  it("stays on the step's row once it is edited, flagged, never on the row left reading as it did", async () => {
    // The double is now the one row that shows what the step's showed at
    // capture. Taken for the step's record, it showed the wrong user's Edit
    // with no flag, where every selector still finds the step's.
    const container = await mount(doubledTable());
    const step = the("[data-name=michael-first]", container);
    const fingerprint = captureFingerprint(step);
    const name = step.closest("tr")?.querySelector("td");
    if (name) name.textContent = "Michael Gough-Sims";
    const outcome = resolve(fingerprint, domCandidateProvider(document));
    expect(outcome).toMatchObject({
      status: "resolved",
      chosenBy: "position",
      followed: { selector: "css", failed: "ambiguous" },
    });
    if (outcome.status !== "resolved") return;
    expect(outcome.match.candidate.handle).toBe(step);
  });

  // Django's admin sidebar: a table for each app, a row for each model,
  // and on each row a link to the model's list and an Add link to its add
  // page. The step is Add on the Customers row. Its row shows one thing no
  // other row does, the word Customers, and only its Add goes to
  // /admin/billing/customer/add/ (ODUX-153).
  const models = ["customer", "invoice", "payment"];
  const modelRow = (model: string, label = `${model[0]?.toUpperCase() ?? ""}${model.slice(1)}s`) =>
    `<tr class="model-${model}"><th scope="row"><a href="/admin/billing/${model}/" data-name="${model}s">${label}</a></th><td><a href="/admin/billing/${model}/add/" class="addlink" data-name="add-${model}">Add</a></td></tr>`;
  const sidebar = (rows: string[]) =>
    `<nav aria-label="Sidebar"><table><caption>Billing</caption><tbody>${rows.join("")}</tbody></table></nav>`;

  it("records where Add customer goes, since no other Add goes there", async () => {
    const container = await mount(sidebar(models.map((model) => modelRow(model))));
    const fingerprint = captureFingerprint(the("[data-name=add-customer]", container));
    expect(fingerprint.twins).toBe(2);
    expect(fingerprint.signals.row?.target).toBe(fnv1a("/admin/billing/customer/add/"));
    expect(Fingerprint.safeParse(fingerprint).success).toBe(true);
  });

  it("records no target where every row's link goes to the same place", async () => {
    const row = (model: string) =>
      `<tr><th scope="row">${model}</th><td><a href="#" class="addlink" data-name="add-${model}">Add</a></td></tr>`;
    const container = await mount(sidebar(models.map(row)));
    const fingerprint = captureFingerprint(the("[data-name=add-customer]", container));
    expect(fingerprint.twins).toBe(2);
    expect(fingerprint.signals.row?.target).toBeUndefined();
  });

  const sidebarChanges: [name: string, change: (nav: Element) => void, engine: string][] = [
    ["nothing", () => undefined, "add-customer, by record"],
    [
      // Its row showed Customers, Add. Now no row does, and none still
      // shows its one part of its own, the word: before, it was taken by
      // its place and flagged, since the other rows read as at capture.
      "Customers relabelled Clients",
      (nav) => {
        the("[data-name=customers]", nav).textContent = "Clients";
      },
      "add-customer, by record",
    ],
    [
      "Customers removed",
      (nav) => the("[data-name=customers]", nav).remove(),
      "add-customer, by record",
    ],
    [
      "its row edited and moved to the end",
      (nav) => {
        the("[data-name=customers]", nav).textContent = "Customers (edited)";
        const row = the("[data-name=add-customer]", nav).closest("tr");
        if (row) the("tbody", nav).append(row);
      },
      "add-customer, by record",
    ],
    [
      // A new model in its place links to its own add page: nothing links
      // where Add customer did, and it is shown by its place, flagged, as
      // before.
      "its row replaced by a new model's",
      (nav) => {
        const row = the("[data-name=add-customer]", nav).closest("tr");
        row?.insertAdjacentHTML("beforebegin", modelRow("vendor"));
        row?.remove();
      },
      "add-vendor, by position, flagged (css)",
    ],
  ];
  for (const [changed, change, engine] of sidebarChanges) {
    it(`finds Add customer by where it goes once its row changes. After ${changed}: ${engine}`, async () => {
      const container = await mount(sidebar(models.map((model) => modelRow(model))));
      const fingerprint = captureFingerprint(the("[data-name=add-customer]", container));
      change(the("nav", container));
      expect(lookAfter(fingerprint).engine).toBe(engine);
    });
  }

  it("asks the author once the bell is removed, where its place alone would take settings for it", async () => {
    // Settings slides into the bell's place, one of two buttons left where
    // there were three. The count says a twin is gone and nothing says
    // which, so the place is not taken with no flag, as a selector-based
    // DAP takes it. The selector is followed, flagged, as it was before
    // twins were told apart: still the wrong button, since the engine
    // reads no PNG icon (ODUX-158), but the author is told. Drawn with SVGs,
    // the three are told apart by their icons, and the bell shows nothing
    // once it is removed (ODUX-123, below).
    const container = await mount(imageIconHeader);
    const bell = the("[data-name=bell]", container);
    const fingerprint = captureFingerprint(bell);
    bell.remove();
    const outcome = resolve(fingerprint, domCandidateProvider(document));
    expect(`${outcome.tier} ${verdict(outcome) ?? "?"}`).toBe("exact settings");
    expect(outcome.tier === "exact" && outcome.chosenBy).toBeUndefined();
    expect(outcome).toMatchObject({ followed: { selector: "css", failed: "ambiguous" } });
  });

  /** What the engine shows, with `, flagged` where it only followed the recorded selector. */
  const shown = (fingerprint: Fingerprint) => {
    const outcome = resolve(fingerprint, domCandidateProvider(document));
    const flagged = outcome.status === "resolved" && outcome.followed ? ", flagged" : "";
    return `${outcome.tier} ${verdict(outcome) ?? "?"}${flagged}`;
  };

  it("finds each of a page header's three icon buttons as itself, exactly", async () => {
    // A role and the header, 6 points, were all any of them had, so each
    // showed only where its recorded selector found it, flagged.
    const container = await mount(iconHeader);
    for (const name of ["search", "bell", "settings"]) {
      const fingerprint = captureFingerprint(the(`[data-name=${name}]`, container));
      expect(shown(fingerprint)).toBe(`exact ${name}`);
    }
  });

  it("still finds the bell after a rebuild gives the buttons' class a new hash", async () => {
    // button.css-1yxmbwk:nth-child(3) finds nothing then. A selector-based
    // DAP's positional paths still find the bell, so we missed its guide.
    const container = await mount(iconHeader);
    const fingerprint = captureFingerprint(the("[data-name=bell]", container));
    for (const button of Array.from(container.querySelectorAll("button"))) {
      button.className = "css-9q8w7e";
    }
    expect(document.querySelector(fingerprint.signals.recordedSelectors?.css ?? "")).toBeNull();
    expect(shown(fingerprint)).toBe("exact bell");
  });

  it("shows nothing once the bell is removed, where its selector finds the settings button", async () => {
    // Settings is the header's third child now. It still shows the gear it
    // showed beside the bell at capture.
    const container = await mount(iconHeader);
    const bell = the("[data-name=bell]", container);
    const fingerprint = captureFingerprint(bell);
    const css = fingerprint.signals.recordedSelectors?.css ?? "";
    bell.remove();
    expect(document.querySelector(css)?.getAttribute("data-name")).toBe("settings");
    expect(resolve(fingerprint, domCandidateProvider(document)).status).toBe("abstained");
  });

  it("finds the bell once the search button before it is removed, where its selector finds settings", async () => {
    // Every button moves up one, so button.css-1yxmbwk:nth-child(3) finds
    // the settings button, and a selector-based DAP shows the bell's guide
    // on it. The engine followed the selector there too, flagged, as it did
    // for the delete icon of Flowbite's toolbar once the settings icon went.
    const container = await mount(iconHeader);
    const fingerprint = captureFingerprint(the("[data-name=bell]", container));
    const css = fingerprint.signals.recordedSelectors?.css ?? "";
    the("[data-name=search]", container).remove();
    expect(document.querySelector(css)?.getAttribute("data-name")).toBe("settings");
    expect(shown(fingerprint)).toBe("exact bell");
  });

  /** An SVG as a data: URI, as an <img> or a stylesheet draws it. */
  const svgUri = (svg: string) =>
    `data:image/svg+xml,${encodeURIComponent(svg.replace("<svg", "<svg xmlns='http://www.w3.org/2000/svg'"))}`;
  const headerIcons = { search: searchIcon, bell: bellIcon, settings: gearIcon };
  /** A page header whose three buttons draw their icons one way, from ODUX-123's four. */
  const drawnHeader = (
    button: (name: keyof typeof headerIcons, svg: string) => string,
    style = "",
  ) =>
    `<style>${style}</style><header><span>Reports</span>${Object.entries(headerIcons)
      .map(([name, svg]) => button(name as keyof typeof headerIcons, svg))
      .join("")}</header>`;
  const drawnHeaders: [kind: string, html: string][] = [
    [
      "an SVG image",
      drawnHeader(
        (name, svg) =>
          `<button class="css-1yxmbwk" type="button" data-name="${name}"><img src="${svgUri(svg)}" width="20" height="20" alt=""></button>`,
      ),
    ],
    [
      // Each icon is a class of its own, as emotion hashes them, and the
      // shared class masks the button's ::before with it.
      "a CSS mask on the button's ::before",
      drawnHeader(
        (name) =>
          `<button class="css-1yxmbwk css-${name}" type="button" data-name="${name}"></button>`,
        `.css-1yxmbwk::before { content: ""; display: block; width: 20px; height: 20px; background: currentColor; mask: var(--icon) center / contain no-repeat; }` +
          Object.entries(headerIcons)
            .map(([name, svg]) => `.css-${name} { --icon: url("${svgUri(svg)}"); }`)
            .join(""),
      ),
    ],
    [
      "an icon font's glyph on an empty <span>",
      drawnHeader(
        (name) =>
          `<button class="css-1yxmbwk" type="button" data-name="${name}"><span class="glyphicon glyphicon-${name}"></span></button>`,
        `.glyphicon { display: inline-block; }` +
          Object.keys(headerIcons)
            .map((name, at) => `.glyphicon-${name}::before { content: "\\e00${at}"; }`)
            .join(""),
      ),
    ],
    [
      "a custom element that draws it in its shadow root",
      drawnHeader(
        (name, svg) =>
          `<button class="css-1yxmbwk" type="button" data-name="${name}"><sl-icon name="${name}"><template shadowrootmode="open">${svg}</template></sl-icon></button>`,
      ),
    ],
  ];
  for (const [kind, html] of drawnHeaders) {
    it(`tells the bell from search and settings by its icon, drawn as ${kind}`, async () => {
      // Before ODUX-123 nothing read these, so the three were twins, told by
      // the bell's number among them, and removing it slid settings into
      // its place, flagged.
      const container = await mount(html);
      const bell = the("[data-name=bell]", container);
      const fingerprint = captureFingerprint(bell);
      expect(fingerprint.twins).toBeUndefined();
      expect(fingerprint.signals.icon).toBeDefined();
      expect(shown(fingerprint)).toBe("exact bell");
      // A rebuild rehashes the class they share, in the stylesheet too.
      for (const button of Array.from(container.querySelectorAll("button"))) {
        button.classList.replace("css-1yxmbwk", "css-9q8w7e");
      }
      const style = the("style", container);
      style.textContent = (style.textContent ?? "").replaceAll("css-1yxmbwk", "css-9q8w7e");
      expect(shown(fingerprint)).toBe("exact bell");
      bell.remove();
      expect(resolve(fingerprint, domCandidateProvider(document)).status).toBe("abstained");
    });
  }

  it("still finds the bell once every button is given an aria-label", async () => {
    // The fix we ask for at pick time, made after capture instead.
    const container = await mount(iconHeader);
    const fingerprint = captureFingerprint(the("[data-name=bell]", container));
    for (const button of Array.from(container.querySelectorAll("button"))) {
      button.setAttribute("aria-label", button.getAttribute("data-name") ?? "");
    }
    expect(shown(fingerprint)).toBe("exact bell");
  });

  it("finds Semantic UI's Add users, an icon in a <div> with no role, in no landmark", async () => {
    // 1 point, for its classes, before its icon was read. The column
    // around it holds the same one icon, and text, so it shows none.
    const container = await mount(`
      <div class="twelve wide column">
        <div class="ui icon button" data-tooltip="Add users to your feed" data-name="add users">
          <i class="add icon"></i>
        </div>
        ${requestCards("Elliot", "Jenny")}
      </div>`);
    const fingerprint = captureFingerprint(the('[data-name="add users"]', container));
    expect(shown(fingerprint)).toBe("exact add users");
    // Still, once a card's button is reworded, and the cards around the
    // step no longer look as they were remembered.
    the('[data-name="Jenny\'s approve"]', container).textContent = "Accept";
    expect(shown(fingerprint)).toBe("exact add users");
  });

  /**
   * MUI's dashboard: Open notifications and the colour-mode toggle, which
   * has no label and shows a sun in the light theme and a moon in the dark.
   */
  const sun =
    "M12 7c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5M2 13h2c.55 0 1-.45 1-1s-.45-1-1-1H2c-.55 0-1 .45-1 1s.45 1 1 1";
  const moon =
    "M9.37 5.51c-.18.64-.27 1.31-.27 1.99 0 4.08 3.32 7.4 7.4 7.4.68 0 1.35-.09 1.99-.27C17.45 17.19 14.93 19 12 19c-3.86 0-7-3.14-7-7 0-2.93 1.81-5.45 4.37-6.49";
  const muiHeader = `
    <main><div class="MuiStack-root css-ktp1j">
      <button class="MuiButtonBase-root MuiIconButton-root css-czvcol" aria-label="Open notifications" data-name="notifications">${bellIcon}</button>
      <button class="MuiButtonBase-root MuiIconButton-root css-jn7811" data-name="colour mode"><svg viewBox="0 0 24 24"><path d="${sun}"/></svg></button>
    </div></main>`;

  it("finds MUI's colour-mode toggle once Open notifications beside it is reworded", async () => {
    // It resolved only because Open notifications was remembered, and tied
    // with it again as soon as that read Show notifications.
    const container = await mount(muiHeader);
    const fingerprint = captureFingerprint(the('[data-name="colour mode"]', container));
    the("[data-name=notifications]", container).setAttribute("aria-label", "Show notifications");
    expect(shown(fingerprint)).toBe("exact colour mode");
  });

  it("shows that toggle only where its selector finds it, flagged, in the other theme", async () => {
    // The cost of telling a button by its icon: one that shows its state
    // isn't the icon captured in the other state. The step still shows, as
    // it does in a selector-based DAP, and its author is asked.
    const container = await mount(muiHeader);
    const toggle = the('[data-name="colour mode"]', container);
    const fingerprint = captureFingerprint(toggle);
    the("path", toggle).setAttribute("d", moon);
    expect(shown(fingerprint)).toBe("healed colour mode, flagged");
    // After a rebuild too, no CSS selector finds it: css-jn7811 is emotion's
    // hash, and the build writes another. It is still the second button of
    // the same toolbar, where its positional path finds it, as a DAP that
    // records the element's place does.
    toggle.className = "MuiButtonBase-root MuiIconButton-root css-4k2j1h";
    const css = fingerprint.signals.recordedSelectors?.css ?? "";
    expect(css).toContain("css-jn7811");
    expect(document.querySelector(css)).toBeNull();
    expect(shown(fingerprint)).toBe("healed colour mode, flagged");
    expect(resolve(fingerprint, domCandidateProvider(document))).toMatchObject({
      followed: { selector: "positionalPath", failed: "ambiguous" },
    });
  });

  it("still finds the tab captured while active as exact, once another tab is active", async () => {
    const named = await mountSettingsPage();
    const general = named.get("general tab");
    const members = named.get("members tab");
    if (!general || !members) throw new Error("No tabs");
    const fingerprint = captureFingerprint(general);
    general.classList.remove("tab--active");
    members.classList.add("tab--active");
    const outcome = resolve(fingerprint, domCandidateProvider(document));
    expect(outcome.tier).toBe("exact");
  });
});

describe("the signed-in user's data", () => {
  // shadcn/ui's sidebar user menu, as the shadcn-inbox fixture has it: the
  // avatar's fallback, the user's name and their email. Tailwind's grid
  // class lays the name and email out as a grid, so they read as two words.
  const sidebarMenu = (name: string, email: string) => `
    <nav aria-label="Account">
      <button class="peer/menu-button" aria-haspopup="menu" data-target>
        <span class="avatar"><span class="avatar-fallback">CN</span></span>
        <div class="grid" style="display: grid"><span class="truncate font-medium">${name}</span><span class="truncate text-xs">${email}</span></div>
      </button>
      <button class="peer/menu-button" aria-label="Notifications">🔔</button>
    </nav>`;
  const dana = { name: "Dana Whitfield", email: "dana@fernhill.io" };
  const kofi = { name: "Kofi Mensah", email: "kofi@fernhill.io" };

  it("records where the author's name and email sit in the name and text", async () => {
    const target = await render(sidebarMenu(dana.name, dana.email));
    const fingerprint = captureFingerprint(target, { user: dana });
    expect(fingerprint.signals.accessibleName).toBe("CN Dana Whitfield dana@fernhill.io");
    expect(fingerprint.userData).toEqual({
      accessibleName: [
        { attribute: "name", start: 3, end: 17 },
        { attribute: "email", start: 18, end: 34 },
      ],
      textNormalized: [
        { attribute: "name", start: 3, end: 17 },
        { attribute: "email", start: 18, end: 34 },
      ],
    });
    expect(Fingerprint.parse(fingerprint)).toEqual(fingerprint);
  });

  it("finds the menu for another user, with no flag", async () => {
    const authors = await mount(sidebarMenu(dana.name, dana.email));
    const captured = captureFingerprint(the("[data-target]", authors), { user: dana });
    authors.remove();
    const container = await mount(sidebarMenu(kofi.name, kofi.email));
    const outcome = resolve(captured, domCandidateProvider(container.ownerDocument), {
      user: kofi,
    });
    expect(outcome.status === "resolved" && outcome.tier).toBe("exact");
    expect(outcome.status === "resolved" && outcome.followed).toBeUndefined();
  });

  it("finds shadcn's avatar menu for another user by their initials", async () => {
    // shadcn-tasks' user nav: the button shows the avatar's fallback, the
    // initials of the user's name, and nothing else.
    const avatar = (initials: string) =>
      `<button class="relative h-8 w-8 rounded-full" aria-haspopup="menu" data-target><span class="avatar"><span class="avatar-fallback">${initials}</span></span></button><button aria-label="Notifications">🔔</button>`;
    const authors = await mount(avatar("DW"));
    const captured = captureFingerprint(the("[data-target]", authors), { user: dana });
    authors.remove();
    expect(captured.userData?.accessibleName).toEqual([
      { attribute: "name", start: 0, end: 2, initials: true },
    ]);
    const container = await mount(avatar("KM"));
    const outcome = resolve(captured, domCandidateProvider(container.ownerDocument), {
      user: kofi,
    });
    expect(outcome.status === "resolved" && outcome.tier).toBe("exact");
    expect(outcome.status === "resolved" && outcome.followed).toBeUndefined();
  });

  it("captures as before when it is given no attributes", async () => {
    const target = await render(sidebarMenu(dana.name, dana.email));
    expect(captureFingerprint(target, {})).toEqual(captureFingerprint(target));
    expect(captureFingerprint(target).userData).toBeUndefined();
  });

  it("finds an account link in the page's header for another user, with no flag", async () => {
    // A header link to the user's profile, named after them, opening nothing.
    const header = (name: string) =>
      `<header><a href="/settings/profile" class="account" data-target>${name}</a><a href="/help">Help</a></header>`;
    const { captured, outcome } = await viewed(header(dana.name), dana, header(kofi.name), kofi);
    expect(captured.userData).toBeDefined();
    expect(described(outcome)).toBe(`exact on ${kofi.name}`);
  });

  it("finds the user's link in AdminLTE's sidebar for another user, where master flags it", async () => {
    // AdminLTE 3's user panel, as its starter page has it: the user's
    // picture and name in the sidebar, the name a plain link that opens
    // nothing. No guess from the page told it from a record.
    const sidebar = (name: string) =>
      `<aside class="main-sidebar"><div class="sidebar"><div class="user-panel d-flex"><div class="image"><img src="user.jpg" class="img-circle" alt="User Image"></div><div class="info"><a href="#" class="d-block" data-target>${name}</a></div></div><nav class="mt-2"><ul class="nav nav-sidebar"><li class="nav-item"><a href="/dashboard" class="nav-link"><p>Dashboard</p></a></li><li class="nav-item"><a href="/widgets" class="nav-link"><p>Widgets</p></a></li></ul></nav></div></aside><div class="content-wrapper"><h1>Dashboard</h1></div>`;
    const { outcome, onMaster } = await viewed(sidebar(dana.name), dana, sidebar(kofi.name), kofi);
    expect(described(outcome)).toBe(`exact on ${kofi.name}`);
    expect(described(onMaster)).toBe(`healed on ${kofi.name}, flagged (ambiguous)`);
  });

  describe("on a page that also shows the viewer's own data as a record", () => {
    // An admin's users table, an activity feed, the tasks assigned to them:
    // the viewer's name or initials read there as on the account control,
    // in their version. Capture remembers the author's record on the
    // author's page as a lookalike, by its look with the author's data, and
    // the viewer's record is known as that one with the viewer's data put
    // back as the author's. Without that, a build of 21 Nov 2026 found the
    // viewer's control but flagged it, as master does.
    const ana = "Ana Brown";
    const avatarOf = (name: string) =>
      name
        .split(" ")
        .map((word) => word.charAt(0))
        .join("");
    /** AdminLTE 3's user panel in the sidebar, above its users table. */
    const adminLte = (user: string, rows: readonly string[]) =>
      `<aside class="main-sidebar"><div class="sidebar"><div class="user-panel d-flex"><div class="image"><img src="user.jpg" class="img-circle" alt="User Image"></div><div class="info"><a href="#" class="d-block" data-target>${user}</a></div></div><nav class="mt-2"><ul class="nav nav-sidebar"><li class="nav-item"><a href="/dashboard" class="nav-link"><p>Dashboard</p></a></li><li class="nav-item"><a href="/users" class="nav-link"><p>Users</p></a></li></ul></nav></div></aside><div class="content-wrapper"><h1>Users</h1><table class="table"><tbody>${rows
        .map(
          (name, i) =>
            `<tr><td>${i + 1}</td><td><a href="#">${name}</a></td><td><a href="#" class="btn btn-sm">Edit</a></td></tr>`,
        )
        .join("")}</tbody></table></div>`;
    /** A header link to the user's profile, above a feed of who commented. */
    const feed = (user: string, commenters: readonly string[]) =>
      `<header><a href="/settings/profile" class="account" data-target>${user}</a><a href="/help">Help</a></header><main><ul>${commenters
        .map((name, i) => `<li><a href="/people/${i}">${name}</a> commented on Q3 plan</li>`)
        .join("")}</ul></main>`;
    /** shadcn's initials avatar in the header, above tasks with their assignee's avatar. */
    const tasks = (user: string, rows: readonly (readonly [string, string])[]) =>
      `<header><span>Tasks</span><button class="relative h-8 w-8 rounded-full" aria-haspopup="menu" data-target><span class="avatar"><span class="avatar-fallback">${avatarOf(user)}</span></span></button></header><main><table><tbody>${rows
        .map(
          ([task, who]) =>
            `<tr><td>${task}</td><td><button class="relative h-6 w-6 rounded-full" aria-haspopup="menu"><span class="avatar"><span class="avatar-fallback">${avatarOf(who)}</span></span></button></td></tr>`,
        )
        .join("")}</tbody></table></main>`;

    it.each([
      {
        case: "AdminLTE's sidebar link, above a users table with the viewer's row",
        authors: adminLte(dana.name, [dana.name, ana]),
        viewers: adminLte(kofi.name, [dana.name, ana, kofi.name]),
      },
      {
        case: "a header link to the profile, above a feed with the viewer's comment",
        authors: feed(dana.name, [dana.name, ana]),
        viewers: feed(kofi.name, [kofi.name, ana, dana.name]),
      },
      {
        case: "shadcn's initials avatar, above another customer's tasks with one assigned to the viewer",
        authors: tasks(dana.name, [
          ["Brief", dana.name],
          ["Ship", ana],
        ]),
        viewers: tasks(kofi.name, [
          ["Plan", "Ama Owusu"],
          ["Copy", kofi.name],
        ]),
      },
      {
        case: "shadcn's initials avatar, above the author's tasks once the viewer has one",
        authors: tasks(dana.name, [
          ["Brief", dana.name],
          ["Ship", ana],
        ]),
        viewers: tasks(kofi.name, [
          ["Brief", dana.name],
          ["Ship", ana],
          ["Copy", kofi.name],
        ]),
      },
    ])("finds $case, with no flag, where master flags it", async (look) => {
      const { outcome, onMaster } = await viewed(look.authors, dana, look.viewers, kofi);
      expect(outcome.status === "resolved" && outcome.match.candidate.handle).toBe(
        the("[data-target]"),
      );
      expect(described(outcome)).toMatch(/^exact on [^,]*$/);
      expect(described(onMaster)).toMatch(/flagged \(ambiguous\)$/);
      expect(onMaster.status === "resolved" && onMaster.match.candidate.handle).toBe(
        the("[data-target]"),
      );
    });

    it("never takes the viewer's own task for the avatar, once the avatar is gone", async () => {
      // A release moves the user nav off the page. Kofi's tasks still read
      // KM, as his avatar did in his version, and each is known as the
      // task Dana saw, so none is taken for it.
      const mine = (user: string) =>
        tasks(user, [
          ["Brief", user],
          ["Ship", user],
        ]);
      const gone = mine(kofi.name).replace(
        /<header>.*<\/header>/,
        "<header><span>Tasks</span></header>",
      );
      const { outcome, onMaster } = await viewed(mine(dana.name), dana, gone, kofi);
      expect(outcome.status).toBe("abstained");
      expect(onMaster.status).toBe("abstained");
    });

    describe("where a record reading as the control is new since capture", () => {
      // Dana had no comment in the feed at capture, so none is remembered.
      // Once she comments, master flags her own link, which the score can't
      // tell from her comment's. Kofi's comment is the same to his link.
      const captured = feed(dana.name, [ana]);

      it("flags the control for its author, on master", async () => {
        const { onMaster } = await viewed(captured, dana, feed(dana.name, [dana.name, ana]), dana);
        expect(described(onMaster)).toBe(`exact on ${dana.name}, flagged (ambiguous)`);
        expect(onMaster.status === "resolved" && onMaster.match.candidate.handle).toBe(
          the("[data-target]"),
        );
      });

      it("flags it for another user too, as for the author", async () => {
        const { outcome, onMaster } = await viewed(
          captured,
          dana,
          feed(kofi.name, [kofi.name, ana]),
          kofi,
        );
        expect(described(outcome)).toBe(`exact on ${kofi.name}, flagged (ambiguous)`);
        expect(described(onMaster)).toBe(`healed on ${kofi.name}, flagged (ambiguous)`);
        for (const shown of [outcome, onMaster]) {
          expect(shown.status === "resolved" && shown.match.candidate.handle).toBe(
            the("[data-target]"),
          );
        }
      });
    });
  });

  /**
   * Captured as Dana on her page, then resolved on the viewer's, with
   * their attributes and, as on master, without. The step is the element
   * marked data-target; each element is described by its text. Where the
   * label holds Dana's data, the picker asks her whether every user sees
   * their own there, and keeps `userData` only on a Yes.
   */
  async function viewed(
    authorsPage: string,
    author: UserAttributes,
    viewersPage: string,
    viewer: UserAttributes,
    answer: "yes" | "no" = "yes",
  ) {
    const authors = await mount(authorsPage);
    const { userData, ...read } = captureFingerprint(the("[data-target]", authors), {
      user: author,
    });
    authors.remove();
    const captured: Fingerprint = answer === "yes" && userData ? { ...read, userData } : read;
    const container = await mount(viewersPage);
    const provider = domCandidateProvider(container.ownerDocument);
    const outcome = resolve(captured, provider, { user: viewer });
    const onMaster = resolve(captured, provider);
    return { captured, asked: userData !== undefined, outcome, onMaster };
  }

  function described(outcome: ResolveOutcome<Element>): string {
    if (outcome.status !== "resolved") return `nothing, ${outcome.reason}`;
    const flagged = outcome.followed ? `, flagged (${outcome.followed.failed})` : "";
    return `${outcome.tier} on ${outcome.match.candidate.handle.textContent.trim()}${flagged}`;
  }

  describe("where the label is a record about the author, or the app's own copy", () => {
    // Capture records where the author's data sits in any label that holds
    // it, so the picker can ask. A build of 20 Nov 2026 guessed the answer
    // from the page instead, Yes for any control that opens a menu or a
    // popup or sits in the page's header, and No anywhere else. On each
    // record below that opens a popup or sits in the header, it showed the
    // step where master doesn't: flagged where master finds it, or on the
    // viewer's own record, with no flag, where master flags another or
    // shows nothing. The author answers No for a record, so the step is
    // found as on master.

    /** A members list, as every B2B app's team settings have: each row names a member. */
    const members = (names: readonly string[], step?: string) =>
      `<main aria-label="Members"><table><tbody>${names
        .map(
          (name, i) =>
            `<tr><td><a href="/members/${i + 1}" ${name === step ? "data-target" : ""}>${name}</a></td><td><button>Change role</button></td></tr>`,
        )
        .join("")}</tbody></table></main>`;
    const lena = { name: "Lena Park", email: "lena@fernhill.io" };

    it.each([
      {
        case: "a member on the page at capture",
        before: [dana.name, kofi.name, "Ana Brown"],
        after: [dana.name, kofi.name, "Ana Brown"],
        viewer: kofi,
      },
      {
        case: "a member who joined after capture",
        before: [dana.name, kofi.name, "Ana Brown"],
        after: [dana.name, kofi.name, "Ana Brown", lena.name],
        viewer: lena,
      },
      {
        case: "a member who joined after the author captured it alone in a new workspace",
        before: [dana.name],
        after: [dana.name, kofi.name],
        viewer: kofi,
      },
    ])("keeps a step on the author's own row in a members list for $case", async (look) => {
      const { asked, outcome, onMaster } = await viewed(
        members(look.before, dana.name),
        dana,
        members(look.after),
        look.viewer,
        "no",
      );
      expect(asked).toBe(true);
      expect(described(outcome)).toBe(`exact on ${dana.name}`);
      expect(described(outcome)).toBe(described(onMaster));
    });

    /** A task list with an assignee picker on each row, as project tools have. */
    const tasks = (rows: readonly (readonly [string, string])[], step?: string) =>
      `<main aria-label="Tasks"><table><tbody>${rows
        .map(
          ([task, who]) =>
            `<tr><td><a href="/tasks/${task}">${task}</a></td><td><button aria-haspopup="listbox" ${task === step ? "data-target" : ""}>${who}</button></td></tr>`,
        )
        .join("")}</tbody></table></main>`;
    /** A board of cards, each with its assignee's avatar opening a menu. */
    const board = (cards: readonly (readonly [string, string])[], step?: string) =>
      `<main aria-label="Board"><div class="column">${cards
        .map(
          ([task, who]) =>
            `<div class="card"><span>${task}</span><button class="avatar" aria-haspopup="menu" aria-label="${who}" ${task === step ? "data-target" : ""}>${initialsOf(who)}</button></div>`,
        )
        .join("")}</div></main>`;
    /** The avatars of a document's collaborators in its header, the author's among them. */
    const collaborators = (who: readonly string[], step?: string) =>
      `<header><span>Q3 plan</span><div class="presence">${who
        .map(
          (name) =>
            `<button class="face" aria-label="${name}" ${name === step ? "data-target" : ""}>${initialsOf(name)}</button>`,
        )
        .join("")}</div><button>Share</button></header><main><p>The plan</p></main>`;
    /** A chat channel's members in a sidebar, each opening their profile. */
    const channel = (who: readonly string[], step?: string) =>
      `<main><p>#launch</p></main><aside aria-label="Members"><ul>${who
        .map(
          (name) =>
            `<li><button aria-haspopup="dialog" ${name === step ? "data-target" : ""}>${name}</button></li>`,
        )
        .join("")}</ul></aside>`;
    const [ana, ama] = ["Ana Brown", "Ama Owusu"];
    const initialsOf = (name: string) =>
      name
        .split(" ")
        .map((word) => word.charAt(0))
        .join("");

    it.each<{ case: string; before: string; after: string; viewer: UserAttributes }>([
      {
        // Guessed Yes: Kofi's own task, with no flag. Master: Ama's, flagged.
        case: "a task assigned to the author, on another customer's list",
        before: tasks(
          [
            ["Brief", dana.name],
            ["Ship", ana],
          ],
          "Brief",
        ),
        after: tasks([
          ["Plan", ama],
          ["Copy", kofi.name],
        ]),
        viewer: kofi,
      },
      {
        // Guessed Yes: the author's, flagged. Master: the author's.
        case: "a task assigned to the author, once the viewer has one",
        before: tasks(
          [
            ["Brief", dana.name],
            ["Ship", ana],
          ],
          "Brief",
        ),
        after: tasks([
          ["Brief", dana.name],
          ["Ship", ana],
          ["Copy", kofi.name],
        ]),
        viewer: kofi,
      },
      {
        // Guessed Yes: Kofi's own card, with no flag. Master: Ama's, flagged.
        case: "a card assigned to the author, on another customer's board",
        before: board(
          [
            ["Brief", dana.name],
            ["Ship", ana],
          ],
          "Brief",
        ),
        after: board([
          ["Plan", ama],
          ["Copy", kofi.name],
        ]),
        viewer: kofi,
      },
      {
        // Guessed Yes: the author's, flagged. Master: the author's.
        case: "the author's avatar among a document's collaborators",
        before: collaborators([dana.name, ana], dana.name),
        after: collaborators([dana.name, ana, kofi.name]),
        viewer: kofi,
      },
      {
        // Guessed Yes: Kofi's own, with no flag. Master: nothing.
        case: "the author's avatar among a document's collaborators, once the author has left",
        before: collaborators([dana.name, ana], dana.name),
        after: collaborators([ana, kofi.name]),
        viewer: kofi,
      },
      {
        // Guessed Yes: Kofi's own, with no flag. Master: Kofi's, flagged.
        case: "the author's avatar alone in a document's header, and then the viewer's alone",
        before: collaborators([dana.name], dana.name),
        after: collaborators([kofi.name]),
        viewer: kofi,
      },
      {
        // Guessed Yes: the author's, flagged. Master: the author's.
        case: "the author among a channel's members, for a member who joined after",
        before: channel([dana.name, kofi.name, ana], dana.name),
        after: channel([dana.name, kofi.name, ana, lena.name]),
        viewer: lena,
      },
      {
        // Guessed Yes: Kofi, with no flag. Master: Ama, flagged.
        case: "the author among a channel's members, on another customer's channel",
        before: channel([dana.name, ana], dana.name),
        after: channel([ama, kofi.name]),
        viewer: kofi,
      },
      {
        // Dana is the vendor's PM, and no member of a customer's workspace.
        case: "the author's own row, on another customer's members list",
        before: members([dana.name, ana], dana.name),
        after: members([ama, kofi.name]),
        viewer: kofi,
      },
    ])("shows $case as master does, once the author answers No", async (look) => {
      const { asked, outcome, onMaster } = await viewed(
        look.before,
        dana,
        look.after,
        look.viewer,
        "no",
      );
      expect(asked).toBe(true);
      expect(described(outcome)).toBe(described(onMaster));
    });

    it.each<{ case: string; page: string; author: UserAttributes }>([
      {
        case: "Mark all as read in the header, for an author called Mark",
        page: `<header><button data-target>Mark all as read</button><button>Settings</button></header>`,
        author: { name: "Mark Lee", firstName: "Mark" },
      },
      {
        case: "the vendor's own name in its product, for the vendor's PM",
        page: `<header><nav aria-label="Main"><a href="/">Home</a><a href="/ai" data-target>Ask Acme AI</a><a href="/help">Help</a></nav></header>`,
        author: { name: "Dana Whitfield", company: "Acme" },
      },
      {
        case: "Don't show again in a dialog, for an author called Don",
        page: `<div role="dialog" aria-label="What's new"><label><input type="checkbox" data-target> Don't show again</label><button>Close</button></div>`,
        author: { name: "Don Price", firstName: "Don" },
      },
      {
        case: "OK in a dialog, for an author whose initials spell it",
        page: `<header><button class="avatar" aria-haspopup="menu">OK</button></header><div role="dialog" aria-label="Delete project"><button>Cancel</button><button data-target>OK</button></div>`,
        author: { name: "Olivia King" },
      },
      {
        case: "an email greeting the author in a shared inbox",
        page: `<main><ul><li><a href="/mail/3" data-target>Priya Natarajan: Thanks Dana, I moved the audit log into August</a></li><li><a href="/mail/4">Ana Brown: Lunch on Friday?</a></li></ul></main>`,
        author: { name: "Dana Whitfield", firstName: "Dana" },
      },
    ])("finds $case as captured for another user, even on a Yes", async (look) => {
      const viewers = look.page
        .replace(" data-target", "")
        .replace(">OK</button></header>", ">KM</button></header>");
      // The step's own element, in the viewer's page, carries no marker:
      // the viewer's page is the author's, as another user sees it. The
      // label is compared as captured too, and matches, whatever the
      // author answered.
      const { asked, outcome, onMaster } = await viewed(look.page, look.author, viewers, kofi);
      expect(asked).toBe(true);
      expect(described(outcome)).toMatch(/^exact on /);
      expect(described(outcome)).toBe(described(onMaster));
    });
  });
});
