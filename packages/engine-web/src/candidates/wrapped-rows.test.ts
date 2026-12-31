import { resolve, type ResolveOutcome } from "@odux/engine-core";
import type { Fingerprint } from "@odux/flow-schema";
import { describe, expect, it } from "vitest";
import { the, verdict } from "../../test/anchoring.ts";
import { mount } from "../../test/render.ts";
import { domCandidateProvider } from "./candidates.ts";
import { captureFingerprint } from "../capture/capture.ts";

// A release that wraps each row's control, or each row, in an element of its
// own: a tooltip trigger round a table's Edit user, a flex container in each
// cell, a component-library upgrade. A step with twins is told from them by
// its row, read the number of levels above it that capture read the step's,
// so a wrapper in between left no twin's row holding the step's record, and
// the step showed nothing on every account, where Playwright's locator found
// it (ODUX-51). Each twin's own row is now looked for one or two levels
// higher (wrapped-rows.ts in engine-core). Each case is a release, then what
// the engine shows and what told it from its twins.

/** What the engine shows, by what, and whether it's flagged for the author. */
function shown(outcome: ResolveOutcome<Element>): string {
  if (outcome.status !== "resolved") return outcome.reason;
  const by = outcome.tier === "exact" && outcome.chosenBy ? `, by ${outcome.chosenBy}` : "";
  const flag = outcome.followed ? ", flagged" : "";
  return `${verdict(outcome) ?? "an element with no data-name"}${by}${flag}`;
}

/** What the CSS selector capture recorded for the step finds now. */
function cssFinds(fingerprint: Fingerprint): string | null {
  const css = fingerprint.signals.recordedSelectors?.css ?? "";
  return document.querySelector(css)?.getAttribute("data-name") ?? null;
}

/** Each element the selector finds, wrapped in an element of its own that draws no box. */
function wrapEach(container: ParentNode, selector: string): void {
  for (const element of container.querySelectorAll(selector)) {
    const wrapper = document.createElement("div");
    wrapper.className = "tooltip-trigger";
    wrapper.style.display = "contents";
    element.replaceWith(wrapper);
    wrapper.append(element);
  }
}

