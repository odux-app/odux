import { describe, expect, it } from "vitest";
import { inChromium } from "../../test/browsers.ts";
import { chromiumView } from "../../test/chromium.ts";
import { render } from "../../test/render.ts";
import { computeRole } from "./role.ts";

// Each fixture is markup from a real situation, with the element under test
// marked data-target. In Chromium, every one is also checked against the role
// Chromium's accessibility tree gives the same element.

interface Fixture {
  /** The real-world situation it covers. */
  case: string;
  html: string;
  role: string | undefined;
}

function check(fixtures: Fixture[]) {
  for (const fixture of fixtures) {
    it(fixture.case, async () => {
      expect(computeRole(await render(fixture.html))).toBe(fixture.role);
    });
    // Chromium only: test/browsers.ts has why.
    it.runIf(inChromium)(`${fixture.case}, as Chromium's accessibility tree has it`, async () => {
      expect((await chromiumView(await render(fixture.html))).role).toBe(fixture.role);
    });
  }
}

describe("the role attribute", () => {
  check([
    {
      case: "a div made clickable as a custom dropdown trigger",
      html: `<div role="button" tabindex="0" data-target>Filters</div>`,
      role: "button",
    },
    {
      case: "a fallback list: switch where it's supported, checkbox where it isn't",
      html: `<div role="switch checkbox" tabindex="0" aria-checked="false" aria-label="Dark mode" data-target></div>`,
      role: "switch",
    },
    {
      case: "a made-up role before a real one is skipped",
      html: `<div role="toggle button" tabindex="0" data-target>Bold</div>`,
      role: "button",
    },
    {
      case: "a role written in capitals",
      html: `<div role="Button" tabindex="0" data-target>Bold</div>`,
      role: "button",
    },
    {
      case: "role=none on the list items of a tab bar built from a list",
      html: `<ul role="tablist"><li role="none" data-target><button role="tab">Overview</button></li></ul>`,
      role: undefined,
    },
    {
      case: "role=presentation on a focusable button is ignored",
      html: `<button role="presentation" data-target>Continue</button>`,
      role: "button",
    },
    {
      case: "role=switch on a native checkbox",
      html: `<label><input type="checkbox" role="switch" data-target> Email alerts</label>`,
      role: "switch",
    },
  ]);
});

describe("buttons and links", () => {
  check([
    { case: "a button", html: `<button data-target>Save</button>`, role: "button" },
    {
      case: "a link",
      html: `<a href="/billing" data-target>Billing</a>`,
      role: "link",
    },
    {
      case: "an anchor without href used as a click target in a nav menu",
      html: `<a data-target>More</a>`,
      role: undefined,
    },
    {
      case: "a form's submit input",
      html: `<input type="submit" value="Sign in" data-target>`,
      role: "button",
    },
    {
      case: "an image used as a submit button",
      html: `<input type="image" alt="Search" data-target>`,
      role: "button",
    },
    {
      case: "an accordion's summary, which ARIA gives no role",
      html: `<details><summary data-target>Advanced settings</summary>…</details>`,
      role: undefined,
    },
  ]);
});

describe("form fields", () => {
  check([
    { case: "a text field", html: `<input data-target>`, role: "textbox" },
    { case: "an email field", html: `<input type="email" data-target>`, role: "textbox" },
    { case: "a password field", html: `<input type="password" data-target>`, role: "textbox" },
    { case: "a search field", html: `<input type="search" data-target>`, role: "searchbox" },
    {
      case: "a text field with suggestions from a datalist",
      html: `<input list="cities" data-target><datalist id="cities"><option>Ankara</option></datalist>`,
      role: "combobox",
    },
    { case: "a quantity stepper", html: `<input type="number" data-target>`, role: "spinbutton" },
    { case: "a volume slider", html: `<input type="range" data-target>`, role: "slider" },
    { case: "a checkbox", html: `<input type="checkbox" data-target>`, role: "checkbox" },
    { case: "a radio button", html: `<input type="radio" data-target>`, role: "radio" },
    {
      case: "a date picker, which ARIA gives no role",
      html: `<input type="date" data-target>`,
      role: undefined,
    },
    { case: "a comment box", html: `<textarea data-target></textarea>`, role: "textbox" },
    {
      case: "a dropdown",
      html: `<select data-target><option>Weekly</option></select>`,
      role: "combobox",
    },
    {
      case: "a multi-select list",
      html: `<select multiple data-target><option>Design</option></select>`,
      role: "listbox",
    },
  ]);
});

