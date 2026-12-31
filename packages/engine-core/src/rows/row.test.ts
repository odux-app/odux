import type { Row } from "@odux/flow-schema";
import { describe, expect, it } from "vitest";
import { fnv1a } from "../signals/hash.ts";
import { editedRecord, holdsRecord, recordOf, rememberedTwinRow } from "./row.ts";

// Each case is a row recorded at capture and the row of the element a
// recorded selector finds now, or of one of the step's twins.

/** Whether the found row is another record's, for a step that remembers no twins' rows. */
const inAnotherRow = (recorded: Row | undefined, found: Row | undefined) =>
  recordOf(recorded, found, new Set()) === "another";

/** A row TanStack Virtual numbers with data-index, at a place among the rows on the page. */
const virtualRow = (number: number, place: number, depth = 0): Row => ({
  depth,
  place,
  index: { kind: "list_index", value: number },
});

/** A grid row numbered with aria-rowindex, at a place among the rows on the page. */
const gridRow = (number: number, place: number, depth = 1): Row => ({
  depth,
  place,
  index: { kind: "aria_rowindex", value: number },
});

/** Email 3 of the inbox's 120, captured before the list was virtualized: the third link. */
const email3Captured: Row = { depth: 0, place: 2 };

/** MUI's dashboard grid, Select row on record 3's row: the third row, numbered 4 after the header. */
const muiRow3: Row = { ...gridRow(4, 2, 3), key: { attribute: "data-id", value: "3" } };

describe("another record's row, by the list's own account", () => {
  describe("a list captured whole and virtualized later", () => {
    it("tells email 54 in email 3's slot from email 3, scrolled down to email 60", () => {
      expect(inAnotherRow(email3Captured, virtualRow(53, 2))).toBe(true);
    });

    it("takes email 3 itself, at the top of the list", () => {
      expect(inAnotherRow(email3Captured, virtualRow(2, 2))).toBe(false);
    });

    // Scrolled two emails down, email 3 is the first row on the page, and a
    // selector that finds it by its id, not its slot, still finds it.
    it("takes email 3 found at another place on the page, by its number", () => {
      expect(inAnotherRow(email3Captured, virtualRow(2, 0))).toBe(false);
    });

    // An inbox with "Today" above its emails, a <div> like them: email 3
    // was the fourth <div> at capture. The heading isn't numbered, so at
    // the top email 3 is number 2 at place 2 among the numbered rows.
    it("takes the row past a heading that was counted at capture, while the list is at the top", () => {
      const captured: Row = { depth: 0, place: 3 };
      expect(inAnotherRow(captured, virtualRow(2, 2))).toBe(false);
      expect(inAnotherRow(captured, virtualRow(53, 3))).toBe(true);
    });

    // An unchanged list, or one drawn by a virtualizer that writes no
    // number: nothing says which row is in the slot.
    it("can't tell on a page that numbers nothing", () => {
      expect(inAnotherRow(email3Captured, { depth: 0, place: 7 })).toBe(false);
    });

    // A grid counts from 1, header rows included, so a place can't be
    // checked against it.
    it("compares a place only with a number counted from 0", () => {
      expect(inAnotherRow(email3Captured, gridRow(54, 2, 0))).toBe(false);
    });
  });

  describe("a list that numbers its rows", () => {
    // Captured scrolled to Glacier Yoga, row 400, the sixth row on the page.
    const glacierYoga = gridRow(401, 5);

    it("tells Fable Foods, row 5, from Glacier Yoga, row 400, in the same slot of an ARIA grid", () => {
      expect(inAnotherRow(glacierYoga, gridRow(6, 5))).toBe(true);
    });

    it("takes Glacier Yoga when the user scrolls it back into the slot", () => {
      expect(inAnotherRow(glacierYoga, gridRow(401, 5))).toBe(false);
    });

    // A kanban column numbers its cards with data-index and gives each an
    // id. Dragged from second to fifth, a card found by its id is the same
    // card: it wasn't found by its slot, so its new number says nothing.
    it("takes a card dragged to another place and found there, though its number changed", () => {
      expect(inAnotherRow(virtualRow(1, 1, 1), virtualRow(4, 4, 1))).toBe(false);
    });

    // Row 400 is aria-rowindex 401 and data-index 400, and neither says
    // which the other would be.
    it("never compares numbers counted differently", () => {
      expect(inAnotherRow(glacierYoga, virtualRow(5, 5, 1))).toBe(false);
      expect(inAnotherRow(virtualRow(400, 5, 1), gridRow(6, 5))).toBe(false);
    });

    // Captured on a virtualized list, which later renders whole and writes
    // no number.
    it("can't tell once the page stops numbering its rows", () => {
      expect(inAnotherRow(virtualRow(399, 5), { depth: 0, place: 5 })).toBe(false);
    });

    // A cell's checkbox recorded at its row, three levels up, never
    // compares with a number written on the checkbox's own cell.
    it("compares rows only at the same depth", () => {
      expect(inAnotherRow(muiRow3, gridRow(9, 2, 1))).toBe(false);
    });

    // The cost on a list that writes no key. New mail moves every email
    // down: the slot holds another email under email 3's old number.
    it("can't tell a new record in the slot from the step's, under the same number", () => {
      expect(inAnotherRow(virtualRow(2, 2), virtualRow(2, 2))).toBe(false);
    });

    // The cost on a grid that writes no key. A second header row moves
    // every row's number up by one, in its slot, which reads as a scroll:
    // the selector finds the step's own row, and it isn't followed.
    it("takes a new header row for a scroll, where the grid writes no record key", () => {
      expect(inAnotherRow(gridRow(4, 2, 3), gridRow(5, 2, 3))).toBe(true);
    });
  });

  describe("a list that keys its rows", () => {
    // Two rows added above: record 2's row is in record 3's slot, with
    // record 3's old number.
    it("tells record 2 from record 3 when new rows have moved it into record 3's slot", () => {
      const record2: Row = { ...muiRow3, key: { attribute: "data-id", value: "2" } };
      expect(inAnotherRow(muiRow3, record2)).toBe(true);
    });

    // The grid gains a header row: record 3's row is numbered 5 in the same
    // slot, and its key says it is record 3.
    it("takes record 3 at a new number", () => {
      const renumbered: Row = { ...muiRow3, index: { kind: "aria_rowindex", value: 5 } };
      expect(inAnotherRow(muiRow3, renumbered)).toBe(false);
    });

    it("goes by the number where the found row is keyed another way", () => {
      const antRow: Row = { ...muiRow3, key: { attribute: "data-row-key", value: "2" } };
      expect(inAnotherRow(muiRow3, antRow)).toBe(false);
      const antRow8: Row = { ...antRow, index: { kind: "aria_rowindex", value: 8 } };
      expect(inAnotherRow(muiRow3, antRow8)).toBe(true);
    });
  });

  it("can't tell where either element has no row", () => {
    expect(inAnotherRow(undefined, email3Captured)).toBe(false);
    expect(inAnotherRow(email3Captured, undefined)).toBe(false);
  });
});

