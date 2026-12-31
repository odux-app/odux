import { captureVersion } from "@odux/engine-web";
import { schemaVersion } from "@odux/flow-schema/values";
import { beforeEach, describe, expect, it, onTestFinished } from "vitest";
import {
  apiThatAnswers as standIn,
  drop,
  list,
  listUnder,
  listWith,
  stillThe,
} from "../../test/answers.ts";
import type { Answer } from "../../test/api.ts";
import { flowOf, welcome } from "../../test/guide.ts";
import { html, open, settle, type Page } from "../../test/page.ts";
import { flowsKey, loadFlows, type FlowStore, type Loaded } from "./flows.ts";

const key = "pk_live_4f2a";

const invoice = flowOf("first-invoice", [welcome]);
const team = flowOf("invite-team", [welcome]);

/** An API of the test's own, and a visit to a page of the customer's app that has its address and this key. */
async function apiThatAnswers(first: Answer) {
  const api = await standIn(first);
  return {
    ...api,
    visit: async (as = key, options?: Parameters<typeof loadFlows>[2]): Promise<Loaded> =>
      loadFlows((await page()).window, { key: as, api: api.api }, options),
  };
}

/** A page of the customer's app, loaded anew. */
const page = (): Promise<Page> => open({ html: html("", "<h1>Invoices</h1>") });

/** What the browser keeps for the site under odux's entry. */
const kept = (): unknown => JSON.parse(localStorage.getItem(flowsKey) ?? "null");

/** A store that holds one entry, as the browser's holds the flows. */
function holding(held: string | null = null): FlowStore & { held(): string | null } {
  return {
    getItem: () => held,
    setItem: (_, value) => {
      held = value;
    },
    removeItem: () => {
      held = null;
    },
    held: () => held,
  };
}

const quota = () => new DOMException("The quota has been exceeded.", "QuotaExceededError");
const insecure = () => new DOMException("The operation is insecure.", "SecurityError");

beforeEach(() => {
  localStorage.removeItem(flowsKey);
  onTestFinished(() => {
    localStorage.removeItem(flowsKey);
  });
});

describe("online on a first visit", () => {
  it("the flows are fetched and are the ones to play, in the API's order", async () => {
    const api = await apiThatAnswers(list(invoice, team));

    expect(await api.visit()).toEqual({ flows: [invoice, team], from: "api" });
  });

  it("the API is asked once, with the install key, the highest schemaVersion this runtime understands and the version of the capture rules its engine reads", async () => {
    const api = await apiThatAnswers(list(invoice));

    await api.visit("a key&with=its own/marks?");

    expect(await api.asked()).toEqual([
      {
        search: `?key=a%20key%26with%3Dits%20own%2Fmarks%3F&schema=${String(schemaVersion)}&capture=${String(captureVersion)}`,
        cookie: null,
      },
    ]);
  });

  it("no cookie of the customer's site goes with the request, though the API is served from that site", async () => {
    document.cookie = "session=dana; path=/";
    onTestFinished(() => {
      document.cookie = "session=; path=/; max-age=0";
    });
    const api = await apiThatAnswers(list(invoice));
    // The browser does send it with a request that doesn't say otherwise.
    await fetch(`${api.api}/v1/flows`);

    await api.visit();

    expect((await api.asked()).map(({ cookie }) => cookie)).toEqual(["session=dana", null]);
  });

  it("the answer is kept in the browser for the site, under its key, with when it was given", async () => {
    const api = await apiThatAnswers(list(invoice, team));
    const before = Date.now();

    await api.visit();

    const after = Date.now();
    expect(flowsKey).toBe("odux:flows");
    expect(kept()).toEqual({ key, at: expect.any(Number) as number, flows: [invoice, team] });
    const { at } = kept() as { at: number };
    expect(at).toBeGreaterThanOrEqual(before);
    expect(at).toBeLessThanOrEqual(after);
  });
});

