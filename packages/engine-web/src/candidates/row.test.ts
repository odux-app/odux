import { fnv1a } from "@odux/engine-core";
import { describe, expect, it } from "vitest";
import { the } from "../../test/anchoring.ts";
import { mount, render } from "../../test/render.ts";
import { linkTarget, readRow, readRowAt, rowContent, rowParts } from "./row.ts";

// Each fixture is a list or grid as a library or app draws it, with its
// step marked data-target. Every one is nested in single-child wrappers, so
// only the list's own levels can be the row.

/** The markup inside four wrappers that have nothing beside them. */
const wrapped = (html: string) => `<div><div><div><div>${html}</div></div></div></div>`;

/** A list of `count` items, each from `item(i)`, the one at `target` marked. */
const list = (count: number, target: number, item: (i: number, mark: string) => string) =>
  Array.from({ length: count }, (_, i) => item(i, i === target ? " data-target" : "")).join("");

describe("readRow", () => {
  // shadcn's inbox block: each email is a link straight under the list.
  it("takes an inbox email's place among the list's links, before the list is virtualized", async () => {
    const email = await render(
      wrapped(`<nav>${list(120, 2, (i, mark) => `<a href="#"${mark}>Email ${i + 1}</a>`)}</nav>`),
    );
    expect(readRow(email)).toEqual({ depth: 0, place: 2 });
  });

  // TanStack Virtual writes data-index on each row it measures, and
  // react-virtuoso on each item.
  it("takes a virtualized row's own number, and its place among the rows on the page", async () => {
    const rows = list(
      17,
      9,
      (i, mark) =>
        `<li data-index="${i + 395}" style="position: absolute"><a href="#"${mark}>Row ${i + 395}</a></li>`,
    );
    const link = await render(wrapped(`<ul>${rows}</ul>`));
    expect(readRow(link)).toEqual({
      depth: 1,
      place: 9,
      index: { kind: "list_index", value: 404 },
    });
  });

  // MUI X's data grid, as in the benchmark's mui-dashboard: the Select row
  // checkbox is three levels below its row.
  it("takes MUI's grid row's number and its record's id for the Select row checkbox", async () => {
    const rows = list(
      5,
      2,
      (i, mark) => `
        <div role="row" data-id="${i + 1}" data-rowindex="${i}" aria-rowindex="${i + 2}">
          <div role="gridcell" data-field="__check__" aria-colindex="1">
            <span><input type="checkbox" aria-label="Select row"${mark}></span>
          </div>
        </div>`,
    );
    const checkbox = await render(wrapped(`<div role="grid">${rows}</div>`));
    expect(readRow(checkbox)).toEqual({
      depth: 3,
      place: 2,
      index: { kind: "aria_rowindex", value: 4 },
      key: { attribute: "data-id", value: "3" },
    });
  });

  it("takes a listbox option's place in its whole list", async () => {
    const options = list(
      10,
      4,
      (i, mark) =>
        `<div role="option" aria-posinset="${i + 31}" aria-setsize="200"${mark}>City ${i + 31}</div>`,
    );
    const option = await render(wrapped(`<div role="listbox">${options}</div>`));
    expect(readRow(option)).toEqual({
      depth: 0,
      place: 4,
      index: { kind: "aria_posinset", value: 35 },
    });
  });

  // Ant Design's table writes each record's key on its <tr>, and no number.
  it("takes a table row's record key and its place among the rows", async () => {
    const rows = list(
      4,
      1,
      (i, mark) =>
        `<tr data-row-key="order-${i + 70}"><td>Order ${i + 70}</td><td><button${mark}>Refund</button></td></tr>`,
    );
    const refund = await render(wrapped(`<table><tbody>${rows}</tbody></table>`));
    expect(readRow(refund)).toEqual({
      depth: 2,
      place: 1,
      key: { attribute: "data-row-key", value: "order-71" },
    });
  });

  // Reply, Archive and Delete on each of five emails: the list of emails is
  // the longer one, so it's the row, not the Archive button.
  it("takes the list with the most items as the row, not the buttons inside an item", async () => {
    const actions = (mark: string) =>
      `<button>Reply</button><button${mark}>Archive</button><button>Delete</button>`;
    const items = list(
      5,
      3,
      (i, mark) => `<li><p>Email ${i + 1}</p><div>${actions(mark)}</div></li>`,
    );
    const archive = await render(wrapped(`<ul>${items}</ul>`));
    expect(readRow(archive)).toEqual({ depth: 2, place: 3 });
  });

  // react-window and TanStack Virtual without measuring write no number,
  // and place each row absolutely: its place on the page is its slot.
  it("records no place for a row a virtualizer has placed, which is its slot, not its number", async () => {
    const rows = list(
      12,
      5,
      (i, mark) =>
        `<li style="position: absolute; top: ${i * 40}px"><a href="#"${mark}>Row ${i + 390}</a></li>`,
    );
    const link = await render(wrapped(`<ul style="position: relative">${rows}</ul>`));
    expect(readRow(link)).toBeUndefined();
  });

  // A menu's separator isn't an item, so Paste is the third item, not
  // the fourth child.
  it("counts only siblings of the row's own kind", async () => {
    const items = `<button>Cut</button><button>Copy</button><hr><button data-target>Paste</button>`;
    const paste = await render(wrapped(`<div role="menu">${items}</div>`));
    expect(readRow(paste)).toEqual({ depth: 0, place: 2 });
  });

  // An inbox with "Today" above its emails, a <div> like them, which the
  // virtualizer leaves in the list and doesn't number. Email 3 is the
  // fourth <div> and the third numbered row.
  it("leaves a heading among numbered rows out of a row's place", async () => {
    const rows = list(
      11,
      2,
      (i, mark) => `<div data-index="${i}" style="position: absolute"${mark}>Email ${i + 1}</div>`,
    );
    const email = await render(wrapped(`<section><div>Today</div>${rows}</section>`));
    expect(readRow(email)).toEqual({ depth: 0, place: 2, index: { kind: "list_index", value: 2 } });
  });

  // react-slick numbers the slides it clones for an endless carousel -1
  // and below, which is no place in a list.
  it("takes no number from an attribute that isn't a place in a list", async () => {
    const slide = await render(
      wrapped(`<div><div data-index="-1" data-target>Clone of the last slide</div></div>`),
    );
    expect(readRow(slide)).toBeUndefined();
  });

  // A button's data-id names the button, and changes with its label, so it
  // is never taken for a record's.
  it("reads a record key only on a row", async () => {
    const container = await mount(
      wrapped(`<div><button data-id="save-draft" data-target>Save</button></div>`),
    );
    const save = container.querySelector("[data-target]");
    expect(save && readRow(save)).toBeUndefined();
  });
});

