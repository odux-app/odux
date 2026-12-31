import { captureVersion } from "@odux/engine-web";
import { schemaVersion } from "@odux/flow-schema/values";
import { beforeEach, describe, expect, it, onTestFinished } from "vitest";
import { apiThatAnswers, drop, list } from "../../test/answers.ts";
import { flowOf, welcome } from "../../test/guide.ts";
import {
  answered,
  appPage,
  forget,
  hosts,
  install,
  key,
  ran,
  runtimeTag,
  scripts,
  showing,
  started,
  tagOn,
  type Watched,
} from "../../test/installed.ts";
import { open, settle, type Page } from "../../test/page.ts";
import { installedPage, snippetFolder, tamperedFolder } from "../../test/where.ts";
import { endedKey } from "../progress/ended.ts";
import { handoffOn } from "./handoff.ts";
import type { Built } from "./built.ts";
import { load } from "./loader.ts";
import { key as placeKey } from "../progress/progress.ts";

// The loader as the build makes it (snippet/build.ts), loaded by a script
// tag on a page of a customer's app, as a customer installs it. The files
// come from the test server, which stands in for odux's host and its API.

const invoice = flowOf("first-invoice", [welcome]);
const team = flowOf("invite-team", [welcome]);

beforeEach(() => {
  forget();
  onTestFinished(forget);
});

/** Every file the page has asked for since it loaded, by its folder and name. */
const fetched = (page: Page): string[] =>
  page.window.performance
    .getEntriesByType("resource")
    .map(({ name }) => new URL(name).pathname.split("/").slice(-2).join("/"));

describe("a page whose user has no flow", () => {
  it("loads the loader, makes one request and loads nothing else", async () => {
    const api = await apiThatAnswers(list());
    const { page, thrown } = await appPage();

    await install(page, { api: api.api });
    await answered(page);

    expect(await api.asked()).toHaveLength(1);
    expect(scripts(page)).toEqual(["loader.js"]);
    expect(fetched(page)).toEqual(["snippet/loader.js", "v1/flows"]);
    expect(hosts(page)).toBe(0);
    expect(handoffOn(page.window)?.started).toBeUndefined();
    expect(thrown).toEqual([]);
  });

  it("asks with the install key, the highest schemaVersion the runtime plays, the version of the capture rules its engine reads and the engine's version, and sends no cookie", async () => {
    const api = await apiThatAnswers(list());
    const { page } = await appPage();
    page.document.cookie = "session=4f2a; path=/";
    onTestFinished(() => {
      page.document.cookie = "session=; path=/; max-age=0";
    });

    await install(page, { api: api.api });
    await answered(page);

    const [asked] = await api.asked();
    expect(asked?.cookie).toBeNull();
    const search = new URLSearchParams(asked?.search);
    expect(Object.fromEntries(search)).toEqual({
      key,
      schema: String(schemaVersion),
      capture: String(captureVersion),
      // A version as a package has it. That it is the engine's own is the build's test.
      engine: expect.stringMatching(/^\d+\.\d+\.\d+$/) as string,
    });
  });

  it.for([
    {
      case: "they completed the only one",
      ended: { completed: ["first-invoice"], dismissed: [] },
      flows: [invoice],
    },
    {
      case: "they closed the only one",
      ended: { completed: [], dismissed: ["first-invoice"] },
      flows: [invoice],
    },
    {
      case: "they completed one and closed the other",
      ended: { completed: ["invite-team"], dismissed: ["first-invoice"] },
      flows: [invoice, team],
    },
  ])(
    "because $case: an ended flow never starts again, so the runtime isn't loaded for it",
    async ({ ended, flows }) => {
      localStorage.setItem(endedKey, JSON.stringify(ended));
      const api = await apiThatAnswers(list(...flows));
      const { page, thrown } = await appPage();

      await install(page, { api: api.api });
      await answered(page);

      expect(scripts(page)).toEqual(["loader.js"]);
      expect(hosts(page)).toBe(0);
      expect(thrown).toEqual([]);
    },
  );

  it("loads the runtime for one flow they haven't ended, among ones they have", async () => {
    localStorage.setItem(endedKey, JSON.stringify({ completed: ["first-invoice"], dismissed: [] }));
    const api = await apiThatAnswers(list(invoice, team));
    const { page } = await appPage();

    await install(page, { api: api.api });
    const running = await started(page);

    expect((await running.player)?.at).toEqual({ flow: "invite-team", step: "welcome" });
  });

  it.for([
    { case: "text that isn't JSON", kept: "{" },
    { case: "a list", kept: "[]" },
    { case: "ids that aren't text", kept: '{"completed":[1,null],"dismissed":{}}' },
  ])("loads the runtime where what the browser keeps of ended flows is $case", async ({ kept }) => {
    localStorage.setItem(endedKey, kept);
    const api = await apiThatAnswers(list(invoice));
    const { page, thrown } = await appPage();

    await install(page, { api: api.api });
    const running = await started(page);

    expect((await running.player)?.at).toEqual({ flow: "first-invoice", step: "welcome" });
    expect(thrown).toEqual([]);
  });
});

