---
"@odux/engine-web": minor
"@odux/engine-core": minor
"@odux/flow-schema": minor
---

A step on a grid that writes each record's key on its row, as MUI X, AG Grid and Ant Design do, now shows on another customer's grid where a recorded selector finds it, flagged, where it showed nothing.

- **The other rows of the step's list.** For a step with no twins whose row has a key, such as a menu named after its invoice, capture now remembers the keys of the 32 other rows of its list nearest its own, as hashes, in `listRows`. Before, any key but the step's own read as another record's, so on another customer's invoices, where every key is new, the recorded selector was never followed, while every selector-based tool shows its guide on the row in the step's place.
- **A row nobody saw.** A row whose key none of them had is now a record the author never saw, and a recorded selector is followed into it, flagged (`followed`, with the check that failed). A row with a remembered key is still another record's, and never taken.
- **The author's own list.** Where a row of the list still has a remembered key, the list is the author's own, and a row with a new key in the step's place is a new record there, which isn't taken: delete INV-252 and put INV-260 in its row, and the step still shows nothing. A step with twins shows on that row, flagged, as it did.

What changes for you:

- `CandidateProvider` has an optional method, `rowKeys`, which returns the record keys every row of a candidate's list carries in an attribute. It is asked only for a step with `listRows`, of a row a recorded selector found with a key no row had at capture. A provider without it takes every such row for one nobody saw, and follows the selector into it, flagged.
- `Fingerprint.listRows` is new and optional. An older `engine-core` ignores it, and resolves such a step as before.
- On the author's own list, once none of the rows capture remembered is on the page, the row in the step's place reads as one nobody saw, as on another customer's grid, and is shown flagged where it showed nothing. Twenty new invoices above the step's on a grid that renders one screenful do it, and so does a filter that leaves none of those rows. Scroll to the step's own row, and it shows there with no flag.

The capture version is now 27. A step captured with an earlier version has no `listRows`, and takes any other key for another record's, as before.