describe("readRowAt", () => {
  /** Semantic UI's request cards: an Approve on each, three levels below its card. */
  const cards = (...people: string[]) =>
    `<div class="ui cards">${people
      .map(
        (person) => `
          <div class="card">
            <div class="content"><div class="header">${person}</div><div class="meta">New member</div></div>
            <div class="extra content"><div class="ui two buttons">
              <div class="ui basic green button"${person === "Jenny Hess" ? " data-target" : ""}>Approve</div>
              <div class="ui basic red button">Decline</div>
            </div></div>
          </div>`,
      )
      .join("")}</div>`;

  it("reads Jenny's card, three levels above her Approve: its place and what it shows", async () => {
    const approve = await render(wrapped(cards("Elliot Fu", "Jenny Hess")));
    const row = readRowAt(approve, 3);
    expect({ ...row }).toEqual({
      depth: 3,
      place: 1,
      index: undefined,
      key: undefined,
      content: fnv1a("jennyhessnewmemberapprovedecline"),
      // What each element on the card shows itself.
      parts: ["jennyhess", "newmember", "approve", "decline"].map(fnv1a),
    });
    // The shape of the list alone takes Approve and Decline, two <div>s
    // side by side, for a list of two, which says nothing of whose card
    // it is.
    expect(readRow(approve)).toEqual({ depth: 0, place: 0 });
  });

  it("reads the same of a row as readRow, at the depth readRow found it", async () => {
    const rows = list(
      5,
      2,
      (i, mark) => `
        <div role="row" data-id="${i + 1}" data-rowindex="${i}" aria-rowindex="${i + 2}">
          <div role="gridcell"><span><input type="checkbox" aria-label="Select row"${mark}></span></div>
        </div>`,
    );
    const checkbox = await render(wrapped(`<div role="grid">${rows}</div>`));
    const { content, parts, ...row } = { ...readRowAt(checkbox, 3) };
    expect(row).toEqual(readRow(checkbox));
    expect(content).toBeUndefined();
    expect(parts).toBeUndefined();
  });

  it("reads a key on any row, since the depth says it is one", async () => {
    // readRow reads a key only on a row the page numbers or calls a row,
    // since it can't tell a card from a button. Here the caller can.
    const cardsWithIds = cards("Elliot Fu", "Jenny Hess").replaceAll(
      'class="card"',
      'class="card" data-id="request-7"',
    );
    const approve = await render(wrapped(cardsWithIds));
    expect(readRowAt(approve, 3)?.key).toEqual({ attribute: "data-id", value: "request-7" });
  });

  it("finds nothing further up than the page goes", async () => {
    const approve = await render(wrapped(cards("Elliot Fu", "Jenny Hess")));
    expect(readRowAt(approve, 40)).toBeUndefined();
  });

  it("reads what a row shows, and where it sits, only when asked", async () => {
    // The engine reads the key of every twin's row, 400 on a long table,
    // and what each shows only where the step's row has no key. A row's
    // place counts the rows before it, and is read for one row only.
    const approve = await render(wrapped(cards("Elliot Fu", "Jenny Hess")));
    const card = approve.closest(".card");
    if (!card) throw new Error("No card");
    let texts = 0;
    let siblings = 0;
    Object.defineProperty(card, "textContent", {
      get: () => {
        texts++;
        return "Jenny Hess";
      },
    });
    Object.defineProperty(card, "previousElementSibling", {
      get: () => {
        siblings++;
        return null;
      },
    });
    const row = readRowAt(approve, 3);
    expect(row?.key).toBeUndefined();
    expect([texts, siblings]).toEqual([0, 0]);
    expect(row?.content).toBe(fnv1a("jennyhess"));
    expect(row?.content).toBe(fnv1a("jennyhess"));
    expect([texts, siblings]).toEqual([1, 0]);
    expect(row?.place).toBe(0);
    expect(siblings).toBeGreaterThan(0);
  });
});