describe("landmarks and sections", () => {
  check([
    { case: "the main navigation", html: `<nav data-target></nav>`, role: "navigation" },
    { case: "the main content", html: `<main data-target></main>`, role: "main" },
    { case: "the page header", html: `<header data-target></header>`, role: "banner" },
    { case: "the page footer", html: `<footer data-target></footer>`, role: "contentinfo" },
    {
      case: "a card's header inside an article",
      html: `<article><header data-target></header></article>`,
      role: "sectionheader",
    },
    {
      case: "a card's footer inside an article",
      html: `<article><footer data-target></footer></article>`,
      role: "sectionfooter",
    },
    { case: "a page sidebar", html: `<aside data-target></aside>`, role: "complementary" },
    {
      case: "an unnamed aside inside an article, which belongs to the article",
      html: `<article><aside data-target></aside></article>`,
      role: undefined,
    },
    {
      case: "a named aside inside a section",
      html: `<section><aside aria-label="Related posts" data-target></aside></section>`,
      role: "complementary",
    },
    {
      case: "a named section",
      html: `<section aria-label="Pricing" data-target></section>`,
      role: "region",
    },
    {
      case: "an unnamed section, which is just a wrapper",
      html: `<section data-target></section>`,
      role: undefined,
    },
    { case: "a form", html: `<form data-target></form>`, role: "form" },
    { case: "a search landmark", html: `<search data-target></search>`, role: "search" },
    {
      case: "a native dialog",
      html: `<dialog open data-target>Delete project?</dialog>`,
      role: "dialog",
    },
    { case: "a section heading", html: `<h2 data-target>Billing</h2>`, role: "heading" },
  ]);
});

describe("lists and tables", () => {
  check([
    { case: "a list", html: `<ul data-target><li>One</li></ul>`, role: "list" },
    { case: "a list item", html: `<ul><li data-target>One</li></ul>`, role: "listitem" },
    {
      case: "a column header of a data table",
      html: `<table><tr><th data-target>Status</th><th>Owner</th></tr><tr><td>Open</td><td>Ada</td></tr></table>`,
      role: "columnheader",
    },
    {
      case: "a header cell that labels its row",
      html: `<table><tr><th>Item</th><th>Amount</th></tr><tr><th data-target>Total</th><td>42</td></tr></table>`,
      role: "rowheader",
    },
    {
      case: "a header cell with scope=row",
      html: `<table><tr><th scope="row" data-target>Total</th><th>42</th></tr></table>`,
      role: "rowheader",
    },
    {
      case: "a data table cell",
      html: `<table><tr><th>Name</th></tr><tr><td data-target>Ada</td></tr></table>`,
      role: "cell",
    },
    {
      case: "a cell of an interactive grid",
      html: `<table role="grid"><tr><th>Name</th></tr><tr><td data-target>Ada</td></tr></table>`,
      role: "gridcell",
    },
    {
      case: "a table row",
      html: `<table><tr><th>Name</th></tr><tr data-target><td>Ada</td></tr></table>`,
      role: "row",
    },
  ]);
});

describe("no role", () => {
  check([
    { case: "a wrapper div", html: `<div data-target>Content</div>`, role: undefined },
    { case: "a span", html: `<span data-target>Content</span>`, role: undefined },
    {
      case: "a decorative image with empty alt",
      html: `<img alt="" data-target>`,
      role: undefined,
    },
    { case: "an image", html: `<img alt="Company logo" data-target>`, role: "img" },
  ]);
});