describe("a page whose user has a flow", () => {
  it("loads the runtime, and the flow plays", async () => {
    const api = await apiThatAnswers(list(invoice));
    const { page, thrown } = await appPage();

    await install(page, { api: api.api });
    const running = await started(page);

    expect(await running.flows).toEqual({ flows: [invoice], from: "api" });
    expect((await running.player)?.at).toEqual({ flow: "first-invoice", step: "welcome" });
    expect(showing(running)).toEqual(["modal"]);
    expect(scripts(page)).toEqual(["loader.js", "runtime.<hash>.js"]);
    expect(hosts(page)).toBe(1);
    expect(thrown).toEqual([]);
  });

  it("plays a flow with a start date by the API's clock, on a device whose own is a day ahead", async () => {
    const day = 86_400_000;
    // The API's time is a day behind this device's. By the device's clock
    // the first guide went live a day ago, less a minute, and by the API's
    // it has a minute to go.
    const apiNow = Date.now() - day;
    const live = (id: string, from: number) =>
      flowOf(id, [welcome], [{ type: "schedule", from: new Date(from).toISOString() }]);
    const flows = [live("next-week", apiNow + 60_000), live("this-week", apiNow - 60_000)];
    const api = await apiThatAnswers({
      status: 200,
      body: JSON.stringify({ flows, now: apiNow }),
    });
    const { page, thrown } = await appPage();

    await install(page, { api: api.api });
    const running = await started(page);
    const player = await running.player;

    expect(player?.at).toEqual({ flow: "this-week", step: "welcome" });
    expect(player?.heldBack).toMatchObject([{ flow: "next-week", index: 0, when: "before" }]);
    expect(thrown).toEqual([]);
  });

  it("asks the API once: the runtime plays what the loader was given", async () => {
    const api = await apiThatAnswers(list(invoice));
    const { page } = await appPage();

    await install(page, { api: api.api });
    await (
      await started(page)
    ).player;
    await settle();

    expect(await api.asked()).toHaveLength(1);
  });

  it("loads the runtime from beside the loader, held to its hash, and without holding the page up", async () => {
    const api = await apiThatAnswers(list(invoice));
    const { page } = await appPage();

    await install(page, { api: api.api });
    await started(page);

    const tag = runtimeTag(page);
    expect(new URL(tag.src).origin).toBe(location.origin);
    expect(new URL(tag.src).pathname).toMatch(
      new RegExp(`^${snippetFolder}runtime\\.[0-9a-f]{16}\\.js$`),
    );
    expect(tag.crossOrigin).toBe("anonymous");
    expect(tag.async).toBe(true);
    expect(tag.parentElement).toBe(page.document.head);

    // The hash the tag holds is the hash of the bytes the host serves.
    const bytes = await (await fetch(tag.src)).arrayBuffer();
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-384", bytes));
    expect(tag.integrity).toBe(`sha384-${btoa(String.fromCharCode(...hash))}`);
  });

  it("plays for the user the app named before the runtime had loaded", async () => {
    const pro = flowOf(
      "pro-tour",
      [welcome],
      [{ type: "user_attribute", attribute: "plan", operator: "equals", value: "pro" }],
    );
    const api = await apiThatAnswers(list(pro));
    const { page } = await appPage();
    // The app's own line, run before the snippet's tag was even on the page.
    ((page.window as Watched).odux ||= []).push(["identify", { plan: "pro" }]);

    await install(page, { api: api.api });
    const running = await started(page);

    expect((await running.player)?.at).toEqual({ flow: "pro-tour", step: "welcome" });
  });

  it("loads the runtime for a flow the user closed in this tab alone, which it then leaves closed", async () => {
    // A browser that keeps nothing between tabs: the tab knows, the loader doesn't.
    sessionStorage.setItem(placeKey, JSON.stringify({ ended: ["first-invoice"] }));
    const api = await apiThatAnswers(list(invoice));
    const { page } = await appPage();

    await install(page, { api: api.api });
    const running = await started(page);
    await running.player;
    await settle();

    expect(showing(running)).toEqual([]);
  });

  it.for([
    { case: "a flow from a newer odux", flows: [{ ...invoice, schemaVersion: 99 }] },
    { case: "things that are no flow", flows: [null, 5, "first-invoice", []] },
  ])("loads the runtime for $case, which plays nothing and throws nothing", async ({ flows }) => {
    const api = await apiThatAnswers(list(...flows));
    const { page, thrown } = await appPage();

    await install(page, { api: api.api });
    const running = await started(page);

    expect(await running.flows).toEqual({ flows: [], from: "api" });
    expect(await running.player).toBeUndefined();
    expect(showing(running)).toEqual([]);
    expect(thrown).toEqual([]);
  });
});

