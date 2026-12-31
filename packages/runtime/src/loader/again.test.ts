import { beforeEach, describe, expect, it, onTestFinished } from "vitest";
import { apiThatAnswers, drop, hang, list, listWith, stillThe } from "../../test/answers.ts";
import type { Answer } from "../../test/api.ts";
import { holdTime, setHidden } from "../../test/clock.ts";
import { button, flowOf, welcome } from "../../test/guide.ts";
import {
  answered,
  appPage,
  forget,
  hosts,
  install,
  scripts,
  showing,
  started,
} from "../../test/installed.ts";
import type { Page } from "../../test/page.ts";
import { flowsKey } from "../flows/answer.ts";
import { endedKey } from "../progress/ended.ts";
import { handoffOn } from "./handoff.ts";

// A page that stays open: the loader asks the API again, most of a minute
// after each answer, so that what an author publishes or takes down is on
// the pages their users already have open. An app that changes its address
// without a page load is one such page all day.
//
// The loader and the runtime are the files the build makes, on a page of a
// customer's app, and the minute is in the test's hands (test/clock.ts).

const invoice = flowOf("first-invoice", [welcome]);
const team = flowOf("invite-team", [{ ...welcome, title: "Invite your team" }]);
const tour = flowOf("first-invoice", [
  welcome,
  { type: "modal", id: "send", title: "Send it", body: "Press Send when it reads right." },
]);

beforeEach(() => {
  forget();
  onTestFinished(forget);
});

/** A page of the app with the snippet on it, once its first answer is in, and its time in the test's hands. */
async function openPage(api: { readonly api: string }) {
  const { page, thrown } = await appPage();
  const clock = holdTime(page);
  await install(page, { api: api.api });
  await answered(page);
  return { page, thrown, clock };
}

/** Lets this long pass on the page, and waits for the answer to what the loader asked then. */
async function after(page: Page, clock: ReturnType<typeof holdTime>, ms: number): Promise<void> {
  clock.pass(ms);
  await answered(page);
}

/** The words of everything the guide has drawn. */
const words = (root: ShadowRoot): string => root.textContent;

