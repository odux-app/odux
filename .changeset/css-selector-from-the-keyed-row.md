---
"@odux/flow-schema": patch
"@odux/engine-core": minor
"@odux/engine-web": minor
---

A step on a list that writes each record's id on its row, as Ant Design's table writes `data-row-key`, now shows, flagged, once its record is edited and the list sorts it to another row, where it showed nothing.

- **The CSS selector read from the row with the step's key.** Where the engine can't settle a step on its score, and none of the three recorded selectors finds anything it may take, it now reads the CSS selector from the row that carries the step's record key: the levels the selector names below the row, as many as capture recorded between the row and the element, looked up in that row only. What it finds is followed as any recorded selector is, flagged, with `followed.selector` set to `css`. It is asked last, so wherever a selector finds anything as it is, nothing changes.
- **`signals.row`'s description** in the JSON Schema says so.

What changes for you:

- `CandidateProvider.follow` takes an optional fifth argument, `inRow`, with the step's row key and the row's depth. The engine passes it only for the CSS selector. A provider that ignores it looks the selector up as recorded again, which finds nothing the engine may take, so the step shows nothing, as before.
- No capture change: the key was already recorded.
