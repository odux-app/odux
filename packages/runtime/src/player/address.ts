// When a page's address changes with no page load, as a single-page app's
// router changes it.

/**
 * Calls `onChange` each time the page's address has changed, for as long
 * as it is watched. A flow that waits for its page starts when the user
 * gets there, though no page loaded.
 *
 * No event tells of every such change. The browser says when the user goes
 * back or forward, and when the hash changes: `popstate`, for both, in
 * Chromium, WebKit and Firefox alike. A router that moves on with
 * `history.pushState` says nothing, and redraws the page, so the address is
 * read again whenever the page's elements change. Replacing the page's own
 * `pushState` to hear of it would change the customer's app.
 *
 * So one change goes unseen until something else on the page changes: a
 * `pushState` that changes the address and no element. The engine reads the
 * page for a step the same way (watchPage in engine-web).
 *
 * Returns a function that stops watching and leaves nothing behind.
 */
export function watchAddress(document: Document, onChange: () => void): () => void {
  const view = document.defaultView;
  if (!view) return () => undefined;
  let last = view.location.href;
  const read = (): void => {
    const now = view.location.href;
    if (now === last) return;
    last = now;
    onChange();
  };
  const listening = new AbortController();
  view.addEventListener("popstate", read, { signal: listening.signal });
  const observer = new MutationObserver(read);
  observer.observe(document, { subtree: true, childList: true });
  return () => {
    observer.disconnect();
    listening.abort();
  };
}
