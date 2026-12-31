import { describe, expect, it } from "vitest";
import { inChromium } from "../../test/browsers.ts";
import { chromiumView } from "../../test/chromium.ts";
import { render } from "../../test/render.ts";
import { computeAccessibleName } from "./accessible-name.ts";

// Each fixture is markup from a real situation, with the element under test
// marked data-target, grouped by the accname step that names it. In Chromium,
// every one is also checked against the name Chromium's accessibility tree
// gives the same element.

interface Fixture {
  /** The real-world situation it covers. */
  case: string;
  html: string;
  name: string | undefined;
}

function check(fixtures: Fixture[]) {
  for (const fixture of fixtures) {
    it(fixture.case, async () => {
      expect(computeAccessibleName(await render(fixture.html))).toBe(fixture.name);
    });
    // Chromium only: test/browsers.ts has why.
    it.runIf(inChromium)(`${fixture.case}, as Chromium's accessibility tree has it`, async () => {
      expect((await chromiumView(await render(fixture.html))).name).toBe(fixture.name);
    });
  }
}

describe("aria-labelledby", () => {
  check([
    {
      case: "a modal titled by its heading",
      html: `<div role="dialog" aria-labelledby="title" data-target><h2 id="title">Invite teammates</h2><p>They'll get an email.</p></div>`,
      name: "Invite teammates",
    },
    {
      case: "a row's delete button naming itself and the file: aria-labelledby the button's own id, then the file's",
      html: `<button id="delete" aria-labelledby="delete file" data-target>Delete</button><span id="file">report.pdf</span>`,
      name: "Delete report.pdf",
    },
    {
      case: "a dialog named by a heading hidden from sight, hidden content and all",
      html: `<div role="dialog" aria-labelledby="title" data-target><span id="title" hidden>Invite <b>teammates</b></span></div>`,
      name: "Invite teammates",
    },
    {
      case: "a visible label still skips its hidden parts",
      html: `<div role="dialog" aria-labelledby="title" data-target></div><h2 id="title">Invite <span hidden>(beta) </span>teammates</h2>`,
      name: "Invite teammates",
    },
    {
      case: "aria-labelledby beats aria-label",
      html: `<span id="label">Display name</span><input aria-labelledby="label" aria-label="Name" data-target>`,
      name: "Display name",
    },
    {
      case: "an id that points nowhere falls back to the content",
      html: `<button aria-labelledby="removed-heading" data-target>Next</button>`,
      name: "Next",
    },
    {
      case: "ids resolve inside a web component's shadow root",
      html: `<x-field><template shadowrootmode="open"><span id="label">Workspace name</span><input aria-labelledby="label" data-target></template></x-field>`,
      name: "Workspace name",
    },
  ]);
});

describe("controls inside another element's name", () => {
  check([
    {
      case: "a page-size dropdown inside a checkbox's label: Show [25] per page",
      html: `<label><input type="checkbox" data-target> Show <select><option>10</option><option selected>25</option></select> per page</label>`,
      name: "Show 25 per page",
    },
    {
      case: "a number input inside a retry setting's label: Retry [3] times",
      html: `<label><input type="checkbox" data-target> Retry <input type="number" value="3"> times</label>`,
      name: "Retry 3 times",
    },
    {
      case: "a custom slider contributes its value text",
      html: `<label><input type="checkbox" data-target> Volume <span role="slider" aria-valuenow="7" aria-valuetext="seven"></span></label>`,
      name: "Volume seven",
    },
    {
      case: "a text input isn't part of its own label: Remind me every [ ] days",
      html: `<label>Remind me every <input value="5" data-target> days</label>`,
      name: "Remind me every days",
    },
  ]);
});

describe("aria-label", () => {
  check([
    {
      case: "an icon button with an aria-label and a hidden svg",
      html: `<button aria-label="Archive" data-target><svg aria-hidden="true" width="16" height="16"></svg></button>`,
      name: "Archive",
    },
    {
      case: "aria-label beats a <label>",
      html: `<label for="email">Email</label><input id="email" aria-label="Work email" data-target>`,
      name: "Work email",
    },
    {
      case: "an aria-label of only spaces names nothing",
      html: `<button aria-label="  " data-target>Save</button>`,
      name: "Save",
    },
    {
      case: "an aria-label on an icon span inside a button",
      html: `<button data-target><span class="icon-x" aria-label="Close"></span></button>`,
      name: "Close",
    },
    {
      case: "an aria-label on a plain div still names it",
      html: `<div aria-label="Usage this month" data-target>…</div>`,
      name: "Usage this month",
    },
  ]);
});

