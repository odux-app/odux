// The buttons a step holds for the user to move the guide with: one that
// moves it on, and one that ends it. A step shown on its own holds neither.
import type { Host } from "./host.ts";
import { adopt } from "./sheet.ts";
import { tokens } from "./tokens.ts";

/** A button of a step: what it says, and what pressing it does. */
export interface Control {
  readonly label: string;
  readonly press: () => void;
}

/** What a step holds for the user to move the guide with. */
export interface Controls {
  /**
   * Moves the guide on: "Next", or "Done" on a flow's last step. Left out
   * where the step moves on some other way, as by a click on its element.
   */
  readonly next?: Control;
  /** Ends the guide. Drawn as a cross, and named by its label for a screen reader. */
  readonly close?: Control;
}

/**
 * The button that moves the guide on is the one filled button of a step: the
 * design system spends its accent on one action a view. It is 28 pixels tall
 * in a bubble, whose text is the small size, and 40 in a modal.
 *
 * The cross is two bars of its own, so the page loads no icon. In a bubble
 * its button is 24 pixels square, the least a pointer target should be, in
 * the bubble's corner at the end of its first line. A banner's is the same
 * button, at the end of its row (banner.ts), and a checklist's in the
 * corner of its list (checklist.ts).
 */
const styles = `.next {
  box-sizing: border-box;
  margin: 0;
  padding: 4px 12px;
  border: 0;
  border-radius: var(--odux-radius-md);
  background: var(--odux-accent);
  color: var(--odux-on-accent);
  font: 500 14px/20px var(--odux-font-sans);
  cursor: pointer;
  -webkit-appearance: none;
  appearance: none;
}
.next:hover,
.next:active {
  background: var(--odux-accent-hover);
}
.next:focus-visible {
  outline: 2px solid var(--odux-focus);
  outline-offset: 2px;
}
.modal .next {
  padding: 8px 16px;
  font: 500 16px/24px var(--odux-font-sans);
}
.actions {
  display: flex;
  justify-content: flex-end;
}
.bubble > .actions {
  margin-top: 12px;
}
.bubble > .close {
  position: absolute;
  inset-block-start: 8px;
  inset-inline-end: 8px;
}
.bubble > .close,
.banner > .close,
.checklist > .close {
  box-sizing: border-box;
  width: 24px;
  height: 24px;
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
.bubble > .close:hover,
.checklist > .close:hover {
  background: var(--odux-surface);
  color: var(--odux-ink);
}
.banner > .close:hover {
  background: var(--odux-bg);
  color: var(--odux-ink);
}
.bubble > .close:focus-visible,
.banner > .close:focus-visible,
.checklist > .close:focus-visible {
  outline: 2px solid var(--odux-focus);
  outline-offset: 2px;
}
.bubble > .close::before,
.bubble > .close::after,
.banner > .close::before,
.banner > .close::after,
.checklist > .close::before,
.checklist > .close::after {
  content: "";
  position: absolute;
  top: 11px;
  left: 6px;
  width: 12px;
  height: 2px;
  border-radius: 1px;
  background: currentColor;
  transform: rotate(45deg);
}
.bubble > .close::after,
.banner > .close::after,
.checklist > .close::after {
  transform: rotate(-45deg);
}
.bubble.closable > :first-child {
  padding-inline-end: 24px;
}`;

/**
 * The button that moves the guide on, in a row of its own at the foot of a
 * step. Its label is set as text.
 */
export function nextButton(host: Host, control: Control): HTMLElement {
  const page = host.element.ownerDocument;
  adopt(host.root, tokens);
  adopt(host.root, styles);
  const row = page.createElement("div");
  row.className = "actions";
  const button = page.createElement("button");
  button.type = "button";
  button.className = "next";
  button.textContent = control.label;
  button.addEventListener("click", () => {
    control.press();
  });
  row.append(button);
  return row;
}

/** The cross that ends the guide, for a bubble's corner, the end of a banner or a checklist's corner. */
export function closeButton(host: Host, control: Control): HTMLButtonElement {
  const page = host.element.ownerDocument;
  adopt(host.root, tokens);
  adopt(host.root, styles);
  const button = page.createElement("button");
  button.type = "button";
  button.className = "close";
  button.setAttribute("aria-label", control.label);
  button.addEventListener("click", () => {
    control.press();
  });
  return button;
}
