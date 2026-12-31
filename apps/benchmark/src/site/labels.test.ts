import { describe, expect, it } from "vitest";
import { mutations } from "../mutations/index.ts";
import { baselineNames, productNames } from "../tables/tally.ts";
import { engineLabels, mutationLabels } from "./labels.ts";

describe("the page's labels", () => {
  it("names every mutation `pnpm bench` runs, so none reaches the page by its code name", () => {
    expect(Object.keys(mutationLabels).sort()).toEqual(mutations.map(({ name }) => name).sort());
  });

  it("names every engine", () => {
    expect(Object.keys(engineLabels).sort()).toEqual(
      ["fingerprint", ...baselineNames, ...productNames].sort(),
    );
  });
});