describe("offline on the next visit", () => {
  it("the flows play from what the first visit kept, once the API has been asked in vain", async () => {
    const api = await apiThatAnswers(list(invoice, team));
    await api.visit();
    await api.answers(drop);

    expect(await api.visit()).toEqual({ flows: [invoice, team], from: "kept" });
    expect((await api.asked()).length).toBeGreaterThan(1);
  });

  it("and on every visit after, for as long as the API can't be asked", async () => {
    const api = await apiThatAnswers(list(invoice));
    await api.visit();
    await api.answers(drop);
    await api.visit();

    expect(await api.visit()).toEqual({ flows: [invoice], from: "kept" });
  });

  it("there are none to play on a first visit, and nothing is thrown", async () => {
    const api = await apiThatAnswers(drop);

    expect(await api.visit()).toEqual({ flows: [], from: "kept" });
    expect(kept()).toBeNull();
  });
});

describe("the request is blocked", () => {
  it("by the page's own policy, as by an extension: nothing is thrown into the page, and the kept flows play", async () => {
    const api = await apiThatAnswers(list(invoice));
    await api.visit();

    // A page whose policy lets it connect to nothing.
    const strict = await open({ url: "/odux-test-pages/strict.html" });
    const refused: string[] = [];
    const thrown: unknown[] = [];
    strict.document.addEventListener("securitypolicyviolation", (event) => {
      refused.push(event.effectiveDirective);
    });
    strict.window.addEventListener("error", (event) => thrown.push(event.error));
    strict.window.addEventListener("unhandledrejection", (event) => thrown.push(event.reason));

    expect(await loadFlows(strict.window, { key, api: api.api })).toEqual({
      flows: [invoice],
      from: "kept",
    });

    await settle();
    expect(refused).toEqual(["connect-src"]);
    expect(thrown).toEqual([]);
    // The request never left the browser.
    expect(await api.asked()).toHaveLength(1);
  });
});

describe("a flow taken down on the server", () => {
  it("stops showing once the runtime is online again, and doesn't come back offline", async () => {
    const api = await apiThatAnswers(list(invoice, team));
    expect(await api.visit()).toEqual({ flows: [invoice, team], from: "api" });

    // Taken down while this user has no connection: it still plays.
    await api.answers(drop);
    expect(await api.visit()).toEqual({ flows: [invoice, team], from: "kept" });

    await api.answers(list(team));
    expect(await api.visit()).toEqual({ flows: [team], from: "api" });

    await api.answers(drop);
    expect(await api.visit()).toEqual({ flows: [team], from: "kept" });
  });

  it("stops showing where it was the last one: an empty answer empties what was kept", async () => {
    const api = await apiThatAnswers(list(invoice));
    await api.visit();

    await api.answers(list());
    expect(await api.visit()).toEqual({ flows: [], from: "api" });

    await api.answers(drop);
    expect(await api.visit()).toEqual({ flows: [], from: "kept" });
  });

  it("stops showing though something between the API and the page says its answer may be kept ten minutes", async () => {
    // A proxy that puts a lifetime of its own on the API's answer.
    const lasting = { "Cache-Control": "public, max-age=600" };
    const api = await apiThatAnswers(listUnder(lasting, invoice));
    await api.visit();

    await api.answers(listUnder(lasting));

    expect(await api.visit()).toEqual({ flows: [], from: "api" });
    expect(await api.asked()).toHaveLength(2);
  });
});

describe("a flow the runtime can't play", () => {
  // Published after this runtime was built, with a kind of step it has never heard of.
  const later = { ...invoice, id: "survey-tour", steps: [{ type: "survey", id: "start" }] };
  const newer = { ...invoice, id: "needs-two", schemaVersion: schemaVersion + 1 };

  it("is refused whole where it was fetched, and the others play", async () => {
    const api = await apiThatAnswers(list(invoice, later, newer, team));

    expect(await api.visit()).toEqual({ flows: [invoice, team], from: "api" });
  });

  it("is refused whole where it was kept, as a fetched one is", async () => {
    const api = await apiThatAnswers(list(invoice, later, newer, team));
    await api.visit();
    expect((kept() as { flows: unknown[] }).flows).toHaveLength(4);
    await api.answers(drop);

    expect(await api.visit()).toEqual({ flows: [invoice, team], from: "kept" });
  });

  it("is refused where a newer runtime kept it, and the page has gone back to this one", async () => {
    localStorage.setItem(flowsKey, JSON.stringify({ key, at: Date.now(), flows: [later, team] }));
    const api = await apiThatAnswers(drop);

    expect(await api.visit()).toEqual({ flows: [team], from: "kept" });
  });
});

