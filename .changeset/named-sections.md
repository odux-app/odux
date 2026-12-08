---
"@odux/engine-core": minor
---

The engine now reads the named sections a step sat in at capture: a landmark or a dialog with an accessible name, such as a form named Billing settings or a section named Account.

- **A lookalike in another named section is no longer a rival.** A settings page shows a Billing tab in the section named Account, and a release adds a section named Workspace above it with a Billing tab of its own. The two look exactly alike but for their section, so the engine couldn't pick between them and followed the recorded selector, flagged, to Workspace's tab. While the best candidate still sits in all of the step's named sections, a rival in none of them doesn't count as the runner-up, and the step's own tab shows with no flag.
- **A step found outside its named sections is flagged.** Where the best candidate sits in none of the step's named sections, the engine doesn't take it on its score: it follows a recorded selector, flagged for the author to confirm, and shows nothing where none finds an element it may follow. With settings tabs that share one URL, a step on General's Save changes was shown on Billing's with no flag while the Billing tab was open; it still shows there, as every selector shows it, but flagged. The cost: a section or dialog whose name is reworded shows its steps flagged.

Neither rule changes a score, and both are skipped on a page in another language, since a section's name is text.

What changes for you:

- `FailedCheck`, and so `AbstainReason`, has a new value, `"section_mismatch"`. Code that switches over either needs a case for it.