describe("a users table with every row's Edit user wrapped in a tooltip trigger", () => {
  // Tailwind's users table: a row for each user, an Edit user button on
  // each, and no key on the rows, so a row is known by what it shows. The
  // step is Michael Gough's Edit user, on the second row. The release puts
  // each button in a tooltip trigger, so the element two levels above it is
  // the cell, not the row. Before, the step showed nothing on every case
  // here; Playwright's locator, which counts no levels, found it in place.
  const user = (name: string, email: string) => `
    <tr data-name="${name}'s row">
      <td><div class="text-base font-semibold">${name}</div><div class="text-sm">${email}</div></td>
      <td>Admin</td>
      <td><button type="button" class="edit-user inline-flex items-center px-3 py-2" data-name="${name}'s edit">Edit user</button></td>
    </tr>`;
  const authors = [
    ["Neil Sims", "neil.sims@flowbite.com"],
    ["Michael Gough", "michael@flowbite.com"],
    ["Bonnie Green", "bonnie@flowbite.com"],
    ["Lana Byrd", "lana@flowbite.com"],
  ] as const;
  const table = (users: readonly (readonly [string, string])[]) =>
    `<table><tbody>${users.map(([name, email]) => user(name, email)).join("")}</tbody></table>`;

  const capture = async () => {
    const container = await mount(table(authors));
    const fingerprint = captureFingerprint(the('[data-name="Michael Gough\'s edit"]', container));
    expect(fingerprint.twins).toBe(3);
    expect(fingerprint.signals.row?.depth).toBe(2);
    const tbody = the("tbody", container);
    return { container, fingerprint, tbody };
  };
  const released = (container: ParentNode) => wrapEach(container, "button.edit-user");
  const look = (fingerprint: Fingerprint) => resolve(fingerprint, domCandidateProvider(document));

  it("finds the step by its record, with the rows in place", async () => {
    const { container, fingerprint } = await capture();
    released(container);
    expect(shown(look(fingerprint))).toBe("Michael Gough's edit, by record");
  });

  it("finds the step by its record once a user is added above it", async () => {
    // Its row is now third, and the second row is Neil's.
    const { container, fingerprint, tbody } = await capture();
    tbody.insertAdjacentHTML("afterbegin", user("Jese Leos", "jese@flowbite.com"));
    released(container);
    expect(shown(look(fingerprint))).toBe("Michael Gough's edit, by record");
    expect(cssFinds(fingerprint)).toBeNull();
  });

  it("finds the button in the step's place on another customer's users, as on their table unwrapped", async () => {
    // Nobody saw these rows at capture, so the step's place is all there is
    // to go by, as the CSS selector goes by it on the same table unwrapped.
    // The wrapper broke the selector's path, so the twin whose own row,
    // one level higher, sits second is taken, with no flag.
    const { container, fingerprint, tbody } = await capture();
    tbody.innerHTML = table([
      ["Kofi Mensah", "kofi@acme.test"],
      ["Dana Kim", "dana@acme.test"],
      ["Sofia Brown", "sofia@acme.test"],
      ["Ama Owusu", "ama@acme.test"],
    ]).replace(/^<table><tbody>|<\/tbody><\/table>$/g, "");
    released(container);
    expect(cssFinds(fingerprint)).toBeNull();
    expect(shown(look(fingerprint))).toBe("Dana Kim's edit, by position");
  });

  it("shows nothing once the step's user is removed, never Bonnie's, which slid into its place", async () => {
    // Bonnie's row was seen at capture as another twin's, so it is hers.
    // The CSS selector read through the wrapper finds her Edit user in the
    // step's place (ODUX-165), and two levels above it is now her cell, so
    // her row is read one level higher too, and isn't taken.
    const { container, fingerprint } = await capture();
    the('[data-name="Michael Gough\'s row"]', container).remove();
    released(container);
    expect(shown(look(fingerprint))).toBe("ambiguous");
  });

  it("shows the user that replaced the step's in its place, flagged, as on the table unwrapped", async () => {
    // A user nobody saw sits where the step's sat, on the author's own list:
    // shown as a selector shows it, and flagged, so the author learns the
    // record is gone (agreed 18 Nov 2026). The engine before this showed it
    // so on the table unwrapped, and nothing once each button was wrapped.
    const { container, fingerprint } = await capture();
    the('[data-name="Michael Gough\'s row"]', container).outerHTML = user(
      "Thomas Lean",
      "thomas@flowbite.com",
    );
    released(container);
    expect(shown(look(fingerprint))).toBe("Thomas Lean's edit, by position, flagged");
  });

  it("changes nothing on the table unwrapped: each case shows as it did", async () => {
    // The rule reads no more than master where the depth still fits.
    const { fingerprint } = await capture();
    expect(shown(look(fingerprint))).toBe("Michael Gough's edit, by record");
  });
});

describe("Semantic UI's request cards, each Approve wrapped", () => {
  // Jenny's Approve has a twin on Elliot's card, and the step is hers.
  const cards = (...people: string[]) =>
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

  it("finds Jenny's Approve by her record", async () => {
    const container = await mount(cards("Elliot", "Jenny", "Matt"));
    const fingerprint = captureFingerprint(the('[data-name="Jenny\'s approve"]', container));
    wrapEach(container, ".green.button");
    expect(shown(resolve(fingerprint, domCandidateProvider(document)))).toBe(
      "Jenny's approve, by record",
    );
  });

  it("shows nothing once Jenny's Approve is removed and one twin is left, never Elliot's", async () => {
    // A twin alone has no row to tell apart: Elliot's Approve, wrapped,
    // would take the whole list of cards for its row, Jenny's included, and
    // that row holds her record. So with fewer than two twins on the page no
    // own row is looked for, and the step abstains as on the cards unwrapped.
    const container = await mount(cards("Elliot", "Jenny"));
    const fingerprint = captureFingerprint(the('[data-name="Jenny\'s approve"]', container));
    the('[data-name="Jenny\'s approve"]', container).remove();
    wrapEach(container, ".green.button");
    expect(shown(resolve(fingerprint, domCandidateProvider(document)))).toBe("ambiguous");
  });
});