describe("rowContent", () => {
  const row = async (html: string) => {
    const container = await mount(html);
    const element = container.firstElementChild;
    if (!element) throw new Error("No row");
    return element;
  };

  it("reads a row the same however its markup is spaced and cased", async () => {
    // Two cells written side by side have no whitespace between them in
    // the DOM, and the same two on separate lines have a line break.
    const compact = await row(`<p><b>INV-1043</b><i>Harbour Dental</i></p>`);
    const spaced = await row(`<div>
      <span>  inv-1043 </span>
      <span>HARBOUR   dental</span>
    </div>`);
    expect(rowContent(compact)).toBe(fnv1a("inv-1043harbourdental"));
    expect(rowContent(spaced)).toBe(rowContent(compact));
  });

  it("tells one record from the next, which differ by a digit", async () => {
    const [a, b] = [await row(`<li>Order 1043</li>`), await row(`<li>Order 1044</li>`)];
    expect(rowContent(a)).not.toBe(rowContent(b));
  });

  it("reads the same whether a menu inside the row is open or closed", async () => {
    // The text the DOM holds, not the text that renders: no style is read.
    const open = await row(`<li>Report <ul><li>Rename</li><li>Delete</li></ul></li>`);
    const closed = await row(`<li>Report <ul hidden><li>Rename</li><li>Delete</li></ul></li>`);
    expect(rowContent(open)).toBe(rowContent(closed));
  });

  it("has nothing to go by for a row that shows no text", async () => {
    expect(
      rowContent(await row(`<li><input type="checkbox"><img src="" alt=""></li>`)),
    ).toBeUndefined();
  });

  it("reads the first 2,000 characters of a long row", async () => {
    const long = "x".repeat(2000);
    const [a, b] = [await row(`<li>${long}one</li>`), await row(`<li>${long}two</li>`)];
    expect(rowContent(a)).toBe(fnv1a(long));
    expect(rowContent(a)).toBe(rowContent(b));
  });
});

