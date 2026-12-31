// A resource centre step: a button in the corner of the window that opens a
// list of the customer's guides, checklists and help articles. It points at
// no element.
import type { ResourceCentreStep } from "@odux/flow-schema";
import { dock } from "./corner.ts";
import type { Host } from "../ui/host.ts";
import { overHttps } from "../flows/https.ts";
import { adopt } from "../ui/sheet.ts";
import type { Themed } from "../ui/theme.ts";

/** A resource centre on the page. */
export interface Resources {
  /** Takes the resource centre off the page. Safe to call more than once. */
  remove(): void;
  /**
   * Draws its lines again, as they stand now: called when what its flows'
   * rules read has changed, which may have added a line or taken one away.
   */
  refresh(): void;
}

/** One line of the list, as it stands: a flow to start, or a page to open. */
export interface ResourceLine {
  /** What it says. */
  readonly label: string;
  /** Starts its flow. On a line that starts one. */
  readonly pick?: () => void;
  /** The address of the page it opens, in a new tab. On a line that opens one. */
  readonly href?: string;
}

export interface ResourcesOptions extends Themed {
  /**
   * The list's lines, as they stand each time it is asked: read when the
   * resource centre is drawn, each time its list is opened, and at every
   * `refresh`. Left out, the step's pages are its lines, and its flows have
   * none: nothing here can start one.
   */
  readonly lines?: () => readonly ResourceLine[];
  /**
   * What a screen reader hears after the words of a line that opens a page.
   * "Opens in a new tab" when left out.
   */
  readonly newTabLabel?: string;
  /**
   * Whether its button takes keyboard focus when it is drawn. For a step the
   * user reached with a button of the step before it.
   */
  readonly focus?: boolean;
}

/**
 * The button and the list are a launcher and its panel in the corner that
 * odux's launchers share (corner.ts), and are drawn as every one there is.
 *
 * A line that opens a page ends in an arrow that points out of the list, in
 * the muted ink an icon may be. It is two strokes of its own, so the page
 * loads no icon. The words of every line are the ink: the arrow, and what a
 * screen reader hears after the words, tell a page from a guide.
 */
const styles = `.line > .label {
  flex: 1 1 auto;
  min-width: 0;
}
.line > .out {
  flex: none;
  width: 20px;
  height: 20px;
  fill: none;
  stroke: var(--odux-ink-muted);
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}`;

const svg = "http://www.w3.org/2000/svg";

/**
 * Shows a resource centre step in the host, in the corner of the window
 * that odux's launchers share (corner.ts), at its very end, until `remove`
 * is called.
 *
 * What shows at first is its button, with its title. The list opens over
 * the page when the button is pressed, with its lines read again, and
 * closes when it is pressed again, when a line is picked, and as every
 * panel of the corner does: at a press anywhere else, at Escape, and when
 * another one opens.
 *
 * A line that starts a flow is a button. A line that opens a page is a
 * link, which the browser opens in a new tab, so that the user's place in
 * the app is kept. The page it opens is given no way back to this one and
 * isn't told where its visitor came from (`noopener noreferrer`): it is
 * whatever address the flow's author gave.
 *
 * It takes neither the page nor keyboard focus from the user. The button is
 * in the page's Tab order, and the list's lines follow it there while it is
 * open. Its user can't end it: it has no cross, and is on the page for as
 * long as its flow is.
 *
 * With no line to show it draws nothing, and draws when a `refresh` finds
 * one.
 *
 * Every word is set as text, never as HTML, so a flow can't put markup into
 * a customer's page, and a line opens only an address that is in full and
 * over https: anything else, as an address that would run script, is left
 * out.
 */
export function showResources(
  host: Host,
  step: ResourceCentreStep,
  options: ResourcesOptions = {},
): Resources {
  const page = host.element.ownerDocument;
  // A document with no window draws nothing.
  if (!page.defaultView) return { remove: () => undefined, refresh: () => undefined };

  const { newTabLabel = "Opens in a new tab" } = options;
  const linesNow =
    options.lines ??
    (() =>
      step.items.flatMap((item): ResourceLine[] =>
        item.type === "link" ? [{ label: item.label, href: item.url }] : [],
      ));

  const docked = dock(host, {
    kind: "resources",
    title: step.title,
    body: step.body,
    order: 1,
    theme: options.theme,
    // Opened with its lines as they stand now.
    onOpen: () => {
      draw();
    },
  });
  // After the corner's own styles, which these add to.
  adopt(host.root, styles);
  const { launcher, panel: list, lines } = docked;

  let removed = false;

  /** The arrow at the end of a line that opens a page, named for a screen reader. */
  const arrow = (): SVGElement => {
    const out = page.createElementNS(svg, "svg");
    out.setAttribute("class", "out");
    out.setAttribute("viewBox", "0 0 20 20");
    out.setAttribute("role", "img");
    out.setAttribute("aria-label", newTabLabel);
    const strokes = page.createElementNS(svg, "path");
    strokes.setAttribute("d", "M7 13l6-6M8 7h5v5");
    out.append(strokes);
    return out;
  };

  /** Closes the list as a line is picked, with keyboard focus that was on the line back on the button. */
  const close = (): void => {
    if (list.contains(host.root.activeElement)) launcher.focus({ preventScroll: true });
    docked.setOpen(false);
  };

  const draw = (): void => {
    // Taken away, it draws nothing more, whoever still holds a line of it.
    if (removed) return;
    const now = linesNow().filter(
      (line) => line.pick !== undefined || (line.href !== undefined && overHttps(line.href)),
    );
    if (now.length === 0) {
      docked.leave();
      return;
    }

    // The line keyboard focus is on keeps it, by its place in the list.
    const focused = Array.from(lines.children).findIndex((item) =>
      item.contains(host.root.activeElement),
    );
    lines.replaceChildren(
      ...now.map((line) => {
        const item = page.createElement("li");
        const label = page.createElement("span");
        label.className = "label";
        label.textContent = line.label;
        const { pick, href } = line;
        if (pick) {
          const row = Object.assign(page.createElement("button"), { type: "button" });
          row.className = "line";
          row.append(label);
          row.addEventListener("click", () => {
            // Before the flow starts, so that its first step, or the
            // checklist it opens, takes keyboard focus on from the button.
            close();
            pick();
          });
          item.append(row);
        } else if (href !== undefined) {
          const row = page.createElement("a");
          row.className = "line";
          row.href = href;
          row.target = "_blank";
          row.rel = "noopener noreferrer";
          row.append(label, arrow());
          // The browser opens the page, and the list is closed for when its user is back.
          row.addEventListener("click", close);
          item.append(row);
        }
        return item;
      }),
    );
    if (focused >= 0) {
      const again = lines.children[focused]?.querySelector<HTMLElement>("button, a");
      (again ?? launcher).focus({ preventScroll: true });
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
  };
}
