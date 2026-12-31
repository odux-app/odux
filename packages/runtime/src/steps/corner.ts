// The corner of the window that odux's launchers share: the button that
// opens a checklist and the one that opens a resource centre, side by side,
// each with the panel it opens above the row.
import { edgeBox, leaveBox } from "./banner.ts";
import type { Host } from "../ui/host.ts";
import { adopt } from "../ui/sheet.ts";
import { dress, type Themed } from "../ui/theme.ts";
import { tokens } from "../ui/tokens.ts";

/** How far the corner is from the window's edges, and a panel from its button. */
const margin = 16;
const gap = 8;
/** How tall a launcher is: a line of its words, the room around it and its border. */
const button = 38;
/** How wide a panel is where the window has room. */
const width = 320;

/**
 * The corner is docked in the box that the bars along the bottom of the
 * window share (banner.ts), as that box's last thing in order: it takes no
 * room there, and what it holds is drawn up from it. So the launchers sit
 * above the topmost bar, whenever either was drawn, and neither covers the
 * other. With no bar the box is at the window's edge.
 *
 * The launchers are in one row, at the end of a line, and a window too
 * narrow for their words cuts the words short, never the row. A panel opens
 * above the row, at the same end. In the document each panel comes straight
 * after its own launcher, so that the Tab key goes from a launcher into the
 * panel it opened and on to the next launcher, in the order they are drawn
 * in.
 *
 * A launcher and a panel are drawn as a bubble is: on the design system's
 * background, with its border and the one shadow it has for what floats
 * over a page. The launcher is a pill. A panel is in the small size, as a
 * bubble's words are, and every length is in pixels for the reason a
 * bubble's are (bubble.ts). Its lines scroll where the window is too short
 * for them, and have room around them there for a focus ring.
 */
const styles = `.banners > .docked {
  order: 1;
  position: relative;
  height: 0;
}
.docked > .corner {
  position: absolute;
  bottom: ${String(margin)}px;
  inset-inline-end: ${String(margin)}px;
  display: flex;
  justify-content: flex-end;
  gap: ${String(gap)}px;
  max-width: calc(100vw - ${String(2 * margin)}px);
}
.launcher {
  display: flex;
  flex: 0 1 auto;
  align-items: center;
  gap: 8px;
  box-sizing: border-box;
  min-width: 0;
  max-width: min(${String(width)}px, calc(100vw - ${String(2 * margin)}px));
  margin: 0;
  padding: 8px 16px;
  border: 1px solid var(--odux-border);
  border-radius: var(--odux-radius-full);
  background: var(--odux-bg);
  box-shadow: var(--odux-shadow-md);
  color: var(--odux-ink);
  font: 500 14px/20px var(--odux-font-sans);
  cursor: pointer;
  -webkit-appearance: none;
  appearance: none;
}
.launcher:hover {
  background: var(--odux-surface);
}
.launcher:focus-visible {
  outline: 2px solid var(--odux-focus);
  outline-offset: 2px;
}
.launcher > .name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.panel {
  position: absolute;
  bottom: calc(100% + ${String(gap)}px);
  inset-inline-end: 0;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: min(${String(width)}px, calc(100vw - ${String(2 * margin)}px));
  max-height: calc(100vh - ${String(2 * margin + button + gap)}px);
  padding: 16px;
  border: 1px solid var(--odux-border);
  border-radius: var(--odux-radius-md);
  background: var(--odux-bg);
  box-shadow: var(--odux-shadow-md);
  color: var(--odux-ink);
  font: 400 14px/20px var(--odux-font-sans);
  overflow-wrap: anywhere;
}
.panel[hidden] {
  display: none;
}
.panel > .title {
  margin: 0;
  font: 600 14px/20px var(--odux-font-sans);
}
.panel > .body {
  margin: 4px 0 0;
  color: var(--odux-ink-muted);
}
.panel > .lines {
  flex: 0 1 auto;
  min-height: 0;
  margin: 8px -12px -4px;
  padding: 4px;
  list-style: none;
  overflow-y: auto;
}
.line {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  box-sizing: border-box;
  width: 100%;
  margin: 0;
  padding: 8px;
  border: 0;
  border-radius: var(--odux-radius-sm);
  background: transparent;
  color: var(--odux-ink);
  font: 400 14px/20px var(--odux-font-sans);
  text-align: start;
  text-decoration: none;
  -webkit-appearance: none;
  appearance: none;
}
button.line,
a.line {
  cursor: pointer;
}
button.line:hover,
a.line:hover {
  background: var(--odux-surface);
}
button.line:focus-visible,
a.line:focus-visible {
  outline: 2px solid var(--odux-focus);
  outline-offset: 2px;
}`;

