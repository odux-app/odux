import { createElement as h } from "react";
import { describe, expect, it, onTestFinished } from "vitest";
import { cdp, page } from "vitest/browser";
import {
  busyUntilWaiting,
  countWalks,
  endOf,
  exportButton,
  mergeButton,
  mergeCustomers,
  nextFrame,
  renderReact,
  settled,
  slowNextWalk,
  the,
  timeLooks,
  toolbar,
  verdict,
  watch,
} from "../../test/anchoring.ts";
import { inChromium } from "../../test/browsers.ts";
import { invoicesApp } from "../../test/invoices-app.ts";
import { mount } from "../../test/render.ts";
import { anchor } from "./anchor.ts";
import { captureFingerprint } from "../capture/capture.ts";

function shadowOf(host: Element): ShadowRoot {
  if (!host.shadowRoot) throw new Error(`${host.localName} has no open shadow root`);
  return host.shadowRoot;
}

describe("re-anchoring", () => {
  it("follows its element when React replaces the node with a new one", async () => {
    // A key that changes, here a version bumped on each save, makes React
    // remove the button and add a new one in the same commit.
    const { container, rerender } = await renderReact(toolbar([exportButton("export-1")]));
    const { anchoring, changes } = watch(
      captureFingerprint(the("[data-name=export-1]", container)),
    );
    expect(verdict(anchoring.outcome)).toBe("export-1");
    rerender(toolbar([exportButton("export-2")]));
    await settled();
    expect(changes).toEqual(["export-2"]);
    expect(anchoring.outcome.tier).toBe("exact");
  });

  it("leaves a node that React reused for something else", async () => {
    // Keyed by index, React keeps each position's node and rewrites its
    // text. Sorting saved views by last use moves Drafts to the top, so the
    // node that said Drafts now says Paid this month. Staying on it would
    // point the user at the wrong view.
    const views = (names: string[]) =>
      h(
        "nav",
        { "aria-label": "Saved views" },
        names.map((name, i) =>
          h("a", { key: i, href: "#", className: "view-link", "data-name": `link-${i}` }, name),
        ),
      );
    const { container, rerender } = await renderReact(
      views(["Overdue", "Paid this month", "Drafts"]),
    );
    const { anchoring, changes } = watch(captureFingerprint(the("[data-name=link-2]", container)));
    expect(verdict(anchoring.outcome)).toBe("link-2");
    rerender(views(["Drafts", "Overdue", "Paid this month"]));
    await settled();
    expect(changes).toEqual(["link-0"]);
  });

  it("abstains on another route, and comes back with the route", async () => {
    // The header stays mounted from page to page, so its link is never
    // removed. Only the route says the step's page is gone.
    const path = location.pathname;
    onTestFinished(() => history.replaceState(null, "", path));
    const app = (heading: string) =>
      h(
        "div",
        null,
        h(
          "header",
          null,
          h(
            "nav",
            { "aria-label": "Main" },
            h("a", { href: "#", "data-name": "billing" }, "Billing"),
          ),
        ),
        h("main", null, h("h1", null, heading)),
      );
    const { container, rerender } = await renderReact(app("Invoices"));
    const { changes } = watch(captureFingerprint(the("[data-name=billing]", container)));
    history.pushState(null, "", "/settings/team");
    rerender(app("Team"));
    await settled();
    history.pushState(null, "", path);
    rerender(app("Invoices"));
    await settled();
    expect(changes).toEqual(["no_candidates", "billing"]);
  });

  it("abstains when its element is removed, rather than settle for the next best", async () => {
    // Filter shares the role, the toolbar, the main and a class with Export,
    // which is evidence enough to lead. But it sat beside Export at capture
    // and still looks as it did, so it's Filter. What is left to score is
    // the toolbar and the page around it, which read differently without
    // Export and share next to nothing with it.
    const { container, rerender } = await renderReact(toolbar([exportButton()]));
    const { anchoring, changes } = watch(captureFingerprint(the("[data-name=export]", container)));
    rerender(toolbar([]));
    await settled();
    expect(changes).toEqual(["too_weak"]);
    expect(anchoring.outcome.tier).toBe("abstain");
    // And it re-anchors when the element comes back.
    rerender(toolbar([exportButton()]));
    await settled();
    expect(changes).toEqual(["too_weak", "export"]);
  });

  it("follows the recorded selector, flagged, when lookalikes arrive after it anchored", async () => {
    // The step anchored while the table had one row. Once 49 more arrive,
    // nothing on their scores tells that row's button from theirs, so the
    // step is resolved afresh: staying on the first row because it was there
    // first would be a guess that depended on when the step started. The
    // engine follows the CSS selector recorded at capture, which finds the
    // first row's button whenever the step starts, and flags the step. It
    // points at the same row, but its author is now asked to confirm it,
    // which is news for onChange.
    const table = (rows: number) =>
      h(
        "main",
        null,
        h(
          "table",
          null,
          h(
            "tbody",
            null,
            Array.from({ length: rows }, (_, i) =>
              h(
                "tr",
                { key: i },
                h("td", null, `Draft ${i}`),
                h(
                  "td",
                  null,
                  h(
                    "button",
                    {
                      "aria-label": "More actions",
                      className: "icon-button",
                      "data-name": `row-${i}`,
                    },
                    "⋯",
                  ),
                ),
              ),
            ),
          ),
        ),
      );
    const { container, rerender } = await renderReact(table(1));
    const { anchoring, changes } = watch(captureFingerprint(the("[data-name=row-0]", container)));
    expect(verdict(anchoring.outcome)).toBe("row-0");
    expect(anchoring.outcome).not.toHaveProperty("followed");
    rerender(table(50));
    await settled();
    expect(changes).toEqual(["row-0"]);
    expect(anchoring.outcome).toMatchObject({
      tier: "exact",
      followed: { selector: "css", failed: "ambiguous" },
    });
    // Filtered down to nothing, there's no button left to point at, and the
    // selector finds none to follow.
    rerender(table(0));
    await settled();
    expect(changes).toEqual(["row-0", "too_weak"]);
  });

  it("follows a button a design-system component replaces inside its shadow root", async () => {
    // Changes inside a shadow root aren't reported to an observer of the
    // document, so the root is watched too.
    const container = await mount(
      `<main><ds-button><template shadowrootmode="open"><button class="ds-button" data-name="old">Save</button></template></ds-button></main>`,
    );
    const shadow = shadowOf(the("ds-button", container));
    const { changes } = watch(captureFingerprint(the("button", shadow)));
    const fresh = document.createElement("button");
    fresh.className = "ds-button";
    fresh.dataset.name = "new";
    fresh.textContent = "Save";
    shadow.replaceChildren(fresh);
    await settled();
    expect(changes).toEqual(["new"]);
  });

  it("follows its element inside an iframe, through a reload, and abstains once the iframe is gone", async () => {
    // A rich-text editor's toolbar, which editors render in a srcdoc iframe.
    const editor = (name: string) =>
      `<div role="toolbar"><button class="tool" data-name="${name}">Bold</button></div>`;
    const container = await mount(`<main><iframe srcdoc='${editor("bold-1")}'></iframe></main>`);
    const frame = container.querySelector("iframe");
    const inner = frame?.contentDocument;
    if (!frame || !inner) throw new Error("No iframe document");
    const { changes } = watch(captureFingerprint(the("button", inner)));

    // Re-rendered inside the frame.
    the("button", inner).outerHTML = `<button class="tool" data-name="bold-2">Bold</button>`;
    await settled();
    expect(changes).toEqual(["bold-2"]);

    // Reloaded with a new document, which nothing in the old one reports.
    // A check that falls between the old document going and the new one
    // loading finds no button and abstains, which is true at that moment.
    // Either way, it points at no element but the button.
    const loaded = new Promise((done) => frame.addEventListener("load", done, { once: true }));
    frame.srcdoc = editor("bold-3");
    await loaded;
    await settled();
    expect(changes.at(-1)).toBe("bold-3");
    expect(changes.filter((change) => change?.startsWith("bold"))).toEqual(["bold-2", "bold-3"]);

    frame.remove();
    await settled();
    expect(changes.at(-1)).toBe("too_weak");
  });

  it("follows its element into the document an iframe navigates to on its own", async () => {
    // The embedded help article reloads itself. Nothing changes in the page
    // around it, and its new document isn't watched yet: only the iframe's
    // load says it happened.
    const container = await mount(`<main><iframe src="/test/help-article.html"></iframe></main>`);
    const frame = container.querySelector("iframe");
    const before = frame?.contentDocument;
    if (!frame || !before) throw new Error("No iframe document");
    const { anchoring, changes } = watch(captureFingerprint(the("button", before)));
    const loaded = new Promise((done) => frame.addEventListener("load", done, { once: true }));
    frame.contentWindow?.location.reload();
    await loaded;
    await settled();
    expect(changes).toEqual(["help button"]);
    const after = frame.contentDocument;
    if (!after) throw new Error("No iframe document after the reload");
    expect(
      anchoring.outcome.status === "resolved" && anchoring.outcome.match.candidate.handle,
    ).toBe(the("button", after));
  });

  it("stays on its element when a keyed list moves it", async () => {
    // Keyed by name, React moves nodes when the list is sorted: Drafts stays
    // put, and Overdue and Paid this month move after it. Moving a node
    // removes and adds it, but Overdue is the same element, so it isn't its
    // own rival.
    const views = (names: string[]) =>
      h(
        "nav",
        { "aria-label": "Saved views" },
        names.map((name) => h("a", { key: name, href: "#", "data-name": name }, name)),
      );
    const { container, rerender } = await renderReact(
      views(["Overdue", "Paid this month", "Drafts"]),
    );
    const { changes } = watch(captureFingerprint(the("[data-name=Overdue]", container)));
    const walks = countWalks();
    rerender(views(["Drafts", "Overdue", "Paid this month"]));
    await settled();
    expect(walks()).toBe(0);
    expect(changes).toEqual([]);
  });

  it("stays on its element when only its position changes", async () => {
    // A feature flag adds a Send reminders button before Export. Export is
    // now the second button and sits further right, but position only breaks
    // ties.
    const { container, rerender } = await renderReact(toolbar([exportButton()]));
    const { changes } = watch(captureFingerprint(the("[data-name=export]", container)));
    const walks = countWalks();
    rerender(
      toolbar([
        h("button", { key: "remind", className: "btn", "data-name": "remind" }, "Send reminders"),
        exportButton(),
      ]),
    );
    await settled();
    expect(walks()).toBe(0);
    expect(changes).toEqual([]);
  });

  it("moves to its twin when the window widens and a media query swaps the toolbar", async () => {
    // A responsive layout renders its toolbar twice and hides one copy with
    // CSS: a bottom bar on a phone, a header toolbar on a wider screen.
    // Resizing the window changes no element, only which copy renders. The
    // buttons are icons with no text, so only their rendering changes.
    onTestFinished(() => page.viewport(414, 896));
    const exportIcon = (name: string) =>
      `<button aria-label="Export invoices" class="icon-button" data-name="${name}"><svg viewBox="0 0 16 16"><path d="M8 1v10"></path></svg></button>`;
    await mount(`
      <style>
        @media (max-width: 700px) { .wide { display: none } }
        @media (min-width: 701px) { .narrow { display: none } }
      </style>
      <div role="toolbar" class="narrow">${exportIcon("narrow")}</div>
      <div role="toolbar" class="wide">${exportIcon("wide")}</div>`);
    const { anchoring, changes } = watch(captureFingerprint(the("[data-name=narrow]")));
    expect(verdict(anchoring.outcome)).toBe("narrow");
    await page.viewport(1000, 896);
    await settled();
    expect(changes).toEqual(["wide"]);
  });

  it("watches inside a component added after it started", async () => {
    // The step starts before the settings panel has loaded. The panel is a
    // web component whose shadow root comes with it, and later re-renders
    // its button inside that root.
    const panel = (name: string) =>
      `<settings-panel><template shadowrootmode="open"><form aria-label="Notifications"><button class="save" data-name="${name}">Save</button></form></template></settings-panel>`;
    const container = await mount(`<main>${panel("captured")}</main>`);
    const fingerprint = captureFingerprint(
      the("button", shadowOf(the("settings-panel", container))),
    );
    container.replaceChildren();
    const { anchoring, changes } = watch(fingerprint);
    expect(anchoring.outcome.status).toBe("abstained");

    const main = document.createElement("main");
    main.setHTMLUnsafe(panel("save-1"));
    container.append(main);
    await settled();
    const shadow = shadowOf(the("settings-panel", container));
    the("button", shadow).outerHTML = `<button class="save" data-name="save-2">Save</button>`;
    await settled();
    expect(changes).toEqual(["save-1", "save-2"]);
  });
});

