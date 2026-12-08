---
"@odux/engine-core": patch
---

A step with twins, such as the same Delete link on every row of a table, no longer shows on an element around it once a release wraps the row's actions.

A remembered lookalike is never taken for the step, and now isn't counted among the step's twins either. It could be one, since a look holds an element's classes and a fingerprint records none for a step that has none: Ant Design puts each row's Delete in a Space item that holds only the link, so the item read Delete too and matched the step exactly. Once a release wrapped each Space item, the item sat where the link's row was read, and the engine showed it, with no flag. Now it shows the link.

Nothing changes in the API or in what capture records.
