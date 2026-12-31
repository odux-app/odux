import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bundlePageScripts, type PageScripts } from "../harness/bundle.ts";
import { listFixtures, type Fixture } from "../fixtures.ts";
import { onFreshPage } from "../harness/harness.ts";
import {
  recordChanges,
  type CapturedStep,
  type RecordChangeName,
  type StepChange,
} from "../results.ts";
import { changeRecord } from "./change-record.ts";

// The change-record mutation on three lists, one of each kind it meets:
// a table, shadcn's tasks, whose rows write no key; a list of cards,
// Semantic UI's two requests; and a grid that writes a key and a number on
// every row, MUI's. Each test names the change and reads the list before
// and after it. The parity check (parity.test.ts) covers what each change
// does to the engine and the baselines, and records.test.ts how they are
// counted.

let browser: Browser;
let scripts: PageScripts;
let fixtures: Fixture[];
const captured = new Map<string, CapturedStep[]>();

/** The lists, each with the step whose record is changed. */
const lists = {
  table: { fixture: "shadcn-tasks", step: "select-row" },
  cards: { fixture: "semantic-ui-inbox", step: "approve" },
  grid: { fixture: "mui-dashboard", step: "select-row" },
} as const;

type List = keyof typeof lists;

beforeAll(async () => {
  [browser, scripts, fixtures] = await Promise.all([
    chromium.launch(),
    bundlePageScripts(),
    listFixtures(),
  ]);
  for (const { fixture: name } of Object.values(lists)) {
    const steps = await onFreshPage(browser, scripts, fixture(name), (page) =>
      page.evaluate(() => window.dapBench.captureSteps()),
    );
    captured.set(name, steps);
  }
  // Three fixtures loaded and captured: on a CI runner busy with the parity
  // run that took 10.08 s, past the 10 s a hook gets by default.
}, 60_000);
afterAll(() => browser.close());

function fixture(name: string): Fixture {
  const found = fixtures.find((f) => f.name === name);
  if (!found) throw new Error(`No ${name} fixture`);
  return found;
}

/** What a list says about one of its records. */
interface ListRecord {
  readonly text: string;
  /** Whether the step's element is in it. */
  readonly marked: boolean;
  readonly key: string | null;
  /** Each number the list writes on it, by attribute. */
  readonly numbers: Readonly<Partial<Record<string, string>>>;
}

interface Made {
  readonly outcome: "applied" | "not_applicable";
  readonly before: readonly ListRecord[];
  readonly after: readonly ListRecord[];
  /** Every id on the page that more than one element has. */
  readonly repeatedIds: readonly string[];
}

/**
 * Makes one change to the list's step on a fresh page, and reads the list
 * before and after: its records are the siblings of the step's record that
 * share its tag, as the mutation reads them.
 */
async function make(list: List, change: RecordChangeName): Promise<Made> {
  const { fixture: name, step } = lists[list];
  const planned = changeRecord
    .changes(fixture(name), captured.get(name) ?? [])
    .filter((p) => p.step === step)[recordChanges.indexOf(change)];
  if (!planned) throw new Error(`change-record plans no ${change} for ${name}'s ${step}`);
  const depth = captured.get(name)?.find((s) => s.step === step)?.fingerprint.signals.row?.depth;
  return onFreshPage(browser, scripts, fixture(name), async (page) => {
    await page.evaluate(
      ([s, d]) => {
        let record = document.querySelector(`[data-bench-step="${s}"]`);
        for (let level = 0; level < d; level++) record = record?.parentElement ?? null;
        record?.parentElement?.setAttribute("data-test-list", record.localName);
      },
      [step, depth ?? 0] as const,
    );
    const before = await read(page, step);
    const made = await planned.apply({ page, fixture: fixture(name), seed: 1 });
    return {
      outcome: made === "not_applicable" ? made : "applied",
      before,
      after: await read(page, step),
      repeatedIds: await page.evaluate(() => {
        const ids = Array.from(document.querySelectorAll("[id]"), ({ id }) => id);
        return ids.filter((id, i) => ids.indexOf(id) !== i);
      }),
    };
  });
}

