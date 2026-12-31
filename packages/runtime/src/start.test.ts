import { describe, expect, it, onTestFinished } from "vitest";
import { drawn, flowOf, memory, openApp, welcome } from "../test/guide.ts";
import type { Page } from "../test/page.ts";
import type { Answer } from "./flows/answer.ts";
import { handoffOn, leaveHandoff } from "./loader/handoff.ts";
import { hostTag } from "./ui/host.ts";
import { start, type Started } from "./start.ts";

// What the runtime does with what the loader left it, by itself: the two
// together, as files on a page, are the loader's tests (loader.test.ts).

const invoice = flowOf("first-invoice", [welcome]);
const pro = flowOf(
  "pro-tour",
  [welcome],
  [{ type: "user_attribute", attribute: "plan", operator: "equals", value: "pro" }],
);

/** A page a loader has run on, and was given this answer. */
async function loaded(answer: Answer): Promise<Page> {
  const page = await openApp();
  leaveHandoff(page.window, {
    key: "pk_live_4f2a",
    api: "https://flows.example",
    flows: Promise.resolve(answer),
  });
  return page;
}

/** Starts the runtime on the page, with stores of its own. Stopped when the test ends. */
function startOn(page: Page): Started {
  // Never the browser's own stores, which every test of this run shares.
  const started = start(page.window, { store: memory(), ended: memory() });
  if (!started) throw new Error("The runtime started nothing.");
  onTestFinished(async () => {
    (await started.player)?.stop();
  });
  return started;
}

/** What the app's own line does (calls.ts). */
function says(page: Page, call: unknown): void {
  const view = page.window as Window & { odux?: unknown[] };
  (view.odux ||= []).push(call);
}

const hosts = (page: Page): number => page.document.querySelectorAll(hostTag).length;

describe("on a page no loader has run on", () => {
  it("starts nothing and mounts nothing", async () => {
    const page = await openApp();

    expect(start(page.window)).toBeUndefined();
    expect(hosts(page)).toBe(0);
  });
});

describe("on a page the loader was given flows for", () => {
  it("plays them, in a host it mounts", async () => {
    const page = await loaded({ flows: [invoice], from: "api" });

    const started = startOn(page);

    expect(await started.flows).toEqual({ flows: [invoice], from: "api" });
    expect((await started.player)?.at).toEqual({ flow: "first-invoice", step: "welcome" });
    expect(drawn(started.host.root)).toEqual(["modal"]);
    expect(hosts(page)).toBe(1);
  });

  it("leaves out a flow it can't play, and says the flows were kept where they were", async () => {
    const page = await loaded({
      flows: [{ ...invoice, id: "from-a-newer-odux", schemaVersion: 99 }, invoice],
      from: "kept",
    });

    const started = startOn(page);

    expect(await started.flows).toEqual({ flows: [invoice], from: "kept" });
    expect((await started.player)?.at).toEqual({ flow: "first-invoice", step: "welcome" });
  });

  it("has no player where it can play none of them", async () => {
    const page = await loaded({ flows: [{ ...invoice, schemaVersion: 99 }], from: "api" });

    const started = startOn(page);

    expect(await started.flows).toEqual({ flows: [], from: "api" });
    expect(await started.player).toBeUndefined();
    expect(drawn(started.host.root)).toEqual([]);
  });
});

describe("who the app says its user is", () => {
  it("before the runtime started is who the guide starts for", async () => {
    const page = await loaded({ flows: [pro], from: "api" });
    says(page, ["identify", { plan: "pro" }]);

    const started = startOn(page);

    expect((await started.player)?.at).toEqual({ flow: "pro-tour", step: "welcome" });
  });

  it("before the flows were in is who the guide starts for", async () => {
    const page = await loaded({ flows: [pro], from: "api" });

    const started = startOn(page);
    says(page, ["identify", { plan: "pro" }]);

    expect((await started.player)?.at).toEqual({ flow: "pro-tour", step: "welcome" });
  });

  it("after the guide was played is told to the player", async () => {
    const page = await loaded({ flows: [pro], from: "api" });
    const started = startOn(page);
    const player = await started.player;
    expect(player?.at).toBeUndefined();

    says(page, ["identify", { plan: "pro" }]);

    expect(player?.at).toEqual({ flow: "pro-tour", step: "welcome" });
  });

  it("is nobody where the app says nothing: a flow for a plan doesn't start", async () => {
    const page = await loaded({ flows: [pro], from: "api" });

    const started = startOn(page);

    expect((await started.player)?.at).toBeUndefined();
    expect(drawn(started.host.root)).toEqual([]);
  });
});

