import { resolve, type CandidateProvider, type ResolveOutcome } from "@odux/engine-core";
import type { Fingerprint } from "@odux/flow-schema";
import { describe, expect, it } from "vitest";
import { the, verdict } from "../../test/anchoring.ts";
import { addFrame, inside, onItsOwnPage, reload, vitestFrame } from "../../test/frames.ts";
import { mount } from "../../test/render.ts";
import { domCandidateProvider } from "./candidates.ts";
import { captureFingerprint } from "../capture/capture.ts";

// A step whose element is inside a same-origin iframe: a support widget, a
// rich-text editor, an embedded help article. Its recorded selectors were
// made in the iframe's own document, so capture records how to find the
// iframe too, and following looks them up inside it (ODUX-110). Until then
// each was looked up in the page around the iframe.

const provider = domCandidateProvider(document);

/**
 * The lookup as it was until ODUX-110: every recorded selector in the page's
 * own document, whichever document it was recorded in. Each case below says
 * what that found, so the fixture is known to be one the old lookup got
 * wrong.
 */
const inThePage: CandidateProvider<Element> = {
  ...provider,
  follow: (name, selector) => provider.follow?.(name, selector),
};

/** What a look came to: the element's data-name or why nothing shows, how it was told from its twins, and the flag. */
function shown(outcome: ResolveOutcome<Element>): string {
  const by = outcome.tier === "exact" && outcome.chosenBy ? `, by ${outcome.chosenBy}` : "";
  const followed = outcome.status === "resolved" ? outcome.followed : undefined;
  const flag = followed ? `, flagged${followed.selector ? ` (${followed.selector})` : ""}` : "";
  return `${verdict(outcome) ?? "?"}${by}${flag}`;
}

const look = (fingerprint: Fingerprint) => shown(resolve(fingerprint, provider));
const lookInThePage = (fingerprint: Fingerprint) => shown(resolve(fingerprint, inThePage));

// A help desk's ticket page with a support widget in a srcdoc iframe. The
// page's Save and the widget's Send are both Bootstrap's primary button, so
// the selector a recorder saves for either is button.btn.btn-primary.
const widget = (send = "Send") =>
  `<form aria-label='Message support'><textarea aria-label='Your message'></textarea>` +
  `<button class='btn btn-primary' type='submit' data-name='send'>${send}</button></form>`;
const helpDesk = (frame: string) => `
  <main>
    <form aria-label="Ticket">
      <input aria-label="Subject">
      <button class="btn btn-primary" type="submit" data-name="save">Save</button>
    </form>
    ${frame}
  </main>`;
const widgetFrame = `<iframe class="support-widget" title="Support" srcdoc="${widget()}"></iframe>`;

