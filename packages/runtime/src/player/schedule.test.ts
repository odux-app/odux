import type { BannerStep, Flow, TargetingRule } from "@odux/flow-schema";
import { describe, expect, it, vi } from "vitest";
import {
  appHome,
  button,
  drawn,
  flowOf,
  memory,
  nothing,
  openAppAt,
  playOn,
  routeTo,
  running,
  welcome,
} from "../../test/guide.ts";
import { reported } from "../../test/step.ts";

// A flow with a start and a stop date, on a page: the player holds its
// schedule against the time its caller gives, and holds it again when a date
// comes while the page is open. The rule on its own, and what it makes of
// each way a moment can be written, is in targeting.test.ts. Whose clock
// the time is read from is in start.test.ts and flows.test.ts.

/** Nine in the morning in London on 1 March 2027, when the sale's guide goes live. */
const opens = Date.parse("2027-03-01T09:00:00Z");
const hour = 3_600_000;
const day = 24 * hour;

/** A moment as a flow has one written. */
const written = (moment: number): string => new Date(moment).toISOString();

const between = (from: number | undefined, until: number | undefined): TargetingRule => ({
  type: "schedule",
  ...(from === undefined ? {} : { from: written(from) }),
  ...(until === undefined ? {} : { until: written(until) }),
});

/** The sale's fortnight. */
const sale = between(opens, opens + 14 * day);

/** A flow of one step that points at nothing, so it shows wherever it starts. */
const hello = (id: string, targeting: readonly TargetingRule[] = []) =>
  flowOf(id, [{ ...welcome, id: `${id}-welcome` }], targeting);

const banner: BannerStep = { type: "banner", id: "news", body: "Two months free." };

/** A banner that plays alongside the others. */
const news = (targeting: readonly TargetingRule[]): Flow => ({
  ...flowOf("news", [banner], targeting),
  schemaVersion: 3,
  plays: "alongside",
});

/** The words of each banner on screen. */
const banners = (root: ShadowRoot): (string | null)[] =>
  Array.from(root.querySelectorAll(".banner .body"), (body) => body.textContent);

/** A clock that stands still at one moment. */
const at = (moment: number) => ({ now: () => moment });

/** A clock that reads this moment now and runs on from it, as a real one does. */
function from(moment: number) {
  const began = performance.now();
  return { now: () => moment + (performance.now() - began) };
}

/**
 * A clock that stands at one moment until the test moves it. A test that
 * needs something done before a date, or looks at the page between two
 * dates, moves the clock itself: on a busy machine a real one runs past the
 * date while the test is still waiting for a page to open.
 */
function moved(moment: number) {
  let now = moment;
  return {
    now: () => now,
    to(next: number) {
      now = next;
    },
  };
}

/**
 * A clock that reads half a millisecond before this moment, and a
 * millisecond later each time it is read after: the moment comes between its
 * first two readings, as a date does when a timer runs a moment early and
 * the page takes a while to draw.
 */
function passing(moment: number) {
  let now = moment - 1.5;
  return { now: () => (now += 1) };
}

/**
 * How long a test waits for a date to come. One 150 ms off comes at once on
 * a quiet machine, and a wait ends as soon as it has. On a busy one it can be
 * seconds: in CI, a timer set 150 ms ahead once hadn't run two seconds later.
 */
const soon = { timeout: 10_000 };

/** Long enough for a timer that was due to have run. */
const aWhile = () => new Promise((resolve) => setTimeout(resolve, 400));

