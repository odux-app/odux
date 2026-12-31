import { createElement as h, useEffect, useState, type ReactNode } from "react";
import { resolve, type ResolveOutcome } from "@odux/engine-core";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import {
  countWalks,
  exportButton,
  nextFrame,
  renderReact,
  settled,
  slowNextWalk,
  the,
  toolbar,
  verdict,
  watch,
} from "../../test/anchoring.ts";
import {
  CustomerList,
  customers,
  rowHeight,
  type CustomerListProps,
  type Numbering,
} from "../../test/customer-list.ts";
import { domCandidateProvider } from "../candidates/candidates.ts";
import { captureFingerprint } from "../capture/capture.ts";

// The wait for an element that isn't on the page yet. Each test makes the
// element arrive late, as data or a scroll brings it, and checks what the
// anchoring reported meanwhile.

function sleep(ms: number): Promise<void> {
  return new Promise((done) => setTimeout(done, ms));
}

/** Waits a frame at a time until `ready` holds, for at most `limit` milliseconds. */
async function until(ready: () => boolean, limit = 5000): Promise<void> {
  const end = performance.now() + limit;
  while (!ready() && performance.now() < end) await nextFrame();
}

/**
 * Shows "Loading invoices…" until `after` milliseconds have passed, then its
 * children, as a page does once its data arrives.
 */
function Loaded({ after, children }: { after: number; children?: ReactNode }) {
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLoaded(true), after);
    return () => clearTimeout(timer);
  }, [after]);
  return loaded ? children : h("p", null, "Loading invoices…");
}

/** The fingerprint of Export invoices, captured on a page that had loaded, and the page, now loading. */
async function exportOnLoadingPage() {
  const page = await renderReact(toolbar([exportButton()]));
  const fingerprint = captureFingerprint(the("[data-name=export]", page.container));
  return { ...page, fingerprint };
}

