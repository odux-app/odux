import type { ChosenBy, Followed, Tier } from "@odux/engine-core";
import { describe, expect, it } from "vitest";
import { classTables, formatClassTables, type ClassRow, type ClassTable } from "./classes.ts";
import type {
  BenchmarkResults,
  ClosestCandidate,
  ElementSummary,
  NotApplicable,
  OtherPage,
  Removal,
  ResultRow,
  StepChange,
  Verdict,
} from "../results.ts";
import { baselineNames, byBaseline, engines, type Engine } from "./tally.ts";

const element = (step: string | null, name = step): ElementSummary => ({
  step,
  tag: "button",
  role: "button",
  name,
});

interface LookOptions {
  readonly fixture?: string;
  readonly change?: StepChange;
  /** False when the step's element isn't on the page. */
  readonly onPage?: boolean;
  /** Each baseline's verdict. By default the right answer: the element, or nothing when it is gone. */
  readonly baselines?: Partial<Record<Exclude<Engine, "fingerprint">, Verdict>>;
  readonly followed?: Followed;
  readonly chosenBy?: ChosenBy;
  readonly tier?: Tier;
  readonly closest?: readonly ClosestCandidate[];
}

/** Every engine's row for one look for one step. Only what the tables read is filled in. */
function look(
  mutation: string,
  step: string,
  engine: Verdict,
  options: LookOptions = {},
): ResultRow[] {
  const at = {
    fixture: options.fixture ?? "invoices",
    mutation,
    change: options.change ?? null,
    step,
  };
  const expected = options.onPage === false ? null : element(step);
  const right = expected ? "right" : "nothing";
  return engines.map((name): ResultRow => {
    const verdict = name === "fingerprint" ? engine : (options.baselines?.[name] ?? right);
    const found = verdict === "right" ? expected : verdict === "wrong" ? element(null) : null;
    const common = { ...at, expected, verdict, found };
    return name === "fingerprint"
      ? {
          ...common,
          engine: name,
          tier: options.tier ?? (engine === "nothing" ? "abstain" : "exact"),
          reason: engine === "nothing" ? "ambiguous" : null,
          followed: options.followed ?? null,
          chosenBy: options.chosenBy ?? null,
          closest: options.closest ?? [],
        }
      : { ...common, engine: name, selector: "" };
  });
}

function results(
  groups: ResultRow[][],
  cases: string[] = [],
  notApplicable: NotApplicable[] = [],
): BenchmarkResults {
  return {
    seed: 1,
    without: [],
    engineHash: "",
    engineVersion: "0.0.0",
    commit: null,
    browser: "",
    cases,
    virtualizedOnLoad: [],
    notApplicable,
    rows: groups.flat(),
  };
}

const table = (tables: readonly ClassTable[], mutation: string): ClassTable => {
  const found = tables.find((t) => t.mutation === mutation);
  if (!found) throw new Error(`No table for ${mutation}.`);
  return found;
};

const row = (rows: readonly ClassRow[], name: string): ClassRow => {
  const found = rows.find((r) => r.name === name);
  if (!found) throw new Error(`No row for ${name}.`);
  return found;
};

const allWrong = byBaseline((): Verdict => "wrong");

