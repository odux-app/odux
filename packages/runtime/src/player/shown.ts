// What the page shows of its user: the attributes a flow says where to read
// (`shownAttributes` in flow-schema), such as the plan's name in a sidebar,
// for an app whose developer passes none.
import { anchor, shownText, type AnchorOptions, type Anchoring } from "@odux/engine-web";
import type { Fingerprint, Flow } from "@odux/flow-schema";
import { ownTarget } from "../flows/platform.ts";

/** One attribute a flow reads from the page. */
export interface ShownAt {
  /** The flow's id. */
  readonly flow: string;
  readonly attribute: string;
}

/**
 * The share of the main thread that looking for these elements again may
 * take on a page that never stops changing: a hundredth, a tenth of a
 * step's. A step's guide is on the screen and waits for it. These are looked
 * for on every page, all day, for every user who hasn't ended the flow, in
 * its segment or not, and a flow that starts a second later costs nobody
 * anything.
 *
 * Measured on a page of 5,400 elements that adds one every frame, for
 * three seconds, in Chromium with the CPU as it is and throttled six times
 * (27 Dec 2026): under 1% of the main thread while the label is on the
 * page, and about 2% while it isn't, where a step's share took 14%. The
 * first look took 9 ms, and 57 ms throttled.
 */
const share = 0.01;

export interface ShownOptions {
  /** `anchor`'s options for a flow's elements: the caller's, with what the flow delivers. */
  readonly lookingBy: (flow: Flow) => AnchorOptions;
  /**
   * Told when what the page shows may have changed: an element came, went
   * or gave way to another, or its text was written again.
   */
  readonly onChange: () => void;
  /**
   * Told each thing the engine says of an attribute's element: found,
   * flagged or not, or why it isn't. Never its text.
   */
  readonly onOutcome?: ((at: ShownAt, outcome: Anchoring["outcome"]) => void) | undefined;
}

/** What the page shows, being read. */
export interface ShownAttributes {
  /**
   * Reads for these flows from now on, and for no other: an element none of
   * them names is no longer looked for. Flows that read the same element by
   * the same weights and thresholds share one look for it.
   */
  watch(flows: readonly Flow[]): void;
  /**
   * Each attribute the flow reads from the page, with the text its element
   * shows now, or undefined where the element isn't found or shows none, as
   * for a flow that isn't watched. Empty for a flow that reads none.
   */
  of(flow: Flow): ReadonlyMap<string, string | undefined>;
  /** Stops reading, leaving nothing running. Safe to call more than once. */
  stop(): void;
}

/** One of a flow's attributes, and what its element is looked for under. */
interface Source {
  readonly attribute: string;
  /** Undefined where the flow has no fingerprint made on the web for it. */
  readonly fingerprint: Fingerprint | undefined;
  /** The same for every flow that reads the same element in the same way. */
  readonly key: string;
}

/** One element being looked for and read. */
interface Reading {
  readonly anchoring: Anchoring;
  /** Each flow's attribute read from it, by flow and attribute. */
  readonly readers: Map<string, ShownAt>;
  /** Watches the element's own text, where there is an element. */
  readonly text: MutationObserver;
}

/**
 * Reads the attributes that flows say the page shows, and keeps them
 * current as the page changes.
 *
 * **Finding the element.** As a step's is found, by the engine's `anchor`,
 * with the flow's own weights and thresholds: where two elements could be
 * the one, it abstains, and the flow has no value. Capture leaves the
 * element's name and text out of its fingerprint, since they are what
 * differs from one user to the next, and its route too where the element
 * is on every page, as one in the app's sidebar is.
 *
 * **Its text** is read as the page shows it when asked, never from a copy:
 * `shownText` in engine-web, in the case it is written in. The element's
 * own text is watched, so that a workspace switched without a page load is
 * told at once.
 *
 * **What it costs.** One look at the page for each element when it is
 * first read, and again only when the page changes in a way that could
 * move it: the engine's own rule for a step (`anchor`). While its element
 * isn't on the page every change could bring it, and looking again then
 * takes a hundredth of the main thread at most.
 *
 * **Where it stays.** In the page, for as long as it shows it. Nothing read
 * here is stored, and nothing is sent anywhere: a caller is told what the
 * engine says of the element, and never its text.
 */
