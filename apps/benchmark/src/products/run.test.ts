import { beforeAll, describe, expect, it } from "vitest";
import { listFixtures } from "../fixtures.ts";
import { anotherPage } from "../mutations/another-page.ts";
import { identity } from "../mutations/identity.ts";
import type { ProductResult, ResultRow } from "../results.ts";
import { madeUp } from "./made-up.ts";
import type { Guides } from "./product.ts";
import { runWith, type ProductRun } from "./run.ts";

// A run on the hash-route case page, an app whose General settings, Billing
// and Projects pages share one path and differ in the fragment. Both steps
// are on General. Billing has buttons of its own with the same classes,
// and Projects has none.

const general = "#/settings/general";
const guides: Guides = {
  "hash-route": {
    "save-changes": {
      selector: ".btn-primary",
      started: ".btn-primary",
      onItsPage: `${general}|.btn-primary`,
    },
    "delete-project": {
      selector: ".btn-danger",
      started: ".btn-danger",
      onItsPage: `${general}|.btn-danger`,
    },
  },
};

type ProductRow = ResultRow & ProductResult;

describe("runWith", () => {
  let run: ProductRun;
  const on = (page: string) => (rows: readonly ResultRow[], step: string) =>
    rows.find(
      (row): row is ProductRow =>
        row.step === step && row.change?.type === "page" && row.change.page === page,
    );
  const onBilling = on("#/settings/billing");
  const onProjects = on("#/projects");

  beforeAll(async () => {
    const fixtures = (await listFixtures()).filter(({ name }) => name === "hash-route");
    run = await runWith(madeUp(guides), {
      fixtures,
      mutations: [identity, anotherPage],
      seed: 1,
      jobs: 8,
    });
  }, 120_000);

  it("shows both steps on their own page, each by its own guide though both rules match the page", () => {
    const unchanged = run.rows.filter(({ mutation }) => mutation === "identity");
    expect(unchanged.map(({ step, verdict }) => [step, verdict])).toEqual([
      ["save-changes", "right"],
      ["delete-project", "right"],
    ]);
  });

  // With the rule, the guide stays on General: nothing on Billing, which is
  // the right answer there, and nothing for the product to report.
  it("gives the looks on another page by the guide with its URL rule", () => {
    expect(onBilling(run.rows, "save-changes")).toMatchObject({
      expected: null,
      verdict: "nothing",
      reported: false,
    });
  });

  // With no rule the guide starts on Billing too, and its selector finds
  // Billing's own Save changes. On Projects, which has no such button, it
  // finds nothing, and the product reports that though nothing is right there.
  it("keeps the same looks by the guide with no rule beside them", () => {
    expect(onBilling(run.withoutUrlRule, "save-changes")).toMatchObject({
      expected: null,
      verdict: "wrong",
    });
    expect(onProjects(run.withoutUrlRule, "delete-project")).toMatchObject({
      verdict: "nothing",
      reported: true,
    });
    expect(run.withoutUrlRule.every(({ mutation }) => mutation === "another-page")).toBe(true);
    expect(run.withoutUrlRule).toHaveLength(4);
  });
});