describe("MUI's data grid, each row wrapped in an element of its own", () => {
  // MUI's rows carry their record's key (data-id) and their number
  // (aria-rowindex). A release that wraps each row, above the keyed one,
  // keeps each checkbox's row at the recorded depth, so the step's own
  // record is found there as before. With no twin's row holding it, each
  // twin's own row is the wrapper, one level higher, which holds no key. So
  // whose record a twin's row holds is read at every level from the recorded
  // depth up, and the keyed row below the wrapper rules out another record.
  const row = (id: number, title: string) => `
    <div data-id="${id}" role="row" class="MuiDataGrid-row" aria-rowindex="${id + 1}">
      <div class="MuiDataGrid-cell MuiDataGrid-cellCheckbox" role="gridcell" data-field="__check__">
        <span class="MuiButtonBase-root MuiCheckbox-root"><input type="checkbox" aria-label="Select row" class="PrivateSwitchBase-input" name="select_row" data-name="row ${id}'s checkbox"></span>
      </div>
      <div class="MuiDataGrid-cell" role="gridcell" data-field="pageTitle">${title}</div>
    </div>`;
  const grid = (rows: readonly (readonly [number, string])[]) =>
    `<div role="grid" class="MuiDataGrid-root"><div role="rowgroup" class="MuiDataGrid-virtualScrollerRenderZone">${rows
      .map(([id, title]) => row(id, title))
      .join("")}</div></div>`;
  const authors = [
    [1, "Homepage Overview"],
    [2, "Product Details - Gadgets"],
    [3, "Checkout Process - Step 1"],
    [4, "User Profile Page"],
  ] as const;
  const wrapRows = (container: ParentNode) => wrapEach(container, "[role=row]");

  const capture = async () => {
    const container = await mount(grid(authors));
    const fingerprint = captureFingerprint(the('[data-name="row 2\'s checkbox"]', container));
    expect(fingerprint.signals.row?.key).toMatchObject({ attribute: "data-id" });
    return { container, fingerprint };
  };

  it("finds the step's row by its key, still at the recorded depth", async () => {
    const { container, fingerprint } = await capture();
    wrapRows(container);
    expect(shown(resolve(fingerprint, domCandidateProvider(document)))).toBe(
      "row 2's checkbox, by record",
    );
  });

  it("finds the row in the step's place on another customer's grid", async () => {
    const { container, fingerprint } = await capture();
    the("[role=rowgroup]", container).innerHTML = [
      row(41, "Pricing"),
      row(42, "Careers"),
      row(43, "Blog"),
      row(44, "Status"),
    ].join("");
    wrapRows(container);
    expect(cssFinds(fingerprint)).toBeNull();
    expect(shown(resolve(fingerprint, domCandidateProvider(document)))).toBe(
      "row 42's checkbox, by position",
    );
  });

  it("shows nothing once the step's record is removed, never the next record, which slid into its place", async () => {
    // Row 3's key was seen at capture. Read only at the wrapper, which has
    // no key, its row would say nothing of whose it is, and row 3's
    // checkbox would be shown, flagged, as a record nobody saw.
    const { container, fingerprint } = await capture();
    the("[data-id='2']", container).remove();
    wrapRows(container);
    expect(cssFinds(fingerprint)).toBeNull();
    expect(shown(resolve(fingerprint, domCandidateProvider(document)))).toBe("ambiguous");
  });
});