describe("waiting for its element", () => {
  it("finds an element that renders once its data arrives", async () => {
    const { rerender, fingerprint } = await exportOnLoadingPage();
    rerender(h(Loaded, { after: 300 }, toolbar([exportButton()])));
    const { anchoring, changes } = watch(fingerprint);
    expect(anchoring.outcome.status).toBe("abstained");
    await until(() => changes.length > 0);
    expect(changes).toEqual(["export"]);
    expect(anchoring.outcome.tier).toBe("exact");
  });

  it("times out when its element hasn't come in time, and still finds it when it comes", async () => {
    // A slow API: the toolbar comes after 600 ms, and the step waits 200.
    const { rerender, fingerprint } = await exportOnLoadingPage();
    rerender(h(Loaded, { after: 600 }, toolbar([exportButton()])));
    const { anchoring, changes } = watch(fingerprint, { wait: 200 });
    const walks = countWalks();
    await sleep(100);
    expect(changes).toEqual([]);
    await sleep(200);
    expect(changes).toEqual(["timed_out"]);
    expect(anchoring.outcome.status).toBe("abstained");
    // Nothing changed while it waited, so timing out took no look.
    expect(walks()).toBe(0);
    await until(() => changes.length > 1);
    expect(changes).toEqual(["timed_out", "export"]);
    // Lost again, it waits again before timing out.
    rerender(toolbar([]));
    await settled();
    expect(changes).toEqual(["timed_out", "export", "too_weak"]);
    await until(() => changes.length > 3);
    expect(changes).toEqual(["timed_out", "export", "too_weak", "timed_out"]);
  });

  it("holds a late arrival to the margin, as it would one that was there from the start", async () => {
    // The page loads with Export invoices above the table and again below
    // it. Arriving while the step waits makes neither one more likely: they
    // tie, so the engine won't take either on its score. It follows the
    // recorded selector to its first match, the top one, and flags the step
    // for the author, as it would have with both there from the start.
    const { rerender, fingerprint } = await exportOnLoadingPage();
    const twice = h("div", null, toolbar([exportButton("top")]), toolbar([exportButton("bottom")]));
    rerender(h(Loaded, { after: 100 }, twice));
    const { anchoring, changes } = watch(fingerprint, { wait: 400 });
    await until(() => changes.length > 0);
    expect(changes).toEqual(["top"]);
    expect(anchoring.outcome).toMatchObject({
      tier: "exact",
      followed: { selector: "css", failed: "ambiguous" },
    });
    expect(verdict(resolve(fingerprint, domCandidateProvider(document)))).toBe("top");
  });

  it("holds a late arrival to the name check, as it would one that was there from the start", async () => {
    // The page loads with Archive invoices where Export invoices was, for a
    // user who may archive but not export. Capture never saw it, so it isn't
    // a remembered lookalike. It leads, but isn't called Export invoices, so
    // the engine won't take it on its score. The recorded selector reads only
    // the tag and classes, and finds it. Following it is the cost of follow
    // and flag: the guide shows on Archive, as a competitor's does,
    // but the step is flagged for the author, where theirs is silent.
    const { rerender, fingerprint } = await exportOnLoadingPage();
    const archive = h(
      "button",
      { className: "btn btn-primary", "data-name": "archive" },
      "Archive invoices",
    );
    const archiveOnly = h(
      "main",
      null,
      h("div", { role: "toolbar", className: "toolbar" }, archive),
    );
    rerender(h(Loaded, { after: 100 }, archiveOnly));
    const { anchoring, changes } = watch(fingerprint, { wait: 400 });
    await until(() => changes.length > 0);
    expect(changes).toEqual(["archive"]);
    expect(anchoring.outcome).toMatchObject({
      tier: "healed",
      followed: { selector: "css", failed: "name_mismatch" },
    });
  });

  it("times out on a page that never stops changing", async () => {
    // A live clock ticks every frame, and each tick has the step look again.
    // None of those looks starts the wait over.
    const { container, rerender, fingerprint } = await exportOnLoadingPage();
    rerender(h("p", null, "Loading invoices…"));
    const clock = document.createElement("time");
    container.append(clock);
    const { changes } = watch(fingerprint, { wait: 300 });
    const walks = countWalks();
    const end = performance.now() + 3000;
    while (!changes.includes("timed_out") && performance.now() < end) {
      clock.textContent = new Date().toISOString();
      await nextFrame();
    }
    expect(walks()).toBeGreaterThan(1);
    expect(changes).toEqual(["timed_out"]);
  });

  it("starts the wait over each time it loses its element", async () => {
    // Lost, back 150 ms later, then lost again: the 300 ms wait counts from
    // the second loss, not the first.
    const { rerender, fingerprint } = await exportOnLoadingPage();
    const { changes } = watch(fingerprint, { wait: 300 });
    rerender(toolbar([]));
    await sleep(150);
    rerender(toolbar([exportButton()]));
    await settled();
    rerender(toolbar([]));
    await sleep(200);
    expect(changes).toEqual(["too_weak", "export", "too_weak"]);
    await until(() => changes.length > 3);
    expect(changes).toEqual(["too_weak", "export", "too_weak", "timed_out"]);
  });

  it("never times out when told to wait for ever", async () => {
    const { rerender, fingerprint } = await exportOnLoadingPage();
    rerender(h("p", null, "Loading invoices…"));
    const { anchoring, changes } = watch(fingerprint, { wait: Infinity });
    await sleep(100);
    expect(changes).toEqual([]);
    expect(anchoring.outcome.status).toBe("abstained");
  });

  it("looks at a change its time budget held back before timing out, in place of the held-back look", async () => {
    // On a slow phone, a look at a long page can cost more than the budget
    // has saved up, so the next change waits for its look. The button comes
    // back during that hold, and the step's wait runs out first: it has to
    // look then, rather than report a button that is on the page as missing.
    // The look the budget held back would find the same again, at the cost
    // of a resolve on the device where one costs the most.
    const { rerender, fingerprint } = await exportOnLoadingPage();
    const timers = vi.spyOn(window, "setTimeout");
    onTestFinished(() => timers.mockRestore());
    const wait = 200;
    const { changes } = watch(fingerprint, { wait });
    const walks = countWalks();
    // The look when the button goes takes 150 ms, 50 more than the 100 saved
    // up. The hold that follows lasts ten times the overdraft, so it outlasts
    // the 200 ms wait. Only that look is slow, and the toolbar is so small
    // that the others take a millisecond or two, so the hold is short.
    const slow = 150;
    slowNextWalk(slow);
    rerender(toolbar([]));
    await until(() => changes.length > 0);
    const lost = performance.now();
    rerender(toolbar([exportButton()]));
    await until(() => changes.length > 1);
    expect(timers.mock.calls.some(([, delay]) => (delay ?? 0) > wait)).toBe(true);
    expect(changes).toEqual(["too_weak", "export"]);
    // One look when the button went, one when the wait ran out.
    expect(walks()).toBe(2);
    // By ten times the slow look after it, a tenth of the main thread has
    // repaid it, and the 100 ms saved up the others, so the budget would have
    // let the held-back look run.
    await sleep(lost + 10 * slow - performance.now());
    expect(walks()).toBe(2);
    // Dropping it leaves the step watching: lost again, the button is looked
    // for at once.
    rerender(toolbar([]));
    await settled();
    expect(changes).toEqual(["too_weak", "export", "too_weak"]);
  });
});