describe("a runtime file whose bytes don't match the loader's hash", () => {
  it("isn't run, and nothing is thrown into the page", async () => {
    const api = await apiThatAnswers(list(invoice));
    const { page, thrown } = await appPage();

    await install(page, { api: api.api, from: tamperedFolder });
    await handoffOn(page.window)?.flows;
    expect(await ran(runtimeTag(page))).toBe("refused");
    await settle();

    expect((page.window as Watched).oduxTampered).toBeUndefined();
    expect(handoffOn(page.window)?.started).toBeUndefined();
    expect(hosts(page)).toBe(0);
    expect(thrown).toEqual([]);
  });

  it("would have run with no hash to hold it to", async () => {
    const api = await apiThatAnswers(list(invoice));
    const { page } = await appPage();
    await install(page, { api: api.api, from: tamperedFolder });
    await handoffOn(page.window)?.flows;
    const refused = runtimeTag(page);
    await ran(refused);

    // The same file, asked for as a tag with no integrity asks.
    const unchecked = page.document.createElement("script");
    unchecked.src = refused.src;
    const done = ran(unchecked);
    page.document.head.append(unchecked);

    expect(await done).toBe("ran");
    expect((page.window as Watched).oduxTampered).toBe(true);
  });
});

describe("the API can't be asked", () => {
  it("loads the runtime for the flows its last answer left, and they play", async () => {
    const api = await apiThatAnswers(list(invoice));
    const first = await appPage();
    await install(first.page, { api: api.api });
    await started(first.page);

    await api.answers(drop);
    const { page, thrown } = await appPage();
    await install(page, { api: api.api });
    const running = await started(page);

    expect(await running.flows).toEqual({ flows: [invoice], from: "kept" });
    expect((await running.player)?.at).toEqual({ flow: "first-invoice", step: "welcome" });
    expect(thrown).toEqual([]);
  });

  it("loads nothing where no answer was ever kept", async () => {
    const api = await apiThatAnswers(drop);
    const { page, thrown } = await appPage();

    await install(page, { api: api.api });
    await answered(page);

    expect(scripts(page)).toEqual(["loader.js"]);
    expect(hosts(page)).toBe(0);
    expect(thrown).toEqual([]);
  });

  it("loads nothing where the kept flows are another key's", async () => {
    const api = await apiThatAnswers(list(invoice));
    const first = await appPage();
    await install(first.page, { api: api.api, key: "pk_test_staging" });
    await started(first.page);

    await api.answers(drop);
    const { page } = await appPage();
    await install(page, { api: api.api });
    await answered(page);

    expect(scripts(page)).toEqual(["loader.js"]);
  });
});

describe("a snippet pasted twice", () => {
  it("asks once, loads one runtime and mounts one host", async () => {
    const api = await apiThatAnswers(list(invoice));
    const { page, thrown } = await appPage();

    await install(page, { api: api.api });
    await install(page, { api: api.api });
    const running = await started(page);
    await running.player;
    await settle();

    expect(await api.asked()).toHaveLength(1);
    expect(scripts(page)).toEqual(["loader.js", "loader.js", "runtime.<hash>.js"]);
    expect(hosts(page)).toBe(1);
    expect(showing(running)).toEqual(["modal"]);
    expect(thrown).toEqual([]);
  });

  it("does so when both tags are on the page before either has loaded", async () => {
    const api = await apiThatAnswers(list(invoice));
    const { page } = await appPage();
    const tags = [tagOn(page, { api: api.api }), tagOn(page, { api: api.api })];
    const both = Promise.all(tags.map(ran));

    page.document.head.append(...tags);
    await both;
    const running = await started(page);
    await running.player;
    await settle();

    expect(await api.asked()).toHaveLength(1);
    expect(scripts(page).filter((name) => name.startsWith("runtime."))).toHaveLength(1);
    expect(hosts(page)).toBe(1);
  });

  it("starts one runtime where the runtime's own file is on the page twice", async () => {
    const api = await apiThatAnswers(list(invoice));
    const { page, thrown } = await appPage();
    await install(page, { api: api.api });
    const running = await started(page);
    await running.player;

    const again = page.document.createElement("script");
    again.src = runtimeTag(page).src;
    const done = ran(again);
    page.document.head.append(again);

    expect(await done).toBe("ran");
    await settle();
    expect(handoffOn(page.window)?.started).toBe(running);
    expect(hosts(page)).toBe(1);
    expect(showing(running)).toEqual(["modal"]);
    expect(thrown).toEqual([]);
  });
});

