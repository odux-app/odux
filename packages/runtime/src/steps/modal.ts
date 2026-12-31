// A modal step: a box in the middle of the window, over the page, with no
// element to point at.
import type { ModalStep } from "@odux/flow-schema";
import { nextButton, type Control } from "../ui/controls.ts";
import type { Host } from "../ui/host.ts";
import { adopt } from "../ui/sheet.ts";
import { dress, type Themed } from "../ui/theme.ts";
import { tokens } from "../ui/tokens.ts";

/** A modal on the page. */
export interface Modal {
  /**
   * Takes the modal off the page, gives the page back to the user and puts
   * keyboard focus where it was. Safe to call more than once.
   */
  remove(): void;
}

export interface ModalOptions extends Themed {
  /**
   * Called once when the user closes the modal, with its close button or the
   * Escape key, after it is gone. Not called when `remove` takes it away.
   */
  onClose?: () => void;
  /** What a screen reader hears its close button called. "Close" when left out. */
  closeLabel?: string;
  /** The button that moves the guide on, under its words. None when left out. */
  next?: Control;
}

/** The widest a modal gets, in pixels: about 55 characters a line of its body. */
const widest = 480;

/** Pixels kept between a modal and the window's edge, on a window too small for its widest. */
const edge = 16;

/**
 * The dialog fills the window and is the scrim itself, and the sheet, the
 * white box, sits in its middle. The browser's own backdrop is left clear:
 * before 2024 a backdrop read no custom property of its dialog, so a scrim
 * drawn there would take no colour from a theme.
 *
 * Every length is in pixels, for the reason a bubble's are (bubble.ts). The
 * sheet is as wide as the window allows up to its widest, and no taller than
 * the window: longer words scroll inside it, under a close button and over a
 * row of buttons that both stay put.
 *
 * The close button's cross is two bars of its own, so the page loads no icon.
 */
const styles = `.modal {
  position: fixed;
  inset: 0;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: ${String(edge)}px;
  border: 0;
  background: var(--odux-scrim);
  color: var(--odux-ink);
  font: 400 16px/24px var(--odux-font-sans);
  overflow: hidden;
}
.modal[open] {
  display: grid;
  place-items: center;
}
.modal:focus {
  outline: none;
}
.modal::backdrop {
  background: transparent;
}
.modal > .sheet {
  position: relative;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: 100%;
  max-width: ${String(widest)}px;
  max-height: 100%;
  border: 1px solid var(--odux-border);
  border-radius: var(--odux-radius-lg);
  background: var(--odux-bg);
  box-shadow: var(--odux-shadow-md);
  overflow: hidden;
}
.modal .words {
  flex: 0 1 auto;
  min-height: 0;
  padding: 24px;
  overflow: auto;
  overflow-wrap: anywhere;
}
.modal .title {
  margin: 0;
  padding-inline-end: 32px;
  font: 600 18px/26px var(--odux-font-sans);
}
.modal .body {
  margin: 0;
}
.modal .body:first-child {
  padding-inline-end: 32px;
}
.modal .title + .body {
  margin-top: 8px;
  color: var(--odux-ink-muted);
}
.modal .actions {
  flex: none;
  padding: 0 24px 24px;
}
.modal .close {
  position: absolute;
  inset-block-start: 12px;
  inset-inline-end: 12px;
  box-sizing: border-box;
  width: 32px;
  height: 32px;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: var(--odux-radius-sm);
  background: transparent;
  color: var(--odux-ink-muted);
  cursor: pointer;
  -webkit-appearance: none;
  appearance: none;
}
.modal .close:hover {
  background: var(--odux-surface);
  color: var(--odux-ink);
}
.modal .close:focus-visible {
  outline: 2px solid var(--odux-focus);
  outline-offset: 2px;
}
.modal .close::before,
.modal .close::after {
  content: "";
  position: absolute;
  top: 15px;
  left: 8px;
  width: 16px;
  height: 2px;
  border-radius: 1px;
  background: currentColor;
  transform: rotate(45deg);
}
.modal .close::after {
  transform: rotate(-45deg);
}`;

/** How many modals this script has made, so that each one's title and body have ids of their own. */
let made = 0;

