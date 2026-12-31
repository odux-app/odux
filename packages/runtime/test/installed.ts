import { expect } from "vitest";
import { endedKey } from "../src/progress/ended.ts";
import { flowsKey } from "../src/flows/answer.ts";
import { handoffOn } from "../src/loader/handoff.ts";
import { hostTag } from "../src/ui/host.ts";
import { key as placeKey } from "../src/progress/progress.ts";
import type { Started } from "../src/start.ts";
import { drawn, openAppAt } from "./guide.ts";
import { settle, type Page } from "./page.ts";
import { snippetFolder } from "./where.ts";

// A page of a customer's app with the snippet installed on it: the loader as
// the build makes it (snippet/build.ts), loaded by a script tag as a customer
// pastes it. The files come from the test server, which stands in for odux's
// host.

/** The install key of the page's tag, where a test gives no other. */
export const key = "pk_live_4f2a";

/** What a test finds on a page's window beside what the page's own code left. */
export type Watched = Window & {
  /** Left by the runtime file whose bytes were changed, where the browser ran it. */
  oduxTampered?: boolean;
  /** What the installed page's policy refused (test/pages.ts). */
  oduxRefused?: string[];
  /** What was thrown into the installed page. */
  oduxThrown?: string[];
  /** What the app says to the snippet (calls.ts). */
  odux?: unknown[];
};

export interface Tag {
  /** The install key, or null for a tag that gives none. */
  readonly key?: string | null;
  /** The API's address, where the tag gives one. */
  readonly api?: string;
  /** The folder the loader is served from. */
  readonly from?: string;
}

/** The snippet's tag, as a customer pastes it. */
export function tagOn(
  page: Page,
  { key: as = key, api, from = snippetFolder }: Tag,
): HTMLScriptElement {
  const tag = page.document.createElement("script");
  tag.async = true;
  tag.src = `${from}loader.js`;
  if (as !== null) tag.dataset.oduxKey = as;
  if (api !== undefined) tag.dataset.oduxApi = api;
  return tag;
}

export const ran = (tag: HTMLScriptElement): Promise<string> =>
  new Promise((resolve) => {
    tag.addEventListener("load", () => {
      resolve("ran");
    });
    tag.addEventListener("error", () => {
      resolve("refused");
    });
  });

/** Adds the snippet's tag to the page and waits until the loader has run. */
export async function install(page: Page, tag: Tag = {}): Promise<void> {
  const added = tagOn(page, tag);
  const done = ran(added);
  page.document.head.append(added);
  await done;
}

/** A page of the customer's app, with everything thrown into it. */
export async function appPage() {
  const page = await openAppAt("/invoices");
  const thrown: unknown[] = [];
  page.window.addEventListener("error", (event) => thrown.push(event.message));
  page.window.addEventListener("unhandledrejection", (event) => thrown.push(event.reason));
  return { page, thrown };
}

/** Waits for the loader's answer, and for the browser to have asked for whatever the loader loads on it. */
export async function answered(page: Page): Promise<void> {
  await handoffOn(page.window)?.flows;
  await settle();
}

/** What the runtime started on the page, once the loader has loaded it. */
export async function started(page: Page): Promise<Started> {
  await expect.poll(() => handoffOn(page.window)?.started, { timeout: 10_000 }).toBeDefined();
  return handoffOn(page.window)?.started as Started;
}

/** The scripts on the page, by file name, with the hash left out of the runtime's. */
export const scripts = (page: Page): string[] =>
  Array.from(
    page.document.scripts,
    (script) =>
      script.src
        .split("/")
        .at(-1)
        ?.replace(/\.[0-9a-f]{16}\./, ".<hash>.") ?? "",
  );

/** The runtime's tag, which the loader added, or a failed test. */
export function runtimeTag(page: Page): HTMLScriptElement {
  const tag = page.document.querySelector<HTMLScriptElement>('script[src*="/runtime."]');
  if (!tag) throw new Error("The loader added no tag for the runtime.");
  return tag;
}

/** How many hosts the page has: one where the runtime started, none where it never ran. */
export const hosts = (page: Page): number => page.document.querySelectorAll(hostTag).length;

/** What the guide has drawn on the page. */
export const showing = (running: Started): string[] => drawn(running.host.root);

export const forget = (): void => {
  localStorage.removeItem(flowsKey);
  localStorage.removeItem(endedKey);
  sessionStorage.removeItem(placeKey);
};
