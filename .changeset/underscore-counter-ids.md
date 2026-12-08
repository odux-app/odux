---
"@odux/engine-core": minor
"@odux/engine-web": minor
---

Capture no longer keeps two more kinds of counter id as stable ids, since a control created before the step's takes its number and the step then showed on it.

- **`__button0`.** One UI framework gives every control that has no id of its own two underscores, the last word of the control's class and a counter, in the order controls are created. A button added before Save took Save's number, and a step on Save showed on the new button, flagged. It now shows on Save. What carries such an id after a dash is left out too: `__button0-inner`, `__xmlview1--page`, `__item3-__list0-0`. An id that starts with two underscores and has no counter, such as Next.js's `__next`, is kept.
- **`mui-tree-view-1-grid`.** MUI X Tree View up to v8 numbers each tree in the order trees render and names each item after its tree. A tree rendered first renumbered the others, and could give one of its own items the step's old id. A tree the app names keeps its ids (`files-grid`).

What changes for you:

- `classifyToken` calls such ids `generated`, and `TokenGenerator` has two more values, `"larkspur"` and `"mui_x_tree_view"`. A `switch` over every `TokenGenerator` needs a case for each.
- Scoring (`scoreCandidates`, `scoreContenders` and so `resolve`) leaves out a fingerprint's stored stable id that `classifyToken` doesn't call `stable`, as capture would today. The fingerprint itself is not changed.
- The capture version is now 25. A step captured with an earlier version keeps the id, which no element is read with any more, and scoring leaves it out, so the step is found as one captured today, with no need to capture it again.