describe("a flow with a start and a stop date", () => {
  it("doesn't start before its start date, and says the date is still to come", async () => {
    const { root, player } = playOn(await openAppAt("/"), [hello("sale", [sale])], at(opens - 1));

    expect(drawn(root)).toEqual([]);
    expect(player.at).toBeUndefined();
    expect(player.heldBack).toEqual([{ flow: "sale", index: 0, rule: sale, when: "before" }]);
  });

  it.each([
    { case: "at the moment it starts", moment: opens },
    { case: "a week in", moment: opens + 7 * day },
    { case: "a millisecond before it stops", moment: opens + 14 * day - 1 },
  ])("starts between its dates: $case", async ({ moment }) => {
    const { root, player } = playOn(await openAppAt("/"), [hello("sale", [sale])], at(moment));

    expect(drawn(root)).toEqual(["modal"]);
    expect(player.at).toEqual({ flow: "sale", step: "sale-welcome" });
    expect(player.heldBack).toEqual([]);
  });

  it.each([
    { case: "at the moment it stops", moment: opens + 14 * day },
    { case: "a year later", moment: opens + 365 * day },
  ])("doesn't start after its stop date, and says it has passed: $case", async ({ moment }) => {
    const { root, player } = playOn(await openAppAt("/"), [hello("sale", [sale])], at(moment));

    expect(drawn(root)).toEqual([]);
    expect(player.heldBack).toEqual([{ flow: "sale", index: 0, rule: sale, when: "after" }]);
  });

  it("with a start date alone starts from then on, however long after", async () => {
    const launch = between(opens, undefined);

    const early = playOn(await openAppAt("/"), [hello("launch", [launch])], at(opens - day));
    expect(drawn(early.root)).toEqual([]);
    expect(early.player.heldBack).toMatchObject([{ flow: "launch", when: "before" }]);

    const late = playOn(await openAppAt("/"), [hello("launch", [launch])], at(opens + 3650 * day));
    expect(drawn(late.root)).toEqual(["modal"]);
  });

  it("with a stop date alone starts until then, from however long before", async () => {
    const untilTheMove = between(undefined, opens);

    const early = playOn(await openAppAt("/"), [hello("move", [untilTheMove])], at(0));
    expect(drawn(early.root)).toEqual(["modal"]);

    const late = playOn(await openAppAt("/"), [hello("move", [untilTheMove])], at(opens));
    expect(drawn(late.root)).toEqual([]);
    expect(late.player.heldBack).toMatchObject([{ flow: "move", when: "after" }]);
  });

  it("is held to the device's own clock where the caller gives no other", async () => {
    const page = await openAppAt("/");
    const started = between(Date.now() - hour, Date.now() + hour);
    const toCome = between(Date.now() + hour, undefined);

    const { root, player } = playOn(page, [hello("later", [toCome]), hello("now", [started])]);

    expect(player.at).toEqual({ flow: "now", step: "now-welcome" });
    expect(drawn(root)).toEqual(["modal"]);
    expect(player.heldBack).toMatchObject([{ flow: "later", when: "before" }]);
  });

  it("holds nothing back while it waits for its date: the next flow whose rules hold plays", async () => {
    const flows = [hello("sale", [sale]), hello("tour")];

    const { player } = playOn(await openAppAt("/"), flows, at(opens - day));

    expect(player.at).toEqual({ flow: "tour", step: "tour-welcome" });
    expect(player.heldBack).toMatchObject([{ flow: "sale", when: "before" }]);
  });

  it("shows with its other rules only where each of them holds too", async () => {
    const onInvoices: TargetingRule = { type: "route", pattern: `${appHome}/invoices` };
    const page = await openAppAt("/customers");
    const { root, player } = playOn(page, [hello("sale", [sale, onInvoices])], at(opens + day));
    expect(drawn(root)).toEqual([]);
    expect(player.heldBack).toEqual([{ flow: "sale", index: 1, rule: onInvoices }]);

    routeTo(page, "/invoices");

    await expect.poll(() => drawn(root)).toEqual(["modal"]);
  });
});

