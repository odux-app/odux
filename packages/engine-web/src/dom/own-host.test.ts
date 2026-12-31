import { resolve } from "@odux/engine-core";
import { describe, expect, it, onTestFinished } from "vitest";
import {
  countWalks,
  mergeCustomers,
  nextFrame,
  settled,
  the,
  verdict,
  watch,
} from "../../test/anchoring.ts";
import { mount } from "../../test/render.ts";
import { domCandidateProvider } from "../candidates/candidates.ts";
import { captureFingerprint } from "../capture/capture.ts";
import { hostTag } from "./own-host.ts";

// A page with a guide showing on it. The runtime draws every guide in the
// shadow root of its own host, the last child of <body>, and to the engine
// the page is what it was before the guide: the host is no part of it.

/** Mounts odux's host as the runtime does, with a guide drawn in its shadow root. */
function drawGuide(html: string): ShadowRoot {
  const host = document.createElement(hostTag);
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = html;
  document.body.append(host);
  onTestFinished(() => host.remove());
  return root;
}

/** A tooltip with a button of its own, as a step of a guide has to move on. */
const tooltip = `<div class="tooltip"><p>Pick a plan, then go on.</p><button id="next" class="btn" data-name="guide next">Next</button></div>`;

/** A sign-up wizard's step, whose own button is named like the guide's. */
const wizard = `<main><h1>Choose a plan</h1><footer><button id="next" class="btn" data-name="wizard next">Next</button></footer></main>`;

describe("what a guide draws is no candidate", () => {
  it("leaves out the host and everything in its shadow root", async () => {
    await mount(wizard);
    const root = drawGuide(tooltip);

    const candidates = Array.from(
      domCandidateProvider(document).candidates(),
      ({ handle }) => handle,
    );

    expect(candidates).toContain(the("[data-name='wizard next']"));
    expect(candidates).not.toContain(root.host);
    expect(candidates.filter((element) => element.getRootNode() === root)).toEqual([]);
  });

  it("shows a step for a wizard's Next as it did before, with a tooltip's own Next beside it", async () => {
    // The two buttons read alike. Were the guide's a candidate, the step
    // would lose its lead over it and show only through its recorded
    // selector, flagged for the author to confirm, on a page nobody changed.
    await mount(wizard);
    const fingerprint = captureFingerprint(the("[data-name='wizard next']"));
    const provider = domCandidateProvider(document);
    const before = resolve(fingerprint, provider);

    drawGuide(tooltip);
    const after = resolve(fingerprint, provider);

    expect(verdict(after)).toBe("wizard next");
    expect(after.tier).toBe(before.tier);
    expect(after.status === "resolved" && after.followed).toBeUndefined();
  });

  it("captures a button's id while a guide that uses the same id is showing", async () => {
    // An author picks the next step's element with the last step's tooltip
    // still on the page. An id counts only where it is one element's alone.
    await mount(wizard);
    drawGuide(tooltip);

    const { signals } = captureFingerprint(the("[data-name='wizard next']"));

    expect(signals.stableIds).toEqual([{ attribute: "id", value: "next" }]);
  });
});

describe("what a guide draws isn't watched", () => {
  /** Moves the tooltip every frame, as following an element down a scrolling page does. */
  async function redraw(root: ShadowRoot): Promise<void> {
    const drawn = the(".tooltip", root);
    for (let frame = 0; frame < 30; frame++) {
      drawn.setAttribute("data-frame", String(frame));
      drawn.append(document.createElement("span"));
      await nextFrame();
    }
    await settled();
  }

  it("looks at the page no more for a guide redrawn every frame, in a host mounted before the step started", async () => {
    // A step that abstains looks again at every change to the page, since any
    // of them could bring its element. Its own tooltip moving is none.
    await mount(wizard);
    const root = drawGuide(tooltip);
    const { changes } = watch(mergeCustomers);
    await settled();
    const walks = countWalks();

    await redraw(root);

    expect(walks()).toBe(0);
    expect(changes).toEqual([]);
  });

  it("looks at the page no more for one redrawn in a host mounted after the step started", async () => {
    await mount(wizard);
    const { changes } = watch(mergeCustomers);
    const root = drawGuide(tooltip);
    await settled();
    const walks = countWalks();

    await redraw(root);

    expect(walks()).toBe(0);
    expect(changes).toEqual([]);
  });
});