describe("the record of a step with twins", () => {
  /** What capture remembers of a twin's row: a hash of its key, or of what it shows. */
  const remembered = (...rows: string[]) => new Set(rows.map(fnv1a));
  const keyed = (value: string, number = 4, place = 2): Row => ({
    ...gridRow(number, place, 3),
    key: { attribute: "data-id", value },
  });

  describe("on a grid that keys its rows", () => {
    // MUI's grid: Select row on record 3, with records 1, 2 and 4 on the
    // page at capture.
    const twinRows = remembered("1", "2", "4");

    it("knows record 3's row wherever two new rows above pushed it", () => {
      expect(recordOf(muiRow3, keyed("3", 6, 4), twinRows)).toBe("step");
    });

    it("knows record 1's row, now in record 3's slot, for the twin's it was", () => {
      expect(recordOf(muiRow3, keyed("1"), twinRows)).toBe("another");
    });

    // Another customer's grid: none of its records was on the author's
    // page. Every key is new, and the third row is all there is to go by,
    // as it is for a selector. Taken for another record, the step showed
    // to nobody but the author's own workspace.
    it("can't tell a row whose key nobody had at capture, in the same slot under the same number", () => {
      expect(recordOf(muiRow3, keyed("ord_81f2"), twinRows)).toBe("unknown");
    });

    // The author's own grid, virtualized and scrolled: the slot holds a
    // record that wasn't on the page at capture, and its number says the
    // list moved.
    it("still knows a scrolled slot by its number, whatever its key", () => {
      expect(recordOf(muiRow3, keyed("57", 58, 2), twinRows)).toBe("another");
    });

    it("takes any other key for another record where no twin's row was remembered", () => {
      expect(recordOf(muiRow3, keyed("ord_81f2"), new Set())).toBe("another");
    });
  });

  describe("on cards that write no key", () => {
    // Semantic UI's cards: the step on Jenny's Approve, Elliot's card beside it.
    const [jennys, elliots, matts] = [
      fnv1a("jenny hess"),
      fnv1a("elliot fu"),
      fnv1a("matt giampietro"),
    ];
    const card = (content: string | undefined, place: number): Row =>
      content === undefined ? { depth: 3, place } : { depth: 3, place, content };
    const captured = card(jennys, 1);
    const twinRows = new Set([elliots]);

    it("knows Jenny's card by what it shows, in the first slot once Elliot's is removed", () => {
      expect(recordOf(captured, card(jennys, 0), twinRows)).toBe("step");
    });

    it("knows Elliot's card in Jenny's slot for the twin's it was, once the cards are swapped", () => {
      expect(recordOf(captured, card(elliots, 1), twinRows)).toBe("another");
    });

    // Jenny's card with a new line of text, Matt's request arriving in her
    // place, or another user's requests: nothing tells them apart.
    it("can't tell a card that shows something nobody saw at capture", () => {
      expect(recordOf(captured, card(matts, 1), twinRows)).toBe("unknown");
      expect(recordOf(captured, card(undefined, 1), twinRows)).toBe("unknown");
    });

    // Flowbite's users table lists Michael Gough twice, so capture doesn't
    // record what the step's row shows: it would hold for both.
    it("can't tell a row that reads as the step's own, where a twin's row read the same at capture", () => {
      const unsure: Row = { depth: 3, place: 1 };
      expect(recordOf(unsure, card(jennys, 1), twinRows)).toBe("unknown");
      expect(recordOf(unsure, card(elliots, 1), twinRows)).toBe("another");
    });

    it("never compares what a row shows with a key", () => {
      const keyHash = fnv1a("3");
      expect(
        recordOf(muiRow3, { ...muiRow3, key: undefined, content: keyHash }, new Set([keyHash])),
      ).toBe("unknown");
    });
  });

  describe("holdsRecord, asked of every twin", () => {
    it("says yes to the row with the record's key, and no to any other", () => {
      expect(holdsRecord(muiRow3, keyed("3", 9, 7))).toBe(true);
      expect(holdsRecord(muiRow3, keyed("2"))).toBe(false);
      expect(holdsRecord(muiRow3, gridRow(4, 2, 3))).toBe(false);
    });

    it("says yes to the row that shows what the step's did, where it has no key", () => {
      const captured: Row = { depth: 3, place: 1, content: "c886219b" };
      expect(holdsRecord(captured, { depth: 3, place: 0, content: "c886219b" })).toBe(true);
      expect(holdsRecord(captured, { depth: 3, place: 1, content: "0badf00d" })).toBe(false);
      expect(holdsRecord(captured, { depth: 2, place: 1, content: "c886219b" })).toBe(false);
      expect(holdsRecord(captured, undefined)).toBe(false);
    });

    // A row's number and place cost a count of the rows before it, which
    // for 400 twins is 80,000 rows counted.
    it("never reads a row's number or its place", () => {
      const row = (content: string): Row => ({
        depth: 3,
        content,
        get place(): number {
          throw new Error("read the place");
        },
        get index(): Row["index"] {
          throw new Error("read the number");
        },
      });
      const captured: Row = { depth: 3, place: 1, content: "c886219b" };
      expect(holdsRecord(captured, row("c886219b"))).toBe(true);
      expect(holdsRecord(captured, row("0badf00d"))).toBe(false);
    });

    it("says no where the step's row recorded neither", () => {
      expect(holdsRecord({ depth: 3, place: 1 }, { depth: 3, place: 1, content: "c886219b" })).toBe(
        false,
      );
    });
  });
});

