import { describe, expect, it, onTestFinished } from "vitest";
import { drawn, flowOf, memory, openApp, welcome } from "../test/guide.ts";
import type { Page } from "../test/page.ts";
import type { Answer } from "./answer.ts";
import { handoffOn, leaveHandoff } from "./handoff.ts";
import { hostTag } from "./host.ts";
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