describe("a date that comes while the page is open", () => {
  it("starts a guide on the page its user has had open since before it, with no page load", async () => {
    const page = await openAppAt("/");
    const launch = between(opens, undefined);
    const { root, player, seen } = playOn(page, [hello("launch", [launch])], from(opens - 150));
    expect(drawn(root)).toEqual([]);
    expect(player.heldBack).toMatchObject([{ flow: "launch", when: "before" }]);

    await expect.poll(() => drawn(root), soon).toEqual(["modal"]);

    expect(player.at).toEqual({ flow: "launch", step: "launch-welcome" });
    expect(player.heldBack).toEqual([]);
    expect(seen).toEqual(["launch-welcome"]);
  });

  it("puts up a banner at its start date, and takes it down at its stop date", async () => {
    const page = await openAppAt("/");
    const clock = moved(opens - 150);
    const { root, player } = playOn(page, [news([between(opens, opens + 300)])], clock);
    expect(banners(root)).toEqual([]);

    clock.to(opens);
    await expect.poll(() => banners(root), soon).toEqual(["Two months free."]);
    expect(player.beside).toEqual([{ flow: "news", step: "news" }]);

    clock.to(opens + 300);
    await expect.poll(() => banners(root), soon).toEqual([]);
    expect(player.beside).toEqual([]);
    expect(player.heldBack).toMatchObject([{ flow: "news", when: "after" }]);
  });

  it("leaves a guide that is on screen at its stop date to play to its end", async () => {
    const page = await openAppAt("/");
    const tour = flowOf(
      "sale",
      [welcome, { ...welcome, id: "terms" }],
      [between(undefined, opens)],
    );
    const { root, player, seen } = playOn(page, [tour], from(opens - 150));
    expect(drawn(root)).toEqual(["modal"]);

    await aWhile();

    expect(drawn(root)).toEqual(["modal"]);
    expect(player.at).toEqual({ flow: "sale", step: "welcome" });
    // A guide that plays is held back by nothing.
    expect(player.heldBack).toEqual([]);
    button(root, "next").click();
    expect(player.at).toEqual({ flow: "sale", step: "terms" });
    button(root, "next").click();
    expect(seen).toEqual(["welcome", "terms", undefined]);
  });

  it("never starts a guide that was still waiting for its page when its stop date passed", async () => {
    const onInvoices: TargetingRule = { type: "route", pattern: `${appHome}/invoices` };
    const page = await openAppAt("/customers");
    const flows = [hello("sale", [onInvoices, between(undefined, opens)])];
    const { root, player } = playOn(page, flows, from(opens - 150));
    expect(player.heldBack).toEqual([{ flow: "sale", index: 0, rule: onInvoices }]);

    await aWhile();
    routeTo(page, "/invoices");
    await reported(page);

    expect(drawn(root)).toEqual([]);
    expect(player.heldBack).toMatchObject([{ flow: "sale", index: 1, when: "after" }]);
  });

  it("starts the first of two flows whose dates come, and the second on the page after", async () => {
    const page = await openAppAt("/");
    const flows = [
      hello("second", [between(opens + 100, undefined)]),
      hello("first", [between(opens, undefined)]),
    ];
    const clock = moved(opens - 150);
    const { root, player } = playOn(page, flows, clock);

    clock.to(opens);
    await expect
      .poll(() => player.at, soon)
      .toEqual({
        flow: "first",
        step: "first-welcome",
      });
    // The second's date comes while the first plays, and one guide plays at a time.
    clock.to(opens + 100);
    await aWhile();
    expect(player.at).toEqual({ flow: "first", step: "first-welcome" });
    expect(player.heldBack).toEqual([]);

    button(root, "next").click();
    routeTo(page, "/invoices");

    await expect.poll(() => player.at).toEqual({ flow: "second", step: "second-welcome" });
  });

  it("starts a guide whose start date comes while its rules are being held", async () => {
    // Held at one reading of the clock, the rule says the date is still to
    // come. A timer set from a later reading, past the date, would find no
    // date ahead, and the guide would wait for the next page load.
    const page = await openAppAt("/");
    const flows = [hello("launch", [between(opens, undefined)])];
    const { root } = playOn(page, flows, passing(opens));

    await expect.poll(() => drawn(root), soon).toEqual(["modal"]);
  });

  it("takes down a banner whose stop date comes while its rules are being held", async () => {
    const page = await openAppAt("/");
    const { root } = playOn(page, [news([between(undefined, opens)])], passing(opens));
    expect(banners(root)).toEqual(["Two months free."]);

    await expect.poll(() => banners(root), soon).toEqual([]);
  });

  it("doesn't start a guide whose date comes after the player was stopped", async () => {
    const page = await openAppAt("/");
    const { root, player } = playOn(
      page,
      [hello("launch", [between(opens, undefined)])],
      from(opens - 150),
    );

    player.stop();
    await aWhile();

    expect(drawn(root)).toEqual([]);
  });

  it("doesn't start a guide its user has ended in another tab by the time its date comes here", async () => {
    // The other tab's clock is a moment ahead: the guide starts there first,
    // and its user ends it before the date comes in this tab.
    const ended = memory();
    const page = await openAppAt("/");
    const flows = [hello("launch", [between(opens, undefined)])];
    const clock = moved(opens - 150);
    const { root } = playOn(page, flows, { now: clock.now, ended });
    const other = playOn(await openAppAt("/"), flows, { ...at(opens), ended });
    button(other.root, "next").click();

    clock.to(opens);
    await aWhile();

    expect(drawn(root)).toEqual([]);
  });
});