describe("a page that stays open", () => {
  it("asks again fifty seconds after each answer, and not a second sooner", async () => {
    const api = await apiThatAnswers(list());
    const { page, clock } = await openPage(api);
    expect(await api.asked()).toHaveLength(1);

    await after(page, clock, 49_000);
    expect(await api.asked()).toHaveLength(1);

    await after(page, clock, 1_000);
    expect(await api.asked()).toHaveLength(2);

    await after(page, clock, 50_000);
    expect(await api.asked()).toHaveLength(3);
    expect(clock.waits).toEqual([50_000, 50_000, 50_000]);
  });

  it("starts a guide published since it loaded, and loads the runtime for it only then", async () => {
    const api = await apiThatAnswers(list());
    const { page, clock, thrown } = await openPage(api);
    expect(scripts(page)).toEqual(["loader.js"]);

    await api.answers(list(invoice));
    await after(page, clock, 50_000);
    const running = await started(page);

    expect((await running.player)?.at).toEqual({ flow: "first-invoice", step: "welcome" });
    expect(showing(running)).toEqual(["modal"]);
    expect(scripts(page)).toEqual(["loader.js", "runtime.<hash>.js"]);
    expect(thrown).toEqual([]);
  });

  it("starts a guide published for a user who had ended every flow there was", async () => {
    localStorage.setItem(endedKey, JSON.stringify({ completed: ["first-invoice"], dismissed: [] }));
    const api = await apiThatAnswers(list(invoice));
    const { page, clock } = await openPage(api);
    expect(scripts(page)).toEqual(["loader.js"]);

    await api.answers(list(invoice, team));
    await after(page, clock, 50_000);
    const running = await started(page);

    expect((await running.player)?.at).toEqual({ flow: "invite-team", step: "welcome" });
    expect(words(running.host.root)).toContain("Invite your team");
  });

  it("starts a guide published beside the one playing once that one ends, on its next page", async () => {
    const api = await apiThatAnswers(list(invoice));
    const { page, clock } = await openPage(api);
    const running = await started(page);

    await api.answers(list(invoice, team));
    await after(page, clock, 50_000);

    // One guide at a time: the one on screen plays on, as it is drawn.
    expect((await running.player)?.at).toEqual({ flow: "first-invoice", step: "welcome" });
    expect(await running.flows).toEqual({ flows: [invoice, team], from: "api" });
  });

  it("draws a guide again as it was changed since, at the step its user is on", async () => {
    const api = await apiThatAnswers(list(tour));
    const { page, clock, thrown } = await openPage(api);
    const running = await started(page);
    button(running.host.root, "next").click();
    expect(words(running.host.root)).toContain("Press Send when it reads right.");

    const reworded = flowOf("first-invoice", [
      welcome,
      { type: "modal", id: "send", title: "Send it", body: "Press Send, and it is on its way." },
    ]);
    await api.answers(list(reworded));
    await after(page, clock, 50_000);

    expect((await running.player)?.at).toEqual({ flow: "first-invoice", step: "send" });
    expect(words(running.host.root)).toContain("Press Send, and it is on its way.");
    expect(words(running.host.root)).not.toContain("Press Send when it reads right.");
    expect(showing(running)).toEqual(["modal"]);
    expect(thrown).toEqual([]);
  });

  it("takes a guide off the page that was taken down since, and leaves nothing of it", async () => {
    const api = await apiThatAnswers(list(invoice));
    const { page, clock, thrown } = await openPage(api);
    const running = await started(page);
    expect(showing(running)).toEqual(["modal"]);

    await api.answers(list());
    await after(page, clock, 50_000);

    expect(showing(running)).toEqual([]);
    expect((await running.player)?.at).toBeUndefined();
    expect(await running.flows).toEqual({ flows: [], from: "api" });
    // Taken down, and not ended by its user: the browser is told of no flow ended.
    expect(localStorage.getItem(endedKey)).toBeNull();
    expect(hosts(page)).toBe(1);
    expect(thrown).toEqual([]);
  });

  it("puts a guide back that was taken down and published again, at the step its user was on", async () => {
    const api = await apiThatAnswers(list(tour));
    const { page, clock } = await openPage(api);
    const running = await started(page);
    button(running.host.root, "next").click();

    await api.answers(list());
    await after(page, clock, 50_000);
    expect(showing(running)).toEqual([]);

    await api.answers(list(tour));
    await after(page, clock, 50_000);

    expect((await running.player)?.at).toEqual({ flow: "first-invoice", step: "send" });
    expect(showing(running)).toEqual(["modal"]);
  });

  it("leaves a guide as it is drawn where nothing was published", async () => {
    const api = await apiThatAnswers(list(invoice));
    const { page, clock } = await openPage(api);
    const running = await started(page);
    const modal = running.host.root.querySelector("dialog");
    expect(modal).not.toBeNull();

    await after(page, clock, 50_000);
    await after(page, clock, 50_000);

    expect(await api.asked()).toHaveLength(3);
    // The very element, and not one like it drawn in its place.
    expect(running.host.root.querySelector("dialog")).toBe(modal);
    // And the runtime it was loaded with, once.
    expect(scripts(page)).toEqual(["loader.js", "runtime.<hash>.js"]);
    expect(hosts(page)).toBe(1);
  });

  it("plays on with what it has while the API can't be asked, and takes the next answer", async () => {
    const api = await apiThatAnswers(list(invoice));
    const { page, clock, thrown } = await openPage(api);
    const running = await started(page);
    const modal = running.host.root.querySelector("dialog");

    await api.answers(drop);
    await after(page, clock, 50_000);

    expect(await running.flows).toEqual({ flows: [invoice], from: "kept" });
    expect(running.host.root.querySelector("dialog")).toBe(modal);

    await api.answers(list());
    await after(page, clock, 100_000);

    expect(showing(running)).toEqual([]);
    expect(thrown).toEqual([]);
  });

  it("throws nothing into the page where the runtime throws at an answer, and asks no more", async () => {
    const api = await apiThatAnswers(list(invoice));
    const { page, clock, thrown } = await openPage(api);
    await started(page);
    const handoff = handoffOn(page.window);
    if (!handoff) throw new Error("The loader left nothing on the page.");
    handoff.fresh = () => {
      throw new Error("The runtime broke.");
    };

    await after(page, clock, 50_000);
    await after(page, clock, 3_600_000);

    expect(thrown).toEqual([]);
    expect(await api.asked()).toHaveLength(2);
  });

  it("asks once a wait where the snippet is on the page twice", async () => {
    const api = await apiThatAnswers(list(invoice));
    const { page, clock } = await openPage(api);
    await install(page, { api: api.api });
    await started(page);

    await after(page, clock, 50_000);

    expect(await api.asked()).toHaveLength(2);
    expect(hosts(page)).toBe(1);
  });
});

