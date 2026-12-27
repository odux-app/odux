import { schemaVersion } from "@odux/flow-schema/values";
import { beforeEach, describe, expect, it, onTestFinished } from "vitest";
import { apiBase, type Answer, type Asked } from "../test/api.ts";
import { flowOf, welcome } from "../test/guide.ts";
import { html, open, settle, type Page } from "../test/page.ts";
import { flowsKey, loadFlows, type FlowStore, type Loaded } from "./flows.ts";

const key = "pk_live_4f2a";

const invoice = flowOf("first-invoice", [welcome]);
const team = flowOf("invite-team", [welcome]);

/** The API's answer with these flows, under these headers. */
const listUnder = (
  headers: Readonly<Record<string, string>>,
  ...flows: readonly unknown[]
): Answer => ({ status: 200, body: JSON.stringify({ flows }), headers });

/** The API's answer with these flows. */
const list = (...flows: readonly unknown[]): Answer => listUnder({}, ...flows);

/** The connection dropped with nothing sent: what a script sees of a network that is gone. */
const drop: Answer = "drop";

/** An API that gives this answer to every request, until it is told another (test/api.ts). */
async function apiThatAnswers(first: Answer) {
  const api = `${location.origin}${apiBase}${crypto.randomUUID()}`;
  /** From now on it answers this: a flow is published or taken down, or the network goes. */
  const answers = async (answer: Answer): Promise<void> => {
    const written = btoa(JSON.stringify(answer))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replaceAll("=", "");
    await fetch(`${api}/answer/${written}`);
  };
  await answers(first);
  return {
    api,
    answers,
    /** What it has been asked, in order. A browser asks again when a connection drops. */
    asked: async (): Promise<Asked[]> => (await (await fetch(`${api}/asked`)).json()) as Asked[],
    /** A visit to a page of the customer's app that has this API's address and this key. */
    visit: async (as = key, options?: Parameters<typeof loadFlows>[2]): Promise<Loaded> =>
      loadFlows((await page()).window, { key: as, api }, options),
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

  it("the API is asked once, with the install key and the highest schemaVersion this runtime understands", async () => {
    const api = await apiThatAnswers(list(invoice));

    await api.visit("a key&with=its own/marks?");

    expect(await api.asked()).toEqual([
      {
        search: `?key=a%20key%26with%3Dits%20own%2Fmarks%3F&schema=${String(schemaVersion)}`,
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
  const later = { ...invoice, id: "checklist-tour", steps: [{ type: "checklist", id: "start" }] };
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

    expect(Object.keys(JSON.parse(store.held() ?? "null") as object)).toEqual([
      "key",
      "at",
      "flows",
    ]);
  });
});