describe("the storage is full or refused", () => {
  it("full: the flows still play from the fetch, and nothing is thrown", async () => {
    const full: FlowStore = {
      getItem: () => null,
      setItem: () => {
        throw quota();
      },
      removeItem: () => undefined,
    };
    const api = await apiThatAnswers(list(invoice, team));

    expect(await api.visit(key, { store: full })).toEqual({ flows: [invoice, team], from: "api" });
  });

  it("full: the older list is taken out, so a flow taken down since doesn't come back from it", async () => {
    const store = holding(JSON.stringify({ key, at: 1, flows: [invoice, team] }));
    const full: FlowStore = {
      ...store,
      setItem: () => {
        throw quota();
      },
    };
    const api = await apiThatAnswers(list(team));

    expect(await api.visit(key, { store: full })).toEqual({ flows: [team], from: "api" });
    expect(store.held()).toBeNull();

    await api.answers(drop);
    expect(await api.visit(key, { store: full })).toEqual({ flows: [], from: "kept" });
  });

  it("full, and it refuses to take the older list out too: nothing is thrown", async () => {
    const refusing: FlowStore = {
      getItem: () => null,
      setItem: () => {
        throw quota();
      },
      removeItem: () => {
        throw insecure();
      },
    };
    const api = await apiThatAnswers(list(invoice));

    expect(await api.visit(key, { store: refusing })).toEqual({ flows: [invoice], from: "api" });
  });

  it("refused, as with site data blocked: the flows play from the fetch, and there are none without it", async () => {
    const { window: view } = await page();
    const refusing = Object.create(view, {
      localStorage: {
        get: () => {
          throw insecure();
        },
      },
      // The window's own fetch, which a stand-in for the window can't call.
      fetch: { value: view.fetch.bind(view) },
    }) as Window;
    const api = await apiThatAnswers(list(invoice));

    expect(await loadFlows(refusing, { key, api: api.api })).toEqual({
      flows: [invoice],
      from: "api",
    });
    expect(kept()).toBeNull();

    await api.answers(drop);
    expect(await loadFlows(refusing, { key, api: api.api })).toEqual({ flows: [], from: "kept" });
  });

  it("refused on reading what it holds: there are none, and nothing is thrown", async () => {
    const unreadable: FlowStore = {
      getItem: () => {
        throw insecure();
      },
      setItem: () => undefined,
      removeItem: () => undefined,
    };
    const api = await apiThatAnswers(drop);

    expect(await api.visit(key, { store: unreadable })).toEqual({ flows: [], from: "kept" });
  });

  it("turned off by the page: nothing is kept, and the flows play only when the API answers", async () => {
    const api = await apiThatAnswers(list(invoice));

    expect(await api.visit(key, { store: null })).toEqual({ flows: [invoice], from: "api" });
    expect(kept()).toBeNull();

    await api.answers(drop);
    expect(await api.visit(key, { store: null })).toEqual({ flows: [], from: "kept" });
  });
});

describe("a page whose install key changes", () => {
  const staging = "pk_test_staging";

  it("never plays the other key's flows, as a developer's localhost between staging's and production's", async () => {
    const api = await apiThatAnswers(list(invoice));
    await api.visit(key);
    await api.answers(drop);

    expect(await api.visit(staging)).toEqual({ flows: [], from: "kept" });
    // Asking in vain took nothing from what production's key keeps.
    expect(await api.visit(key)).toEqual({ flows: [invoice], from: "kept" });
  });

  it("keeps the new key's answer in place of the old key's: one answer is kept at a time", async () => {
    const api = await apiThatAnswers(list(invoice));
    await api.visit(key);
    await api.answers(list(team));
    await api.visit(staging);

    expect(kept()).toEqual({ key: staging, at: expect.any(Number) as number, flows: [team] });
    await api.answers(drop);
    expect(await api.visit(key)).toEqual({ flows: [], from: "kept" });
    expect(await api.visit(staging)).toEqual({ flows: [team], from: "kept" });
  });
});