describe("the tag", () => {
  it.for([
    { case: "no install key", key: null },
    { case: "an empty install key", key: "" },
  ])("with $case asks nothing and loads nothing", async ({ key: given }) => {
    const api = await apiThatAnswers(list(invoice));
    const { page, thrown } = await appPage();

    await install(page, { api: api.api, key: given });
    await settle();

    expect(await api.asked()).toEqual([]);
    expect(handoffOn(page.window)).toBeUndefined();
    expect(scripts(page)).toEqual(["loader.js"]);
    expect(thrown).toEqual([]);
  });

  it("with no address for the API asks the host the loader came from", async () => {
    const { page } = await appPage();
    const asked: string[] = [];
    page.window.fetch = (input) => {
      asked.push(input instanceof page.window.Request ? input.url : String(input));
      return Promise.resolve(new page.window.Response(JSON.stringify({ flows: [] })));
    };

    await install(page);
    await answered(page);

    expect(asked).toHaveLength(1);
    expect(asked[0]?.split("?")[0]).toBe(`${location.origin}/v1/flows`);
  });

  // The loader's own function from here on, for what no tag on a page can be.
  const built: Built = {
    file: "runtime.0123456789abcdef.js",
    integrity: "sha384-oqVuAfXRKap7fdgcCY5uykM6+R9GqQ8K/uxy9rx7HNQlGYl1kPzQho1wx4JwY8wC",
    engine: "1.2.3",
  };

  /** A page whose every request is counted and answered with one flow. */
  async function countingPage() {
    const { page, thrown } = await appPage();
    const asked: string[] = [];
    page.window.fetch = (input) => {
      asked.push(input instanceof page.window.Request ? input.url : String(input));
      return Promise.resolve(new page.window.Response(JSON.stringify({ flows: [invoice] })));
    };
    return { page, thrown, asked };
  }

  it("that isn't there, as where the loader was bundled into the app's own code: nothing is asked or thrown", async () => {
    const { page, thrown, asked } = await countingPage();

    await load(page.window, null, built);

    expect(asked).toEqual([]);
    expect(handoffOn(page.window)).toBeUndefined();
    expect(thrown).toEqual([]);
  });

  it("with no address of its own, as an inline script has none: nothing is asked or thrown", async () => {
    const { page, thrown, asked } = await countingPage();
    const inline = page.document.createElement("script");
    inline.dataset.oduxKey = key;
    inline.dataset.oduxApi = "https://flows.example";

    await load(page.window, inline, built);
    await settle();

    expect(asked).toEqual([]);
    expect(handoffOn(page.window)).toBeUndefined();
    expect(scripts(page)).toEqual([]);
    expect(thrown).toEqual([]);
  });

  it.for(["https://flows.example/", "https://flows.example//", "https://flows.example"])(
    "whose address for the API is %s asks https://flows.example/v1/flows",
    async (address) => {
      const { page, asked } = await countingPage();

      await load(page.window, tagOn(page, { api: address }), built);

      expect(asked.map((each) => each.split("?")[0])).toEqual(["https://flows.example/v1/flows"]);
      expect(handoffOn(page.window)?.api).toBe("https://flows.example");
    },
  );

  it("that a tag manager took off the page once it ran still gets its runtime", async () => {
    const { page, asked } = await countingPage();
    const tag = tagOn(page, { api: "https://flows.example" });
    // Never added to the page: what it would load is asked for all the same.
    await load(page.window, tag, built);

    expect(asked).toEqual([
      `https://flows.example/v1/flows?key=${key}&schema=${String(schemaVersion)}&capture=${String(captureVersion)}&engine=1.2.3`,
    ]);
    const runtime = runtimeTag(page);
    expect(runtime.src).toBe(`${location.origin}${snippetFolder}runtime.0123456789abcdef.js`);
    expect(runtime.integrity).toBe(built.integrity);
    expect(runtime.parentElement).toBe(page.document.head);
  });
});

