---
"@odux/engine-web": minor
"@odux/engine-core": minor
"@odux/flow-schema": minor
---

A step on a row's control, such as the checkbox on every task of a table, is now found after its record is edited and moved, where it showed nothing.

- **A row's parts.** For a step with twins in a list that writes no key on its rows, capture now hashes each part of the step's row that no other row shows, at most 8: the text one element in it holds itself, such as a task's id and its title. They are stored as `signals.row.parts`. A part every row shows, such as a status or a button's label, is left out.
- **The edited row.** Where no row shows all that the step's row showed, resolving takes the one row that still shows at least half of those parts and more of them than any other row. Rename a task and sort the table, and the guide stays on that task, where it showed nothing. The parts are read only then, never on a page nobody changed.

What changes for you:

- A fingerprint can be up to about 100 bytes larger, and it now holds hashes of short pieces of a record's data, such as an id or a name, which are easier to guess than the hash of a whole row.
- An older `engine-core` ignores `parts` and finds such a step as before: by all of what its row shows, or else by the place its recorded selector finds.

The capture version is now 16. A step captured with an earlier version has no parts, and is found as before.
