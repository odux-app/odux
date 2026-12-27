// A checklist step: a button in the corner of the window that opens a list
// of guides, each ticked once its user has done it. It points at no element.
import type { ChecklistStep } from "@odux/flow-schema";
import { edgeBox, leaveBox } from "./banner.ts";
import { closeButton, nextButton, type Controls } from "./controls.ts";
import type { Host } from "./host.ts";
import { adopt } from "./sheet.ts";
import { dress, lookOf, type Themed } from "./theme.ts";
import { tokens } from "./tokens.ts";

/** A checklist on the page. */
export interface Checklist {
  /** Takes the checklist off the page. Safe to call more than once. */
  remove(): void;
  /**
   * Draws its items again, as they stand now: called when a guide has ended,
   * which may have ticked one.
   */
  refresh(): void;
}

/** One line of the list, as it stands. */
export interface ChecklistLine {
  /** What it says. */
  readonly label: string;
  /** Whether its user has done it. */
  readonly done: boolean;
  /**
   * Starts its guide. Left out for a line whose guide can't be started here:
   * the line is then drawn as words, with no button to press.
   */
  readonly pick?: () => void;
}

export interface ChecklistOptions extends Themed {
  /**
   * The list's lines, as they stand each time it is asked: read when the
   * checklist is drawn, and at every `refresh`. Left out, every item of the
   * step is a line that isn't done and starts nothing.
   */
  readonly lines?: () => readonly ChecklistLine[];
  /**
   * The buttons it holds. `next` is drawn only while every line is done: it
   * is how its user says the list is finished. `close` is the cross in the
   * list's corner.
   */
  readonly controls?: Controls;
  /** What a screen reader hears a done line's tick called. "Completed" when left out. */
  readonly doneLabel?: string;
  /**
   * Whether its button takes keyboard focus when it is drawn. For a step the
   * user reached with a button of the step before it.
   */
  readonly focus?: boolean;
}

/** How far the corner is from the window's edges, and the list from its button. */
const margin = 16;
const gap = 8;
/** How tall the button is: a line of its words, the room around it and its border. */
const button = 38;
/** How wide the list is where the window has room. */
const width = 320;

/**
 * The corner is docked in the box that the bars along the bottom of the
 * window share (banner.ts), as that box's last thing in order: it takes no
 * room there, and what it holds is drawn up from it. So the button sits
 * above the topmost bar, whenever either was drawn, and neither covers the
 * other. With no bar the box is at the window's edge.
 *
 * The button and the list are drawn as a bubble is: on the design system's
 * background, with its border and the one shadow it has for what floats
 * over a page. The button is a pill, and its count a badge on the tinted
 * ground. The list is in the small size, as a bubble's words are, and every
 * length is in pixels for the reason a bubble's are (bubble.ts).
 *
 * A line that isn't done has a ring, and a done one a filled disc with a
 * tick: two shapes, so that neither says it by colour alone. The ring is the
 * muted ink, which an icon may be. The list's lines scroll where the window
 * is too short for them, and have room around them there for a focus ring.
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
  flex-direction: column-reverse;
  align-items: flex-end;
  gap: ${String(gap)}px;
}
.launcher {
  display: flex;
  align-items: center;
  gap: 8px;
  box-sizing: border-box;
  max-width: min(${String(width)}px, calc(100vw - ${String(2 * margin)}px));
  margin: 0;
  padding: 8px 12px 8px 16px;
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
.launcher > .count {
  flex: none;
  padding: 2px 8px;
  border-radius: var(--odux-radius-full);
  background: var(--odux-accent-soft);
  font: 500 12px/16px var(--odux-font-sans);
}
.checklist {
  position: relative;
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
.checklist[hidden] {
  display: none;
}
.checklist > .title {
  margin: 0;
  margin-inline-end: 28px;
  font: 600 14px/20px var(--odux-font-sans);
}
.checklist > .body {
  margin: 4px 0 0;
  color: var(--odux-ink-muted);
}
.checklist > .progress {
  flex: none;
  height: 4px;
  margin-top: 12px;
  border-radius: var(--odux-radius-full);
  background: var(--odux-surface);
  overflow: hidden;
}
.checklist > .progress > .bar {
  display: block;
  height: 100%;
  border-radius: var(--odux-radius-full);
  background: var(--odux-accent);
}
.checklist > .lines {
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
  -webkit-appearance: none;
  appearance: none;
}
button.line {
  cursor: pointer;
}
button.line:hover {
  background: var(--odux-surface);
}
button.line:focus-visible {
  outline: 2px solid var(--odux-focus);
  outline-offset: 2px;
}
.line.done > .label {
  color: var(--odux-ink-muted);
}
.line > .tick {
  flex: none;
  width: 20px;
  height: 20px;
}
.tick > .ring {
  fill: none;
  stroke: var(--odux-ink-muted);
  stroke-width: 2;
}
.tick > .disc {
  fill: var(--odux-accent);
}
.tick > .check {
  fill: none;
  stroke: var(--odux-on-accent);
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.checklist > .actions {
  flex: none;
  margin-top: 12px;
}
.docked > .corner > .checklist > .close {
  position: absolute;
  inset-block-start: 12px;
  inset-inline-end: 12px;
}`;

const svg = "http://www.w3.org/2000/svg";

/** How many checklists this script has made, so that each one's list and title have ids of their own. */
let made = 0;

