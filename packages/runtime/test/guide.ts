// What the player's tests share: a small app's page, flows made from its
// controls as an author's picks would make them, and what a test reads of a
// guide being played.
import { captureFingerprint } from "@odux/engine-web";
import type {
  BeaconStep,
  Flow,
  ModalStep,
  Step,
  TargetingRule,
  TooltipStep,
} from "@odux/flow-schema";
import { onTestFinished, vi } from "vitest";
import { mountHost } from "../src/ui/host.ts";
import { play, type PlayOptions, type Player } from "../src/player/player.ts";
import { html, laidOut, open, type Page } from "./page.ts";
import { flush } from "./step.ts";

/**
 * An app's page: a sidebar, a toolbar and a panel further down, each with a
 * control a step can point at, and room for a tooltip beside every one.
 */
export const app = `
  <nav aria-label="Main" style="position: absolute; left: 0; top: 0; width: 200px; padding: 16px">
    <a id="invoices" href="#invoices">Invoices</a>
    <a id="customers" href="#customers">Customers</a>
  </nav>
  <main style="position: absolute; left: 280px; top: 120px">
    <h1 id="heading">Invoices</h1>
    <div id="toolbar" role="toolbar" aria-label="Invoices">
      <button id="new"><span id="plus">+</span> New invoice</button>
      <button id="export">Export</button>
    </div>
    <section aria-label="Team" style="margin-top: 200px">
      <button id="invite">Invite a teammate</button>
    </section>
  </main>`;

/**
 * Opens the app's page. Its links are a router's: a click on one changes the
 * page without loading another, as a single-page app's do.
 */
export async function openApp(body = app, css = flush): Promise<Page> {
  const page = await open({ html: html(css, body) });
  page.document.addEventListener("click", (event) => {
    if (event.target instanceof page.window.Element && event.target.closest("a")) {
      event.preventDefault();
    }
  });
  return page;
}

/** Where the app's page is served with an address of its own (pages.ts). */
export const appHome = "/odux-test-pages/app";

/**
 * Opens the app's page at one of its addresses, `/invoices?status=open`,
 * for what reads the address: a page written into an iframe has none. Its
 * server answers every route with the one page, as a single-page app's does.
 */
export async function openAppAt(address: string): Promise<Page> {
  return drawApp(await open({ url: appHome + address }));
}

/** Loads the app's page again at the address it is on, as the user's reload does. */
export async function reloadApp(page: Page): Promise<Page> {
  const frame = page.window.frameElement;
  if (!(frame instanceof HTMLIFrameElement)) throw new Error("The page is in no iframe.");
  const loaded = new Promise((resolve) => {
    frame.addEventListener("load", resolve, { once: true });
  });
  page.window.location.reload();
  await loaded;
  const { contentWindow, contentDocument } = frame;
  if (!contentWindow || !contentDocument) throw new Error("The page's frame has no document.");
  // A page loaded again is a new page, to be laid out again.
  await laidOut(contentDocument);
  return drawApp({
    window: contentWindow as Window & typeof globalThis,
    document: contentDocument,
  });
}

/** Draws the app on a page its server sent empty, as the app's script does when it starts. */
function drawApp(page: Page): Page {
  const style = page.document.createElement("style");
  style.textContent = flush;
  page.document.head.append(style);
  page.document.body.innerHTML = app;
  page.document.addEventListener("click", (event) => {
    if (event.target instanceof page.window.Element && event.target.closest("a")) {
      event.preventDefault();
    }
  });
  return page;
}

/**
 * What the app's router does on a link's click: a new address with no page
 * load, then the page drawn again.
 */
export function routeTo(page: Page, address: string): void {
  page.window.history.pushState(null, "", appHome + address);
  the(page, "heading").replaceWith(the(page, "heading").cloneNode(true));
}

/** A control of the page, by its id. */
export function the(page: Page, id: string): HTMLElement {
  const element = page.document.getElementById(id);
  if (!element) throw new Error(`The page has no #${id}.`);
  return element;
}

/** A tooltip step on a control of the page, with its fingerprint captured as a pick would. */
export const tooltipOn = (
  page: Page,
  id: string,
  more: Partial<TooltipStep> = {},
): TooltipStep => ({
  type: "tooltip",
  id,
  body: `This is ${id}.`,
  target: captureFingerprint(the(page, id)),
  ...more,
});

export const beaconOn = (page: Page, id: string, more: Partial<BeaconStep> = {}): BeaconStep => ({
  type: "beacon",
  id,
  body: `This is ${id}.`,
  target: captureFingerprint(the(page, id)),
  ...more,
});

export const welcome: ModalStep = {
  type: "modal",
  id: "welcome",
  title: "Welcome to Pennywell",
  body: "Let's look around.",
};