// An app's flows run to tens of kilobytes, and a page asks for them at
// every load and every minute after. So the API names each list it sends,
// and a page that says which it has is sent the name alone (answer.ts).
describe("a page that has the flows it would be sent", () => {
  const kept = (): { version?: unknown; at?: unknown; flows?: unknown } =>
    JSON.parse(localStorage.getItem(flowsKey) ?? "{}") as { version?: unknown };

  it("says which list it has, by the name the API gave it, each time it asks after the first", async () => {
    const api = await apiThatAnswers(listWith({ version: "5f2a9c1e0b7d4a63" }, invoice));
    const { page, clock } = await openPage(api);

    await api.answers(stillThe("5f2a9c1e0b7d4a63"));
    await after(page, clock, 50_000);

    const [first, second] = await api.asked();
    expect(first?.search).not.toContain("have");
    expect(new URLSearchParams(second?.search).get("have")).toBe("5f2a9c1e0b7d4a63");
  });

  it("goes on with the flows it has where the API sends their name alone, and writes nothing again", async () => {
    const api = await apiThatAnswers(listWith({ version: "v1" }, invoice));
    const { page, clock, thrown } = await openPage(api);
    const running = await started(page);
    const modal = running.host.root.querySelector("dialog");
    const written = localStorage.getItem(flowsKey);

    await api.answers(stillThe("v1"));
    await after(page, clock, 50_000);

    // The API's answer, and not a request that failed.
    expect(await running.flows).toEqual({ flows: [invoice], from: "api" });
    expect(running.host.root.querySelector("dialog")).toBe(modal);
    expect(localStorage.getItem(flowsKey)).toBe(written);
    expect(clock.waits.at(-1)).toBe(50_000);
    expect(thrown).toEqual([]);
  });

  it("says so on its next page load too, and plays what it kept", async () => {
    const api = await apiThatAnswers(listWith({ version: "v1" }, invoice));
    const first = await openPage(api);
    await started(first.page);

    await api.answers(stillThe("v1"));
    const { page } = await openPage(api);
    const running = await started(page);

    expect(new URLSearchParams((await api.asked()).at(-1)?.search).get("have")).toBe("v1");
    expect(await running.flows).toEqual({ flows: [invoice], from: "api" });
    expect(showing(running)).toEqual(["modal"]);
  });

  it("plays the flows of an answer under another name, and says that name from then on", async () => {
    const api = await apiThatAnswers(listWith({ version: "v1" }, invoice));
    const { page, clock } = await openPage(api);
    const running = await started(page);

    await api.answers(listWith({ version: "v2" }, invoice, team));
    await after(page, clock, 50_000);
    expect(await running.flows).toEqual({ flows: [invoice, team], from: "api" });
    expect(kept()).toMatchObject({ version: "v2", flows: [invoice, team] });

    await api.answers(stillThe("v2"));
    await after(page, clock, 50_000);

    expect(new URLSearchParams((await api.asked()).at(-1)?.search).get("have")).toBe("v2");
    expect(await running.flows).toEqual({ flows: [invoice, team], from: "api" });
  });

  it("takes a name alone that isn't its own list's for a request that failed, and plays on", async () => {
    const api = await apiThatAnswers(listWith({ version: "v1" }, invoice));
    const { page, clock, thrown } = await openPage(api);
    const running = await started(page);

    await api.answers(stillThe("v2"));
    await after(page, clock, 50_000);

    expect(await running.flows).toEqual({ flows: [invoice], from: "kept" });
    expect(showing(running)).toEqual(["modal"]);
    expect(kept()).toMatchObject({ version: "v1" });
    expect(thrown).toEqual([]);
  });

  it("takes a name alone for a request that failed where it has no list, and loads nothing", async () => {
    const api = await apiThatAnswers(stillThe("v1"));
    const { page, thrown } = await openPage(api);

    expect((await handoffOn(page.window)?.flows)?.from).toBe("kept");
    expect(scripts(page)).toEqual(["loader.js"]);
    expect(thrown).toEqual([]);
  });

  it("says no name where the API gave its flows none, and is sent them each time", async () => {
    const api = await apiThatAnswers(list(invoice));
    const { page, clock } = await openPage(api);

    await after(page, clock, 50_000);

    expect((await api.asked()).map(({ search }) => search.includes("have"))).toEqual([
      false,
      false,
    ]);
  });
});