const read = (page: Page, step: string): Promise<ListRecord[]> =>
  page.evaluate((s) => {
    const list = document.querySelector("[data-test-list]");
    const kind = list?.getAttribute("data-test-list");
    const records = Array.from(list?.children ?? []).filter((row) => row.localName === kind);
    return records.map((row) => ({
      text: row.textContent.replace(/\s+/g, " ").trim(),
      marked:
        row.matches(`[data-bench-step="${s}"]`) ||
        row.querySelector(`[data-bench-step="${s}"]`) !== null,
      key: row.getAttribute("data-id"),
      numbers: Object.fromEntries(
        ["aria-rowindex", "data-rowindex", "aria-posinset", "data-index"].flatMap((name) => {
          const value = row.getAttribute(name);
          return value === null ? [] : [[name, value]];
        }),
      ),
    }));
  }, step);

/**
 * The records after the change, each as the record it was before: its
 * place before, with `*` where the step's element is in it and `e` where it
 * was edited. A record nobody had before is `new`, and another customer's
 * is `v2`.
 */
function tokens({ before, after }: Made): string[] {
  const texts = before.map(({ text }) => text);
  return after.map(({ text, marked }) => {
    const star = marked ? "*" : "";
    if (text.includes("Viewer two")) return `v2${star}`;
    const edited = text.includes("(edited)");
    const at = texts.indexOf(text.replace(" (edited)", ""));
    if (at === -1) return `new${star}`;
    return `${at}${edited ? "e" : ""}${star}`;
  });
}

/** The records of a list of `n`, with the step's at `at`, as tokens names them unchanged. */
function places(n: number, at: number): string[] {
  return Array.from({ length: n }, (_, i) => (i === at ? `${i}*` : String(i)));
}