describe("an answer that isn't the API's list", () => {
  const json = (status: number, body: unknown): Answer => ({ status, body: JSON.stringify(body) });

  it.each<{ case: string; answer: Answer }>([
    { case: "the API down", answer: json(503, { error: { code: "unavailable" } }) },
    { case: "an error that holds a list all the same", answer: json(500, { flows: [] }) },
    {
      case: "the API's own refusal of the key",
      answer: json(404, { error: { code: "unknown_key", message: "No app." } }),
    },
    {
      case: "a network's sign-in page",
      answer: {
        status: 200,
        body: "<!doctype html><title>Sign in to the hotel's Wi-Fi</title>",
        headers: { "Content-Type": "text/html" },
      },
    },
    { case: "JSON with no list of flows", answer: json(200, { flows: "none" }) },
    { case: "JSON that is no object", answer: json(200, null) },
    { case: "a list with no name", answer: json(200, [invoice]) },
  ])("is a request that failed, $case: the kept flows play and stay kept", async ({ answer }) => {
    const api = await apiThatAnswers(list(invoice));
    await api.visit();
    await api.answers(answer);

    expect(await api.visit()).toEqual({ flows: [invoice], from: "kept" });
    expect((kept() as { flows: unknown }).flows).toEqual([invoice]);
    // Asked once: an answer, whatever it says, is not asked for again.
    expect(await api.asked()).toHaveLength(2);
  });
});

// The API says what time it is with its answer, since a device's clock may
// be wrong, and a flow's start and stop dates are held to the API's.
describe("the API's time", () => {
  const day = 86_400_000;
  /** The API's answer with these flows, at this time by its own clock. */
  const listAt = (now: unknown, ...flows: readonly unknown[]): Answer => ({
    status: 200,
    body: JSON.stringify({ flows, now }),
  });
  /** How long a request may take on a busy machine. */
  const slack = 10_000;

  it.each([
    { case: "a day ahead", deviceAhead: day },
    { case: "a day behind", deviceAhead: -day },
    { case: "right", deviceAhead: 0 },
  ])(
    "is handed on as how far it is ahead of a device whose clock is $case, and kept with the flows",
    async ({ deviceAhead }) => {
      const now = Date.now() - deviceAhead;
      const api = await apiThatAnswers(listAt(now, invoice));

      const loaded = await api.visit();

      expect(loaded).toEqual({
        flows: [invoice],
        from: "api",
        ahead: expect.any(Number) as number,
      });
      // The API's clock read the time before the device did, by the request's own time at most.
      expect(loaded.ahead).toBeLessThanOrEqual(-deviceAhead);
      expect(loaded.ahead).toBeGreaterThan(-deviceAhead - slack);
      // Kept as the API said it, beside the device's time then.
      expect(kept()).toEqual({ key, at: now - (loaded.ahead ?? 0), flows: [invoice], now });
    },
  );

  it("goes with the kept flows while the API can't be asked, as it was when they were kept", async () => {
    const api = await apiThatAnswers(listAt(Date.now() - day, invoice));
    const { ahead } = await api.visit();
    await api.answers(drop);

    expect(await api.visit()).toEqual({ flows: [invoice], from: "kept", ahead });
    expect(await api.visit()).toEqual({ flows: [invoice], from: "kept", ahead });
  });

  it("is the latest answer's: a time kept before is replaced, and taken out by an answer with none", async () => {
    const api = await apiThatAnswers(listAt(Date.now() - day, invoice));
    await api.visit();

    await api.answers(listAt(Date.now() + day, invoice));
    const later = await api.visit();
    expect(later.ahead).toBeGreaterThan(day - slack);
    await api.answers(drop);
    expect((await api.visit()).ahead).toBe(later.ahead);

    await api.answers(list(invoice));
    expect(await api.visit()).toEqual({ flows: [invoice], from: "api" });
    expect(kept()).toEqual({ key, at: expect.any(Number) as number, flows: [invoice] });
    await api.answers(drop);
    expect(await api.visit()).toEqual({ flows: [invoice], from: "kept" });
  });

  it.each<{ case: string; body: string }>([
    { case: "nothing, said as null, which would count as 1970", body: '{"flows":[],"now":null}' },
    { case: "a date as text", body: '{"flows":[],"now":"2027-03-01T09:00:00Z"}' },
    { case: "digits as text", body: '{"flows":[],"now":"1803891600000"}' },
    { case: "a number past any a clock holds", body: '{"flows":[],"now":1e999}' },
    { case: "true", body: '{"flows":[],"now":true}' },
    { case: "a list", body: '{"flows":[],"now":[1803891600000]}' },
  ])(
    "is no time where it is no number, and the flows play all the same: $case",
    async ({ body }) => {
      const api = await apiThatAnswers({ status: 200, body });

      const loaded = await api.visit();
      await api.answers(drop);
      const offline = await api.visit();

      expect(loaded).toEqual({ flows: [], from: "api" });
      expect("ahead" in loaded).toBe(false);
      expect(offline).toEqual({ flows: [], from: "kept" });
      expect("ahead" in offline).toBe(false);
    },
  );

  it.each([
    { case: "the API's time is text", time: { now: "a day ago", at: 1 } },
    { case: "the API's time is null", time: { now: null, at: 1 } },
    { case: "the API's time is true", time: { now: true, at: 1 } },
    { case: "when it was given is text", time: { now: 1, at: "then" } },
    { case: "when it was given is null", time: { now: 1, at: null } },
    { case: "when it was given is missing", time: { now: 1 } },
  ])("is no time where what was kept of it is not two numbers: $case", async ({ time }) => {
    const api = await apiThatAnswers(drop);
    const store = holding(JSON.stringify({ key, flows: [invoice], ...time }));

    const loaded = await api.visit(key, { store });

    expect(loaded).toEqual({ flows: [invoice], from: "kept" });
    expect("ahead" in loaded).toBe(false);
  });

  it("is kept as the API gave it, beside the flows: one number more in what the browser holds", async () => {
    const store = holding();
    const api = await apiThatAnswers(listAt(1_804_248_000_000, invoice));

    await api.visit(key, { store });

    expect(JSON.parse(store.held() ?? "null")).toEqual({
      flows: [invoice],
      now: 1_804_248_000_000,
      key,
      at: expect.any(Number) as number,
    });
  });

  it("is never read from an answer in place of the key the answer is kept under", async () => {
    // An answer that holds a key and a time of its own keeps neither.
    const store = holding();
    const before = Date.now();
    const api = await apiThatAnswers({
      status: 200,
      body: JSON.stringify({ flows: [invoice], key: "another-app", at: 1, from: "kept" }),
    });

    expect(await api.visit(key, { store })).toEqual({ flows: [invoice], from: "api" });

    const held = JSON.parse(store.held() ?? "null") as { key: string; at: number };
    expect(held.key).toBe(key);
    expect(held.at).toBeGreaterThanOrEqual(before);
    await api.answers(drop);
    expect(await api.visit(key, { store })).toEqual({ flows: [invoice], from: "kept" });
  });
});