/**
 * Shows a checklist step in the host, in the bottom corner of the window at
 * the end of a line, until `remove` is called.
 *
 * What shows at first is its button: the list's title, and how many of its
 * lines are done. The list opens over the page when the button is pressed,
 * with its lines read again, and closes when it is pressed again, when a
 * line is picked, at a press anywhere else, and at Escape. Opening it by
 * itself would cover a part of the customer's page that nobody asked to
 * have covered, on every page the user loads.
 *
 * It takes neither the page nor keyboard focus from the user. The button is
 * in the page's Tab order, and the list follows it there while it is open:
 * its lines, then the button that finishes it, then its cross. A screen
 * reader hears the button say whether the list is open, the list as a
 * region named by its title, how far along it is, and each done line's tick
 * by name.
 *
 * Escape and a press elsewhere close the list and nothing more: they never
 * end the checklist, which only its cross and its last button do. Neither
 * is kept from the page.
 *
 * With no line to show it draws nothing, and draws when a `refresh` finds
 * one.
 *
 * Every word is set as text, never as HTML, so a flow can't put markup into
 * a customer's page.
 */
export function showChecklist(
  host: Host,
  step: ChecklistStep,
  options: ChecklistOptions = {},
): Checklist {
  const page = host.element.ownerDocument;
  // A document with no window draws nothing.
  if (!page.defaultView) return { remove: () => undefined, refresh: () => undefined };

  adopt(host.root, tokens);
  adopt(host.root, styles);
  made += 1;
  const named = `odux-checklist-${String(made)}`;
  const { controls = {}, doneLabel = "Completed" } = options;
  const linesNow =
    options.lines ?? (() => step.items.map(({ label }): ChecklistLine => ({ label, done: false })));

  const docked = page.createElement("div");
  docked.className = "docked";
  const corner = page.createElement("div");
  corner.className = "corner";
  dress(corner, lookOf(options.theme));
  docked.append(corner);

  const launcher = page.createElement("button");
  launcher.type = "button";
  launcher.className = "launcher";
  launcher.setAttribute("aria-expanded", "false");
  launcher.setAttribute("aria-controls", named);
  const name = page.createElement("span");
  name.className = "name";
  name.textContent = step.title;
  const count = page.createElement("span");
  count.className = "count";
  launcher.append(name, count);

  const list = page.createElement("section");
  list.className = "checklist";
  list.id = named;
  list.hidden = true;
  const title = page.createElement("h2");
  title.className = "title";
  title.id = `${named}-title`;
  title.textContent = step.title;
  list.setAttribute("aria-labelledby", title.id);
  list.append(title);
  if (step.body !== undefined) {
    const body = page.createElement("p");
    body.className = "body";
    body.textContent = step.body;
    list.append(body);
  }
  const progress = page.createElement("div");
  progress.className = "progress";
  progress.setAttribute("role", "progressbar");
  progress.setAttribute("aria-labelledby", title.id);
  progress.setAttribute("aria-valuemin", "0");
  const bar = page.createElement("span");
  bar.className = "bar";
  progress.append(bar);
  const lines = page.createElement("ul");
  lines.className = "lines";
  list.append(progress, lines);
  // Drawn only while every line is done, before the cross in the Tab order.
  const finish = controls.next ? nextButton(host, controls.next) : undefined;
  if (controls.close) list.append(closeButton(host, controls.close));
  corner.append(launcher, list);

  let open = false;
  let removed = false;
  // Both are heard on the page only while the list is open, and neither is
  // kept from the page: a checklist takes none of its keys or clicks.
  const pressedElsewhere = (event: Event): void => {
    if (!event.composedPath().includes(corner)) setOpen(false);
  };
  const escaped = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") return;
    // Focus that was in the list goes back to the button that opened it.
    const within = list.contains(host.root.activeElement);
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
  const setOpen = (next: boolean): void => {
    if (next === open) return;
    open = next;
    launcher.setAttribute("aria-expanded", String(open));
    list.hidden = !open;
    listen(open);
  };
  launcher.addEventListener("click", () => {
    // Opened with its lines as they stand now: a guide may have been done
    // in another tab since they were last drawn.
    if (!open) draw();
    if (docked.parentNode) setOpen(!open);
  });

  /** A line's tick: a ring while it is to do, and a disc with a tick, named for a screen reader, once it is done. */
  const tickOf = (done: boolean): SVGElement => {
    const tick = page.createElementNS(svg, "svg");
    tick.setAttribute("class", "tick");
    tick.setAttribute("viewBox", "0 0 20 20");
    const round = page.createElementNS(svg, "circle");
    round.setAttribute("class", done ? "disc" : "ring");
    round.setAttribute("cx", "10");
    round.setAttribute("cy", "10");
    round.setAttribute("r", done ? "9" : "8");
    tick.append(round);
    if (done) {
      const check = page.createElementNS(svg, "path");
      check.setAttribute("class", "check");
      check.setAttribute("d", "M6 10.5l2.5 2.5L14 7.5");
      tick.append(check);
      tick.setAttribute("role", "img");
      tick.setAttribute("aria-label", doneLabel);
    } else {
      tick.setAttribute("aria-hidden", "true");
    }
    return tick;
  };

  const draw = (): void => {
    // Taken away, it draws nothing more, whoever still holds a line of it.
    if (removed) return;
    const now = linesNow();
    if (now.length === 0) {
      setOpen(false);
      take();
      return;
    }
    const done = now.filter((line) => line.done).length;
    count.textContent = `${String(done)}/${String(now.length)}`;
    progress.setAttribute("aria-valuemax", String(now.length));
    progress.setAttribute("aria-valuenow", String(done));
    bar.style.width = `${String((100 * done) / now.length)}%`;

    // The line keyboard focus is on keeps it, by its place in the list.
    const focused = Array.from(lines.children).findIndex((item) =>
      item.contains(host.root.activeElement),
    );
    lines.replaceChildren(
      ...now.map((line) => {
        const item = page.createElement("li");
        const { pick } = line;
        const row = pick
          ? Object.assign(page.createElement("button"), { type: "button" })
          : page.createElement("div");
        row.className = line.done ? "line done" : "line";
        const label = page.createElement("span");
        label.className = "label";
        label.textContent = line.label;
        row.append(tickOf(line.done), label);
        if (pick) {
          row.addEventListener("click", () => {
            // Keyboard focus that was on the line goes to the button that
            // opened the list, before the line is hidden with it: the guide
            // then starts with focus on something of odux's, and takes it
            // on to its first step, and a modal that closes hands it back
            // to the button and not to a line that is gone.
            if (list.contains(host.root.activeElement)) launcher.focus({ preventScroll: true });
            setOpen(false);
            pick();
          });
        }
        item.append(row);
        return item;
      }),
    );
    if (focused >= 0) {
      const again = lines.children[focused]?.querySelector("button");
      (again ?? launcher).focus({ preventScroll: true });
    }

    if (finish) {
      if (done === now.length) lines.after(finish);
      else finish.remove();
    }
    // In the edge's box whether or not the host is on the page yet.
    if (!docked.parentNode) edgeBox(host, "bottom").append(docked);
  };

  /** Takes it out of the edge's box, and the box with it where it held nothing else. */
  function take(): void {
    const box = docked.parentElement;
    docked.remove();
    if (box) leaveBox(box);
  }

  draw();
  if (options.focus === true && docked.parentNode) launcher.focus({ preventScroll: true });

  return {
    remove() {
      removed = true;
      listen(false);
      take();
    },
    refresh: draw,
  };
}
