import { describe, expect, it, onTestFinished } from "vitest";
import { html, open, type Page } from "../../test/page.ts";
import { callsName, takeCalls } from "./calls.ts";
import type { User } from "./targeting.ts";

// What a customer's app says to the snippet, by the one line its own code
// runs: (window.odux ||= []).push(["identify", { … }]). Each test has a page
// of its own, and runs that line there as the app's script would.

/** The app's line, run on its page. */
function say(page: Page, ...call: unknown[]): void {
  const globals = page.window as unknown as Record<string, unknown[] | undefined>;
  (globals[callsName] ??= new page.window.Array<unknown>()).push(call);
}

/** Takes the page's calls as the snippet does, and keeps who the app said its user is, in order. */
function snippetOn(page: Page): User[] {
  const users: User[] = [];
  const stop = takeCalls(page.window, { identify: (user) => users.push(user) });
  onTestFinished(stop);
  return users;
}

const dana = { name: "Dana Whitfield", plan: "pro" };
const kofi = { name: "Kofi Mensah", plan: "free" };

describe("an app that says who its user is", () => {
  it("before the snippet has loaded: the snippet takes it when it starts", async () => {
    const page = await open({ html: html("", "") });
    say(page, "identify", dana);

    expect(snippetOn(page)).toEqual([dana]);
  });

  it("after the snippet has loaded: the same line hands it over at once", async () => {
    const page = await open({ html: html("", "") });
    const users = snippetOn(page);
    expect(users).toEqual([]);

    say(page, "identify", dana);

    expect(users).toEqual([dana]);
  });

  it("more than once, as a single-page app does at each sign-in: each is taken, in order", async () => {
    const page = await open({ html: html("", "") });
    say(page, "identify", dana);
    say(page, "identify", {});
    const users = snippetOn(page);
    say(page, "identify", kofi);

    expect(users).toEqual([dana, {}, kofi]);
  });

  it("through a list it kept hold of: the list the app made is the one the snippet takes from", async () => {
    const page = await open({ html: html("", "") });
    say(page, "identify", dana);
    const list = (page.window as unknown as Record<string, unknown[]>)[callsName];
    const users = snippetOn(page);

    list?.push(["identify", kofi]);

    expect((page.window as unknown as Record<string, unknown>)[callsName]).toBe(list);
    expect(users).toEqual([dana, kofi]);
    // What was taken isn't kept in the page.
    expect(list).toHaveLength(0);
  });
});

describe("what the app passes", () => {
  it("is taken whole each time: an attribute left out is one the user no longer has", async () => {
    const page = await open({ html: html("", "") });
    const users = snippetOn(page);

    say(page, "identify", { name: "Dana Whitfield", plan: "pro", admin: true });
    say(page, "identify", { name: "Dana Whitfield" });

    expect(users.at(-1)).toEqual({ name: "Dana Whitfield" });
  });

  it("keeps text, numbers, and true and false, and nothing else of an attribute", async () => {
    const page = await open({ html: html("", "") });
    const users = snippetOn(page);

    say(page, "identify", {
      name: "Dana Whitfield",
      seats: 5,
      admin: false,
      company: { name: "Whitfield Studio" },
      roles: ["owner"],
      trialEnds: null,
      invited: undefined,
      balance: Number.NaN,
    });

    expect(users).toEqual([{ name: "Dana Whitfield", seats: 5, admin: false }]);
  });

  it.each([
    { case: "nothing", passed: undefined },
    { case: "null, as an app with nobody signed in may", passed: null },
    { case: "text where the attributes go", passed: "Dana Whitfield" },
  ])("says nobody is signed in where it is $case", async ({ passed }) => {
    const page = await open({ html: html("", "") });
    const users = snippetOn(page);

    say(page, "identify", passed);

    expect(users).toEqual([{}]);
  });
});

describe("what the snippet doesn't know", () => {
  it("is ignored and throws nothing into the app: a call a newer app makes, and what is no call", async () => {
    const page = await open({ html: html("", "") });
    say(page, "track", "invoice_sent");
    const users = snippetOn(page);

    expect(() => {
      say(page, "track", "invoice_sent");
      say(page);
      const list = (page.window as unknown as Record<string, unknown[]>)[callsName];
      list?.push("identify", null, 7, { identify: dana });
      say(page, "identify", dana);
    }).not.toThrow();

    expect(users).toEqual([dana]);
  });

  it("takes the list's place where the page has something else under the name, as an element with that id", async () => {
    const page = await open({
      html: html("", `<div id="${callsName}">A section of the page.</div>`),
    });
    // A window names its elements by their ids.
    expect((page.window as unknown as Record<string, unknown>)[callsName]).toBeInstanceOf(
      page.window.HTMLElement,
    );
    const users = snippetOn(page);

    say(page, "identify", dana);

    expect(users).toEqual([dana]);
    expect(page.document.getElementById(callsName)?.textContent).toBe("A section of the page.");
  });
});

describe("a page that keeps the name for itself", () => {
  it("is left as it is: the snippet starts all the same, and hears nothing", async () => {
    const page = await open({ html: html("", "") });
    const own = Object.freeze({ version: 3 });
    Object.defineProperty(page.window, callsName, { value: own, writable: false });
    const users: User[] = [];

    expect(() => {
      onTestFinished(takeCalls(page.window, { identify: (user) => users.push(user) }));
    }).not.toThrow();

    expect((page.window as unknown as Record<string, unknown>)[callsName]).toBe(own);
    expect(users).toEqual([]);
  });
});

describe("once the snippet has stopped", () => {
  it("the list is a plain one again: a call waits in it for the next snippet", async () => {
    const page = await open({ html: html("", "") });
    const first: User[] = [];
    const stop = takeCalls(page.window, { identify: (user) => first.push(user) });
    stop();

    say(page, "identify", dana);

    expect(first).toEqual([]);
    expect(snippetOn(page)).toEqual([dana]);
  });
});