describe("Ant Design's member list, each row's actions wrapped", () => {
  // Ant Design's table keys each row with its record's id (data-row-key),
  // and puts each row's actions in a Space: `td > div.ant-space >
  // div.ant-space-item > a`. The step is the third member's Delete, a link
  // with no href, so it has no role and no name, and it is the same on
  // every row. Each Space item holds only its link, so it reads Delete too.
  // The fingerprint records no classes, so the item scores as the link
  // does, but its class gives it another look, and capture remembers it as
  // a lookalike. A release that wraps each Space item, or each Space, puts
  // the item four levels below the row, where capture read the link's row.
  // Before ODUX-174 the engine took the item by its record there, a wrong
  // element with no flag, where Playwright's locator found the link. A
  // remembered lookalike is never taken for the step, so it is no twin either, and the link's own
  // row is found one level higher.
  const member = (key: number, name: string) => `
    <tr class="ant-table-row" data-row-key="${key}">
      <td class="ant-table-cell"><a data-name="${name}'s name">${name}</a></td>
      <td class="ant-table-cell">
        <div class="ant-space ant-space-horizontal">
          <div class="ant-space-item"><a data-name="${name}'s invite">Invite ${name}</a></div>
          <div class="ant-space-item" data-name="${name}'s delete item"><a data-name="${name}'s delete">Delete</a></div>
        </div>
      </td>
    </tr>`;
  const members = [
    [1176, "Olivia Bennett"],
    [1178, "Tomás Rivera"],
    [1179, "Priya Natarajan"],
    [1183, "Kenji Watanabe"],
  ] as const;

  const capture = async () => {
    const container = await mount(
      `<table><tbody>${members.map(([key, name]) => member(key, name)).join("")}</tbody></table>`,
    );
    const fingerprint = captureFingerprint(
      the('[data-name="Priya Natarajan\'s delete"]', container),
    );
    expect(fingerprint.twins).toBe(3);
    expect(fingerprint.signals.row).toMatchObject({ depth: 4, key: { value: "1179" } });
    return { container, fingerprint };
  };
  const look = (fingerprint: Fingerprint) => resolve(fingerprint, domCandidateProvider(document));

  it("shows Delete, not the Space item around it, once each Space item is wrapped", async () => {
    const { container, fingerprint } = await capture();
    wrapEach(container, ".ant-space-item");
    expect(shown(look(fingerprint))).toBe("Priya Natarajan's delete, by record");
  });

  it("shows Delete, not the Space item around it, once each Space is wrapped", async () => {
    const { container, fingerprint } = await capture();
    wrapEach(container, ".ant-space");
    expect(shown(look(fingerprint))).toBe("Priya Natarajan's delete, by record");
  });

  it("shows Delete, not the Space item around it, once each Space is moved into a shadow root", async () => {
    // As a team does that makes the actions a web component.
    const { container, fingerprint } = await capture();
    for (const space of container.querySelectorAll(".ant-space")) {
      const host = document.createElement("member-actions");
      space.replaceWith(host);
      host.attachShadow({ mode: "open" }).append(space);
    }
    expect(shown(look(fingerprint))).toBe("Priya Natarajan's delete, by record");
  });

  it("shows the Delete in the step's place on another customer's members, each Space item wrapped", async () => {
    // Nobody saw these rows at capture, so the step's place is all there is
    // to go by, as on Tailwind's users above.
    const { container, fingerprint } = await capture();
    the("tbody", container).innerHTML = [
      member(2201, "Amara Okafor"),
      member(2202, "Lars Andersen"),
      member(2203, "Mei Tanaka"),
      member(2204, "Diego Costa"),
    ].join("");
    wrapEach(container, ".ant-space-item");
    expect(shown(look(fingerprint))).toBe("Mei Tanaka's delete, by position");
  });

  it("shows nothing once the step's member is removed, each Space item wrapped, never another's", async () => {
    const { container, fingerprint } = await capture();
    the('[data-row-key="1179"]', container).remove();
    wrapEach(container, ".ant-space-item");
    expect(shown(look(fingerprint))).toBe("ambiguous");
  });

  it("shows the member that replaced the step's in its place, flagged, each Space item wrapped", async () => {
    const { container, fingerprint } = await capture();
    the('[data-row-key="1179"]', container).outerHTML = member(1190, "Sofia Brown");
    wrapEach(container, ".ant-space-item");
    expect(shown(look(fingerprint))).toBe("Sofia Brown's delete, by position, flagged");
  });

  it("changes nothing on the list unwrapped", async () => {
    const { fingerprint } = await capture();
    expect(shown(look(fingerprint))).toBe("Priya Natarajan's delete, by record");
  });
});