/** A launcher in the corner, and the panel it opens. */
export interface Docked {
  /** The button, which says the panel's title. */
  readonly launcher: HTMLButtonElement;
  /** The panel, which holds its title and the line under it. What follows them is its maker's. */
  readonly panel: HTMLElement;
  /** The list of the panel's lines, which is empty until its maker fills it. */
  readonly lines: HTMLUListElement;
  /** Whether the panel is open. */
  readonly open: boolean;
  /** Whether the launcher is in the corner. */
  readonly on: boolean;
  /** Opens the panel, or closes it. */
  setOpen(open: boolean): void;
  /** Puts the launcher and its panel in the corner, where they aren't there. */
  enter(): void;
  /**
   * Takes both out of the corner, and the corner off the page where it
   * holds no other launcher. They can enter again.
   */
  leave(): void;
}

export interface DockOptions extends Themed {
  /** What the panel is: the class its styles go by. */
  readonly kind: string;
  /** The words on the launcher, and the panel's title. */
  readonly title: string;
  /** A line under the panel's title, where it has one. */
  readonly body?: string | undefined;
  /**
   * Its place in the row of launchers: the highest is at the window's
   * edge, and the last the Tab key reaches.
   */
  readonly order: number;
  /**
   * Called as its user opens the panel, before it shows: what it holds is
   * drawn again as it stands now. The panel stays closed where this has
   * taken the launcher out of the corner.
   */
  readonly onOpen?: () => void;
}

/** The panels in each root's corner, so that opening one closes the others. */
const inCorner = new WeakMap<ShadowRoot, Set<Docked>>();

/** Each launcher's place in its row. */
const places = new WeakMap<Element, number>();

/** How many launchers this script has made, so that each one's panel and title have ids of their own. */
let made = 0;

/**
 * Makes a launcher and the panel it opens, for the bottom corner of the
 * window at the end of a line. Neither is on the page until `enter`.
 *
 * The panel opens over the page when the launcher is pressed, and closes
 * when it is pressed again, at a press anywhere else, at Escape, and when
 * another panel of the corner opens: one panel is open at a time. Opening
 * by itself it would cover a part of the customer's page that nobody asked
 * to have covered, on every page the user loads.
 *
 * It takes neither the page nor keyboard focus from the user. The launcher
 * is in the page's Tab order, and its panel follows it there while it is
 * open. A screen reader hears the launcher say whether the panel is open,
 * and the panel as a region named by its title.
 *
 * Escape and a press elsewhere close the panel and nothing more, and
 * neither is kept from the page. Focus that was in the panel at Escape goes
 * back to the launcher.
 *
 * Every word is set as text, never as HTML, so a flow can't put markup into
 * a customer's page.
 */
