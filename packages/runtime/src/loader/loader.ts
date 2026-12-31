// The loader: what a customer's script tag loads on every page, and all a
// page pays where its user has no guide to see.
//
//     <script async src="https://<odux's host>/loader.js" data-odux-key="<install key>"></script>
import { answerFor, type Answer } from "../flows/answer.ts";
import type { Built } from "./built.ts";
import { browserStoreOf, readEnded } from "../progress/ended.ts";
import { atTheFloor } from "./floor.ts";
import { handoffOn, leaveHandoff, type Handoff } from "./handoff.ts";

/**
 * How long the API is left after an answer before it is asked again, in
 * milliseconds. With the five seconds a request is given (answer.ts) it is
 * under a minute from one answer to the next.
 */
const usualWait = 50_000;
/** The shortest wait the API can name. A shorter one, or none, is the usual one. */
const shortestWait = 10_000;
/** The longest wait there is, an hour: after requests that failed, or by the API's word. */
const longestWait = 3_600_000;

/**
 * Asks odux's API for the page's flows, and loads the runtime, which is the
 * engine and everything that draws, only where one of them could play.
 *
 * - **A browser below the floor gets nothing.** The first thing asked is
 *   whether the browser is one the runtime runs in (floor.ts). Where it
 *   isn't, the API is asked nothing, nothing is loaded and nothing is left
 *   on the page: its user has no guide, and the customer's page no error.
 *   This file is written in an older syntax than the floor's for that
 *   (snippet/build.ts): a browser has to read it to get as far as the
 *   check.
 * - **Most page views have no guide to show,** so they cost the loader and
 *   one request, and nothing else is fetched, parsed or run. That is a page
 *   whose answer holds no flow, and a page whose user has ended every flow
 *   in it, by completing or closing it: an ended flow never starts by itself
 *   again (ended.ts), and the checklist that could start it is a flow like
 *   the rest, ended with them. So a user who has seen the product tour pays
 *   for no runtime from then on. Which of the rest starts, and when, takes the engine to
 *   say, so one flow not ended loads it.
 * - **The tag gives the install key** (`data-odux-key`), and nothing happens
 *   without one. The API is asked at the address the loader itself came
 *   from, so a customer's Content Security Policy names one host, or at the
 *   one the tag gives (`data-odux-api`) where they serve the API from their
 *   own site. A slash at that address's end is left out.
 * - **The API is told which engine would play its answer** (`engine`), so
 *   that it can send each engine what that engine reads.
 * - **The runtime's file is named by the loader and held to its hash.** The
 *   browser runs the file only if its bytes are the ones this loader was
 *   built with, so a customer who pins the loader with an integrity hash of
 *   their own has pinned everything it loads. The file's name carries its
 *   hash too (snippet/build.ts): a later release never takes the place of
 *   the file an older loader asks for.
 * - **While the API can't be asked, the flows kept from its last answer
 *   count** (answer.ts): the runtime is loaded for them.
 * - **A snippet pasted twice starts once.** The first loader leaves its
 *   hand-off on the window, and a second finds it there and does nothing.
 * - **It asks again for as long as the page stays open,** fifty seconds
 *   after each answer. So a flow published, changed or taken down is on a
 *   page that was already open within a minute, with no page load: the
 *   fifty seconds, and the five a request is given. Until the runtime is
 *   loaded, each answer is held to the same question as the first, whether
 *   a flow in it could play, so the first guide an app ever publishes
 *   starts on the pages its users have had open since the morning. Once it
 *   is loaded, the runtime is told each answer (handoff.ts), and a request
 *   says which flows the page has, so that an answer with nothing new in it
 *   is a hundred bytes (answer.ts).
 * - **A page nobody is looking at doesn't ask.** A tab in the background
 *   asks when it is next looked at, if its wait has passed by then.
 * - **The API can name another wait with its answer** (`again`), of ten
 *   seconds to an hour, so that the wait can be changed for the loaders
 *   already installed, which stay installed for years.
 * - **Each request that fails doubles the wait, up to an hour,** until one
 *   is answered. A page that an extension keeps from the API would
 *   otherwise fail once a minute for as long as it is open.
 *
 * It needs no more of a Content Security Policy than leave to load scripts
 * from odux's host and to ask it: nothing inline, nothing evaluated. Where a
 * policy allows scripts by nonce, the runtime's tag carries the loader's.
 *
 * The tag is `async`, and nothing here waits on the page or holds it up.
 * Nothing here throws, and what it returns never rejects: a page with the
 * snippet on it is the customer's, and nothing of ours may break it. It
 * settles once the first answer has been dealt with, and the asking goes on
 * after that.
 */
export async function load(
  view: Window,
  tag: HTMLScriptElement | null,
  built: Built,
): Promise<void> {
  try {
    // Before anything is read or asked: below the floor this is all that runs.
    if (!atTheFloor(view)) return;
    const key = tag?.dataset.oduxKey;
    if (!tag || !key || handoffOn(view)) return;
    // Read off the tag first: one with no address of its own, as an inline
    // script has none, asks nothing.
    const file = new URL(built.file, tag.src);
    // An address pasted with a slash at its end asks what one without it asks.
    const api = (tag.dataset.oduxApi ?? file.origin).replace(/\/+$/, "");
    const { document } = view;
    const ask = (): Promise<Answer> => answerFor(view, { key, api }, { engine: built.engine });
    // Left before the answer is in, so a second tag on the page finds it.
    const handoff: Handoff = { key, api, flows: ask() };
    leaveHandoff(view, handoff);

    // Whether the runtime's tag is on the page.
    let loaded = false;
    let wait = 0;
    // Set where a wait ran out with the page hidden: what asks again once it is seen.
    let seen: (() => void) | undefined;
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) seen?.();
    });

    /**
     * Deals with the answer last asked for: loads the runtime for it, or
     * tells the runtime of it, and sets when the API is asked again.
     */
    const deal = async (): Promise<void> => {
      try {
        const answer = await handoff.flows;
        if (loaded) handoff.fresh?.(answer);
        else {
          const { completed, dismissed } = readEnded(browserStoreOf(view));
          const over = [...completed, ...dismissed];
          if (
            !answer.flows.every((flow) => over.includes((flow as { id?: string } | null)?.id ?? ""))
          ) {
            loaded = true;
            const runtime = document.createElement("script");
            runtime.src = file.href;
            runtime.integrity = built.integrity;
            // A file from another origin is held to its hash only when it is asked for this way.
            runtime.crossOrigin = "anonymous";
            runtime.nonce = tag.nonce;
            // Not beside the tag: a tag manager may have taken that off the page by now.
            document.head.append(runtime);
          }
        }

        const named = Number(answer.again);
        const usual = named >= shortestWait ? named : usualWait;
        // Never longer than the longest: a browser runs a timer set for longer than it can count at once.
        wait = Math.min(answer.from === "kept" ? wait * 2 || usual : usual, longestWait);
        const again = (): void => {
          seen = undefined;
          handoff.flows = ask();
          void deal();
        };
        view.setTimeout(() => {
          if (document.hidden) seen = again;
          else again();
        }, wait);
      } catch {
        // The page goes on as it is, and nothing more is asked.
      }
    };
    await deal();
  } catch {
    // Nothing is loaded, and the page goes on as it does without the snippet.
  }
}
