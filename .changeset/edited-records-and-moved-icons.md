---
"@odux/engine-web": minor
"@odux/engine-core": minor
"@odux/flow-schema": minor
---

A step that is a link on a row of a list now keeps no flag once its row is edited, and capture remembers the step's 32 closest lookalikes on top of what would slide into its place.

- **A link names its record.** For a step with twins that is a link, in a row that writes no key, capture now hashes where the link goes, up to any `#` (`signals.row.target`), where no twin's link goes there too. Once no row shows what the step's did, the one twin whose link still goes there is the step's. Django's sidebar shows each model's name beside an Add link every row has: rename Customers to Clients, or edit its row, and Add customer shows with no flag, by its record, where it showed flagged by its place. A link to `#`, or to where a twin's goes too, isn't kept.
- **More lookalikes.** Capture keeps the 32 most similar lookalikes on top of the up to 11 elements a recorded selector would find in the step's place once it is gone, up to 43, where those took up to 11 of the 32 places.
- **Faster hashes.** A hash is written by a table of byte digits, which costs a fourteenth of what it did. The hashes are the same.

What changes for you:

- `CandidateProvider` has one more optional method, `target`, which returns the hash of where a candidate's own link goes. A provider without it works as before, and a step told by its link is then found by its place, flagged.
- `Row.target` is new and optional. An older `engine-core` ignores it: measured on every step of the benchmark, it resolves a step captured with this version exactly as one captured with the version before.
- A step's fingerprint can hold up to 43 lookalikes, where it held 32.
- Fewer looks have `followed` set after a link's row is edited.

The capture version is now 21. A step captured with an earlier version has no link target and at most 32 lookalikes, so it is found as before until it is captured again.
