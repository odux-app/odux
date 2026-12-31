import { is, isElement, roots } from "../dom/dom.ts";
import { isOwnHost } from "../dom/own-host.ts";

/**
 * The elements added to the page since the last report, or `too_many` when
 * more were added than are kept. A background tab gets no animation frames,
 * so a chat app left open in one could otherwise add messages to the list for
 * hours.
 */
export type Added = readonly Element[] | "too_many";

/** Past this many added elements, the list is dropped and the report says `too_many`. */
const mostAdded = 1000;

/**
 * Watches everything a candidate can come from: the document, its open
 * shadow roots and its same-origin iframes. Calls `onChange` once per
 * animation frame in which any of it changed, with the elements added since.
 *
 * The shadow root of odux's own host isn't watched: no candidate comes from
 * it, and a guide is redrawn there as often as the page scrolls.
 *
 * A frame gathers every change since the last one: a framework's commit, a
 * burst of 500 mutations, and the renders web components run in the
 * microtasks after it. The call comes before the frame is painted, so a step
 * re-anchored there is never drawn on the element it left.
 *
 * Shadow roots and iframes added later are watched from then on. Two changes
 * go unseen until something else on the page changes: a shadow root attached
 * to an element that was already there, as when a custom element is defined
 * after the page has been parsed, and a history.pushState that changes
 * nothing but the URL.
 *
 * Returns a function that stops watching and leaves nothing behind.
 */
export function watchPage(document: Document, onChange: (added: Added) => void): () => void {
  const listening = new AbortController();
  const watched = new WeakSet<Document | ShadowRoot>();
  let added = new Set<Element>();
  let tooMany = false;
  let frame: number | undefined;

  const report = () => {
    frame = undefined;
    const since: Added = tooMany ? "too_many" : Array.from(added);
    added = new Set();
    tooMany = false;
    onChange(since);
  };
  const changed = () => {
    frame ??= requestAnimationFrame(report);
  };
  const add = (element: Element) => {
    watchInside(element);
    if (tooMany) return;
    added.add(element);
    if (added.size > mostAdded) {
      tooMany = true;
      added.clear();
    }
  };

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of Array.from(record.addedNodes)) {
        if (isElement(node)) add(node);
      }
    }
    changed();
  });

  function watch(root: Document | ShadowRoot): void {
    for (const inner of roots(root)) {
      if (watched.has(inner)) continue;
      watched.add(inner);
      observer.observe(inner, {
        subtree: true,
        childList: true,
        attributes: true,
        characterData: true,
      });
      // An iframe loads its document after it's added, and again each time
      // it navigates. load doesn't bubble, but a capturing listener above the
      // iframe sees it.
      inner.addEventListener("load", loaded, { capture: true, signal: listening.signal });
    }
  }

  function watchInside(element: Element): void {
    for (const node of [element, ...Array.from(element.querySelectorAll("*"))]) {
      if (node.shadowRoot && !isOwnHost(node)) watch(node.shadowRoot);
      const inner = is(node, "iframe") ? node.contentDocument : null;
      if (inner) watch(inner);
    }
  }

  function loaded(event: Event): void {
    const { target } = event;
    // Images and scripts fire load too. Only an iframe brings in a document.
    if (!isNode(target) || !is(target, "iframe")) return;
    add(target);
    changed();
  }

  watch(document);
  // Resizing the window changes no element, but a media query can hide one
  // and show its twin, as a responsive navigation does.
  document.defaultView?.addEventListener("resize", changed, { signal: listening.signal });

  return () => {
    observer.disconnect();
    listening.abort();
    if (frame !== undefined) cancelAnimationFrame(frame);
    added.clear();
  };
}

function isNode(target: EventTarget | null): target is Node {
  return target !== null && "nodeType" in target;
}