describe("HTML labels and attributes", () => {
  check([
    {
      case: "a field with <label for>",
      html: `<label for="email">Email</label><input id="email" data-target>`,
      name: "Email",
    },
    {
      case: "a checkbox wrapped in its label",
      html: `<label><input type="checkbox" data-target> Remember me</label>`,
      name: "Remember me",
    },
    {
      case: "a required-field asterisk hidden with aria-hidden",
      html: `<label for="email">Email <span aria-hidden="true">*</span></label><input id="email" data-target>`,
      name: "Email",
    },
    {
      case: "two labels for one checkbox",
      html: `<label for="terms">Terms</label><input type="checkbox" id="terms" data-target><label for="terms">and privacy</label>`,
      name: "Terms and privacy",
    },
    {
      case: "a consent checkbox whose label holds a link",
      html: `<label><input type="checkbox" data-target> I accept the <a href="/terms">terms</a></label>`,
      name: "I accept the terms",
    },
    {
      case: "a hidden <label> names nothing",
      html: `<label for="email" hidden>Email</label><input id="email" data-target>`,
      name: undefined,
    },
    {
      case: "a dropdown labelled with <label for>",
      html: `<label for="sort">Sort by</label><select id="sort" data-target><option>Date</option></select>`,
      name: "Sort by",
    },
    {
      case: "a search bar whose only label is its placeholder",
      html: `<input type="search" placeholder="Search projects" data-target>`,
      name: "Search projects",
    },
    {
      case: "a title beats the placeholder",
      html: `<input placeholder="e.g. Acme Inc" title="Company" data-target>`,
      name: "Company",
    },
    {
      case: "a submit input with a value",
      html: `<input type="submit" value="Sign in" data-target>`,
      name: "Sign in",
    },
    {
      case: "a submit input without a value gets the default label",
      html: `<input type="submit" data-target>`,
      name: "Submit",
    },
    {
      case: "an image submit button with alt text",
      html: `<input type="image" alt="Search" data-target>`,
      name: "Search",
    },
    {
      case: "a logo link named by its image's alt",
      html: `<a href="/" data-target><img alt="Acme home"></a>`,
      name: "Acme home",
    },
    {
      case: "an icon button named by its svg's <title>",
      html: `<button data-target><svg width="16" height="16"><title>Close</title></svg></button>`,
      name: "Close",
    },
    {
      case: "a radio group named by its legend",
      html: `<fieldset data-target><legend>Billing cycle</legend><label><input type="radio" name="cycle"> Monthly</label></fieldset>`,
      name: "Billing cycle",
    },
    {
      case: "a table named by its caption",
      html: `<table data-target><caption>Invoices</caption><tr><th>Number</th></tr><tr><td>1042</td></tr></table>`,
      name: "Invoices",
    },
  ]);
});