// The loader hands on the API's time and the device's when it answered
// (answer.ts), and a flow's dates are held to the device's clock put right
// by the difference.
describe("a flow with a start and a stop date", () => {
  const hour = 3_600_000;
  const day = 24 * hour;
  /** A guide that is live from, or until, this long from now by the API's clock. */
  const guide = (ahead: number, date: "from" | "until", fromNow: number) =>
    flowOf(
      "launch",
      [welcome],
      [{ type: "schedule", [date]: new Date(Date.now() + ahead + fromNow).toISOString() }],
    );
  /** The loader's answer with these flows, from an API whose clock is this far ahead of the device's. */
  const answer = (
    ahead: number,
    flows: readonly unknown[],
    from: Answer["from"] = "api",
  ): Answer => {
    const at = Date.now();
    return { flows, from, now: at + ahead, at };
  };
  const at = async (started: Started) => (await started.player)?.at;
  const live = { flow: "launch", step: "welcome" };

  it.each([
    { case: "a day ahead", ahead: -day },
    { case: "a day behind", ahead: day },
    { case: "ten minutes ahead", ahead: -hour / 6 },
    { case: "right", ahead: 0 },
  ])("starts and stops by the API's clock on a device whose own is $case", async ({ ahead }) => {
    const play = async (date: "from" | "until", fromNow: number) =>
      at(startOn(await loaded(answer(ahead, [guide(ahead, date, fromNow)]))));

    // A minute before its start, and a minute after.
    expect(await play("from", 60_000)).toBeUndefined();
    expect(await play("from", -60_000)).toEqual(live);
    // A minute before its stop, and a minute after.
    expect(await play("until", 60_000)).toEqual(live);
    expect(await play("until", -60_000)).toBeUndefined();
  });

  it("says how far the API's clock was ahead, with the flows", async () => {
    const started = startOn(await loaded(answer(-day, [invoice])));

    expect(await started.flows).toEqual({ flows: [invoice], from: "api", ahead: -day });
  });

  it("says the start is still to come to a device that thinks it has passed", async () => {
    // The laptop's clock is a day ahead: by it, the guide went live 23 hours ago.
    const flow = guide(-day, "from", hour);
    const started = startOn(await loaded(answer(-day, [flow])));

    expect((await started.player)?.heldBack).toEqual([
      { flow: "launch", index: 0, rule: flow.targeting[0], when: "before" },
    ]);
  });

  it("is held to the device's own clock where the API gave no time", async () => {
    const play = async (date: "from" | "until", fromNow: number) =>
      at(startOn(await loaded({ flows: [guide(0, date, fromNow)], from: "api", at: Date.now() })));

    expect(await play("from", 60_000)).toBeUndefined();
    expect(await play("from", -60_000)).toEqual(live);
    expect(await play("until", -60_000)).toBeUndefined();
  });

  // What an API that isn't odux's own might say, or a browser's storage hold:
  // read as a time, `null` would be 1970 and every guide's start still to come.
  it.each([
    { case: "the API's time is null", time: { now: null, at: Date.now() } },
    { case: "the API's time is a date as text", time: { now: "2027-03-01T09:00:00Z", at: 1 } },
    { case: "the API's time is digits as text", time: { now: "1", at: Date.now() } },
    { case: "the API's time is true", time: { now: true, at: Date.now() } },
    { case: "when it was given is missing", time: { now: 1 } },
    { case: "when it was given is null", time: { now: 1, at: null } },
    { case: "when it was given is text", time: { now: 1, at: "yesterday" } },
  ])("is held to the device's own clock where $case", async ({ time }) => {
    const play = async (date: "from" | "until", fromNow: number) => {
      const started = startOn(
        await loaded({ flows: [guide(0, date, fromNow)], from: "kept", ...time }),
      );
      expect(await started.flows).not.toHaveProperty("ahead");
      return at(started);
    };

    expect(await play("from", 60_000)).toBeUndefined();
    expect(await play("from", -60_000)).toEqual(live);
  });

  it("is held to the API's clock as it was kept, where the flows are the kept ones", async () => {
    // Offline on a device a day ahead: the API said so when it last answered.
    const play = async (date: "from" | "until", fromNow: number) =>
      at(startOn(await loaded(answer(-day, [guide(-day, date, fromNow)], "kept"))));

    expect(await play("from", hour)).toBeUndefined();
    expect(await play("until", hour)).toEqual(live);
  });

  it("starts when its date comes by the API's clock, on a page that stays open", async () => {
    const started = startOn(await loaded(answer(-day, [guide(-day, "from", 200)])));
    const player = await started.player;
    expect(player?.at).toBeUndefined();

    await expect.poll(() => player?.at, { timeout: 2000 }).toEqual(live);
  });
});

