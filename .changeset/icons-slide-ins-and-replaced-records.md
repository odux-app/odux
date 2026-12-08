---
"@odux/engine-web": minor
"@odux/engine-core": minor
"@odux/flow-schema": minor
---

The engine now reads more kinds of icon, remembers what would slide into a step's place, and asks the author when a step's record was replaced by a new one, where it showed a wrong element and told nobody.

- **Four more kinds of icon.** An icon button with no label is now told by its icon when it is drawn with an SVG image, by its file's name or the shape a `data:` URI draws; with a background or mask a stylesheet draws, on the button or an empty `<span>`; with an icon font on an empty `<span>`, such as Bootstrap 3's glyphicons; or with a custom element that draws it in its shadow root, such as `<sl-icon name="bell">`. A header's three buttons drawn those ways are told apart, where they were only told by their place, and a removed one no longer hands its guide to the button that slides into its slot. A PNG, GIF or WebP is not read, since it is as often a photo.
- **A labelled button's icon.** Capture now keeps the one icon inside an element that has an accessible name, as `labelledIcon`. It is never scored. When resolving, a rival within the margin that holds another icon no longer keeps the step from resolving, while the best candidate still holds the recorded one: a bell reworded View all notifications resolves beside an apps button, where it showed only flagged.
- **What slides into the step's place.** Capture now remembers first, among the step's 32 lookalikes, what a recorded selector would find in its place once it, or a row it sits in, is gone: its previous and next siblings, the element at its place in the siblings of the four elements above it, and the next element its CSS selector matches. An element with the step's own look is remembered by a stable id only it carries, such as the next row's `checkbox-4`. Remove a row of a long inbox, or a table's header checkbox, and the step shows nothing, where it showed the next row flagged.
- **A replaced record.** Where a step's twin is taken by its place in a row nobody saw at capture, while another twin still sits in a row capture remembered, the step's record has left the author's own list and a new one is in its place. It still shows there, as every selector shows it, and is now flagged (`followed`, with `selector: "css"`, `failed: "ambiguous"` and `chosenBy: "position"`), where it showed with no flag.

What changes for you:

- `CandidateProvider` has two optional methods. `icon` returns the one icon a candidate holds, and is asked only for a step with a `labelledIcon`, of the best candidate and the rivals within the margin. `rowList` returns the element that holds a candidate's row, so the engine can tell whether two twins sit in the same list. A provider without them works as before.
- `engine-core` exports `identifiedLook`, which hashes a look with a stable id, as capture stores it among the lookalikes.
- `Fingerprint.labelledIcon` is new and optional. An older `engine-core` ignores it and resolves such a step as before.
- A step whose record was replaced now has `followed` set where it had none. A health view that counts flagged steps counts these too.
- On the page of 5,000 elements, with the CPU throttled six times, a look at a button drawn each of the four new ways takes 36 to 43 ms, 3 to 7 ms more than before, within the 50 ms budget.

The capture version is now 20. A step captured with an earlier version holds none of the new icons, no `labelledIcon` and none of the new lookalikes, so it is found as before until it is captured again. The other way round, an older engine playing a step captured with version 20 on an icon button drawn one of the four new ways reads no icon on the page. Capture recorded no twins, since the icons tell the buttons apart, so the older engine shows the button flagged where it showed it with no flag, and with the button removed it can show a neighbour flagged. Nothing is installed yet, and what an engine does with a capture newer than itself is decided before the first runtime release.
