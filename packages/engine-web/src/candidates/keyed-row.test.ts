import { resolve, type ResolveOutcome } from "@odux/engine-core";
import type { Fingerprint } from "@odux/flow-schema";
import { describe, expect, it } from "vitest";
import { the, verdict } from "../../test/anchoring.ts";
import { mount } from "../../test/render.ts";
import { domCandidateProvider } from "./candidates.ts";
import { captureFingerprint } from "../capture/capture.ts";
import { findInKeyedRow } from "./recorded-selectors.ts";

// A list that writes each record's id on its row, as Ant Design's table
// writes data-row-key, keeps the id with the record however the rows are
// sorted. A step on a record's name link, a link with no href told by its
// text alone, is lost once the record is edited, and its selectors, recorded
// by the row's place, find another record's once the list sorts the edited
// one elsewhere. Cypress's selector starts from the row's key, and found the
// link on the benchmark's Ant Design member list where the engine showed
// nothing, on a fixture it had never been tuned on (ODUX-117). The CSS
// selector is now read from the row with the step's key (ODUX-173). The page
// is cut from that fixture.

/** What the engine shows, and whether it's flagged for the author. */
function shown(outcome: ResolveOutcome<Element>): string {
  if (outcome.status !== "resolved") return outcome.reason;
  const flag = outcome.followed ? `, flagged by ${outcome.followed.selector}` : "";
  return `${verdict(outcome) ?? "an element with no data-name"}${flag}`;
}

const look = (fingerprint: Fingerprint) => resolve(fingerprint, domCandidateProvider(document));

const members = [
  ["1187", "Daniel Price"],
  ["1183", "Hannah Price"],
  ["1179", "Priya Natarajan"],
  ["1175", "Tomasz Kowalski"],
  ["1171", "Grace Adeyemi"],
] as const;

/** A member's row as Ant Design's table draws it: a checkbox, the name, the age, and Invite and Delete. */
const row = (key: string, name: string) => `
  <tr class="ant-table-row ant-table-row-level-0" data-row-key="${key}">
    <td class="ant-table-cell ant-table-selection-column">
      <label class="ant-checkbox-wrapper"><span class="ant-checkbox"><input aria-label="Select row" class="ant-checkbox-input" type="checkbox"></span></label>
    </td>
    <td class="ant-table-cell"><a data-name="name-${key}">${name}</a></td>
    <td class="ant-table-cell">28</td>
    <td class="ant-table-cell">
      <div class="ant-space">
        <div class="ant-space-item"><a data-name="invite-${key}">Invite ${name}</a></div>
        <div class="ant-space-item"><a data-name="delete-${key}">Delete</a></div>
      </div>
    </td>
  </tr>`;

const table = `
  <main>
    <table>
      <thead><tr><th></th><th>Name</th><th>Age</th><th>Action</th></tr></thead>
      <tbody class="ant-table-tbody">${members.map(([key, name]) => row(key, name)).join("")}</tbody>
    </table>
  </main>`;

/** Priya's name link as captured, on the third row. */
async function capture(): Promise<{ container: Element; fingerprint: Fingerprint }> {
  const container = await mount(table);
  const fingerprint = captureFingerprint(the("[data-name=name-1179]", container));
  expect(fingerprint.signals.row?.key).toEqual({ attribute: "data-row-key", value: "1179" });
  expect(fingerprint.signals.recordedSelectors?.css).toBe(
    "tr.ant-table-row.ant-table-row-level-0:nth-child(3) > td.ant-table-cell:nth-child(2) > a",
  );
  return { container, fingerprint };
}

/** Priya's record edited, as the benchmark edits it, and her row sorted to the end or kept in place. */
function edit(container: Element, sortToEnd: boolean): void {
  const link = the("[data-name=name-1179]", container);
  link.textContent = "Priya Natarajan (edited)";
  if (sortToEnd) the("tbody", container).append(the('[data-row-key="1179"]', container));
}

describe("Ant Design's member list", () => {
  it("shows Priya's name link on her row as captured, with no flag", async () => {
    const { fingerprint } = await capture();
    expect(shown(look(fingerprint))).toBe("name-1179");
  });

  it("shows her link, edited and sorted to the end, from the row with her key, flagged", async () => {
    // Each selector finds Tomasz Kowalski's name on the third row, a row
    // whose key capture saw, so none is taken. Before the CSS selector was
    // read from her row, the step showed nothing here.
    const { container, fingerprint } = await capture();
    edit(container, true);
    expect(shown(look(fingerprint))).toBe("name-1179, flagged by css");
  });

  it("shows her link edited in place by the CSS selector as recorded, as before", async () => {
    const { container, fingerprint } = await capture();
    edit(container, false);
    expect(shown(look(fingerprint))).toBe("name-1179, flagged by css");
  });

  it("shows nothing once her record is deleted, since no row carries her key", async () => {
    const { container, fingerprint } = await capture();
    the('[data-row-key="1179"]', container).remove();
    expect(look(fingerprint).status).toBe("abstained");
  });

  it("shows a link sitting right in a column added before hers, flagged, as the CSS selector does on a row that didn't move", async () => {
    // The cost, a known limit: a release adds a Squad column
    // whose cell holds a link, and her record is edited. Read from her row,
    // the selector's second cell is now the squad's. It shows there whether
    // her row moved or not, so the reading adds nothing the selector as
    // recorded doesn't do already.
    for (const sortToEnd of [false, true]) {
      const { container, fingerprint } = await capture();
      for (const tr of container.querySelectorAll("tbody tr")) {
        const squad = document.createElement("td");
        squad.className = "ant-table-cell";
        squad.innerHTML = `<a data-name="squad-${tr.getAttribute("data-row-key") ?? ""}">Coastal squad</a>`;
        tr.children[0]?.after(squad);
      }
      edit(container, sortToEnd);
      expect(shown(look(fingerprint))).toBe("squad-1179, flagged by css");
      container.remove();
    }
  });
});

describe("findInKeyedRow", () => {
  it("reads no selector that names fewer levels than lie between the row and the element", async () => {
    await mount(table);
    const key = { attribute: "data-row-key", value: "1179" };
    expect(findInKeyedRow(document, "td.ant-table-cell:nth-child(2) > a", key, 2)).toBe(
      the("[data-name=name-1179]"),
    );
    expect(findInKeyedRow(document, "a", key, 2)).toBeNull();
    expect(findInKeyedRow(document, "td.ant-table-cell:nth-child(2) > a", key, 0)).toBeNull();
  });

  it("finds nothing where no row carries the key", async () => {
    await mount(table);
    const key = { attribute: "data-row-key", value: "9999" };
    expect(findInKeyedRow(document, "td.ant-table-cell:nth-child(2) > a", key, 2)).toBeNull();
  });
});