describe("content", () => {
  check([
    {
      case: "a button's text",
      html: `<button data-target>Save changes</button>`,
      name: "Save changes",
    },
    {
      case: "an icon button with visually hidden text",
      html: `<button data-target><svg aria-hidden="true" width="16" height="16"></svg><span style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">Close</span></button>`,
      name: "Close",
    },
    {
      case: "text hidden with display: none is skipped",
      html: `<button data-target>Save<span style="display:none"> (unsaved)</span></button>`,
      name: "Save",
    },
    {
      case: "a visible child of a visibility: hidden span still counts",
      html: `<button data-target>Upload <span style="visibility:hidden">failed <span style="visibility:visible">report</span></span></button>`,
      name: "Upload report",
    },
    {
      case: "an icon glyph hidden with aria-hidden",
      html: `<button data-target><span aria-hidden="true">×</span> Close</button>`,
      name: "Close",
    },
    {
      case: "block children are separate words",
      html: `<button data-target><div>Save</div><div>draft</div></button>`,
      name: "Save draft",
    },
    {
      case: "inline children join: a search match highlighted inside a word",
      html: `<a href="/invoices" data-target><mark>Inv</mark>oices</a>`,
      name: "Invoices",
    },
    {
      case: "a flex button's children are separate words",
      html: `<button style="display:flex" data-target><span>Save</span><span>draft</span></button>`,
      name: "Save draft",
    },
    {
      case: "inline-block children are separate words",
      html: `<button data-target><span style="display:inline-block">Save</span><span style="display:inline-block">draft</span></button>`,
      name: "Save draft",
    },
    {
      case: "a line break separates words",
      html: `<a href="/plans" data-target>Compare<br>plans</a>`,
      name: "Compare plans",
    },
    {
      case: "whitespace from template formatting collapses",
      html: `<button data-target>
          Save
          now
        </button>`,
      name: "Save now",
    },
    {
      case: "a tab with an unread-count badge",
      html: `<div role="tablist"><button role="tab" data-target>Inbox <span class="badge">3</span></button></div>`,
      name: "Inbox 3",
    },
    {
      case: "a decorative image inside a link is skipped, its text isn't",
      html: `<a href="/docs" data-target><img alt="">Docs</a>`,
      name: "Docs",
    },
    {
      case: "a heading wrapping a link",
      html: `<h3 data-target><a href="/reports/q3">Q3 report</a></h3>`,
      name: "Q3 report",
    },
    {
      case: "a menu item whose submenu is hidden",
      html: `<div role="menu"><div role="menuitem" data-target>File<div role="menu" hidden><div role="menuitem">Open</div></div></div></div>`,
      name: "File",
    },
    {
      case: "a row of an interactive data grid, named by its cells",
      html: `<div role="grid"><div role="row" data-target><div role="gridcell">Ada</div><div role="gridcell">Admin</div></div></div>`,
      name: "Ada Admin",
    },
    {
      case: "a row of a plain table has no name",
      html: `<table><tr><th>Name</th></tr><tr data-target><td>Ada</td></tr></table>`,
      name: undefined,
    },
    {
      case: "an accordion's summary",
      html: `<details><summary data-target><span>Advanced</span> settings</summary>…</details>`,
      name: "Advanced settings",
    },
    {
      case: "a navigation landmark isn't named by its links",
      html: `<nav data-target><a href="/">Home</a></nav>`,
      name: undefined,
    },
    {
      case: "a div isn't named by its text",
      html: `<div data-target>Just text</div>`,
      name: undefined,
    },
  ]);
});

describe("Shadow DOM and iframes", () => {
  check([
    {
      case: "a design-system button that renders its slotted label",
      html: `<x-button><template shadowrootmode="open"><button data-target><slot></slot></button></template>Save</x-button>`,
      name: "Save",
    },
    {
      case: "a slot is a separate word from the shadow content around it",
      html: `<x-tab><template shadowrootmode="open"><button role="tab" data-target><slot></slot><span class="count">3</span></button></template>Inbox</x-tab>`,
      name: "Inbox 3",
    },
    {
      case: "a field inside a same-origin iframe",
      html: `<iframe srcdoc="<label>Card number <input data-target></label>"></iframe>`,
      name: "Card number",
    },
  ]);
});

describe("title", () => {
  check([
    {
      case: "an icon link named only by its tooltip",
      html: `<a href="/settings" title="Settings" data-target><svg aria-hidden="true" width="16" height="16"></svg></a>`,
      name: "Settings",
    },
    {
      case: "a checkbox named only by its tooltip",
      html: `<input type="checkbox" title="Select all" data-target>`,
      name: "Select all",
    },
    {
      case: "an image's tooltip names the button around it",
      html: `<button data-target><img src="gear.png" title="Settings"></button>`,
      name: "Settings",
    },
    {
      case: "an icon-font <i> tooltip doesn't name the button around it",
      html: `<button data-target><i class="fa fa-gear" title="Settings"></i></button>`,
      name: undefined,
    },
    {
      case: "a tooltip on a span names nothing",
      html: `<span title="Copied to clipboard" data-target>✓</span>`,
      name: undefined,
    },
  ]);
});