// An app's flows run to tens of kilobytes, and a page asks for them at
// every load and each minute it stays open. So the API names each list it
// sends, and a page that says the name of the one it has is sent the name
// alone (answer.ts).
describe("the address the API is asked at", () => {
  /**
   * A page whose requests are counted, and answered here or failed as a
   * blocked one fails, so that none leaves the machine.
   */
  async function countingPage(answers = true) {
    const { window } = await page();
    const asked: URL[] = [];
    window.fetch = (input) => {
      asked.push(new URL(input instanceof window.Request ? input.url : String(input)));
      return answers
        ? Promise.resolve(new window.Response(JSON.stringify({ flows: [invoice] })))
        : Promise.reject(new TypeError("Failed to fetch"));
    };
    return { window, asked };
  }

  it("is odux's own, flows.odux.app, where the page gives none", async () => {
    const { window, asked } = await countingPage();

    const loaded = await loadFlows(window, { key }, { store: null });

    expect(asked.map((url) => url.origin + url.pathname)).toEqual([
      "https://flows.odux.app/v1/flows",
    ]);
    expect(asked[0]?.searchParams.get("key")).toBe(key);
    expect(loaded).toEqual({ flows: [invoice], from: "api" });
  });

  it("is the customer's where the page gives one, and odux's is asked nothing", async () => {
    const { window, asked } = await countingPage();

    const loaded = await loadFlows(
      window,
      { key, api: "https://app.example/odux" },
      { store: null },
    );

    expect(asked.map((url) => url.origin + url.pathname)).toEqual([
      "https://app.example/odux/v1/flows",
    ]);
    expect(loaded).toEqual({ flows: [invoice], from: "api" });
  });

  it("is the customer's alone: a request that fails there isn't made again at odux's", async () => {
    const { window, asked } = await countingPage(false);

    const loaded = await loadFlows(
      window,
      { key, api: "https://app.example/odux" },
      { store: null },
    );

    expect(asked.map((url) => url.origin)).toEqual(["https://app.example"]);
    expect(loaded).toEqual({ flows: [], from: "kept" });
  });
});