describe("cost", () => {
  it("checks only its own element while the page changes around it", async () => {
    // A clock ticking every frame and rows highlighted under the pointer:
    // neither adds an element, so neither can bring a rival.
    const container = await mount(invoicesApp());
    const clock = document.createElement("time");
    container.append(clock);
    const rows = Array.from(container.querySelectorAll("tr"));
    const { changes } = watch(captureFingerprint(the("[data-name=export]", container)));
    const walks = countWalks();
    for (let i = 0; i < 30; i++) {
      clock.textContent = `12:00:${i}`;
      rows[i]?.classList.toggle("is-hovered");
      await nextFrame();
    }
    await settled();
    expect(walks()).toBe(0);
    expect(changes).toEqual([]);
  });

  it("keeps its element for another user while the page changes around it", async () => {
    // An account menu captured by Dana Kim, on Kofi Mensah's page. The
    // element it points at must score as it did with Kofi's name in Dana's
    // place, or every change would make the step look again.
    const menu = (name: string) =>
      `<header><nav aria-label="Account"><button class="avatar-menu" aria-haspopup="menu" data-name="menu">${name}</button></nav></header><time></time>`;
    const danas = await mount(menu("Dana Kim"));
    const captured = captureFingerprint(the("[data-name=menu]", danas), {
      user: { name: "Dana Kim" },
    });
    danas.remove();
    const container = await mount(menu("Kofi Mensah"));
    const { anchoring, changes } = watch(captured, { user: { name: "Kofi Mensah" } });
    expect(anchoring.outcome.status === "resolved" && anchoring.outcome.tier).toBe("exact");
    const walks = countWalks();
    const clock = the("time", container);
    for (let i = 0; i < 10; i++) {
      clock.textContent = `12:00:${i}`;
      await nextFrame();
    }
    await settled();
    expect(walks()).toBe(0);
    expect(changes).toEqual([]);
  });

  it("doesn't look again for another user when their own tasks load below the account avatar", async () => {
    // shadcn's user nav reads the user's initials, and so does the avatar on
    // each of their tasks, which load after the page. Dana's tasks were on
    // the page at capture, so their look is remembered, with her initials.
    // Kofi's are known as those with his put back as hers, so none is a
    // rival to his avatar.
    const avatar = (initials: string, size: string, name = "") =>
      `<button class="relative ${size} rounded-full" aria-haspopup="menu" ${name}><span class="avatar"><span class="avatar-fallback">${initials}</span></span></button>`;
    const page = (initials: string, rows: number) =>
      `<header><span>Tasks</span>${avatar(initials, "h-8 w-8", 'data-name="menu"')}</header><main><table><tbody>${Array.from(
        { length: rows },
        (_, i) => `<tr><td>Task ${i + 1}</td><td>${avatar(initials, "h-6 w-6")}</td></tr>`,
      ).join("")}</tbody></table></main>`;
    const danas = await mount(page("DK", 2));
    const captured = captureFingerprint(the("[data-name=menu]", danas), {
      user: { name: "Dana Kim" },
    });
    danas.remove();
    const container = await mount(page("KM", 0));
    const { anchoring, changes } = watch(captured, { user: { name: "Kofi Mensah" } });
    expect(anchoring.outcome.status === "resolved" && anchoring.outcome.tier).toBe("exact");
    const walks = countWalks();
    the("tbody", container).insertAdjacentHTML(
      "beforeend",
      `<tr><td>Task 1</td><td>${avatar("KM", "h-6 w-6")}</td></tr><tr><td>Task 2</td><td>${avatar("KM", "h-6 w-6")}</td></tr>`,
    );
    await settled();
    expect(walks()).toBe(0);
    expect(changes).toEqual([]);
  });

  it("scores only the elements added when none of them could rival its element", async () => {
    // 50 more invoices load below the toolbar. Their buttons share the
    // Export button's role, but not its name.
    const container = await mount(invoicesApp());
    const { changes } = watch(captureFingerprint(the("[data-name=export]", container)));
    const walks = countWalks();
    the("tbody", container).insertAdjacentHTML(
      "beforeend",
      Array.from(
        { length: 50 },
        (_, i) =>
          `<tr class="invoice-row"><td class="cell">INV-${1000 + i}</td><td class="cell"><button class="icon-button" aria-label="More actions for INV-${1000 + i}">⋯</button></td></tr>`,
      ).join(""),
    );
    await settled();
    expect(walks()).toBe(0);
    expect(changes).toEqual([]);
  });

  it("doesn't look again when a remembered lookalike re-renders beside the exact match", async () => {
    // Bootstrap's × is named Close, as the footer button the step points at
    // is, and comes within the margin of it. But it was remembered at
    // capture, and against an exact match a remembered lookalike is no
    // rival, so a header that re-renders doesn't make the step resolve again.
    const container = await mount(`
      <div role="dialog" aria-label="Share this dashboard">
        <div class="modal-header">
          <button type="button" class="btn-close" aria-label="Close"></button>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-name="close">Close</button>
        </div>
      </div>`);
    const { anchoring, changes } = watch(captureFingerprint(the("[data-name=close]", container)));
    expect(verdict(anchoring.outcome)).toBe("close");
    const walks = countWalks();
    const header = the(".modal-header", container);
    header.replaceWith(header.cloneNode(true));
    await settled();
    expect(walks()).toBe(0);
    expect(changes).toEqual([]);
  });

  it("resolves again rather than score more than 1,000 added elements one by one", async () => {
    // A background tab gets no frames, so what's added piles up until the
    // tab is shown. Past 1,000 elements, the list isn't kept.
    const container = await mount(invoicesApp());
    const { changes } = watch(captureFingerprint(the("[data-name=export]", container)));
    const walks = countWalks();
    const feed = document.createElement("ul");
    container.append(feed);
    for (let i = 0; i < 1500; i++) feed.append(document.createElement("li"));
    await settled();
    expect(walks()).toBe(1);
    expect(changes).toEqual([]);
  });

  it("re-resolves once for a burst of changes", async () => {
    // 200 replacements of the button in one task, as a list re-rendering
    // its items one by one would make.
    const container = await mount(
      `<main><button class="btn" data-name="export-0">Export invoices</button></main>`,
    );
    const { changes } = watch(captureFingerprint(the("button", container)));
    const walks = countWalks();
    for (let i = 1; i <= 200; i++) {
      const fresh = document.createElement("button");
      fresh.className = "btn";
      fresh.dataset.name = `export-${i}`;
      fresh.textContent = "Export invoices";
      the("button", container).replaceWith(fresh);
    }
    await settled();
    expect(walks()).toBe(1);
    expect(changes).toEqual(["export-200"]);
  });

  it("takes about a tenth of the main thread on a page that never stops changing", async () => {
    // The step abstains, so any change could bring its element back. A live
    // feed adds an item every frame for two seconds, on a page of 5,000
    // elements. Without the budget, it would resolve on every frame.
    //
    // The looks are timed as they happen. Timing a few looks beforehand and
    // multiplying failed on CI's runners, whose speed changes from one second
    // to the next: looks timed at about 320 ms while the runner was slow,
    // then 4 looks in the two seconds once it was faster, came to 1,274 ms
    // against a limit of 770.
    const container = await mount(invoicesApp());
    const feed = document.createElement("ul");
    container.append(feed);
    const { anchoring, changes } = watch(mergeCustomers);
    expect(anchoring.outcome.status).toBe("abstained");
    const looks = timeLooks();
    const start = performance.now();
    let frames = 0;
    while (performance.now() - start < 2000) {
      feed.append(document.createElement("li"));
      frames++;
      await nextFrame();
    }
    const elapsed = performance.now() - start;
    const times = looks();
    const spent = times.reduce((sum, time) => sum + time, 0);
    // At least the first two changes, from the reserve, so the budget ran.
    expect(times.length).toBeGreaterThanOrEqual(2);
    expect(times.length).toBeLessThan(frames);
    // The 100 ms saved up, a tenth of the time that passed, and the last
    // look, which may start with little left and overdraw the account. A
    // look is timed here from its walk to the end of its task, which the
    // anchoring's own clock doesn't quite match, so a tenth more.
    expect(spent).toBeLessThan(1.1 * (100 + 0.1 * elapsed + Math.max(...times)));
    expect(changes).toEqual([]);
  });
});

