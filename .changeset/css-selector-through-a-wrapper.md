---
"@odux/engine-core": minor
"@odux/engine-web": minor
---

A step now shows, flagged, where one release reworded its label and wrapped its element in a new one, such as a tooltip trigger, where it showed nothing.

- **The CSS selector read through a wrapper.** Where the engine can't settle a step on its score and the recorded CSS selector finds nothing it may take, it now reads that selector through a wrapper before it asks the positional path and the XPath: each `>` as any number of levels, and the element's own `:nth-child(k)` as the place of a wrapper that holds the element alone. What it finds is followed as any recorded selector is, flagged, with `followed.selector` set to `css`.
- **Never onto what it would find once the step is gone.** Capture remembers the first element other than the step that each reading matches, as it remembers the CSS selector's next match, so neither is ever taken for the step. And an element found through a wrapper is checked for another record's row up to two levels above the depth capture read the step's row at, since the wrapper can sit inside the row.

What changes for you:

- `CandidateProvider.follow` takes an optional fourth argument, `throughWrapper`. The engine passes `true` only for the CSS selector, and only where it found nothing it may take as recorded. A provider that ignores it looks the selector up as recorded again, which finds nothing more, so the step shows nothing, as before.
- The capture version is now 28. A step captured with an earlier version hasn't remembered what the readings find once it is gone, so once its element is removed, a reading can lead to such an element, shown flagged.
