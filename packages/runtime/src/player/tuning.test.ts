import type { Flow } from "@odux/flow-schema";
import { describe, expect, it } from "vitest";
import { drawn, flowOf, openApp, playOn, tooltipOn } from "../../test/guide.ts";
import type { Page } from "../../test/page.ts";
import { reported } from "../../test/step.ts";

// The engine's weights and thresholds, delivered with a flow. Each test
// plays a flow on a page nobody changed, where the engine finds the step's
// element as captured by the values it was built with, and reads what it
// says by the values the flow delivers.

/** What the engine said of each step, by flow: found as captured, or how else. */
function hearing() {
  const said: string[] = [];
  return {
    said,
    onOutcome: (
      at: { flow: string },
      outcome: { status: string; tier: string; followed?: unknown },
    ) => {
      said.push(`${at.flow}: ${outcome.followed ? `${outcome.tier}, flagged` : outcome.tier}`);
    },
  };
}

/** A tour of one step on the app's Export button, with whatever its flow delivers for the engine. */
const tour = (page: Page, id: string, engine?: unknown): Flow =>
  // What a flow delivers is read as it comes, whatever it is.
  ({
    ...flowOf(id, [tooltipOn(page, "export")]),
    ...(engine === undefined ? {} : { engine }),
  }) as Flow;

/** More evidence than any element has: by this floor no match is trusted on its score. */
const outOfReach = { thresholds: { minimumEvidence: 100 } };

describe("a flow that delivers the engine's weights and thresholds", () => {
  it("has its steps found by the engine's own values where it delivers none, as every flow before", async () => {
    const page = await openApp();
    const heard = hearing();
    const { root } = playOn(page, [tour(page, "tour")], heard);
    await reported(page);

    expect(heard.said).toEqual(["tour: exact"]);
    expect(drawn(root)).toEqual(["tooltip"]);
  });

  it("has its steps found by a threshold it delivers: a floor of evidence out of reach leaves the score undecided, and the step flagged", async () => {
    const page = await openApp();
    const heard = hearing();
    const { root } = playOn(page, [tour(page, "tour", outOfReach)], heard);
    await reported(page);

    // The score no longer decides, so the engine goes by the selector capture
    // recorded, and flags the step for its author though nothing of it changed.
    expect(heard.said).toEqual(["tour: exact, flagged"]);
    expect(drawn(root)).toEqual(["tooltip"]);
  });

  it("has its steps found by what it delivers for a user the app has named, too", async () => {
    const page = await openApp();
    const heard = hearing();
    // The engine is also told the viewer's name, beside what the flow delivers.
    playOn(page, [tour(page, "tour", outOfReach)], { ...heard, user: { name: "Dana Whitfield" } });
    await reported(page);

    expect(heard.said).toEqual(["tour: exact, flagged"]);
  });

  it("has its steps found by a weight it delivers: with no weight for anything, nothing is evidence", async () => {
    const page = await openApp();
    const heard = hearing();
    const none = { weights: { highest: 0, high: 0, medium: 0, low: 0 } };
    playOn(page, [tour(page, "tour", none)], heard);
    await reported(page);

    expect(heard.said).toEqual(["tour: exact, flagged"]);
  });

  it("finds its steps as the engine was built to where it delivers the engine's own values", async () => {
    const page = await openApp();
    const heard = hearing();
    const defaults = {
      weights: { highest: 8, high: 4, medium: 2, low: 1 },
      thresholds: { margin: 0.25, minimumEvidence: 6, minimumNameSimilarity: 0.5 },
    };
    playOn(page, [tour(page, "tour", defaults)], heard);
    await reported(page);

    expect(heard.said).toEqual(["tour: exact"]);
  });

  it.each([
    { case: "a threshold as text", engine: { thresholds: { minimumEvidence: "100" } } },
    { case: "a threshold below zero", engine: { thresholds: { minimumEvidence: -100 } } },
    { case: "a threshold it has never heard of", engine: { thresholds: { minimumLead: 100 } } },
    { case: "its thresholds as a list", engine: { thresholds: [100] } },
    { case: "text in their place", engine: "strict" },
  ])("is played, by the engine's own values, where it delivers $case", async ({ engine }) => {
    const page = await openApp();
    const heard = hearing();
    const { root } = playOn(page, [tour(page, "tour", engine)], heard);
    await reported(page);

    expect(heard.said).toEqual(["tour: exact"]);
    expect(drawn(root)).toEqual(["tooltip"]);
  });

  it("keeps what it delivers to its own steps: a flow beside it is found by the engine's own", async () => {
    const page = await openApp();
    const heard = hearing();
    const beside: Flow = {
      ...flowOf("hotspot", [{ ...tooltipOn(page, "invite"), type: "beacon" }]),
      schemaVersion: 3,
      plays: "alongside",
    };
    playOn(page, [tour(page, "tour", outOfReach), beside], heard);
    await reported(page);

    expect(heard.said.sort()).toEqual(["hotspot: exact", "tour: exact, flagged"]);
  });
});

describe("the values whoever calls the player gave it", () => {
  it("are what a flow that delivers none is found by", async () => {
    const page = await openApp();
    const heard = hearing();
    playOn(page, [tour(page, "tour")], { ...heard, ...outOfReach });
    await reported(page);

    expect(heard.said).toEqual(["tour: exact, flagged"]);
  });

  it("give way to the ones a flow delivers, value by value: a tuning replaces what a snippet was set up with", async () => {
    const page = await openApp();
    const heard = hearing();
    const delivered = { thresholds: { minimumEvidence: 6 } };
    playOn(page, [tour(page, "tour", delivered)], { ...heard, ...outOfReach });
    await reported(page);

    expect(heard.said).toEqual(["tour: exact"]);
  });

  it("stand for a value the flow doesn't deliver, beside one it does", async () => {
    const page = await openApp();
    const heard = hearing();
    // The flow says nothing of the floor of evidence, so the caller's stands.
    const delivered = { thresholds: { minimumNameSimilarity: 0.4 } };
    playOn(page, [tour(page, "tour", delivered)], { ...heard, ...outOfReach });
    await reported(page);

    expect(heard.said).toEqual(["tour: exact, flagged"]);
  });
});