describe("the share of the main thread a caller asks for", () => {
  // A flow reads its user's plan from the page (`shownAttributes`): the
  // snippet looks for the label on every page, all day, for every user who
  // hasn't ended the flow, in its segment or not, and nobody waits for it. It
  // asks for a hundredth of the main thread where a step takes a tenth.
  //
  // Each test makes one look slow, as a long page is on a slow phone, changes
  // the page again, and sees when the next look comes. A slower machine makes
  // the slow look slower still, and the wait after it longer, so "not yet" is
  // never a matter of the machine's speed.
  const lookAgainAfter = async (slow: number, share: number | undefined) => {
    const container = await mount(`<main><ul></ul></main>`);
    const feed = the("ul", container);
    const { anchoring } = watch(mergeCustomers, {
      wait: Infinity,
      ...(share === undefined ? {} : { share }),
    });
    expect(anchoring.outcome.status).toBe("abstained");
    const walks = countWalks();
    slowNextWalk(slow);
    feed.append(document.createElement("li"));
    await settled();
    expect(walks()).toBe(1);
    feed.append(document.createElement("li"));
    return walks;
  };

  it(
    "is a hundredth, with a hundredth's savings: a look of 30 ms isn't followed by another within a second",
    { timeout: 40_000 },
    async () => {
      // 10 ms saved up, so the look overdraws by at least 20 ms, which a
      // hundredth repays in 2 seconds.
      const walks = await lookAgainAfter(30, 0.01);

      await new Promise((done) => setTimeout(done, 1000));
      await settled();
      expect(walks()).toBe(1);

      // It is still due, and comes once the budget has recovered.
      await expect.poll(walks, { timeout: 30_000, interval: 250 }).toBe(2);
    },
  );

  it("is a tenth, with a tenth's savings, for a caller that asks for none: a look of 30 ms is followed by another at once", async () => {
    // 100 ms saved up, which a look of 30 ms doesn't use up.
    const walks = await lookAgainAfter(30, undefined);

    await settled();
    expect(walks()).toBe(2);
  });

  it.for([
    { share: undefined, as: "none" },
    { share: 0, as: "none of it, which would never look again" },
    { share: -0.5, as: "less than none" },
    { share: 1.5, as: "more than all of it" },
    { share: Number.NaN, as: "no number" },
  ])(
    "is a tenth for a caller that asks for $as: a look of 130 ms is followed by another after a wait, within seconds",
    { timeout: 20_000 },
    async ({ share }) => {
      // 100 ms saved up, so the look overdraws by at least 30 ms, which a
      // tenth repays in 300 ms. A hundredth would take 12 seconds, and a
      // share above the whole main thread would have nothing to repay.
      const walks = await lookAgainAfter(130, share);

      await settled();
      expect(walks()).toBe(1);
      await expect.poll(walks, { timeout: 8000, interval: 50 }).toBe(2);
    },
  );
});