describe("classTables", () => {
  // A rebuild rehashes every class. On MUI's dashboard the CSS selector
  // recorded by an emotion class finds nothing for Search, where the paths
  // and the engine still find it. Account settings has hashed classes too.
  it("counts every engine's verdicts fixture by fixture, and adds the fixtures up", () => {
    const lost = { baselines: { "css-selector": "nothing" } } as const;
    const tables = classTables(
      results([
        look("rehash-classes", "search", "right", { ...lost, fixture: "mui-dashboard" }),
        look("rehash-classes", "home", "right", { fixture: "mui-dashboard" }),
        look("rehash-classes", "save", "right", { ...lost, fixture: "account-settings" }),
      ]),
    );
    const rehash = table(tables, "rehash-classes");
    expect(rehash.fixtures.map(({ name }) => name)).toEqual(["mui-dashboard", "account-settings"]);
    expect(row(rehash.fixtures, "mui-dashboard").changed.onPage).toMatchObject({
      looks: 2,
      tally: {
        fingerprint: { right: 2, wrong: 0, nothing: 0 },
        "css-selector": { right: 1, wrong: 0, nothing: 1 },
        "nth-child-path": { right: 2, wrong: 0, nothing: 0 },
      },
    });
    expect(rehash.total.changed.onPage).toMatchObject({
      looks: 3,
      tally: { "css-selector": { right: 1, wrong: 0, nothing: 2 } },
    });
  });

  // Remove Export from the invoices toolbar, and Import slides into its
  // slot. Nothing is the right answer for Export, and it means the opposite
  // of nothing for Import, which is still there: one count for both would
  // call an engine that shows nothing at all right half the time.
  it("counts the looks where the step's element is gone apart, since nothing is right there", () => {
    const exportRemoved: Removal = {
      type: "removal",
      step: "export",
      slot: "taken",
      stableId: false,
    };
    const tables = classTables(
      results([
        look("remove", "export", "nothing", {
          change: exportRemoved,
          onPage: false,
          baselines: { "absolute-xpath": "wrong", "nth-child-path": "wrong" },
        }),
        look("remove", "import", "nothing", { change: exportRemoved }),
      ]),
    );
    const { changed, others } = table(tables, "remove").total;
    expect(changed.gone).toMatchObject({
      looks: 1,
      tally: {
        fingerprint: { right: 0, wrong: 0, nothing: 1 },
        "css-selector": { right: 0, wrong: 0, nothing: 1 },
        "nth-child-path": { right: 0, wrong: 1, nothing: 0 },
      },
    });
    expect(changed.onPage.looks).toBe(0);
    // Nothing for Export is no miss. Nothing for Import is one, and reported.
    expect(changed.misses.fingerprint).toEqual({ reported: 0, silent: 0, notMeasured: 0 });
    expect(others.misses.fingerprint).toEqual({ reported: 1, silent: 0, notMeasured: 0 });
  });

  // Each removal is followed by a look for every other step on the page.
  // On the fixtures that is 132 removals among 1,490 looks for steps nobody
  // removed, so one sum would bury what the removals did.
  it("counts the changed step apart from every other step looked for after the change", () => {
    const saveRemoved: Removal = { type: "removal", step: "save", slot: "empty", stableId: true };
    const tables = classTables(
      results([
        look("remove", "save", "nothing", { change: saveRemoved, onPage: false }),
        look("remove", "cancel", "right", { change: saveRemoved }),
        look("remove", "delete", "right", { change: saveRemoved }),
      ]),
    );
    const { changed, others } = row(table(tables, "remove").fixtures, "invoices");
    expect([changed.onPage.looks, changed.gone.looks]).toEqual([0, 1]);
    expect([others.onPage.looks, others.gone.looks]).toEqual([2, 0]);
    expect(others.onPage.tally.fingerprint).toMatchObject({ right: 2 });
  });

  // The hash-no-slash case page opened on Billing, where neither step's
  // element is, as the engine showed it before the page's developer stated
  // its routes (ODUX-127). Billing has a Save changes of its own, which the
  // engine took on its score, with no flag, and it followed Delete
  // project's recorded selector to Cancel subscription, flagged. Both are
  // wrong elements. The author hears of the flagged one, and of the other
  // from a customer. Each selector finds both and says nothing of either.
  it("counts every step under a change to the whole page, and case pages apart from the total", () => {
    const billing: OtherPage = { type: "page", step: null, page: "#settings/billing" };
    const onBilling = {
      fixture: "hash-no-slash",
      change: billing,
      onPage: false,
      baselines: allWrong,
    } as const;
    const tables = classTables(
      results(
        [
          look("another-page", "save-changes", "wrong", onBilling),
          look("another-page", "delete-project", "wrong", {
            ...onBilling,
            followed: { selector: "css", failed: "name_mismatch" },
          }),
        ],
        ["hash-no-slash"],
      ),
    );
    const anotherPage = table(tables, "another-page");
    expect(anotherPage.fixtures).toEqual([]);
    expect(anotherPage.total.changed.gone.looks).toBe(0);
    const { changed, others } = row(anotherPage.cases, "hash-no-slash");
    expect(others.gone.looks).toBe(0);
    expect(changed.gone).toMatchObject({
      looks: 2,
      tally: {
        fingerprint: { wrong: 2, by: { wrong: { score: 1, followed_css: 1 } } },
        "css-selector": { wrong: 2 },
      },
    });
    expect(changed.misses).toMatchObject({
      fingerprint: { reported: 1, silent: 1, notMeasured: 0 },
      "css-selector": { reported: 0, silent: 2, notMeasured: 0 },
    });
    expect(anotherPage.caseTotal.changed).toEqual({ ...changed });
  });

  // Two case pages as the engine once read them. On header-twins, with the
  // search field removed, settings sits where the bell was, and the engine
  // took that place for the bell with no flag, as two selectors did, until
  // twins in no rows were told by their number (ODUX-134), and then by their
  // icons (ODUX-123), which outlived the number (ODUX-158). On iframe-widget,
  // with Expand removed, it follows the recorded selector to the close
  // button in Expand's slot, flagged. A wrong element with no flag is the
  // worst outcome there is, so each is counted by what decided it.
  it("splits the engine's wrong elements by what it went on", () => {
    const searchRemoved: Removal = {
      type: "removal",
      step: "search",
      slot: "taken",
      stableId: false,
    };
    const expandRemoved: Removal = {
      type: "removal",
      step: "expand",
      slot: "taken",
      stableId: false,
    };
    const tables = classTables(
      results(
        [
          look("remove", "notifications", "wrong", {
            fixture: "header-twins",
            change: searchRemoved,
            chosenBy: "position",
            baselines: { "css-selector": "wrong", "nth-child-path": "wrong" },
          }),
          look("remove", "expand", "wrong", {
            fixture: "iframe-widget",
            change: expandRemoved,
            onPage: false,
            followed: { selector: "css", failed: "ambiguous" },
            baselines: allWrong,
          }),
        ],
        ["header-twins", "iframe-widget"],
      ),
    );
    const { changed, others } = table(tables, "remove").caseTotal;
    expect(others.onPage.tally.fingerprint.by.wrong).toMatchObject({ place: 1, followed_css: 0 });
    expect(others.misses.fingerprint).toEqual({ reported: 0, silent: 1, notMeasured: 0 });
    expect(changed.gone.tally.fingerprint.by.wrong).toMatchObject({ place: 0, followed_css: 1 });
    expect(changed.misses.fingerprint).toEqual({ reported: 1, silent: 0, notMeasured: 0 });
  });

  // Three rewrites the engine shows nothing for. Sign in renamed Log in
  // and moved, so no recorded selector finds it: one candidate leads by the
  // margin and fails the name check, and it is the step's element, so the
  // authoring tool can put it to the author, who confirms with one click.
  // Where that candidate is Register instead, a click would put the step on
  // the wrong button. And where two candidates tie there is none to offer.
  it("counts the nothings that cost the author one click apart from the rest", () => {
    const candidate = (step: string | null, name: string): ClosestCandidate => ({
      ...element(step, name),
      total: 0.7,
      evidence: 8,
    });
    const tables = classTables(
      results([
        look("relabel", "sign-in", "nothing", {
          tier: "low",
          closest: [candidate("sign-in", "Log in")],
          baselines: { "css-selector": "nothing" },
        }),
        look("relabel", "sign-up", "nothing", {
          tier: "low",
          closest: [candidate(null, "Register")],
        }),
        look("relabel", "help", "nothing", {
          closest: [candidate("help", "Support"), candidate(null, "Docs")],
        }),
      ]),
    );
    const { onPage, misses } = table(tables, "relabel").total.changed;
    expect(onPage.tally.fingerprint).toMatchObject({ nothing: 3, oneClick: 1 });
    // Each is an abstain the product reports, one click or not.
    expect(misses.fingerprint).toEqual({ reported: 3, silent: 0, notMeasured: 0 });
    // The selector matched nothing. Whether a product built on it tells its
    // author isn't measured, so it is neither reported nor silent.
    expect(misses["css-selector"]).toEqual({ reported: 0, silent: 0, notMeasured: 1 });
  });

  // Mutations land one ticket at a time, as the wrappers (ODUX-51), the
  // language switch (ODUX-52) and Shadow DOM (ODUX-55) did. Each is read by
  // its name alone.
  it("gives a mutation added later its own table, with no change to the report", () => {
    const tables = classTables(
      results([
        look("identity", "save", "right"),
        look("shadow-dom", "save", "right", { baselines: { "nth-child-path": "nothing" } }),
      ]),
    );
    expect(tables.map(({ mutation }) => mutation)).toEqual(["identity", "shadow-dom"]);
    expect(table(tables, "shadow-dom").total.changed.onPage).toMatchObject({
      looks: 1,
      tally: { fingerprint: { right: 1 }, "nth-child-path": { nothing: 1 } },
    });
  });

  it("names the fixtures a mutation had nothing to change on, and a mutation that changed none", () => {
    const tables = classTables(
      results(
        [look("identity", "save", "right"), look("rehash-classes", "save", "right")],
        [],
        [
          { fixture: "django-admin-invoice", mutation: "rehash-classes" },
          { fixture: "invoices", mutation: "virtualize" },
        ],
      ),
    );
    expect(table(tables, "rehash-classes").notApplicable).toEqual(["django-admin-invoice"]);
    expect(table(tables, "virtualize")).toMatchObject({
      fixtures: [],
      cases: [],
      notApplicable: ["invoices"],
    });
  });

  // Whatever the mix of mutations, each table is its own. Nothing here adds
  // one class to another, and nothing is a share of anything.
  it("holds counts and no rate", () => {
    const tables = classTables(
      results([
        look("identity", "save", "right"),
        look("relabel", "save", "nothing"),
        look("relabel", "cancel", "wrong"),
      ]),
    );
    const numbers: number[] = [];
    JSON.stringify(tables, (_key, value: unknown) => {
      if (typeof value === "number") numbers.push(value);
      return value;
    });
    expect(numbers.length).toBeGreaterThan(0);
    expect(numbers.every((n) => Number.isInteger(n) && n >= 0)).toBe(true);
  });
});