describe("a virtualized list", () => {
  /** Glacier Yoga, row 400: no row on screen at the top of the list shares a word with it. */
  const row = 400;

  /**
   * The list, its scrolling element, and the fingerprint of `target`,
   * captured with the list scrolled to it, then scrolled back to the top.
   */
  async function customerList(target = row, numbering?: Numbering) {
    const { container } = await renderReact(
      h("main", null, h(CustomerList, { names: customers, numbering })),
    );
    await settled();
    const list = the("section", container);
    list.scrollTop = target * rowHeight;
    await settled();
    const fingerprint = captureFingerprint(the(`[data-name=row-${target}]`, container));
    list.scrollTop = 0;
    await settled();
    expect(container.querySelector(`[data-name=row-${target}]`)).toBeNull();
    return { container, list, fingerprint };
  }

  /** Scrolls 400 px a frame until `top`, as a user's flick through the list does. */
  async function scrollTo(list: Element, top: number): Promise<void> {
    while (Math.abs(top - list.scrollTop) > 400) {
      list.scrollTop += Math.sign(top - list.scrollTop) * 400;
      await nextFrame();
    }
    list.scrollTop = top;
    await settled();
  }

  /** Whether it points at an element on its score, with no flag for the author. */
  const silent = (outcome: ResolveOutcome<Element>) =>
    outcome.status === "resolved" && outcome.followed === undefined;

  // The cost of follow and flag on a virtualized list that says
  // nothing about which row is which, as this one doesn't. While the step's
  // row isn't rendered, the rows on screen tie on their scores, and none is
  // taken on them. The CSS selector recorded at capture, here
  // li:nth-child(6) > a, finds whichever customer sits in that slot now, and
  // the engine follows it, flagged for the author, as a competitor's guide
  // follows it silently. Those rows weren't on screen at capture, so they
  // aren't remembered lookalikes. A list that numbers its rows, or one
  // captured whole before it was virtualized, doesn't have this cost, and
  // one that keys them has it only while no row capture saw is on the page:
  // see "a list that says which row is which" below.

  it("points at the row in its slot, flagged, until the user scrolls to its own", async () => {
    const { list, fingerprint } = await customerList();
    const { anchoring, outcomes } = watch(fingerprint);
    expect(anchoring.outcome).toMatchObject({ status: "resolved", followed: { selector: "css" } });
    expect(verdict(anchoring.outcome)).not.toBe(`row-${row}`);
    await scrollTo(list, row * rowHeight);
    // Every other row it pointed at on the way down was flagged.
    expect(outcomes.filter((outcome) => silent(outcome)).map(verdict)).toEqual([`row-${row}`]);
    expect(verdict(anchoring.outcome)).toBe(`row-${row}`);
    expect(anchoring.outcome.tier).toBe("exact");
    expect(anchoring.outcome).not.toHaveProperty("followed");
  });

  it("never takes a row on screen that shares a word with it on its score", async () => {
    // Iron Electric is out of view, and Ember Electric is on screen. By
    // letters alone their names are 0.64 alike, which would pass the name
    // check, and nothing else on screen comes close, so the step would point
    // at Ember Electric, silently. They differ by a whole word.
    const ironElectric = 439;
    expect([customers[ironElectric], customers[4]]).toEqual(["Iron Electric", "Ember Electric"]);
    const { list, fingerprint } = await customerList(ironElectric);
    const { anchoring, outcomes } = watch(fingerprint);
    expect(silent(anchoring.outcome)).toBe(false);
    await scrollTo(list, ironElectric * rowHeight);
    expect(outcomes.filter((outcome) => silent(outcome)).map(verdict)).toEqual([
      `row-${ironElectric}`,
    ]);
  });

  it("follows its slot, flagged, once the user scrolls its row away, and finds the row when they scroll back", async () => {
    const { container, list, fingerprint } = await customerList();
    list.scrollTop = row * rowHeight;
    await settled();
    const first = the(`[data-name=row-${row}]`, container);
    const { anchoring, changes } = watch(fingerprint, { wait: 300 });
    expect(verdict(anchoring.outcome)).toBe(`row-${row}`);
    expect(anchoring.outcome).not.toHaveProperty("followed");

    list.scrollTop = 0;
    await settled();
    expect(anchoring.outcome).toMatchObject({ status: "resolved", followed: { selector: "css" } });
    expect(verdict(anchoring.outcome)).not.toBe(`row-${row}`);
    // It shows the step, flagged, so it never times out.
    await sleep(400);
    expect(changes).not.toContain("timed_out");
    await scrollTo(list, row * rowHeight);
    expect(verdict(anchoring.outcome)).toBe(`row-${row}`);
    expect(anchoring.outcome).not.toHaveProperty("followed");
    // TanStack Virtual mounted the row afresh.
    const found =
      anchoring.outcome.status === "resolved" && anchoring.outcome.match.candidate.handle;
    expect(found).not.toBe(first);
  });

  describe("a list that says which row is which", () => {
    /** The names of every outcome that pointed at an element, flagged or not. */
    const pointedAt = (outcomes: readonly ResolveOutcome<Element>[]) =>
      outcomes.filter(({ status }) => status === "resolved").map(verdict);

    // The selector finds another customer in the slot, numbered differently,
    // so it isn't followed: nothing shows until Glacier Yoga's row renders.
    it.each<Numbering>(["aria-rowindex", "aria-posinset", "data-index"])(
      "shows nothing while row 400 is off the page, and Glacier Yoga when it comes, where the list writes %s",
      async (numbering) => {
        const { list, fingerprint } = await customerList(row, numbering);
        const { anchoring, outcomes } = watch(fingerprint);
        expect(anchoring.outcome.status).toBe("abstained");
        await scrollTo(list, row * rowHeight);
        expect(pointedAt(outcomes)).toEqual([`row-${row}`]);
        expect(anchoring.outcome.tier).toBe("exact");
        expect(anchoring.outcome).not.toHaveProperty("followed");
      },
    );

    // The case a team makes when the list gets slow, after the guide was
    // written: Fable Foods was the sixth of all 1,000 rows at capture. With
    // the list scrolled to Glacier Yoga, li:nth-child(6) > a finds Glacier
    // Yoga's own link, numbered 400 by TanStack's data-index, not 5.
    it("waits for Fable Foods on a list captured whole and virtualized later", async () => {
      const fableFoods = 5;
      const ui = (props: Omit<CustomerListProps, "names">) =>
        h("main", null, h(CustomerList, { names: customers, ...props }));
      const { container, rerender } = await renderReact(ui({ whole: true }));
      const fingerprint = captureFingerprint(the(`[data-name=row-${fableFoods}]`, container));
      expect(fingerprint.signals.row).toEqual({ depth: 1, place: 5 });

      rerender(ui({ numbering: "data-index" }));
      await settled();
      const list = the("section", container);
      await scrollTo(list, row * rowHeight);
      const { anchoring, outcomes } = watch(fingerprint);
      expect(anchoring.outcome.status).toBe("abstained");
      await scrollTo(list, 0);
      expect(pointedAt(outcomes)).toEqual([`row-${fableFoods}`]);
      expect(anchoring.outcome.tier).toBe("exact");
      expect(anchoring.outcome).not.toHaveProperty("followed");
    });

    describe("once twenty customers are added above, newest first", () => {
      const fableFoods = 5;
      const added = Array.from({ length: 20 }, (_, i) => `Newcomer ${i + 1}`);

      /**
       * The grid with Fable Foods, row 5, captured at the top, then with
       * twenty new customers above it. It moves to row 25, off the page, and
       * a new customer takes its slot and its number.
       */
      async function grown(ids?: (name: string, index: number) => string) {
        const list = (names: readonly string[]) =>
          h(CustomerList, { names, numbering: "aria-rowindex", ids: ids && names.map(ids) });
        const { container, rerender } = await renderReact(h("main", null, list(customers)));
        await settled();
        const name = ids ? ids(customers[fableFoods] ?? "", fableFoods) : `row-${fableFoods}`;
        const fingerprint = captureFingerprint(the(`[data-name="${name}"]`, container));
        rerender(h("main", null, list([...added, ...customers])));
        await settled();
        return { list: the("section", container), fingerprint, name };
      }

      // MUI's grid writes each record's id on its row, which stays with the
      // record: the row in Fable Foods' old slot is data-id="Newcomer 6".
      // No row on the page has a key capture saw, as on another customer's
      // grid, so nothing on the page says this list is the author's own, and
      // the engine follows the selector to Newcomer 6, flagged, as there
      // (ODUX-132). Every selector shows the guide on it with no flag. The
      // cost agreed on 23 Nov 2026: only the author's own account has this
      // page, and where master showed nothing, the author now sees what each
      // end user sees on their own grid.
      it("points at the new customer in its slot, flagged, until Fable Foods comes, where the grid writes each record's id", async () => {
        const { list, fingerprint, name } = await grown((customer) => customer);
        const { anchoring, outcomes } = watch(fingerprint);
        expect(anchoring.outcome).toMatchObject({
          status: "resolved",
          followed: { selector: "css", failed: "ambiguous" },
        });
        expect(verdict(anchoring.outcome)).toBe("Newcomer 6");
        await scrollTo(list, (added.length + fableFoods) * rowHeight);
        expect(pointedAt(outcomes)).toEqual([name]);
        expect(anchoring.outcome).not.toHaveProperty("followed");
      });

      // Numbers alone can't tell: the new customer in the slot has Fable
      // Foods' old number, so the engine follows it, flagged, as today.
      it("points at the new customer in its slot, flagged, where the grid writes only numbers", async () => {
        const { fingerprint } = await grown();
        const { anchoring } = watch(fingerprint);
        expect(anchoring.outcome).toMatchObject({
          status: "resolved",
          followed: { selector: "css" },
        });
        const found =
          anchoring.outcome.status === "resolved" && anchoring.outcome.match.candidate.handle;
        expect(found && found.textContent).toBe("Newcomer 6");
      });
    });
  });
});

describe("stopping", () => {
  it("cancels the wait", async () => {
    const { rerender, fingerprint } = await exportOnLoadingPage();
    rerender(h("p", null, "Loading invoices…"));
    const { anchoring, changes } = watch(fingerprint, { wait: 100 });
    anchoring.stop();
    await sleep(200);
    expect(changes).toEqual([]);
  });
});