describe("the name the API gives a list of flows", () => {
  /** A store that counts how often it was written to. */
  function counting() {
    const store = holding();
    let writes = 0;
    return {
      ...store,
      setItem: (name: string, value: string) => {
        writes += 1;
        store.setItem(name, value);
      },
      writes: () => writes,
    };
  }
  const have = (asked: { readonly search: string } | undefined): string | null =>
    new URLSearchParams(asked?.search).get("have");

  it("is kept with the flows, as the API gave it", async () => {
    const store = holding();
    const api = await apiThatAnswers(listWith({ version: "5f2a9c1e0b7d4a63" }, invoice));

    await api.visit(key, { store });

    expect(JSON.parse(store.held() ?? "null")).toEqual({
      key,
      at: expect.any(Number) as number,
      version: "5f2a9c1e0b7d4a63",
      flows: [invoice],
    });
  });

  it("is said with the next request, after the key and the versions", async () => {
    const store = holding();
    const api = await apiThatAnswers(listWith({ version: "5f2a9c1e0b7d4a63" }, invoice));

    await api.visit(key, { store });
    await api.visit(key, { store });

    expect((await api.asked()).map(({ search }) => search)).toEqual([
      `?key=${key}&schema=${String(schemaVersion)}&capture=${String(captureVersion)}`,
      `?key=${key}&schema=${String(schemaVersion)}&capture=${String(captureVersion)}&have=5f2a9c1e0b7d4a63`,
    ]);
  });

  it("is said whole, whatever letters the API made it of", async () => {
    const store = holding();
    const name = "a b&c=d/%?#+";
    const api = await apiThatAnswers(listWith({ version: name }, invoice));

    await api.visit(key, { store });
    await api.visit(key, { store });

    expect(have((await api.asked()).at(-1))).toBe(name);
  });

  it("alone, where it is the page's own, is the API's answer with the flows the page has", async () => {
    const store = counting();
    const api = await apiThatAnswers(listWith({ version: "v1" }, invoice, team));
    await api.visit(key, { store });
    const held = store.held();

    await api.answers(stillThe("v1"));

    expect(await api.visit(key, { store })).toEqual({ flows: [invoice, team], from: "api" });
    // Nothing is written again: what is kept is already those flows.
    expect(store.writes()).toBe(1);
    expect(store.held()).toBe(held);
  });

  it("alone, gives the API's time as it is now for the flows the page has", async () => {
    const store = holding();
    const day = 86_400_000;
    const api = await apiThatAnswers(listWith({ version: "v1", now: Date.now() }, invoice));
    await api.visit(key, { store });

    await api.answers(stillThe("v1", { now: Date.now() + day }));
    const { ahead } = await api.visit(key, { store });

    expect(ahead).toBeGreaterThan(day - 60_000);
    expect(ahead).toBeLessThan(day + 60_000);
  });

  it.for(['"v2"', '"V1"', '"v1 "', '" v1"', '""', "1", "null", "true", '["v1"]', '{"0":"v1"}'])(
    "alone, where it is %s and the page's is v1, is a request that failed: the kept flows play",
    async (version) => {
      const store = counting();
      const api = await apiThatAnswers(listWith({ version: "v1" }, invoice));
      await api.visit(key, { store });

      await api.answers({ status: 200, body: `{"version":${version}}` });

      expect(await api.visit(key, { store })).toEqual({ flows: [invoice], from: "kept" });
      expect(store.writes()).toBe(1);
    },
  );

  it("alone, on a first visit, is a request that failed: there are no flows it could mean", async () => {
    const api = await apiThatAnswers(stillThe("v1"));

    expect(await api.visit(key, { store: holding() })).toEqual({ flows: [], from: "kept" });
  });

  it("with flows, is what the page has from then on, though it is the name the page said", async () => {
    const store = counting();
    const api = await apiThatAnswers(listWith({ version: "v1" }, invoice));
    await api.visit(key, { store });

    await api.answers(listWith({ version: "v1" }, team));

    expect(await api.visit(key, { store })).toEqual({ flows: [team], from: "api" });
    expect(store.writes()).toBe(2);
    expect(JSON.parse(store.held() ?? "null")).toMatchObject({ version: "v1", flows: [team] });
  });

  it("with flows, takes the place of the one kept before, and is the one said next", async () => {
    const store = holding();
    const api = await apiThatAnswers(listWith({ version: "v1" }, invoice));
    await api.visit(key, { store });
    await api.answers(listWith({ version: "v2" }, invoice, team));
    await api.visit(key, { store });

    await api.visit(key, { store });

    expect((await api.asked()).map(have)).toEqual([null, "v1", "v2"]);
  });

  it("is gone with the flows it named, where the next answer has none: nothing is said after that", async () => {
    const store = holding();
    const api = await apiThatAnswers(listWith({ version: "v1" }, invoice));
    await api.visit(key, { store });
    await api.answers(list(invoice));
    await api.visit(key, { store });

    await api.visit(key, { store });

    expect((await api.asked()).map(have)).toEqual([null, "v1", null]);
    expect(JSON.parse(store.held() ?? "null")).not.toHaveProperty("version");
  });

  it.for(['""', "0", "null", "false"])(
    "isn't said where the API gave %s for it, which names nothing",
    async (version) => {
      const store = holding();
      const api = await apiThatAnswers({
        status: 200,
        body: `{"flows":[],"version":${version}}`,
      });

      await api.visit(key, { store });
      await api.visit(key, { store });

      expect((await api.asked()).map(have)).toEqual([null, null]);
    },
  );

  it("isn't said for another key's flows, which this key is never sent in place of its own", async () => {
    const store = holding();
    const api = await apiThatAnswers(listWith({ version: "v1" }, invoice));
    await api.visit("pk_test_staging", { store });

    await api.answers(stillThe("v1"));

    expect(await api.visit(key, { store })).toEqual({ flows: [], from: "kept" });
    expect(have((await api.asked()).at(-1))).toBeNull();
  });

  it("isn't said by a page that keeps nothing, which is sent its flows each time", async () => {
    const api = await apiThatAnswers(listWith({ version: "v1" }, invoice));

    await api.visit(key, { store: null });
    await api.visit(key, { store: null });

    expect((await api.asked()).map(have)).toEqual([null, null]);
  });

  it("is said as text where what is kept of it is a number, and only that number comes back as it", async () => {
    const store = holding();
    const api = await apiThatAnswers(listWith({ version: 7 }, invoice));
    await api.visit(key, { store });

    await api.answers({ status: 200, body: '{"version":"7"}' });
    expect(await api.visit(key, { store })).toEqual({ flows: [invoice], from: "kept" });
    await api.answers({ status: 200, body: '{"version":7}' });
    expect(await api.visit(key, { store })).toEqual({ flows: [invoice], from: "api" });

    expect((await api.asked()).map(have)).toEqual([null, "7", "7"]);
  });
});

describe("what the browser keeps under odux's entry", () => {
  it.each([
    { case: "text that isn't JSON", held: "{" },
    { case: "JSON that is no object", held: "null" },
    { case: "no list of flows", held: JSON.stringify({ key, at: 1, flows: "first-invoice" }) },
    { case: "a list with no key", held: JSON.stringify({ at: 1, flows: [invoice] }) },
    { case: "a list alone", held: JSON.stringify([invoice]) },
  ])("plays nothing where it is $case, and nothing is thrown", async ({ held }) => {
    const api = await apiThatAnswers(drop);

    expect(await api.visit(key, { store: holding(held) })).toEqual({ flows: [], from: "kept" });
  });

  it("is the key, when the API answered, and the flows as it gave them: nothing of the user", async () => {
    const store = holding();
    const api = await apiThatAnswers(list(invoice));

    await api.visit(key, { store });

    expect(Object.keys(JSON.parse(store.held() ?? "null") as object).sort()).toEqual([
      "at",
      "flows",
      "key",
    ]);
  });
});