describe("capturing a step inside an iframe", () => {
  it("records every element of these tests inside the iframe Vitest runs them in", async () => {
    // The page's top is Vitest's own page (test/frames.ts).
    const container = await mount(`<button data-name="save">Save</button>`);
    const recorded = captureFingerprint(the("[data-name=save]", container)).signals
      .recordedSelectors;
    expect(recorded?.frames).toEqual([vitestFrame]);
    expect(window.top?.document.querySelector(vitestFrame)).toBe(window.frameElement);
    expect(onItsOwnPage(recorded)).not.toHaveProperty("frames");
  });

  it("records how to find a support widget's iframe, beside the selectors made inside it", async () => {
    const container = await mount(helpDesk(widgetFrame));
    const send = the("[data-name=send]", inside(the("iframe", container)));
    expect(onItsOwnPage(captureFingerprint(send).signals.recordedSelectors)).toEqual({
      css: "button.btn.btn-primary",
      positionalPath: "body > form:nth-child(1) > button:nth-child(2)",
      xpath: "/html/body/form/button",
      frames: ["iframe.support-widget"],
    });
    // Save, in the page, has the same CSS selector and no frame.
    const save = captureFingerprint(the("[data-name=save]", container)).signals.recordedSelectors;
    expect(onItsOwnPage(save)).toMatchObject({ css: "button.btn.btn-primary" });
    expect(onItsOwnPage(save)).not.toHaveProperty("frames");
  });

  it("tells the second of two chat widgets with the same class by its position", async () => {
    const container = await mount(`
      <aside>
        <iframe class="chat" srcdoc="<button data-name='first'>Reply</button>"></iframe>
        <iframe class="chat" srcdoc="<button data-name='second'>Reply</button>"></iframe>
      </aside>`);
    const [, second] = Array.from(container.querySelectorAll("iframe"));
    const reply = the("[data-name=second]", inside(second ?? null));
    const fingerprint = captureFingerprint(reply);
    expect(onItsOwnPage(fingerprint.signals.recordedSelectors)?.frames).toEqual([
      "iframe.chat:nth-child(2)",
    ]);
    const { css = "", frames } = fingerprint.signals.recordedSelectors ?? {};
    expect(provider.follow?.("css", css, frames)?.handle).toBe(reply);
  });

  it("records one selector for each frame around a rich-text editor inside an embedded form", async () => {
    // A form embedded in a page, and the editor's own iframe inside it, as
    // TinyMCE draws its content.
    const container = await mount(
      `<main><iframe class="embedded-form" srcdoc="<form></form>"></iframe></main>`,
    );
    const form = the("form", inside(the("iframe", container)));
    const editor = await addFrame(form, `<p data-name="paragraph">Hello</p>`, "tox-edit-area");
    const fingerprint = captureFingerprint(the("[data-name=paragraph]", editor));
    expect(onItsOwnPage(fingerprint.signals.recordedSelectors)).toEqual({
      css: "p",
      positionalPath: "body > p:nth-child(1)",
      xpath: "/html/body/p",
      frames: ["iframe.embedded-form", "iframe.tox-edit-area"],
    });
  });

  it("records no selector behind an iframe in a shadow root, which no selector finds", async () => {
    // Before, the three were kept and looked up in the page, where they
    // could only find another element.
    const container = await mount(
      `<chat-launcher><template shadowrootmode="open"><div class="panel"></div></template></chat-launcher>`,
    );
    const panel = the(".panel", the("chat-launcher", container).shadowRoot ?? undefined);
    const chat = await addFrame(panel, `<button data-name="send">Send</button>`);
    const fingerprint = captureFingerprint(the("[data-name=send]", chat));
    expect(fingerprint.signals.recordedSelectors).toBeUndefined();
    // It is still a candidate, and resolves on its score.
    expect(look(fingerprint)).toBe("send");
  });
});