/**
 * Shows a modal step in the host, in the middle of the window, until the
 * user closes it or `remove` is called.
 *
 * It is the browser's own modal dialog, for what only that gives. It is
 * drawn in the top layer, above everything a page can stack with `z-index`
 * and above the page's own dialogs that were open before it. And the page
 * behind it is inert: it takes no click and no key, and no keyboard focus.
 *
 * Keyboard focus goes to the modal when it opens, so that a screen reader
 * says its title, and Tab reaches its close button. Tab and Shift+Tab then
 * go round inside it: the browser would let them out to its own toolbar,
 * and, where the customer's app is in a frame, to the page around the frame.
 * When the modal goes, focus is back where it was.
 *
 * The user closes it with the close button or the Escape key. Either tells
 * `onClose`, and what closing means for the guide is the caller's to say.
 * Given `next`, it holds that button too, and pressing it is the caller's
 * to act on: the modal stays until it is removed.
 *
 * The title and the body are set as text, never as HTML, so a flow can't put
 * markup into a customer's page.
 *
 * A script in the page's `<head>` can ask for a modal before there is a
 * `<body>` for the host to be in. It then opens as soon as the host is on
 * the page.
 */
export function showModal(host: Host, step: ModalStep, options: ModalOptions = {}): Modal {
  const page = host.element.ownerDocument;
  // A document with no window draws nothing.
  if (!page.defaultView) return { remove: () => undefined };

  adopt(host.root, tokens);
  adopt(host.root, styles);
  made += 1;
  const named = `odux-modal-${String(made)}`;

  const dialog = page.createElement("dialog");
  dialog.className = "modal";
  // The dialog is the scrim too, so its look is the sheet's and the scrim's.
  dress(host.root, dialog, options.theme);
  // Focusable from script and not a stop of its own on the way round.
  dialog.tabIndex = -1;
  const sheet = page.createElement("div");
  sheet.className = "sheet";
  const words = page.createElement("div");
  words.className = "words";
  if (step.title !== undefined) {
    const title = page.createElement("h2");
    title.className = "title";
    title.id = `${named}-title`;
    title.textContent = step.title;
    words.append(title);
    dialog.setAttribute("aria-labelledby", title.id);
  }
  const body = page.createElement("p");
  body.className = "body";
  body.id = `${named}-body`;
  body.textContent = step.body;
  words.append(body);
  // With no title, its body is all there is to name it by.
  dialog.setAttribute(step.title === undefined ? "aria-labelledby" : "aria-describedby", body.id);
  const close = page.createElement("button");
  close.type = "button";
  close.className = "close";
  close.setAttribute("aria-label", options.closeLabel ?? "Close");
  sheet.append(words);
  // Before the close button, so that Tab from the modal's words reaches it first.
  if (options.next) sheet.append(nextButton(host, options.next));
  sheet.append(close);
  dialog.append(sheet);

  let gone = false;
  let waiting: MutationObserver | undefined;

  const leave = (): void => {
    gone = true;
    waiting?.disconnect();
    // Closed before it is removed: closing is what puts keyboard focus back
    // where it was when the modal opened.
    if (dialog.open) dialog.close();
    dialog.remove();
  };
  const closedByUser = (): void => {
    if (gone) return;
    leave();
    options.onClose?.();
  };

  close.addEventListener("click", closedByUser);
  // The Escape key, and whatever else a browser closes its dialogs with.
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closedByUser();
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.key !== "Tab") return;
    // Moved here and not by the browser, so that it goes round the same way
    // in each: Safari's Tab passes over buttons unless the user has asked
    // their system otherwise, and would leave the modal with no focus.
    event.preventDefault();
    // Everything in the modal that takes focus, in order.
    const stops = Array.from(dialog.querySelectorAll<HTMLElement>("button"));
    const on = stops.findIndex((stop) => stop === host.root.activeElement);
    const next = event.shiftKey ? (on <= 0 ? stops.length - 1 : on - 1) : (on + 1) % stops.length;
    stops[next]?.focus();
  });

  const open = (): boolean => {
    if (!host.element.isConnected) return false;
    host.root.append(dialog);
    dialog.showModal();
    dialog.focus({ preventScroll: true });
    return true;
  };
  if (!open()) {
    waiting = new MutationObserver(() => {
      if (open()) waiting?.disconnect();
    });
    // The host goes into `<body>` as soon as the parser makes one (host.ts).
    waiting.observe(page.documentElement, { childList: true, subtree: true });
  }

  return {
    remove() {
      if (!gone) leave();
    },
  };
}
