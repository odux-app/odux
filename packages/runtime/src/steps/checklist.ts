// A checklist step: a button in the corner of the window that opens a list
// of guides, each ticked once its user has done it. It points at no element.
import type { ChecklistStep } from "@odux/flow-schema";
import { closeButton, nextButton, type Controls } from "../ui/controls.ts";
import { dock } from "./corner.ts";
import type { Host } from "../ui/host.ts";
import { adopt } from "../ui/sheet.ts";
import type { Themed } from "../ui/theme.ts";

/** A checklist on the page. */
export interface Checklist {
  /** Takes the checklist off the page. Safe to call more than once. */
  remove(): void;
  /**
   * Draws its items again, as they stand now: called when a guide has ended,
   * which may have ticked one.
   */
  refresh(): void;
  /**
   * Opens its list, as its button does, with its lines as they stand now.
   * With `focus`, keyboard focus goes to its button: for a checklist its
   * user asked for with the keyboard, from another of odux's buttons.
   */
  open(focus?: boolean): void;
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

/**
 * The button and the list are a launcher and its panel in the corner that
 * odux's launchers share (corner.ts), and are drawn as every one there is.
 * The button's count is a badge on the tinted ground.
 *
 * A line that isn't done has a ring, and a done one a filled disc with a
 * tick: two shapes, so that neither says it by colour alone. The ring is the
 * muted ink, which an icon may be.
 */
const styles = `.launcher.counted {
  padding-inline-end: 12px;
}
.launcher > .count {
  flex: none;
  padding: 2px 8px;
  border-radius: var(--odux-radius-full);
  background: var(--odux-accent-soft);
  font: 500 12px/16px var(--odux-font-sans);
}
.panel.checklist > .title {
  margin-inline-end: 28px;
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
.corner > .panel.checklist > .close {
  position: absolute;
  inset-block-start: 12px;
  inset-inline-end: 12px;
}`;

const svg = "http://www.w3.org/2000/svg";

/**
 * Shows a checklist step in the host, in the corner of the window that
 * odux's launchers share (corner.ts), until `remove` is called.
 *
 * What shows at first is its button: the list's title, and how many of its
 * lines are done. The list opens over the page when the button is pressed,
 * with its lines read again, and closes when it is pressed again, when a
 * line is picked, and as every panel of the corner does: at a press
 * anywhere else, at Escape, and when another one opens.
 *
 * It takes neither the page nor keyboard focus from the user. The button is
 * in the page's Tab order, and the list follows it there while it is open:
 * its lines, then the button that finishes it, then its cross. A screen
 * reader hears the button say whether the list is open, the list as a
 * region named by its title, how far along it is, and each done line's tick
 * by name.
 *
 * Escape and a press elsewhere close the list and nothing more: they never
 * end the checklist, which only its cross and its last button do.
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
  if (!page.defaultView) {
    return { remove: () => undefined, refresh: () => undefined, open: () => undefined };
  }

  const { controls = {}, doneLabel = "Completed" } = options;
  const linesNow =
    options.lines ?? (() => step.items.map(({ label }): ChecklistLine => ({ label, done: false })));

  const docked = dock(host, {
    kind: "checklist",
    title: step.title,
    body: step.body,
    order: 0,
    theme: options.theme,
    // Opened with its lines as they stand now: a guide may have been done
    // in another tab since they were last drawn.
    onOpen: () => {
      draw();
    },
  });
  // After the corner's own styles, which these add to.
  adopt(host.root, styles);
  const { launcher, panel: list, lines } = docked;
  launcher.classList.add("counted");
  const count = page.createElement("span");
  count.className = "count";
  launcher.append(count);

  const progress = page.createElement("div");
  progress.className = "progress";
  progress.setAttribute("role", "progressbar");
  progress.setAttribute("aria-labelledby", list.getAttribute("aria-labelledby") ?? "");
  progress.setAttribute("aria-valuemin", "0");
  const bar = page.createElement("span");
  bar.className = "bar";
  progress.append(bar);
  lines.before(progress);
  // Drawn only while every line is done, before the cross in the Tab order.
  const finish = controls.next ? nextButton(host, controls.next) : undefined;
  if (controls.close) list.append(closeButton(host, controls.close));

  let removed = false;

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
      docked.leave();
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
            docked.setOpen(false);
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
    // In the corner whether or not the host is on the page yet.
    docked.enter();
  };

  draw();
  if (options.focus === true && docked.on) launcher.focus({ preventScroll: true });

  return {
    remove() {
      removed = true;
      docked.leave();
    },
    refresh: draw,
    open(focus = false) {
      draw();
      if (!docked.on) return;
      docked.setOpen(true);
      if (focus) launcher.focus({ preventScroll: true });
    },
  };
}
