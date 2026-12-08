import { beforeAll, describe, expect, it } from "vitest";
import { explain, ExplainError, formatExplanation, type Explanation } from "./explain.ts";
import { listFixtures, type Fixture } from "./fixtures.ts";
import { runBenchmark, type StepMutation } from "./harness.ts";
import { identity } from "./mutations/identity.ts";
import { relabel } from "./mutations/relabel.ts";
import { remove } from "./mutations/remove.ts";
import { renumberIds } from "./mutations/renumber-ids.ts";
import type { ResultRow } from "./results.ts";

// `pnpm bench:explain` against `pnpm bench`, on the invoices fixture and on
// mui-dashboard's next-page, the example its ticket gives (ODUX-101).

async function fixtureNamed(name: string): Promise<Fixture> {
  const fixture = (await listFixtures()).find((f) => f.name === name);
  if (!fixture) throw new Error(`No ${name} fixture`);
  return fixture;
}

// Removes Export alone, so the run makes one change where remove makes one
// for each step. Remove Export and Import slides into its slot: the engine
// remembered Import beside it, so it abstains as too weak, and reports the
// best candidate and a rival it doesn't lead.
const exportRemoved: StepMutation = {
  name: remove.name,
  changes: (fixture, steps) => remove.changes(fixture, steps).filter((c) => c.step === "export"),
};

describe("on the invoices fixture", () => {
  let rows: readonly ResultRow[];
  let unchanged: Explanation;
  let removed: Explanation;

  beforeAll(async () => {
    const fixture = await fixtureNamed("invoices");
    const mutations = [identity, exportRemoved];
    const options = { fixture, steps: [], seed: 1, listed: 3, mutations };
    [{ rows }, unchanged, removed] = await Promise.all([
      runBenchmark({ fixtures: [fixture], mutations, seed: 1 }),
      explain(options),
      explain({ ...options, mutation: "remove (export)" }),
    ]);
  }, 60_000);

  const benchRows = (mutation: string) =>
    rows.filter(
      (r): r is Extract<ResultRow, { engine: "fingerprint" }> =>
        r.engine === "fingerprint" && r.mutation === mutation,
    );

  it("reports, for every step, the outcome pnpm bench records", () => {
    for (const [explanation, mutation] of [
      [unchanged, "identity"],
      [removed, "remove"],
    ] as const) {
      // A bench row is the result with the fixture, mutation and change.
      const recorded = benchRows(mutation);
      expect(recorded.length).toBe(7);
      const { fixture, change } = explanation;
      expect(
        explanation.steps.map(({ result }) => ({ fixture, mutation, change, ...result })),
      ).toEqual(recorded);
    }
    expect(removed.change).toMatchObject({ type: "removal", step: "export" });
  });

  it("names as best and runner-up the two candidates resolve reads the margin on", () => {
    // Where resolve abstains with a rival the best doesn't lead, it reports
    // both, at the real margin. Explain finds them with a margin no lead
    // reaches, so this checks that the two agree.
    const abstained = removed.steps.filter(({ result }) => result.closest.length > 1);
    expect(abstained.map(({ step }) => step)).toContain("export");
    for (const { result, candidates } of abstained) {
      const best = candidates.find(({ counted }) => counted === "best");
      const runnerUp = candidates.find(({ counted }) => counted === "runner_up");
      for (const [explained, reported] of [
        [best, result.closest[0]],
        [runnerUp, result.closest[1]],
      ] as const) {
        expect(explained?.element).toEqual({
          step: reported?.step,
          tag: reported?.tag,
          role: reported?.role,
          name: reported?.name,
        });
        expect(explained?.evidence).toBe(reported?.evidence);
      }
    }
  });

  it("marks Import, remembered beside Export, as a lookalike", () => {
    const exported = removed.steps.find(({ step }) => step === "export");
    const imported = exported?.candidates.find(({ element }) => element.step === "import");
    expect(imported?.lookalike).toBe(true);
    expect(exported?.result).toMatchObject({ reason: "too_weak", verdict: "nothing" });
  });

  it("gives the points per signal from the engine's own scoring", () => {
    for (const { candidates, compared, possible } of unchanged.steps) {
      expect(possible).toBe(compared.reduce((sum, { weight }) => sum + weight, 0));
      for (const { breakdown, evidence } of candidates) {
        const sum = Object.values(breakdown).reduce((s, b) => s + b.weight * b.similarity, 0);
        expect(sum).toBeCloseTo(evidence, 9);
      }
    }
  });
});

