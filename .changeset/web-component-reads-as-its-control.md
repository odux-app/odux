---
"@odux/engine-web": minor
---

A web component with no role of its own now reads as the one control it draws in its shadow root, such as Shoelace's `<sl-icon-button label="Settings">`, which draws a `<button aria-label="Settings">` with a gear inside. The step takes that control's role, its name where the component has none, and its icon where the component's own content holds none, and the control itself is no longer a candidate. So the same button on each card of a list is now told apart by its card, where it was shown on another card's once the cards moved.

It applies only where the component draws exactly one element with a control's role and exposes it as a part (`part="base"`), so markup a team moved into a shadow root of its own is read as before.

What changes for you:

- `captureVersion` is 30. Fingerprints of such components carry a role and a name they didn't have.
- A step on such a component captured with an earlier version is still found where it was, but once it is removed, the component that takes its place is followed to, flagged, where a step captured now shows nothing. Capture such steps again.
- An earlier version of the engine given a fingerprint captured now points at the control inside the component, the same control on screen.