export function dock(host: Host, options: DockOptions): Docked {
  const page = host.element.ownerDocument;
  adopt(host.root, tokens);
  adopt(host.root, styles);
  made += 1;
  const named = `odux-${options.kind}-${String(made)}`;

  const launcher = page.createElement("button");
  launcher.type = "button";
  launcher.className = "launcher";
  places.set(launcher, options.order);
  launcher.setAttribute("aria-expanded", "false");
  launcher.setAttribute("aria-controls", named);
  dress(host.root, launcher, options.theme);
  const name = page.createElement("span");
  name.className = "name";
  name.textContent = options.title;
  launcher.append(name);

  const panel = page.createElement("section");
  panel.className = `panel ${options.kind}`;
  panel.id = named;
  panel.hidden = true;
  dress(host.root, panel, options.theme);
  const title = page.createElement("h2");
  title.className = "title";
  title.id = `${named}-title`;
  title.textContent = options.title;
  panel.setAttribute("aria-labelledby", title.id);
  panel.append(title);
  if (options.body !== undefined) {
    const body = page.createElement("p");
    body.className = "body";
    body.textContent = options.body;
    panel.append(body);
  }
  const lines = page.createElement("ul");
  lines.className = "lines";
  panel.append(lines);

  let open = false;
  // Both are heard on the page only while the panel is open, and neither is
  // kept from the page: a panel takes none of its keys or clicks.
  const pressedElsewhere = (event: Event): void => {
    const path = event.composedPath();
    if (!path.includes(launcher) && !path.includes(panel)) setOpen(false);
  };
  const escaped = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") return;
    // Focus that was in the panel goes back to the button that opened it.
    const within = panel.contains(host.root.activeElement);
    setOpen(false);
    if (within) launcher.focus({ preventScroll: true });
  };
  const listen = (on: boolean): void => {
    if (on) {
      page.addEventListener("pointerdown", pressedElsewhere, true);
      page.addEventListener("keydown", escaped, true);
    } else {
      page.removeEventListener("pointerdown", pressedElsewhere, true);
      page.removeEventListener("keydown", escaped, true);
    }
  };
  function setOpen(next: boolean): void {
    if (next === open) return;
    // One panel at a time: a launcher reached with the keyboard is pressed
    // with no press elsewhere to close the other.
    if (next) for (const other of inCorner.get(host.root) ?? []) other.setOpen(false);
    open = next;
    launcher.setAttribute("aria-expanded", String(open));
    panel.hidden = !open;
    listen(open);
  }

  const docked: Docked = {
    launcher,
    panel,
    lines,
    get open() {
      return open;
    },
    get on() {
      return launcher.parentNode !== null;
    },
    setOpen,
    enter() {
      if (launcher.parentNode) return;
      const corner = cornerOf(host);
      // Before the first launcher whose place is after this one's.
      const next = Array.from(corner.children).find(
        (each) => (places.get(each) ?? -Infinity) > options.order,
      );
      corner.insertBefore(launcher, next ?? null);
      launcher.after(panel);
      const others = inCorner.get(host.root) ?? new Set();
      inCorner.set(host.root, others.add(docked));
    },
    leave() {
      setOpen(false);
      const corner = launcher.parentElement;
      launcher.remove();
      panel.remove();
      inCorner.get(host.root)?.delete(docked);
      // The corner goes with its last launcher, and the edge's box with it
      // where it held nothing else.
      if (!corner || corner.childElementCount > 0) return;
      const dockedBox = corner.parentElement;
      const box = dockedBox?.parentElement;
      dockedBox?.remove();
      if (box) leaveBox(box);
    },
  };

  launcher.addEventListener("click", () => {
    if (open) {
      setOpen(false);
      return;
    }
    options.onOpen?.();
    if (docked.on) setOpen(true);
  });

  return docked;
}

/** The corner in the box along the bottom of the window, made where the root has none yet. */
function cornerOf(host: Host): Element {
  const box = edgeBox(host, "bottom");
  const had = box.querySelector(":scope > .docked > .corner");
  if (had) return had;
  const page = host.element.ownerDocument;
  const dockedBox = page.createElement("div");
  dockedBox.className = "docked";
  const corner = page.createElement("div");
  corner.className = "corner";
  dockedBox.append(corner);
  box.append(dockedBox);
  return corner;
}