// Chromium only, since it throttles the CPU: test/browsers.ts has why.
describe.runIf(inChromium)("budget", () => {
  it("still resolves a change it had to wait for, though nothing changes after", async () => {
    // A live feed keeps a slow phone busy until the budget runs out, and the
    // element arrives while a re-resolve is waiting for it. Nothing changes
    // after that, so only the end of the wait can find the element.
    //
    // The test waits for as long as the anchoring asked to. A fixed 5 seconds
    // failed on CI's slower runners, where the wait alone came near it. The
    // step never times out here, because the look just before it does would
    // find the element too, and that isn't the look this test is about.
    const session = cdp();
    await session.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    onTestFinished(async () => {
      await session.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    });
    const container = await mount(invoicesApp());
    const feed = document.createElement("ul");
    container.append(feed);
    const { anchoring, changes } = watch(mergeCustomers, { wait: Infinity });
    expect(anchoring.outcome.status).toBe("abstained");
    const wait = await busyUntilWaiting(feed, 100);
    the("[role=toolbar]", container).insertAdjacentHTML("beforeend", mergeButton);
    await endOf(wait);
    expect(changes).toEqual(["merge"]);
  });
});

describe("stopping", () => {
  it("leaves nothing running", async () => {
    const { container, rerender } = await renderReact(toolbar([exportButton("export-1")]));
    const { anchoring, changes } = watch(
      captureFingerprint(the("[data-name=export-1]", container)),
    );
    const walks = countWalks();
    anchoring.stop();
    anchoring.stop();
    rerender(toolbar([exportButton("export-2")]));
    await settled();
    expect(walks()).toBe(0);
    expect(changes).toEqual([]);
  });

  it("can be stopped from onChange", async () => {
    // The player ends a step whose element has gone.
    const { container, rerender } = await renderReact(toolbar([exportButton()]));
    const changes: (string | null)[] = [];
    const anchoring = anchor(
      captureFingerprint(the("[data-name=export]", container)),
      document,
      (outcome) => {
        changes.push(verdict(outcome));
        anchoring.stop();
      },
    );
    rerender(toolbar([]));
    await settled();
    rerender(toolbar([exportButton()]));
    await settled();
    expect(changes).toEqual(["too_weak"]);
  });

  it("cancels a re-resolve that was waiting for its budget", async () => {
    // A busy page uses up the budget, so the next re-resolve waits on a
    // timer. Stopping must cancel it.
    const container = await mount(invoicesApp());
    const feed = document.createElement("ul");
    container.append(feed);
    const { anchoring } = watch(mergeCustomers);
    expect(anchoring.outcome.status).toBe("abstained");
    const walks = countWalks();
    const wait = await busyUntilWaiting(feed, 20);
    anchoring.stop();
    const atStop = walks();
    // Past the end of the wait it cancelled, however long a slow machine
    // made it. A fixed second would miss a timer still running past it.
    await endOf(wait);
    expect(walks()).toBe(atStop);
  });
});
