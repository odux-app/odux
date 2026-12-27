// The loader: what a customer's script tag loads on every page, and all a
// page pays where its user has no guide to see.
//
//     <script async src="https://<odux's host>/loader.js" data-odux-key="<install key>"></script>
import { answerFor } from "./answer.ts";
import type { Built } from "./built.ts";
import { browserStoreOf, readEnded } from "./ended.ts";
import { handoffOn, leaveHandoff } from "./handoff.ts";

/**
 * Asks odux's API for the page's flows, and loads the runtime, which is the
 * engine and everything that draws, only where one of them could play.
 *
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
 *
 * It needs no more of a Content Security Policy than leave to load scripts
 * from odux's host and to ask it: nothing inline, nothing evaluated. Where a
 * policy allows scripts by nonce, the runtime's tag carries the loader's.
 *
 * The tag is `async`, and nothing here waits on the page or holds it up.
 * Nothing here throws, and what it returns never rejects: a page with the
 * snippet on it is the customer's, and nothing of ours may break it.
 */
export async function load(
  view: Window,
  tag: HTMLScriptElement | null,
  built: Built,
): Promise<void> {
  try {
    const key = tag?.dataset.oduxKey;
    if (!tag || !key || handoffOn(view)) return;
    // Read off the tag first: one with no address of its own, as an inline
    // script has none, asks nothing.
    const file = new URL(built.file, tag.src);
    // An address pasted with a slash at its end asks what one without it asks.
    const api = (tag.dataset.oduxApi ?? file.origin).replace(/\/+$/, "");
    const flows = answerFor(view, { key, api }, { engine: built.engine });
    // Left before the answer is in, so a second tag on the page finds it.
    leaveHandoff(view, { key, api, flows });

    const { flows: given } = await flows;
    const { completed, dismissed } = readEnded(browserStoreOf(view));
    const over = [...completed, ...dismissed];
    if (given.every((flow) => over.includes((flow as { id?: string } | null)?.id ?? ""))) return;

    const runtime = view.document.createElement("script");
    runtime.src = file.href;
    runtime.integrity = built.integrity;
    // A file from another origin is held to its hash only when it is asked for this way.
    runtime.crossOrigin = "anonymous";
    runtime.nonce = tag.nonce;
    // Not beside the tag: a tag manager may have taken that off the page by now.
    view.document.head.append(runtime);
  } catch {
    // Nothing is loaded, and the page goes on as it does without the snippet.
  }
}
