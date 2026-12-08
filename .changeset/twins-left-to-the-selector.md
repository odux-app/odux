---
"@odux/engine-web": minor
"@odux/engine-core": minor
"@odux/flow-schema": minor
---

Twins that nothing tells apart, such as two table rows that show exactly the same thing, are now left to the recorded selector, as a selector-based DAP leaves them. The rules that told them apart by the step's number among them, by the parts of an edited row and by the order of the rows around them are gone, and so is the rule that kept a twin alone in its own containers unflagged. They were built for a demo table that listed every user twice, which no real list does, and for a page written to test them.

- **Rows that show the same thing.** Capture now records what the step's row shows even where a twin's row shows the same, and keeps it among the twins' rows too, so no row is taken for the step's record by what it shows alone. The recorded selector picks between them while every twin is on the page, with no flag on a page nobody changed. Rename the step's row and it shows flagged; carry it past the other and the other shows with no flag, as in every selector-based DAP.
- **Twins in no rows**, such as identical icon buttons whose icons the engine can't read, are taken by the place the recorded selector finds while every one of them is on the page, and the selector is followed, flagged, once one is gone.
- On the benchmark's fixtures no look changes, for the engine or any baseline, but 16 right finds on a users table that lose their flag.

What changes for you:

- `ChosenBy` is `"record" | "position"`: `"number"` is gone. Code that switches over it can drop that case.
- `Followed.selector` is always set: a step is never flagged without the selector it followed.
- `Fingerprint.alikeTwins` is deprecated. Capture no longer writes it and the engine no longer reads it, and it stays in the schema so fingerprints captured with it still parse. A step captured with it resolves as one captured without it.
- The capture version is now 23. A step captured with an earlier version resolves as described above, by its record or the selector's place.
- The engine the snippet loads is 1.12 kB smaller, 17.64 kB gzipped, and the whole API with capture 1.52 kB smaller, 24.34 kB.