describe("a page whose own elements have odux's names", () => {
  it("still gets its guide: no element's id can take the place of what the loader leaves", async () => {
    const api = await apiThatAnswers(list(invoice));
    const { page, thrown } = await appPage();
    // A window names every element that has an id, and a form names its controls.
    page.document.body.insertAdjacentHTML(
      "beforeend",
      '<form id="odux.loader"><input name="flows" /><input name="started" /></form>',
    );
    expect("odux.loader" in page.window).toBe(true);

    await install(page, { api: api.api });
    const running = await started(page);

    expect((await running.player)?.at).toEqual({ flow: "first-invoice", step: "welcome" });
    expect(await api.asked()).toHaveLength(1);
    expect(thrown).toEqual([]);
  });
});

// A browser below the floor (floor.ts), made of the one the test runs in.
// The browsers the tests have are all current, so the page's window has what
// the check reads taken away before the tag goes in, and is then a window
// that lacks it as an older browser's does. The loader is the file the build
// makes, run in that window by the page's own tag.
describe("a browser below the floor", () => {
  /** What the page's console is told as an error or a warning, from here on. */
  function toldTo(page: Page): unknown[][] {
    const told: unknown[][] = [];
    for (const level of ["error", "warn"] as const) {
      page.window.console[level] = (...words: unknown[]) => {
        told.push(words);
      };
    }
    return told;
  }

  it.for([
    {
      lacks: "stylesheets a document adopts, as Safari before 16.4 and Firefox before 101",
      takeAway: (page: Page) =>
        delete (page.window.Document.prototype as { adoptedStyleSheets?: unknown })
          .adoptedStyleSheets,
    },
    {
      lacks: "Array.prototype.at, as Chrome and Edge before 92",
      takeAway: (page: Page) => delete (page.window.Array.prototype as { at?: unknown }).at,
    },
  ])(
    "with no $lacks: asks the API nothing, loads nothing and says nothing",
    async ({ takeAway }) => {
      // A flow this user would see: the same page with nothing taken away plays it (above).
      const api = await apiThatAnswers(list(invoice));
      const { page, thrown } = await appPage();
      const told = toldTo(page);
      expect(takeAway(page)).toBe(true);

      await install(page, { api: api.api });
      await settle();

      expect(await api.asked()).toEqual([]);
      expect(scripts(page)).toEqual(["loader.js"]);
      expect(fetched(page)).toEqual(["snippet/loader.js"]);
      expect(hosts(page)).toBe(0);
      expect(handoffOn(page.window)).toBeUndefined();
      expect(thrown).toEqual([]);
      expect(told).toEqual([]);
    },
  );
});

describe("under a Content Security Policy", () => {
  /** The customer's page with the snippet in its `<head>`, served under a policy (test/pages.ts). */
  const installed = (api: string, policy: "host" | "nonce"): Promise<Page> =>
    open({ url: `${installedPage}?policy=${policy}&key=${key}&api=${encodeURIComponent(api)}` });

  it.for([
    {
      case: "that allows scripts from odux's host and requests to it, and nothing else",
      policy: "host" as const,
    },
    {
      case: "that allows scripts by nonce alone: the runtime's tag carries the loader's",
      policy: "nonce" as const,
    },
  ])("$case, the flow plays and nothing is refused", async ({ policy }) => {
    const api = await apiThatAnswers(list(invoice));

    const page = await installed(api.api, policy);
    const running = await started(page);

    expect((await running.player)?.at).toEqual({ flow: "first-invoice", step: "welcome" });
    expect(showing(running)).toEqual(["modal"]);
    await settle();
    expect((page.window as Watched).oduxRefused).toEqual([]);
    expect((page.window as Watched).oduxThrown).toEqual([]);
  });

  it("refuses an inline script and a style element on that page, so the policy is a real one", async () => {
    const api = await apiThatAnswers(list());
    const page = await installed(api.api, "host");

    const script = page.document.createElement("script");
    script.textContent = "window.inlineScriptRan = true;";
    const style = page.document.createElement("style");
    style.textContent = "#text { color: rgb(255, 0, 0); }";
    page.document.head.append(script, style);

    await expect
      .poll(() => (page.window as Watched).oduxRefused?.map((what) => what.split(" ")[0]).sort())
      .toEqual(["script-src-elem", "style-src-elem"]);
  });

  it("with no flow to show loads nothing more under it", async () => {
    const api = await apiThatAnswers(list());

    const page = await installed(api.api, "host");
    await answered(page);

    expect(scripts(page)).toEqual(["watch.js", "loader.js"]);
    expect(hosts(page)).toBe(0);
    expect((page.window as Watched).oduxRefused).toEqual([]);
    expect((page.window as Watched).oduxThrown).toEqual([]);
  });
});
