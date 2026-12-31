import type { ResolveOutcome } from "@odux/engine-core";
import type { Fingerprint } from "@odux/flow-schema";
import { createElement as h, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { onTestFinished, vi } from "vitest";
import { anchor, type AnchorOptions, type Anchoring } from "../src/anchor/anchor.ts";
import { mount } from "./render.ts";

// Helpers for the anchoring's tests. Each test captures a fingerprint,
// anchors it, changes the page the way an app does, and checks what the
// anchoring reported. An element is named by its data-name, which no signal
// reads, and an abstain by its reason.

export function verdict(outcome: ResolveOutcome<Element>): string | null {
  return outcome.status === "resolved"
    ? outcome.match.candidate.handle.getAttribute("data-name")
    : outcome.reason;
}

/** The element matching `selector` in `root`, or a failed test. */
export function the(selector: string, root: ParentNode = document): Element {
  const found = root.querySelector(selector);
  if (!found) throw new Error(`Nothing matches ${selector}`);
  return found;
}

/**
 * Anchors the fingerprint, records what each change reports, and stops when
 * the test ends. `changes` has each outcome's verdict, and `outcomes` the
 * outcomes themselves, for a test that reads their tier or flag.
 */
export function watch(
  fingerprint: Fingerprint,
  options?: AnchorOptions,
): {
  anchoring: Anchoring;
  changes: (string | null)[];
  outcomes: ResolveOutcome<Element>[];
} {
  const changes: (string | null)[] = [];
  const outcomes: ResolveOutcome<Element>[] = [];
  const anchoring = anchor(
    fingerprint,
    document,
    (outcome) => {
      changes.push(verdict(outcome));
      outcomes.push(outcome);
    },
    options,
  );
  onTestFinished(() => anchoring.stop());
  return { anchoring, changes, outcomes };
}

export function nextFrame(): Promise<void> {
  return new Promise((done) => requestAnimationFrame(() => done()));
}

/**
 * Waits until the anchoring has handled the changes made so far. They're
 * handled in an animation frame asked for in a microtask after the change,
 * so the frame after next is the first that is sure to come after it.
 */
export async function settled(): Promise<void> {
  await nextFrame();
  await nextFrame();
}

/**
 * A button the invoices page doesn't have, named like nothing on it. A step
 * for it abstains there, so any change could bring the button back.
 */
export const mergeButton = `<button class="btn" data-name="merge">Merge duplicate customers</button>`;
export const mergeCustomers: Fingerprint = {
  signals: {
    role: "button",
    accessibleName: "Merge duplicate customers",
    textNormalized: "merge duplicate customers",
    classTokens: ["btn"],
  },
};

/**
 * Adds an item to the feed every frame until a re-resolve has had to wait
 * for its budget, for at least `delay` milliseconds. Its wait is then still
 * running, and this hands back how long the anchoring asked to wait.
 *
 * The wait is the time a look overdrew the budget by, times ten, so it grows
 * with how slow the machine is. A test that has to see it end waits for
 * that long with `endOf`, never for a fixed time.
 */
export async function busyUntilWaiting(feed: Element, delay: number): Promise<number> {
  const timers = vi.spyOn(window, "setTimeout");
  onTestFinished(() => timers.mockRestore());
  const asked = () => timers.mock.calls.find(([, wait]) => (wait ?? 0) >= delay)?.[1];
  for (let i = 0; i < 600 && asked() === undefined; i++) {
    feed.append(document.createElement("li"));
    await nextFrame();
  }
  const wait = asked();
  if (wait === undefined) throw new Error(`No re-resolve waited ${delay} ms for its budget`);
  return wait;
}

/**
 * Resolves once a wait of `wait` milliseconds that started before this call
 * has ended, and the frames after it. A timer set now for as long is due
 * later, and the browser runs timers in the order they're due, so the
 * anchoring's own timer has run by then, whatever the machine's speed.
 */
export async function endOf(wait: number): Promise<void> {
  await new Promise((done) => setTimeout(done, wait));
  await settled();
}

/** Counts walks of the whole page from now on. Each full resolve walks it once. */
export function countWalks(): () => number {
  const spy = vi.spyOn(document, "createTreeWalker");
  onTestFinished(() => spy.mockRestore());
  const walks = () => spy.mock.calls.filter(([root]) => root === document).length;
  // spyOn hands back slowNextWalk's spy, calls and all, if it came first.
  const before = walks();
  return () => walks() - before;
}

/**
 * Times each look from now on: from the start of its walk of the whole page
 * to the end of the task it runs in, a frame's callback or a timer's. A look
 * walks the page once and runs to the end of its task, so each time is what
 * that look cost the main thread, read from outside the anchoring rather
 * than from its own clock.
 */
export function timeLooks(): () => readonly number[] {
  const walk = Document.prototype.createTreeWalker.bind(document);
  const times: number[] = [];
  const spy = vi.spyOn(document, "createTreeWalker").mockImplementation((...args) => {
    if (args[0] === document) {
      const start = performance.now();
      // Microtasks run once the task's own code has returned.
      queueMicrotask(() => times.push(performance.now() - start));
    }
    return walk(...args);
  });
  onTestFinished(() => spy.mockRestore());
  return () => times;
}

/**
 * Makes the next walk of the whole page take `ms` milliseconds longer, as a
 * walk of a long page does on a slow phone. The time is spent, not faked, so
 * the time budget is charged for it as it would be there.
 */
export function slowNextWalk(ms: number): void {
  const walk = Document.prototype.createTreeWalker.bind(document);
  let slow = true;
  // spyOn hands back countWalks' spy if it came first, so the walk still counts.
  const spy = vi.spyOn(document, "createTreeWalker").mockImplementation((...args) => {
    if (slow && args[0] === document) {
      slow = false;
      const end = performance.now() + ms;
      while (performance.now() < end) {
        // Busy, as the main thread is while it walks.
      }
    }
    return walk(...args);
  });
  onTestFinished(() => spy.mockRestore());
}

/**
 * Renders with React into a new container. Each rerender commits at once,
 * as React does after an event handler.
 */
export async function renderReact(ui: ReactNode) {
  const container = await mount("");
  const root = createRoot(container);
  onTestFinished(() => root.unmount());
  const rerender = (next: ReactNode) => flushSync(() => root.render(next));
  rerender(ui);
  return { container, rerender };
}

/** An invoices toolbar, as the tests' React apps render it: the buttons given, then Filter. */
export function toolbar(buttons: ReactNode[]) {
  const filter = h("button", { key: "filter", className: "btn", "data-name": "filter" }, "Filter");
  return h("main", null, h("div", { role: "toolbar", className: "toolbar" }, [...buttons, filter]));
}

export function exportButton(name = "export") {
  return h(
    "button",
    { key: name, className: "btn btn-primary", "data-name": name },
    "Export invoices",
  );
}