describe("rowParts", () => {
  const row = async (html: string) => {
    const container = await mount(html);
    const element = container.firstElementChild;
    if (!element) throw new Error("No row");
    return element;
  };
  const parts = (...texts: string[]) => texts.map(fnv1a);

  it("reads each cell of a task's row apart, and the label and title in one cell apart too", async () => {
    const task = await row(`<table><tbody><tr>
      <td><button role="checkbox" aria-label="Select row"></button></td>
      <td>TASK-4113</td>
      <td><span>Documentation</span><span>Document the SCIM provisioning endpoints</span></td>
      <td>Backlog</td>
    </tr></tbody></table>`);
    expect(rowParts(the("tr", task))).toEqual(
      parts("task-4113", "documentation", "documentthescimprovisioningendpoints", "backlog"),
    );
  });

  // Semantic UI's request: the group's name is bold inside the sentence,
  // so the sentence around it is one part and the name another.
  it("reads the text an element holds itself apart from the text of an element inside it", async () => {
    const card = await row(
      `<div><div class="description">Jenny wants to add you to the group <b>best friends</b>.</div></div>`,
    );
    expect(rowParts(card)).toEqual(parts("jennywantstoaddyoutothegroup.", "bestfriends"));
  });

  // A framework may write one string as several text nodes: React writes
  // `{count} mutual friends` as two.
  it("reads an element's text as one part however it is split into text nodes", async () => {
    const meta = await row(`<div><span class="meta">New member</span></div>`);
    const split = the(".meta", meta);
    split.append(" · 2 mutual", " friends");
    expect(rowParts(meta)).toEqual(parts("newmember·2mutualfriends"));
  });

  it("reads a part shown twice once", async () => {
    expect(rowParts(await row(`<li><b>Paid</b> <i>Paid</i> €96.00</li>`))).toEqual(
      parts("paid", "€96.00"),
    );
  });

  it("has nothing to go by for a row that shows no text", async () => {
    expect(
      rowParts(await row(`<li><input type="checkbox"><img src="" alt=""></li>`)),
    ).toBeUndefined();
  });
});

describe("linkTarget", () => {
  const link = async (html: string) => {
    const container = await mount(html);
    const element = container.firstElementChild;
    if (!element) throw new Error("No link");
    return element;
  };

  // Django's admin sidebar: each model's Add goes to its own add page.
  it("reads where Add customer goes, as the page writes it", async () => {
    const add = await link(`<a href="/admin/billing/customer/add/" class="addlink">Add</a>`);
    expect(linkTarget(add)).toBe(fnv1a("/admin/billing/customer/add/"));
  });

  it("reads the same address whatever follows its #, and whatever spaces surround it", async () => {
    const [a, b] = [
      await link(`<a href=" /invoices/7#notes ">Open</a>`),
      await link(`<a href="/invoices/7">Open</a>`),
    ];
    expect(linkTarget(a)).toBe(linkTarget(b));
  });

  it("has nothing to go by for a link that only jumps within the page, or an element with no link", async () => {
    expect(linkTarget(await link(`<a href="#">Add</a>`))).toBeUndefined();
    expect(linkTarget(await link(`<a href="#section-2">Add</a>`))).toBeUndefined();
    expect(linkTarget(await link(`<button type="button">Add</button>`))).toBeUndefined();
  });
});