describe("mui-dashboard's next-page", () => {
  // Go to previous page matches every signal of Go to next page but the
  // name, so it comes within the margin. It was remembered as a lookalike at
  // capture (ODUX-103), so against the exact match it isn't counted, and the
  // step resolves. Reworded Go to the next page, the button is no longer an
  // exact match, and a remembered lookalike counts again. Go to previous
  // page still doesn't: it holds another icon than the one beside the
  // step's label (ODUX-123), so the step resolves healed, with no flag. That
  // was ODUX-99's case, which the icon settled first.
  let lines: string[];
  let reworded: Explanation;

  beforeAll(async () => {
    const options = {
      fixture: await fixtureNamed("mui-dashboard"),
      steps: ["next-page"],
      seed: 1,
      listed: 3,
      mutations: [identity, relabel],
    };
    let unchanged: Explanation;
    [unchanged, reworded] = await Promise.all([
      explain(options),
      explain({
        ...options,
        mutation: "relabel (next-page: Go to next page → Go to the next page)",
      }),
    ]);
    lines = formatExplanation(unchanged);
  }, 60_000);

  it("prints the evidence against the floor, and both leads against the margin", () => {
    expect(lines[0]).toBe(
      "mui-dashboard · identity · next-page: resolved, exact · the right element",
    );
    expect(lines[1]).toBe(
      '  fingerprint: role button (4) · name "Go to next page" (4) · containers main (2) · ' +
        "classes MuiButtonBase-root MuiIconButton-root MuiIconButton-colorInherit … (1), 11 possible",
    );
    expect(lines[2]).toMatch(
      /^ {2}best 1\.: evidence 11 of 11, floor 6 · lead [\d.]+ over \d+\., the runner-up \(2\.29 over 2\., which isn't counted\), margin needs 2\.75$/,
    );
  });

  it("lists the lookalike with each signal's points and its name's similarity", () => {
    const previous = lines.find((line) => line.includes('"Go to previous page"'));
    expect(previous).toMatch(
      /^ {5}2\. button "Go to previous page" .* 8\.71 {2}role 4 · name 1\.71 \(0\.43\) · containers 2 · classes 1 {2}← remembered lookalike, not counted against an exact match$/,
    );
  });

  it("doesn't count Go to previous page against the reworded button, for its other icon", () => {
    const [step] = reworded.steps;
    expect(step?.result).toMatchObject({ verdict: "right", tier: "healed", followed: null });
    const previous = step?.candidates.find(({ element }) => element.name === "Go to previous page");
    expect(previous).toMatchObject({ lookalike: true, counted: "not_counted" });
    expect(previous?.icon).not.toBe(step?.fingerprint.labelledIcon);
    expect(formatExplanation(reworded).join("\n")).toMatch(
      /"Go to previous page" .* 8\.71 .*← remembered lookalike, not counted: holds another icon, [0-9a-f]{8}$/m,
    );
  });
});

describe("under a mutation of the whole page that records what it changed", () => {
  const options = async (mutation: string) => ({
    fixture: await fixtureNamed("shadcn-tasks"),
    steps: ["user-menu"],
    seed: 1,
    listed: 3,
    mutations: [identity, renumberIds],
    mutation,
  });

  it("takes the change in brackets, as a look's key names it", async () => {
    const explanation = await explain(await options("renumber-ids (33 ids, each 4 on)"));
    expect(explanation.change).toEqual({ type: "renumber", step: null, by: 4, ids: 33 });
    expect(formatExplanation(explanation)[0]).toBe(
      "shadcn-tasks · renumber-ids (33 ids, each 4 on) · user-menu: resolved, exact · the right element",
    );
  });

  it("takes the mutation's name alone too", async () => {
    expect((await explain(await options("renumber-ids"))).change).toMatchObject({ by: 4 });
  });

  it("names the change it makes when it is given another", async () => {
    await expect(explain(await options("renumber-ids (33 ids, each 3 on)"))).rejects.toThrow(
      'renumber-ids makes no change named "33 ids, each 3 on" on shadcn-tasks. ' +
        "With seed 1 it makes renumber-ids (33 ids, each 4 on).",
    );
  });
});

describe("what it's asked", () => {
  const options = async () => ({
    fixture: await fixtureNamed("invoices"),
    steps: [],
    seed: 1,
    listed: 3,
    mutations: [identity, remove],
  });

  it("names the mutations when it is given another", async () => {
    await expect(explain({ ...(await options()), mutation: "rename" })).rejects.toThrow(
      new ExplainError('No mutation is named "rename". The mutations: identity, remove.'),
    );
  });

  it("takes no change for a mutation of the whole page", async () => {
    await expect(explain({ ...(await options()), mutation: "identity (export)" })).rejects.toThrow(
      "identity changes the page as a whole, so it takes no change in brackets.",
    );
  });

  it("names the fixture's steps when it is given another", async () => {
    await expect(explain({ ...(await options()), steps: ["save"] })).rejects.toThrow(
      "invoices has no step named save. Its steps: customers, help, export, import, new-invoice, search, status.",
    );
  });
});