describe("the record of a step with twins, once one of its fields is edited", () => {
  // Task 4113's row on shadcn's tasks table at capture: of TASK-4113,
  // Documentation, its title, Backlog, Low and Open menu, only the id and
  // the title are its own, since other tasks show the rest.
  const id = fnv1a("task-4113");
  const title = fnv1a("documentthescimprovisioningendpoints");
  const task4113: Row = { depth: 2, place: 2, content: "9ed0eb1b", parts: [id, title] };
  const task = (...parts: string[]): Row => ({ depth: 2, content: fnv1a(parts.join("")), parts });
  const backlog = fnv1a("backlog");
  const low = fnv1a("low");
  const anotherTask = task(fnv1a("task-4102"), fnv1a("documentation"), backlog, low);

  it("knows task 4113 by its id once its title is renamed, wherever it was sorted to", () => {
    const renamed = task(id, fnv1a("documentthescimandsamlendpoints"), backlog, low);
    expect(editedRecord(task4113, [anotherTask, anotherTask, renamed])).toBe(2);
  });

  it("knows it by its title once its id is changed", () => {
    expect(editedRecord(task4113, [task(fnv1a("task-4113(edited)"), title), anotherTask])).toBe(0);
  });

  // Every part that isn't task 4113's own is one other tasks share, so a
  // task in Backlog at Low shows nothing of task 4113's record.
  it("never takes a task that shares everything but the id and the title", () => {
    expect(editedRecord(task4113, [anotherTask, task(backlog, low)])).toBeUndefined();
  });

  // Jenny's card on Semantic UI's inbox, four parts of her own: her name,
  // New Member, her request and best friends. It gains a line, and New
  // Member now reads New Member · 2 mutual friends.
  it("knows Jenny's card by three of her four, once she has a mutual friend", () => {
    const [name, meta, request, group] = ["jennyhess", "newmember", "jennywants", "bestfriends"];
    const jenny: Row = {
      depth: 3,
      place: 1,
      content: "8d5efe4d",
      parts: [name, meta, request, group].map(fnv1a),
    };
    const card = (...texts: string[]): Row => ({ depth: 3, parts: texts.map(fnv1a) });
    const gained = card(name, "newmember·2mutualfriends", request, group);
    expect(editedRecord(jenny, [card("elliotfu", "friendsofveronika"), gained])).toBe(1);
  });

  it("takes none where two rows keep as many", () => {
    expect(editedRecord(task4113, [task(id), task(title)])).toBeUndefined();
  });

  it("takes none that keeps less than half", () => {
    const invoice: Row = {
      depth: 2,
      content: "699ad988",
      parts: ["inv-1043", "harbourdental", "€2,900.00"].map(fnv1a),
    };
    expect(editedRecord(invoice, [task(fnv1a("inv-1043"), fnv1a("x"))])).toBeUndefined();
    expect(editedRecord(invoice, [task(fnv1a("inv-1043"), fnv1a("harbourdental"))])).toBe(0);
  });

  it("compares rows only at the depth the step's was recorded at", () => {
    expect(editedRecord(task4113, [{ depth: 3, parts: [id, title] }])).toBeUndefined();
  });

  // Captured under capture version 15 or earlier, or where every part was
  // one a twin's row shows too.
  it("takes none where capture kept no parts", () => {
    const whole: Row = { depth: 2, place: 2, content: "9ed0eb1b" };
    expect(editedRecord(whole, [task(id, title)])).toBeUndefined();
  });
});