describe("what a flow that waits for a date leaves running", () => {
  it("one timer, set for its start date, and then for its stop date while it could still start", async () => {
    const page = await openAppAt("/customers");
    const left = running(page);
    const set = vi.mocked(setTimeout);
    const onInvoices: TargetingRule = { type: "route", pattern: `${appHome}/invoices` };

    // The page's address is watched for a flow in turn that hasn't started.
    playOn(page, [hello("sale", [sale])], at(opens - hour));
    expect(left()).toEqual({ observers: 1, timers: 1, frames: 0 });
    expect(set.mock.lastCall?.[1]).toBe(hour);

    const waiting = playOn(page, [hello("sale", [sale, onInvoices])], at(opens + day));
    expect(waiting.player.heldBack).toMatchObject([{ index: 1 }]);
    expect(set.mock.lastCall?.[1]).toBe(13 * day);
  });

  it("nothing for a flow whose dates have both passed, and nothing for one with no schedule", async () => {
    const page = await openAppAt("/");
    const left = running(page);

    const over = playOn(page, [news([sale])], at(opens + 15 * day));
    expect(over.player.heldBack).toMatchObject([{ when: "after" }]);
    expect(left()).toEqual(nothing);

    playOn(page, [news([])], at(opens));
    expect(left()).toEqual(nothing);
  });

  it("nothing once its user has ended it, though its stop date is still to come", async () => {
    const page = await openAppAt("/");
    const left = running(page);
    const { root } = playOn(page, [hello("sale", [sale])], at(opens + day));
    expect(left()).toEqual({ observers: 0, timers: 1, frames: 0 });

    button(root, "next").click();

    expect(left()).toEqual(nothing);
  });

  it("nothing once the player is stopped", async () => {
    const page = await openAppAt("/");
    const left = running(page);
    const { player } = playOn(page, [hello("sale", [sale])], at(opens - hour));

    player.stop();

    expect(left()).toEqual(nothing);
  });

  it("one timer for the nearest date of every flow that could still start", async () => {
    const page = await openAppAt("/");
    const left = running(page);
    const set = vi.mocked(setTimeout);
    const flows = [
      hello("spring", [between(opens + 5 * hour, undefined)]),
      news([between(opens + 2 * hour, opens + 3 * hour)]),
      hello("summer", [between(opens + 90 * day, undefined)]),
    ];

    playOn(page, flows, at(opens));

    expect(left()).toEqual({ observers: 1, timers: 1, frames: 0 });
    expect(set.mock.lastCall?.[1]).toBe(2 * hour);
  });

  // A browser's timer holds a wait of up to 2^31 - 1 ms, under 25 days, and
  // runs one asked for longer at once: the player would then hold the rules
  // again and again without a pause, on a page left open.
  it("a timer the browser can hold, for a date further off than a browser's timer reaches", async () => {
    const page = await openAppAt("/");
    const left = running(page);
    const set = vi.mocked(setTimeout);
    const { root } = playOn(page, [hello("summer", [between(opens + 90 * day, undefined)])], {
      ...at(opens),
    });
    const calls = set.mock.calls.length;

    expect(set.mock.lastCall?.[1]).toBe(2 ** 31 - 1);
    await aWhile();

    expect(drawn(root)).toEqual([]);
    expect(left()).toEqual({ observers: 1, timers: 1, frames: 0 });
    // Only this test's own wait has set a timer since.
    expect(set.mock.calls.length).toBe(calls + 1);
  });

  it("a timer set again where it ran before the date, by a clock that stands still", async () => {
    // The date is 150 ms away by the caller's clock, which then stands still:
    // the timer runs and finds the date still to come. The test moves the
    // clock itself, so a wait that overruns on a busy machine changes nothing.
    const page = await openAppAt("/");
    const clock = moved(opens - 150);
    const { root, player } = playOn(page, [hello("launch", [between(opens, undefined)])], clock);

    await aWhile();
    expect(drawn(root)).toEqual([]);
    expect(player.heldBack).toMatchObject([{ when: "before" }]);

    clock.to(opens);
    await expect.poll(() => drawn(root), soon).toEqual(["modal"]);
  });
});