export function readShown(document: Document, options: ShownOptions): ShownAttributes {
  const readings = new Map<string, Reading>();
  const sources = new WeakMap<Flow, readonly Source[]>();
  let stopped = false;

  const sourcesOf = (flow: Flow): readonly Source[] => {
    const known = sources.get(flow);
    if (known) return known;
    const tuning = JSON.stringify(flow.engine ?? null);
    const named = new Set<string>();
    const made = (flow.shownAttributes ?? []).flatMap((shown): Source[] => {
      // Named twice: the first is read.
      if (named.has(shown.attribute)) return [];
      named.add(shown.attribute);
      const fingerprint = ownTarget(shown)?.fingerprint;
      const key = `${tuning}${JSON.stringify(fingerprint ?? null)}`;
      return [{ attribute: shown.attribute, fingerprint, key }];
    });
    sources.set(flow, made);
    return made;
  };

  const observed = { characterData: true, childList: true, subtree: true };
  const elementOf = (outcome: Anchoring["outcome"] | undefined): Element | undefined =>
    outcome?.status === "resolved" ? outcome.match.candidate.handle : undefined;

  const read = (flow: Flow, source: Source & { fingerprint: Fingerprint }): Reading => {
    const text = new MutationObserver(() => {
      options.onChange();
    });
    const readers = new Map<string, ShownAt>();
    const anchoring = anchor(
      source.fingerprint,
      document,
      (outcome) => {
        text.disconnect();
        const element = elementOf(outcome);
        if (element) text.observe(element, observed);
        for (const at of readers.values()) options.onOutcome?.(at, outcome);
        options.onChange();
      },
      // Nobody waits for it, so it has no wait to run out.
      { ...options.lookingBy(flow), wait: Infinity, share },
    );
    const element = elementOf(anchoring.outcome);
    if (element) text.observe(element, observed);
    return { anchoring, readers, text };
  };

  return {
    watch(flows) {
      if (stopped) return;
      const wanted = new Map<string, Map<string, ShownAt>>();
      for (const flow of flows) {
        for (const { attribute, key, fingerprint } of sourcesOf(flow)) {
          if (!fingerprint) continue;
          const readers = wanted.get(key) ?? new Map<string, ShownAt>();
          readers.set(`${flow.id}\0${attribute}`, { flow: flow.id, attribute });
          wanted.set(key, readers);
          if (!readings.has(key)) readings.set(key, read(flow, { attribute, key, fingerprint }));
        }
      }
      for (const [key, reading] of readings) {
        const readers = wanted.get(key);
        if (!readers) {
          reading.anchoring.stop();
          reading.text.disconnect();
          readings.delete(key);
          continue;
        }
        for (const id of reading.readers.keys()) if (!readers.has(id)) reading.readers.delete(id);
        for (const [id, at] of readers) {
          if (reading.readers.has(id)) continue;
          reading.readers.set(id, at);
          // What the engine says now, for a flow that has just begun to read.
          options.onOutcome?.(at, reading.anchoring.outcome);
        }
      }
    },
    of(flow) {
      const shown = new Map<string, string | undefined>();
      for (const { attribute, key } of sourcesOf(flow)) {
        const element = elementOf(readings.get(key)?.anchoring.outcome);
        shown.set(attribute, element ? shownText(element) : undefined);
      }
      return shown;
    },
    stop() {
      stopped = true;
      for (const reading of readings.values()) {
        reading.anchoring.stop();
        reading.text.disconnect();
      }
      readings.clear();
    },
  };
}