describe("a row capture remembered as a twin's", () => {
  // Semantic UI's inbox writes no key: Elliot's card is known by what it
  // shows. MUI's grid keys its rows: row 2 is record 2 wherever it sits.
  const jenny: Row = { depth: 3, place: 1, content: fnv1a("jennyhessnewmember") };
  const elliot: Row = { depth: 3, place: 0, content: fnv1a("elliotfunewmember") };
  const remembered = new Set([fnv1a("elliotfunewmember")]);
  const record3: Row = { depth: 3, place: 2, key: { attribute: "data-id", value: "3" } };
  const keyed = (value: string): Row => ({ ...record3, key: { attribute: "data-id", value } });
  const keys = new Set([fnv1a("2"), fnv1a("4")]);

  it("knows Elliot's card by what it shows, wherever it sits", () => {
    expect(rememberedTwinRow(jenny, { ...elliot, place: 1 }, remembered)).toBe(true);
  });

  it("knows a grid's row 2 by its key", () => {
    expect(rememberedTwinRow(record3, keyed("2"), keys)).toBe(true);
  });

  it("doesn't know a card or a key nobody saw at capture, as on another customer's list", () => {
    expect(
      rememberedTwinRow(jenny, { ...elliot, content: fnv1a("mattnewmember") }, remembered),
    ).toBe(false);
    expect(rememberedTwinRow(record3, keyed("83"), keys)).toBe(false);
  });

  it("compares only rows at the depth the step's was read at, in the same attribute", () => {
    expect(rememberedTwinRow(jenny, { ...elliot, depth: 2 }, remembered)).toBe(false);
    const otherAttribute: Row = { ...record3, key: { attribute: "data-key", value: "2" } };
    expect(rememberedTwinRow(record3, otherAttribute, keys)).toBe(false);
  });

  it("knows none where capture remembered no twin's row", () => {
    expect(rememberedTwinRow(jenny, elliot, new Set())).toBe(false);
    expect(rememberedTwinRow(jenny, undefined, remembered)).toBe(false);
  });
});