describe("formatClassTables", () => {
  it("prints one line per fixture, the changed step apart, and the misses by whether anyone is told", () => {
    const saveRemoved: Removal = { type: "removal", step: "save", slot: "taken", stableId: false };
    const lines = formatClassTables(
      classTables(
        results(
          [
            look("identity", "save", "right"),
            look("identity", "bell", "right", { fixture: "icon-buttons" }),
            look("remove", "save", "wrong", {
              change: saveRemoved,
              onPage: false,
              followed: { selector: "css", failed: "too_weak" },
              baselines: allWrong,
            }),
            look("remove", "cancel", "right", {
              change: saveRemoved,
              baselines: { "nth-child-path": "nothing" },
            }),
          ],
          ["icon-buttons"],
          [{ fixture: "icon-buttons", mutation: "remove" }],
        ),
      ),
    );
    const squeezed = lines.slice(1).map((line) => line.trim().replace(/ {2,}/g, " | "));
    const line = (...cells: string[]) => cells.join(" | ");
    const header = line("on page", "gone", ...engines);
    // Every engine's cell where each finds the element, and where each
    // points at another once it is gone.
    const right = engines.map(() => "1 / 0 / 0 · 0 / 0");
    const wrong = engines.map(() => "0 / 0 / 0 · 1 / 0");
    // nth-child-path, the fourth column, finds nothing for Cancel.
    const cancelLost = right.with(3, "0 / 0 / 1 · 0 / 0");
    const misses = (fingerprint: string, each: (baseline: string) => string) =>
      [`fingerprint ${fingerprint}`, ...baselineNames.map((name) => `${name} ${each(name)}`)].join(
        ", ",
      );
    expect(squeezed).toEqual([
      "identity:",
      header,
      line("invoices", "1", "0", ...right),
      line("Total", "1", "0", ...right),
      line("icon-buttons", "1", "0", ...right),
      line("Case pages, not in the total", "1", "0", ...right),
      "remove:",
      header,
      line("invoices, changed step", "0", "1", ...wrong),
      line("invoices, other steps", "1", "0", ...cancelLost),
      line("Total, changed step", "0", "1", ...wrong),
      line("Total, other steps", "1", "0", ...cancelLost),
      `Misses on the fixtures, changed step: ${misses(
        "1 reported and 0 silent",
        () => "1 silent and 0 not measured",
      )}`,
      `Misses on the fixtures, other steps: ${misses("0 reported and 0 silent", (name) =>
        name === "nth-child-path" ? "0 silent and 1 not measured" : "0 silent and 0 not measured",
      )}`,
      "Nothing to change, so not run: icon-buttons",
    ]);
  });
});