describe("following a selector recorded inside an iframe", () => {
  it("lands on the widget's Send, never on the page's Save, which has the same selector", async () => {
    const container = await mount(helpDesk(widgetFrame));
    const send = the("[data-name=send]", inside(the("iframe", container)));
    const fingerprint = captureFingerprint(send);
    const { css = "", frames } = fingerprint.signals.recordedSelectors ?? {};
    expect(provider.follow?.("css", css, frames)?.handle).toBe(send);
    expect(inThePage.follow?.("css", css)?.handle).toBe(the("[data-name=save]", container));
    // On the page nobody changed, the score settles it and nothing is followed.
    expect(look(fingerprint)).toBe("send");

    // A release rewords Send as Submit, which fails the name check, so the
    // engine follows the selector, flagged. Save, in the form named Ticket,
    // sits in none of Send's named sections, so it isn't Send's runner-up
    // (ODUX-67); until then Send failed the margin against it instead. In the
    // page the selector found Save, which capture remembered as a lookalike,
    // so the step showed nothing, where a DAP that supports iframes shows its
    // guide.
    send.textContent = "Submit";
    const outcome = resolve(fingerprint, provider);
    expect(shown(outcome)).toBe("send, flagged (css)");
    expect(outcome).toMatchObject({ tier: "healed", followed: { failed: "name_mismatch" } });
    expect(lookInThePage(fingerprint)).toBe("name_mismatch");
  });

  it("reads the found element with its frame's route, as the candidate walk does", async () => {
    const container = await mount(helpDesk(widgetFrame));
    const send = the("[data-name=send]", inside(the("iframe", container)));
    const { css = "", frames } = captureFingerprint(send).signals.recordedSelectors ?? {};
    const walked = Array.from(provider.candidates()).find(({ handle }) => handle === send);
    expect(walked?.signals.routePattern).toBe(location.pathname + location.search);
    expect(provider.follow?.("css", css, frames)?.signals).toMatchObject({
      role: "button",
      accessibleName: "Send",
      routePattern: walked?.signals.routePattern,
    });
  });

  it("lands on the button of a help article embedded from its own URL", async () => {
    // The article is on another route than the page, so whatever a selector
    // found in the page was off the step's route: nothing was followed, and
    // the step showed nothing where a DAP that supports iframes shows its
    // guide.
    const container = await mount(`
      <main>
        <button type="button" data-name="checkout">Check out</button>
        <iframe class="help" src="/test/help-article.html"></iframe>
      </main>`);
    const pay = the("button", inside(the("iframe", container)));
    const fingerprint = captureFingerprint(pay);
    expect(fingerprint.signals.routePattern).toBe("/test/help-article.html");
    expect(onItsOwnPage(fingerprint.signals.recordedSelectors)).toMatchObject({
      css: "button",
      frames: ["iframe.help"],
    });
    pay.textContent = "Complete purchase";
    const outcome = resolve(fingerprint, provider);
    expect(shown(outcome)).toBe("help button, flagged (css)");
    expect(outcome.status === "resolved" && outcome.match.candidate.signals.routePattern).toBe(
      "/test/help-article.html",
    );
    expect(lookInThePage(fingerprint)).toBe("name_mismatch");
  });

  it("finds its way through a frame inside a frame", async () => {
    const container = await mount(
      helpDesk(`<iframe class="embedded-form" srcdoc="<form aria-label='Reply'></form>"></iframe>`),
    );
    const form = the("form", inside(the("iframe", container)));
    const editor = await addFrame(form, widget(), "editor");
    const send = the("[data-name=send]", editor);
    const fingerprint = captureFingerprint(send);
    send.textContent = "Submit";
    const outcome = resolve(fingerprint, provider);
    expect(shown(outcome)).toBe("send, flagged (css)");
    expect(outcome.status === "resolved" && outcome.match.candidate.handle).toBe(send);
    expect(lookInThePage(fingerprint)).toBe("name_mismatch");
  });

  it("follows the positional path and the XPath inside the frame, as it does the CSS selector", async () => {
    // The widget is laid out as the page is, so each of Send's paths is
    // also the path of the page's Save.
    const at = document.body.children.length;
    const filler = "<div></div>".repeat(at);
    const page = (button: string) => `<main><form aria-label='Ticket'>${button}</form></main>`;
    const container = await mount(
      page(`<button class="btn btn-primary" data-name="save">Save</button>`) +
        `<iframe class="support-widget" srcdoc="${filler}<div>${page(
          `<button class='btn btn-primary' data-name='send'>Send</button>`,
        )}</div>"></iframe>`,
    );
    const save = the("[data-name=save]", container);
    const send = the("[data-name=send]", inside(the("iframe", container)));
    const recorded = captureFingerprint(send).signals.recordedSelectors ?? {};
    const { positionalPath = "", xpath = "", frames } = recorded;
    const ofSave = captureFingerprint(save).signals.recordedSelectors;
    expect(ofSave).toMatchObject({ positionalPath, xpath });
    for (const [name, selector] of [
      ["positionalPath", positionalPath],
      ["xpath", xpath],
    ] as const) {
      expect(provider.follow?.(name, selector, frames)?.handle).toBe(send);
      expect(inThePage.follow?.(name, selector)?.handle).toBe(save);
    }

    // A redesign rewords and restyles Send, so its CSS selector finds
    // nothing and its positional path is followed.
    const fingerprint = captureFingerprint(send);
    send.textContent = "Submit";
    send.className = "btn btn-success";
    expect(look(fingerprint)).toBe("send, flagged (positionalPath)");
    expect(lookInThePage(fingerprint)).toBe("ambiguous");
  });

  // The page around the frame is never searched instead: Save is still
  // there, with Send's selector. Each case is what happened to the widget's
  // iframe, and why the engine then shows nothing for a Send reworded
  // Submit. With the widget off the page, the best candidate left is the
  // page's Save, on its role and classes alone. With it on the page, Send
  // leads, since Save sits in none of its named sections (ODUX-67), and
  // fails the name check.
  const lost: [string, (frame: HTMLIFrameElement) => unknown, string][] = [
    ["is removed", (frame) => frame.remove(), "too_weak"],
    ["is hidden", (frame) => (frame.style.display = "none"), "too_weak"],
    [
      // The cost: a frame its selector no longer finds breaks every
      // recorded selector inside it, and Send is still on the page.
      "is restyled, so its selector no longer finds it",
      (frame) => (frame.className = "chat-panel"),
      "name_mismatch",
    ],
    [
      // The selector now finds a tracking frame put before the widget,
      // which shows nothing.
      "has an iframe of its class put before it, which its selector finds first",
      (frame) =>
        frame.insertAdjacentHTML("beforebegin", "<iframe class='support-widget' hidden></iframe>"),
      "name_mismatch",
    ],
  ];
  for (const [what, change, engine] of lost) {
    it(`follows nothing once the frame ${what}`, async () => {
      const container = await mount(helpDesk(widgetFrame));
      const frame = the("iframe", container) as HTMLIFrameElement;
      const send = the("[data-name=send]", inside(frame));
      const fingerprint = captureFingerprint(send);
      const { css = "", frames } = fingerprint.signals.recordedSelectors ?? {};
      send.textContent = "Submit";
      change(frame);
      expect(provider.follow?.("css", css, frames)).toBeUndefined();
      expect(look(fingerprint)).toBe(engine);
    });
  }

  it("follows nothing into a frame showing a page the browser keeps from us", async () => {
    // The widget's iframe now shows another origin's page, which has a
    // button Send's selector would find. Its document can't be read.
    const container = await mount(helpDesk(widgetFrame));
    const frame = the("iframe", container);
    const fingerprint = captureFingerprint(the("[data-name=send]", inside(frame)));
    const { css = "", frames } = fingerprint.signals.recordedSelectors ?? {};
    const loaded = new Promise((done) => frame.addEventListener("load", done, { once: true }));
    frame.removeAttribute("srcdoc");
    frame.setAttribute("src", `data:text/html,${encodeURIComponent(widget())}`);
    await loaded;
    expect(provider.follow?.("css", css, frames)).toBeUndefined();
    expect(look(fingerprint)).toBe("too_weak");
  });

  it("follows nothing into a frame that now shows another page of the app", async () => {
    // The widget's iframe is given the help article, which has a button
    // the selector finds. It is on the article's route, not the step's.
    const container = await mount(
      `<main><iframe class="panel" srcdoc="<button data-name='send'>Send</button>"></iframe></main>`,
    );
    const frame = the("iframe", container);
    const fingerprint = captureFingerprint(the("[data-name=send]", inside(frame)));
    const { css = "", frames } = fingerprint.signals.recordedSelectors ?? {};
    const article = await reload(frame, (panel) => {
      panel.removeAttribute("srcdoc");
      panel.src = "/test/help-article.html";
    });
    expect(provider.follow?.("css", css, frames)?.handle).toBe(the("button", article));
    expect(resolve(fingerprint, provider).status).toBe("abstained");
  });

  it("finds Send again in the document a widget shows after it re-renders", async () => {
    const container = await mount(helpDesk(widgetFrame));
    const frame = the("iframe", container);
    const fingerprint = captureFingerprint(the("[data-name=send]", inside(frame)));
    const fresh = await reload(frame, (panel) => (panel.srcdoc = widget("Submit")));
    const outcome = resolve(fingerprint, provider);
    expect(shown(outcome)).toBe("send, flagged (css)");
    expect(outcome.status === "resolved" && outcome.match.candidate.handle).toBe(
      the("[data-name=send]", fresh),
    );
  });

  it("follows a step captured in the page's own document as before", async () => {
    // A fingerprint with no frames, as every step outside an iframe has on
    // a page that is its own top, and as every step captured before
    // version 12 has: its selectors are looked up in the page's document.
    const container = await mount(helpDesk(widgetFrame));
    const save = the("[data-name=save]", container);
    const captured = captureFingerprint(save);
    const recordedSelectors = onItsOwnPage(captured.signals.recordedSelectors);
    const fingerprint = { ...captured, signals: { ...captured.signals, recordedSelectors } };
    expect(recordedSelectors).not.toHaveProperty("frames");
    save.textContent = "Update";
    expect(look(fingerprint)).toBe("save, flagged (css)");
  });
});

