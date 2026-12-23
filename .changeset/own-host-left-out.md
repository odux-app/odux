---
"@odux/engine-web": minor
---

The engine now leaves odux's own element out of the page it reads. `<odux-root>` is where the runtime draws its guides, in an open shadow root, and until now what was drawn there was read as part of the customer's page: a tooltip's own "Next" button beside a wizard's "Next" cost the step its lead, so it showed only through its recorded selector, flagged, and every redraw of a guide made a step that abstains look at the whole page again.

- `domCandidateProvider` gives no candidate for `<odux-root>` or anything in its shadow root.
- `anchor` doesn't watch that shadow root.
- `captureFingerprint` keeps an element's id when the only other element with it is in that shadow root.
- `hostTag` is a new export: the element's tag, `"odux-root"`.