describe("a page nobody is looking at", () => {
  it("doesn't ask, however long it is left, and asks once it is looked at again", async () => {
    const api = await apiThatAnswers(list(invoice));
    const { page, clock } = await openPage(api);

    setHidden(page, true);
    await after(page, clock, 50_000);
    await after(page, clock, 3_600_000);
    expect(await api.asked()).toHaveLength(1);

    setHidden(page, false);
    await answered(page);

    expect(await api.asked()).toHaveLength(2);
  });

  it("doesn't ask where it is told it has changed and is still not looked at", async () => {
    const api = await apiThatAnswers(list(invoice));
    const { page, clock } = await openPage(api);

    setHidden(page, true);
    await after(page, clock, 50_000);
    // Told again, with nothing to see it by.
    setHidden(page, true);
    await answered(page);

    expect(await api.asked()).toHaveLength(1);
  });

  it("shows what was published while it was away, as soon as it is looked at", async () => {
    const api = await apiThatAnswers(list(invoice));
    const { page, clock } = await openPage(api);
    const running = await started(page);

    setHidden(page, true);
    await api.answers(list());
    await after(page, clock, 600_000);
    expect(showing(running)).toEqual(["modal"]);

    setHidden(page, false);
    await answered(page);

    expect(showing(running)).toEqual([]);
  });

  it("asks once, however often it goes and comes back within one wait", async () => {
    const api = await apiThatAnswers(list(invoice));
    const { page, clock } = await openPage(api);

    setHidden(page, true);
    await after(page, clock, 50_000);
    setHidden(page, false);
    await answered(page);
    for (const hidden of [true, false, true, false]) setHidden(page, hidden);
    await answered(page);

    expect(await api.asked()).toHaveLength(2);

    await after(page, clock, 50_000);
    expect(await api.asked()).toHaveLength(3);
  });

  it("asks at the end of its wait where it is looked at again before that", async () => {
    const api = await apiThatAnswers(list(invoice));
    const { page, clock } = await openPage(api);

    setHidden(page, true);
    await after(page, clock, 20_000);
    setHidden(page, false);
    await answered(page);
    expect(await api.asked()).toHaveLength(1);

    await after(page, clock, 30_000);

    expect(await api.asked()).toHaveLength(2);
  });
});