describe("where the snippet itself runs inside an iframe", () => {
  // A customer's app embedded in a portal on its own origin: the portal's
  // page is the top, and the snippet is installed in the app, so the
  // provider's document is the app's. Capture counts frames from the top,
  // so every step of the app is recorded inside the app's own frame, and
  // following starts at the top to find its way back.
  const portal = `
    <main>
      <iframe class="app" srcdoc="<main><button class='btn' data-name='export'>Export</button><div class='slot'></div></main>"></iframe>
      <iframe class="news" srcdoc="<button class='btn' data-name='subscribe'>Subscribe</button>"></iframe>
    </main>`;

  it("follows a step of the app, and one in a widget inside the app", async () => {
    const container = await mount(portal);
    const app = inside(the("iframe.app", container));
    const inApp = domCandidateProvider(app);
    const exportButton = the("[data-name=export]", app);
    const recorded = captureFingerprint(exportButton).signals.recordedSelectors ?? {};
    expect(onItsOwnPage(recorded)?.frames).toEqual(["iframe.app"]);
    expect(inApp.follow?.("css", recorded.css ?? "", recorded.frames)?.handle).toBe(exportButton);

    const chat = await addFrame(the(".slot", app), widget(), "support-widget");
    const send = the("[data-name=send]", chat);
    const fingerprint = captureFingerprint(send);
    expect(onItsOwnPage(fingerprint.signals.recordedSelectors)?.frames).toEqual([
      "iframe.app",
      "iframe.support-widget",
    ]);
    send.textContent = "Submit";
    const outcome = resolve(fingerprint, inApp);
    expect(shown(outcome)).toBe("send, flagged (css)");
    expect(outcome.status === "resolved" && outcome.match.candidate.handle).toBe(send);
  });

  it("never follows into a frame beside the app's, whose elements are no candidates there", async () => {
    const container = await mount(portal);
    const inApp = domCandidateProvider(inside(the("iframe.app", container)));
    const subscribe = the("[data-name=subscribe]", inside(the("iframe.news", container)));
    const { css = "", frames } = captureFingerprint(subscribe).signals.recordedSelectors ?? {};
    // From the top of the page it is found, and from the app it isn't.
    expect(provider.follow?.("css", css, frames)?.handle).toBe(subscribe);
    expect(inApp.follow?.("css", css, frames)).toBeUndefined();
  });

  it("looks a step with no frames up in the app's own document, as one captured where the app was its own top", async () => {
    const container = await mount(portal);
    const app = inside(the("iframe.app", container));
    const found = domCandidateProvider(app).follow?.("css", "button.btn");
    expect(found?.handle).toBe(the("[data-name=export]", app));
  });
});