export const flowOf = (
  id: string,
  steps: readonly Step[],
  targeting: readonly TargetingRule[] = [],
): Flow => ({
  schemaVersion: 1,
  id,
  name: id,
  targeting: [...targeting],
  steps: [...steps],
});

/** A store that lives as long as the test, as the tab's storage lives as long as the tab. */
export function memory(held: string | null = null) {
  return {
    getItem: () => held,
    setItem: (_: string, value: string) => {
      held = value;
    },
    /** What the player has kept in it. */
    kept: (): unknown => (held === null ? undefined : (JSON.parse(held) as unknown)),
  };
}

export interface Playing {
  page: Page;
  player: Player;
  /** The host's root, where the guide is drawn. */
  root: ShadowRoot;
  /** Each step the player said was on screen, in order, and undefined once the guide ended. */
  seen: (string | undefined)[];
}

/**
 * Plays these flows on the page, with a store of its own for the user's
 * place and another for the flows they have ended. Stopped when the test
 * ends.
 */
export function playOn(page: Page, flows: readonly unknown[], options: PlayOptions = {}): Playing {
  const host = mountHost(page.document);
  const seen: (string | undefined)[] = [];
  const player = play(host, flows, {
    store: memory(),
    // Never the browser's own, which every test of this run shares.
    ended: memory(),
    ...options,
    onChange: (at) => {
      seen.push(at?.step);
      options.onChange?.(at);
    },
  });
  onTestFinished(() => {
    player.stop();
  });
  return { page, player, root: host.root, seen };
}

/** What the guide has drawn: the class of each thing in the host's root, in order. */
export function drawn(root: ShadowRoot): string[] {
  return Array.from(root.children, (element) =>
    element.classList.contains("bubble")
      ? (Array.from(element.classList).find((name) => name === "tooltip" || name === "hint") ?? "")
      : (element.classList.item(0) ?? element.localName),
  );
}

/** A button of the step on screen, or a failed test. */
export function button(root: ShadowRoot, name: "next" | "close" | "beacon"): HTMLButtonElement {
  const found = root.querySelector<HTMLButtonElement>(`button.${name}`);
  if (!found) throw new Error(`The step on screen has no ${name} button.`);
  return found;
}

/** The tooltip on screen, or a failed test. */
export function theTooltip(root: ShadowRoot): HTMLElement {
  const tooltip = root.querySelector<HTMLElement>(".tooltip");
  if (!tooltip) throw new Error("No tooltip is on screen.");
  return tooltip;
}

/**
 * Counts what is running that a guide could have started: observers and
 * timers, which the engine starts in this script's own window, and frames
 * asked of that window and of the page's.
 */
export function running(page: Page) {
  // An observer is watching from its latest observe() until its next disconnect().
  const observed = vi.spyOn(MutationObserver.prototype, "observe");
  const disconnected = vi.spyOn(MutationObserver.prototype, "disconnect");
  const latest = (spy: typeof observed | typeof disconnected) => {
    const order = new Map<unknown, number>();
    spy.mock.contexts.forEach((observer, call) => {
      order.set(observer, spy.mock.invocationCallOrder[call] ?? 0);
    });
    return order;
  };
  const observers = (): number => {
    const stopped = latest(disconnected);
    return Array.from(latest(observed)).filter(
      ([observer, started]) => (stopped.get(observer) ?? -1) < started,
    ).length;
  };

  const timers = new Set<unknown>();
  const set = globalThis.setTimeout;
  const clear = globalThis.clearTimeout;
  const setTracked = (run: () => void, after?: number) => {
    const id = set(() => {
      timers.delete(id);
      run();
    }, after);
    timers.add(id);
    return id;
  };
  vi.spyOn(globalThis, "setTimeout").mockImplementation(setTracked);
  vi.spyOn(globalThis, "clearTimeout").mockImplementation((id) => {
    timers.delete(id);
    clear(id);
  });

  const frames = new Set<string>();
  for (const [name, view] of [
    ["script", window],
    ["page", page.window],
  ] as const) {
    const request = view.requestAnimationFrame.bind(view);
    const cancel = view.cancelAnimationFrame.bind(view);
    vi.spyOn(view, "requestAnimationFrame").mockImplementation((run) => {
      const id = request((time) => {
        frames.delete(`${name} ${String(id)}`);
        run(time);
      });
      frames.add(`${name} ${String(id)}`);
      return id;
    });
    vi.spyOn(view, "cancelAnimationFrame").mockImplementation((id) => {
      frames.delete(`${name} ${String(id)}`);
      cancel(id);
    });
  }
  onTestFinished(() => {
    vi.restoreAllMocks();
  });

  return () => ({ observers: observers(), timers: timers.size, frames: frames.size });
}

/** What `running` counts once nothing is left running. */
export const nothing = { observers: 0, timers: 0, frames: 0 };