// The loader asks the API again while the page stays open (loader.ts), and
// says each answer to the runtime it loaded.
describe("an answer the loader gets after the first", () => {
  /** What the loader does with a later answer: says it by what the runtime left it. */
  function tells(page: Page, answer: Answer): void {
    const fresh = handoffOn(page.window)?.fresh;
    if (!fresh) throw new Error("The runtime left the loader nothing to tell it by.");
    fresh(answer);
  }

  it("plays in place of the first: a flow taken down goes, and one published starts", async () => {
    const page = await loaded({ flows: [invoice], from: "api" });
    const started = startOn(page);
    const player = await started.player;
    expect(drawn(started.host.root)).toEqual(["modal"]);

    tells(page, { flows: [], from: "api" });

    expect(await started.flows).toEqual({ flows: [], from: "api" });
    expect(player?.at).toBeUndefined();
    expect(drawn(started.host.root)).toEqual([]);

    tells(page, { flows: [invoice], from: "api" });

    expect(await started.flows).toEqual({ flows: [invoice], from: "api" });
    expect(player?.at).toEqual({ flow: "first-invoice", step: "welcome" });
    expect(await started.player).toBe(player);
    expect(hosts(page)).toBe(1);
  });

  it("starts the page's first guide where the first answer had no flow for it", async () => {
    const page = await loaded({ flows: [], from: "api" });
    const started = startOn(page);
    expect(await started.player).toBeUndefined();

    tells(page, { flows: [invoice], from: "api" });

    expect((await started.player)?.at).toEqual({ flow: "first-invoice", step: "welcome" });
    expect(drawn(started.host.root)).toEqual(["modal"]);
  });

  it("starts that guide for the user the app named before it was published", async () => {
    const page = await loaded({ flows: [], from: "api" });
    const started = startOn(page);
    says(page, ["identify", { plan: "pro" }]);
    await started.player;

    tells(page, { flows: [pro], from: "api" });

    expect((await started.player)?.at).toEqual({ flow: "pro-tour", step: "welcome" });
  });

  it("is played after the first, though the loader says it before the first is in", async () => {
    const page = await openApp();
    let answer: (first: Answer) => void = () => undefined;
    leaveHandoff(page.window, {
      key: "pk_live_4f2a",
      api: "https://flows.example",
      flows: new Promise((resolve) => {
        answer = resolve;
      }),
    });
    const started = startOn(page);

    tells(page, { flows: [], from: "api" });
    answer({ flows: [invoice], from: "api" });

    expect(await started.flows).toEqual({ flows: [], from: "api" });
    expect((await started.player)?.at).toBeUndefined();
    expect(drawn(started.host.root)).toEqual([]);
  });

  it("with the flows the page has changes nothing: the guide is the element it was", async () => {
    const page = await loaded({ flows: [invoice], from: "api" });
    const started = startOn(page);
    await started.player;
    const modal = started.host.root.querySelector("dialog");

    tells(page, { flows: [{ ...invoice }], from: "api" });
    tells(page, { flows: [invoice], from: "kept" });

    expect(await started.flows).toEqual({ flows: [invoice], from: "kept" });
    expect(started.host.root.querySelector("dialog")).toBe(modal);
  });

  it("leaves out a flow this runtime can't play, as the first does", async () => {
    const page = await loaded({ flows: [], from: "api" });
    const started = startOn(page);
    await started.player;

    tells(page, {
      flows: [{ ...invoice, id: "from-a-newer-odux", schemaVersion: 99 }, invoice],
      from: "api",
    });

    expect(await started.flows).toEqual({ flows: [invoice], from: "api" });
  });

  describe("with the API's time", () => {
    const hour = 3_600_000;
    /** A guide that goes live this long from now, by the device's clock. */
    const launch = (fromNow: number) =>
      flowOf(
        "launch",
        [welcome],
        [{ type: "schedule", from: new Date(Date.now() + fromNow).toISOString() }],
      );
    /** An answer from an API whose clock is this far ahead of the device's. */
    const answer = (ahead: number, flows: readonly unknown[]): Answer => {
      const at = Date.now();
      return { flows, from: "api", now: at + ahead, at };
    };

    it("holds a flow's dates to the API's clock as that answer gave it", async () => {
      // By the device's clock the guide went live an hour ago, and by the API's it does in an hour.
      const flow = launch(-hour);
      const page = await loaded(answer(-2 * hour, [flow]));
      const started = startOn(page);
      expect((await started.player)?.at).toBeUndefined();

      // The device's clock has been put right since, or the API's has.
      tells(page, answer(0, [flow]));

      expect(await started.flows).toEqual({ flows: [flow], from: "api", ahead: 0 });
      expect((await started.player)?.at).toEqual({ flow: "launch", step: "welcome" });
    });

    it("goes on by the API's clock as it last gave it, where an answer gives no time", async () => {
      const page = await loaded(answer(2 * hour, []));
      const started = startOn(page);
      await started.player;

      // An hour to go by the device's clock, and an hour gone by the API's.
      tells(page, { flows: [launch(hour)], from: "api" });

      expect((await started.player)?.at).toEqual({ flow: "launch", step: "welcome" });
    });
  });
});

describe("started twice on one page", () => {
  it("hands back what the first start left, and plays one guide", async () => {
    const page = await loaded({ flows: [invoice], from: "api" });
    const first = startOn(page);
    await first.player;

    const second = start(page.window, { store: memory(), ended: memory() });

    expect(second).toBe(first);
    expect(handoffOn(page.window)?.started).toBe(first);
    expect(await second?.player).toBe(await first.player);
    expect(drawn(first.host.root)).toEqual(["modal"]);
    expect(hosts(page)).toBe(1);
  });
});