describe("twins inside an iframe", () => {
  const framed = (html: string) => `<iframe class="widget" srcdoc="${html}"></iframe>`;

  it("takes the twin in the step's recorded place inside the frame, where no row holds its record", async () => {
    // Two requests in a widget, an Approve on each, the step on Jenny's.
    // Both cards then show another user's requests, which nobody saw at
    // capture, so the place the selector finds is all there is to go by
    // (ODUX-72). That place is in the widget.
    const card = (person: string) =>
      `<div class='card'><div class='header'>${person}</div><div class='meta'>New member</div>` +
      `<div class='extra'><button class='ui button' data-name='${person}'>Approve</button></div></div>`;
    const container = await mount(
      `<main>${framed(`<div class='cards'>${card("Elliot")}${card("Jenny")}</div>`)}</main>`,
    );
    const widgetDocument = inside(the("iframe", container));
    const fingerprint = captureFingerprint(the("[data-name=Jenny]", widgetDocument));
    expect(look(fingerprint)).toBe("Jenny, by record");
    for (const [person, other] of [
      ["Elliot", "Stevie"],
      ["Jenny", "Veronika"],
    ] as const) {
      const name = the(`[data-name=${person}]`, widgetDocument)
        .closest(".card")
        ?.querySelector(".header");
      if (name) name.textContent = other;
    }
    expect(look(fingerprint)).toBe("Jenny, by position");
    expect(lookInThePage(fingerprint)).toBe("ambiguous");
  });
});