describe("change-record", () => {
  // shadcn's table has 25 tasks, and the step is on the third. Semantic
  // UI's list has two cards, and Approve is on the second, Jenny's. MUI's
  // grid has twenty rows, and the step is on record 3's, the third.
  it("finds each list's records and the step's among them", async () => {
    const counts = await Promise.all(
      (Object.keys(lists) as List[]).map(async (list) => {
        const { before } = await make(list, "unchanged");
        return [list, before.length, before.findIndex(({ marked }) => marked)];
      }),
    );
    expect(counts).toEqual([
      ["table", 25, 2],
      ["cards", 2, 1],
      ["grid", 20, 2],
    ]);
  });

  /**
   * Each change's records afterwards, on a list of `n` with the step's at
   * `at`, or null where the change has nothing to change on that list.
   */
  const expected: Record<RecordChangeName, (n: number, at: number) => string[] | null> = {
    unchanged: (n, at) => places(n, at),
    removed: (n, at) => places(n, at).filter((_, i) => i !== at),
    replaced: (n, at) => places(n, at).map((token, i) => (i === at ? "new" : token)),
    above_removed: (n, at) => (at === 0 ? null : places(n, at).filter((_, i) => i !== at - 1)),
    below_removed: (n, at) => (at === n - 1 ? null : places(n, at).filter((_, i) => i !== at + 1)),
    added_at_top: (n, at) => ["new", ...places(n, at)],
    moved_to_end: (n, at) => {
      if (at === n - 1) return null;
      const all = places(n, at);
      return [...all.filter((_, i) => i !== at), `${at}*`];
    },
    moved_to_top: (n, at) => {
      if (at === 0) return null;
      const all = places(n, at);
      return [`${at}*`, ...all.filter((_, i) => i !== at)];
    },
    swapped_with_below: (n, at) => {
      if (at === n - 1) return null;
      const all = places(n, at);
      return [...all.slice(0, at), String(at + 1), `${at}*`, ...all.slice(at + 2)];
    },
    first_moved_to_end: (n, at) => {
      const [first = "", ...rest] = places(n, at);
      return [...rest, first];
    },
    reversed: (n, at) => places(n, at).reverse(),
    edited: (n, at) => places(n, at).map((token, i) => (i === at ? `${at}e*` : token)),
    edited_and_moved_to_end: (n, at) => {
      if (at === n - 1) return null;
      return [...places(n, at).filter((_, i) => i !== at), `${at}e*`];
    },
    above_edited: (n, at) =>
      at === 0 ? null : places(n, at).map((token, i) => (i === at - 1 ? `${i}e` : token)),
    another_customer: (n, at) => places(n, at).map((_, i) => (i === at ? "v2*" : "v2")),
    another_customer_one_more: (n, at) => [
      ...places(n, at).map((_, i) => (i === at ? "v2*" : "v2")),
      "v2",
    ],
    another_customer_one_fewer: (n, at) =>
      places(n, at)
        .slice(0, -1)
        .map((_, i) => (i === at ? "v2*" : "v2")),
  };

  describe.each(recordChanges)("%s", (change) => {
    it("changes the table, the list of cards and the grid as its name says", async () => {
      const made = await Promise.all(
        (Object.keys(lists) as List[]).map(
          async (list) => [list, await make(list, change)] as const,
        ),
      );
      for (const [list, result] of made) {
        const { before } = result;
        const want = expected[change](
          before.length,
          before.findIndex(({ marked }) => marked),
        );
        if (want === null) {
          expect(result.outcome, `${list}: ${change}`).toBe("not_applicable");
          continue;
        }
        expect(result.outcome, `${list}: ${change}`).toBe("applied");
        expect(tokens(result), `${list}: ${change}`).toEqual(want);
        expect(result.repeatedIds, `${list}: ${change}`).toEqual([]);
      }
    });
  });

  // Jenny's card is the last of two, so moving it to the end, swapping it
  // with the one below and editing it then moving it have nothing to change,
  // and another customer's one fewer takes her card, and Approve with it.
  it("has nothing to change where the list has no such record, as below the last card", async () => {
    const outcomes = await Promise.all(
      (
        ["below_removed", "moved_to_end", "swapped_with_below", "edited_and_moved_to_end"] as const
      ).map(async (change) => (await make("cards", change)).outcome),
    );
    expect(outcomes).toEqual([
      "not_applicable",
      "not_applicable",
      "not_applicable",
      "not_applicable",
    ]);
  });

  describe("on MUI's grid, which numbers and keys its rows", () => {
    // The header row is 1, so the first row below it is 2, and data-rowindex
    // counts from 0. A row that moves takes the number of its new place.
    it("numbers every row again by its place after each change", async () => {
      for (const change of ["removed", "added_at_top", "moved_to_top", "reversed"] as const) {
        const { after } = await make("grid", change);
        expect(
          after.map(({ numbers }) => [numbers["aria-rowindex"], numbers["data-rowindex"]]),
          change,
        ).toEqual(after.map((_, i) => [String(i + 2), String(i)]));
      }
    });

    // Record 3 keeps its key wherever it moves. A new record has a key
    // nobody captured, and another customer's records each have their own.
    it("keeps each record's key with it, and gives a new record and another customer's their own", async () => {
      const moved = await make("grid", "moved_to_top");
      expect(moved.after[0]).toMatchObject({ key: "3", marked: true });
      const added = await make("grid", "added_at_top");
      expect(added.after.slice(0, 2).map(({ key }) => key)).toEqual(["new-9001", "1"]);
      const replaced = await make("grid", "replaced");
      expect(replaced.after[2]).toMatchObject({ key: "new-9001", marked: false });
      const theirs = await make("grid", "another_customer");
      expect(theirs.after.map(({ key }) => key)).toEqual(
        theirs.before.map(({ key }) => `v2-${key}`),
      );
      const oneMore = await make("grid", "another_customer_one_more");
      expect(oneMore.after.at(-1)?.key).toBe("customer-two-9001");
    });
  });

  // On shadcn's table the checkbox and More actions are both steps on the
  // row. Their labels are the app's, so an edit changes the task's own data
  // and leaves them as they were.
  it("edits a record's data and never a control's label", async () => {
    const { before, after } = await make("table", "edited");
    expect(after[2]?.text).not.toBe(before[2]?.text);
    expect(after[2]?.text.replace(" (edited)", "")).toBe(before[2]?.text);
    const labels = await onFreshPage(browser, scripts, fixture("shadcn-tasks"), async (page) => {
      const names = () =>
        page.evaluate(() =>
          ["select-row", "row-menu"].map((s) => {
            const element = document.querySelector(`[data-bench-step="${s}"]`);
            return element ? window.dapEngine.computeAccessibleName(element) : null;
          }),
        );
      const was = await names();
      const planned = changeRecord
        .changes(fixture("shadcn-tasks"), captured.get("shadcn-tasks") ?? [])
        .filter((p) => p.step === "select-row")[recordChanges.indexOf("edited")];
      await planned?.apply({ page, fixture: fixture("shadcn-tasks"), seed: 1 });
      return { was, now: await names() };
    });
    expect(labels.now).toEqual(labels.was);
  });

  /** Captures the page, makes one change to the step's record, and runs `read` on the page after it. */
  async function changed<T>(
    name: string,
    step: string,
    change: RecordChangeName,
    read: () => T,
  ): Promise<{ outcome: StepChange | "not_applicable" | undefined; read: T }> {
    const page = fixture(name);
    const steps = await onFreshPage(browser, scripts, page, (p) =>
      p.evaluate(() => window.dapBench.captureSteps()),
    );
    const planned = changeRecord.changes(page, steps).filter((p) => p.step === step)[
      recordChanges.indexOf(change)
    ];
    return onFreshPage(browser, scripts, page, async (p) => {
      const outcome = await planned?.apply({ page: p, fixture: page, seed: 1 });
      return { outcome, read: await p.evaluate(read) };
    });
  }

  // MUI's grid shows each record's title in its Page Title cell, and record
  // 3's cell is a step. It reads differently on every row, so it is the
  // record's data, not a control: a new record in its place shows another
  // title, in the cell's text and in the `title` MUI writes beside it. Kept,
  // the old title would be found on the new record by its text.
  it("changes a step that shows its record's data with the record", async () => {
    const { outcome, read } = await changed("mui-dashboard", "select-row", "replaced", () => {
      const row = document.querySelectorAll(".MuiDataGrid-row")[2];
      const cell = row?.querySelector("[data-field='pageTitle']");
      return { text: cell?.textContent?.trim(), title: cell?.getAttribute("title") };
    });
    expect(outcome).toEqual({ type: "record", step: "select-row", change: "replaced" });
    expect(read.text).toMatch(/^New \d+ \d+$/);
    expect(read.title).toBe(read.text);
  });

  // The Django admin's sidebar lists a row for each model, a link to its
  // list and an Add link. Add reads the same on every row, so it is a
  // control. The model's link reads Customers here and Invoices on the next
  // row, so it is the row's data: a new row in its place names another model.
  // Each row's links go to its own model's pages, so a new row's go to its
  // own too, never to the customer's add page (ODUX-153).
  it("keeps a control's label and changes the data beside it", async () => {
    const { outcome, read } = await changed(
      "django-admin-invoices",
      "nav-add-customer",
      "replaced",
      () => {
        const row = document.querySelector("tr.model-customer");
        const links = Array.from(row?.querySelectorAll("a") ?? []);
        return {
          marked: document.querySelector("[data-bench-step='nav-add-customer']") !== null,
          links: links.map((a) => a.textContent?.trim()),
          hrefs: links.map((a) => a.getAttribute("href")),
          toAdd: document.querySelectorAll("a[href='/admin/billing/customer/add/']").length,
        };
      },
    );
    expect(outcome).toEqual({ type: "record", step: "nav-add-customer", change: "replaced" });
    expect(read.marked).toBe(false);
    expect(read.links[0]).toMatch(/^New \d+ \d+$/);
    expect(read.links[1]).toBe("Add");
    expect(read.hrefs).toEqual([
      "/admin/billing/customer/?record=new-9001",
      "/admin/billing/customer/add/?record=new-9001",
    ]);
    expect(read.toAdd).toBe(0);
  });

  // Angular Material names each row's checkbox after its user's id, select
  // row 3 on user 3's row. A new user in that row's place has an id of its
  // own, so its checkbox reads select row with a number no row shows, as a
  // real app's would. Kept, it would read select row 3, and name a checkbox
  // on a record nobody captured exactly as the step was (ODUX-175). Another
  // customer's users each have ids of their own too.
  it("gives a new record a label of its own where each row's label names its record", async () => {
    const labels = () =>
      Array.from(document.querySelectorAll("tbody input[type=checkbox]"), (input) =>
        input.getAttribute("aria-label"),
      );
    const replaced = await changed("angular-material-users", "row-actions", "replaced", labels);
    expect(replaced.outcome).toMatchObject({ step: "row-actions", change: "replaced" });
    expect(replaced.read).toEqual([
      "select row 1",
      "select row 2",
      "select row 6",
      "select row 4",
      "select row 5",
    ]);
    const theirs = await changed(
      "angular-material-users",
      "row-actions",
      "another_customer",
      labels,
    );
    expect(theirs.read).toEqual([
      "select row 6",
      "select row 7",
      "select row 8",
      "select row 9",
      "select row 10",
    ]);
    const oneMore = await changed(
      "angular-material-users",
      "row-actions",
      "another_customer_one_more",
      labels,
    );
    expect(oneMore.read.at(-1)).toBe("select row 11");
  });

  // Flowbite names each user's avatar after them, Michael Gough avatar. The
  // name is the record's, and " avatar" the app's, so a new user's avatar
  // keeps the app's word and names the new record, as its text does.
  it("keeps the words every record's label shares, and rewrites the record's own part", async () => {
    const { read } = await changed("tailwind-users", "edit-user", "replaced", () =>
      Array.from(document.querySelectorAll("tbody img"), (img) => img.getAttribute("alt")).slice(
        0,
        4,
      ),
    );
    expect(read).toEqual([
      "Neil Sims avatar",
      "Roberta Casas avatar",
      "New 13 avatar",
      expect.stringMatching(/ avatar$/),
    ]);
  });

  // MUI writes Select row on every row's checkbox: the label is the app's,
  // and a new record's checkbox reads it too.
  it("keeps a label that reads the same on every record", async () => {
    const { read } = await changed("mui-dashboard", "select-row", "replaced", () =>
      Array.from(document.querySelectorAll(".MuiDataGrid-row"), (row) =>
        row.querySelector("input[type=checkbox]")?.getAttribute("aria-label"),
      ).slice(0, 4),
    );
    expect(read).toEqual(["Select row", "Select row", "Select row", "Select row"]);
  });

  // Flowbite's toolbar links each of its icon buttons to "#": the link is
  // the app's, not the record's, so a new button beside them keeps it.
  it("keeps a link that goes to the same place on every record", async () => {
    const { outcome, read } = await changed(
      "tailwind-users",
      "toolbar-delete",
      "added_at_top",
      () =>
        Array.from(document.querySelectorAll("a[href*='record=']"), (a) => a.getAttribute("href")),
    );
    expect(outcome).toMatchObject({ change: "added_at_top", among: "siblings" });
    expect(read).toEqual([]);
  });

  // Flowbite's toolbar: three icon links, Settings, Delete and More, none
  // with a name. A copy of Delete beside it would be two identical trash
  // buttons, which no app draws, so the new one at the top shows a label in
  // place of the icon, as an app's new Export button does.
  it("draws a new control beside icon buttons with a label in place of an icon, never a copy of one", async () => {
    const { outcome, read } = await changed(
      "tailwind-users",
      "toolbar-delete",
      "added_at_top",
      () => {
        const step = document.querySelector("[data-bench-step='toolbar-delete']");
        const first = step?.parentElement?.firstElementChild;
        return {
          text: first?.textContent,
          icons: first?.querySelectorAll("svg").length,
          marked: first?.hasAttribute("data-bench-step"),
          stepIcons: step?.querySelectorAll("svg").length,
        };
      },
    );
    expect(outcome).toMatchObject({ change: "added_at_top", among: "siblings" });
    expect(read).toEqual({ text: "New new", icons: 0, marked: false, stepIcons: 1 });
  });

  // Semantic UI's Add users is a lone icon button beside the list of request
  // cards, a <div> as the button is. The list holds Approve and Decline, so
  // it is a container, not a control of the button's kind: removing the
  // record below the button, or giving the records another customer's data,
  // would delete or rewrite every card, which is no change to a record of
  // the button's.
  it("takes only the controls beside a control for its records, never the list of cards", async () => {
    const below = await changed("semantic-ui-inbox", "add-users", "below_removed", () => null);
    expect(below.outcome).toBe("not_applicable");
    const other = await changed("semantic-ui-inbox", "add-users", "another_customer", () => null);
    expect(other.outcome).toBe("not_applicable");
    const removed = await changed(
      "semantic-ui-inbox",
      "add-users",
      "removed",
      () => document.querySelector("[data-bench-step='approve']") !== null,
    );
    expect(removed.outcome).toMatchObject({ change: "removed", among: "siblings" });
    expect(removed.read).toBe(true);
  });

  // Flowbite's header has Search, two View notifications and the theme
  // toggle, each labelled by the app. A header reads the same for every
  // customer, so no change edits a label there or gives it another
  // customer's: a label rewritten is a relabel, which the relabel mutation
  // measures. Moves still apply.
  it("never edits a control's label among its siblings, or gives it another customer's", async () => {
    for (const change of ["edited", "above_edited", "another_customer"] as const) {
      const { outcome } = await changed("tailwind-users", "theme-toggle", change, () => null);
      expect(outcome, change).toBe("not_applicable");
    }
    const { outcome, read } = await changed(
      "tailwind-users",
      "theme-toggle",
      "moved_to_top",
      () => {
        const step = document.querySelector("[data-bench-step='theme-toggle']");
        return step?.parentElement?.querySelector("button") === step;
      },
    );
    expect(outcome).toMatchObject({ change: "moved_to_top", among: "siblings" });
    expect(read).toBe(true);
  });

  // It runs on every step that had twins, and on every control told by its
  // icon alone, and on no other: on MUI's grid, record 3's title cell sits
  // on the same row as its checkbox, and is told by its own text, so no
  // record change is planned for it. Semantic UI's Add users is a button
  // with an icon and no name, and is changed among its siblings (ODUX-154).
  it("plans every change for each step that had twins or an icon alone, and none for the rest", () => {
    const planned = (name: string) => [
      ...new Set(changeRecord.changes(fixture(name), captured.get(name) ?? []).map((p) => p.step)),
    ];
    expect(planned("shadcn-tasks")).toEqual(["select-row", "row-menu"]);
    expect(planned("semantic-ui-inbox")).toEqual(["add-users", "approve", "decline"]);
    expect(planned("mui-dashboard")).toEqual(["color-mode", "select-row"]);
    expect(
      changeRecord.changes(fixture("shadcn-tasks"), captured.get("shadcn-tasks") ?? []),
    ).toHaveLength(2 * recordChanges.length);
  });
});