describe("how long a page waits before it asks again", () => {
  /** An answer of no flows, as text: JSON has numbers that JavaScript has no name for. */
  const naming = (again: string): Answer => ({
    status: 200,
    body: `{"flows":[],"again":${again}}`,
  });

  it("is what the API names with its answer: twenty seconds", async () => {
    const api = await apiThatAnswers(listWith({ again: 20_000 }));
    const { page, clock } = await openPage(api);

    await after(page, clock, 19_000);
    expect(await api.asked()).toHaveLength(1);

    await after(page, clock, 1_000);

    expect(await api.asked()).toHaveLength(2);
    expect(clock.waits).toEqual([20_000, 20_000]);
  });

  it.for(["10000", "3600000", '"20000"'])(
    "is what the API names where it names %s, from ten seconds to an hour",
    async (again) => {
      const api = await apiThatAnswers(naming(again));
      const { clock } = await openPage(api);

      expect(clock.waits).toEqual([Number(JSON.parse(again))]);
    },
  );

  it("is the latest answer's: a wait named once isn't kept for good", async () => {
    const api = await apiThatAnswers(listWith({ again: 20_000 }));
    const { page, clock } = await openPage(api);

    await api.answers(list());
    await after(page, clock, 20_000);

    expect(clock.waits).toEqual([20_000, 50_000]);
  });

  it.for(["9999", "0", "-60000", '"soon"', "null", "true", "{}", "[]", '"20000 ms"'])(
    "is the usual fifty seconds where the API names %s, which is no wait of ten seconds or more",
    async (again) => {
      const api = await apiThatAnswers(naming(again));
      const { clock } = await openPage(api);

      expect(clock.waits).toEqual([50_000]);
    },
  );

  it.for(["3600001", "86400000", "1e15", "1e400"])(
    "is an hour where the API names %s, which is longer",
    async (again) => {
      const api = await apiThatAnswers(naming(again));
      const { clock } = await openPage(api);

      expect(clock.waits).toEqual([3_600_000]);
    },
  );

  // A page that an extension keeps from the API fails every time, for as
  // long as it is open: once a minute would be sixty failed requests an hour
  // in its console.
  it("doubles with each request that fails, up to an hour, and is the usual one again after an answer", async () => {
    const api = await apiThatAnswers(list(invoice));
    const { page, clock } = await openPage(api);

    await api.answers(drop);
    for (const wait of [50, 100, 200, 400, 800, 1600, 3200, 3600, 3600]) {
      await after(page, clock, wait * 1000);
    }
    await api.answers(list(invoice));
    await after(page, clock, 3_600_000);
    await after(page, clock, 50_000);

    expect(clock.waits.map((ms) => ms / 1000)).toEqual([
      50, 100, 200, 400, 800, 1600, 3200, 3600, 3600, 3600, 50, 50,
    ]);
  });

  it("starts at the usual one where the page's very first request fails", async () => {
    const api = await apiThatAnswers(drop);
    const { page, clock } = await openPage(api);

    await after(page, clock, 50_000);

    expect(clock.waits).toEqual([50_000, 100_000]);
  });

  it("doubles from the wait the API named, where it named one before it couldn't be asked", async () => {
    const api = await apiThatAnswers(listWith({ again: 20_000 }, invoice));
    const { page, clock } = await openPage(api);

    await api.answers(drop);
    await after(page, clock, 20_000);
    await after(page, clock, 40_000);

    expect(clock.waits).toEqual([20_000, 40_000, 80_000]);
  });
});

// A firewall that drops what it doesn't know sends nothing back, and a
// browser waits minutes before it gives a request up.
describe("a request the network swallows", () => {
  it("is given up after five seconds, and the flows kept from the last answer play", async () => {
    const api = await apiThatAnswers(list(invoice));
    const first = await openPage(api);
    await started(first.page);

    await api.answers(hang);
    const { page, thrown } = await appPage();
    const asked = performance.now();
    await install(page, { api: api.api });
    const running = await started(page);
    const waited = performance.now() - asked;

    expect(await running.flows).toEqual({ flows: [invoice], from: "kept" });
    expect(showing(running)).toEqual(["modal"]);
    expect(waited).toBeGreaterThan(4_900);
    expect(waited).toBeLessThan(9_000);
    expect(thrown).toEqual([]);
  });

  it("holds nothing up in a browser with no timer for a request: it asks, and the answer plays", async () => {
    const api = await apiThatAnswers(list(invoice));
    const { page, thrown } = await appPage();
    // Chrome and Firefox before mid-2022.
    Reflect.deleteProperty(page.window.AbortSignal, "timeout");
    expect("timeout" in page.window.AbortSignal).toBe(false);

    await install(page, { api: api.api });
    const running = await started(page);

    expect(await running.flows).toEqual({ flows: [invoice], from: "api" });
    expect(showing(running)).toEqual(["modal"]);
    expect(thrown).toEqual([]);
  });
});
