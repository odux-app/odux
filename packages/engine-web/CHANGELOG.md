# @odux/engine-web

## 0.1.0

First release.

- **`captureFingerprint(element)`** records the fingerprint a step finds its element by. The capture version is 29, which each fingerprint carries as `captureVersion`.
- **`anchor(fingerprint, document, onChange)`** finds the element on a page and keeps the outcome current as the page changes, until its `stop` is called. What it returns holds the first outcome, and `onChange` gets each one after it.
- **`domCandidateProvider(document)`** reads a page's elements for `resolve` in `@odux/engine-core`, for a caller that resolves once and watches the page itself.
- **`data-odux-id` and `data-odux-route`** are the two attributes an app's developer can add. The first names an element, and counts for more than anything else the engine reads. The second states a page's route where the app's router leaves nothing to read.
- It runs in Safari 16.4 and later, and in Chrome, Edge and Firefox from mid-2021.
- It depends on exactly `@odux/engine-core` 0.1.0 and `@odux/flow-schema` 0.1.0.
