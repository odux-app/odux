---
"@odux/flow-schema": minor
"@odux/engine-core": minor
"@odux/engine-web": minor
---

A step on an account control labelled with the signed-in user's own data, such as an account menu named after whoever is signed in, is now found for every user, not only for the one who captured it.

- **Capture takes the author's attributes.** `captureFingerprint(element, { user })` takes the signed-in author's attributes, as your app passes them for the user: `{ name: "Dana Kim", email: "dana@example.com" }`. Where their values sit in the step's accessible name or text, as whole words in any case, the fingerprint records where, in a new optional field, `userData`. A name that is nothing but the initials of the user's name, as an avatar menu reads DW for Dana Whitfield, is recorded as those initials. It holds attribute names and positions, never a value. Captured with no attributes, a fingerprint is as it was.
- **The author says whether every user sees their own data there.** An account menu reads each user's own name, but the author's row in a members list, a task assigned to them or their avatar among a document's collaborators reads the same for everyone, and nothing on the page tells them apart. Where a fingerprint has `userData`, ask the author, and keep it only on a Yes. Kept on a record, a step on the author's task can be shown on the viewer's own task on another customer's page, with no flag.
- **Resolving takes the viewer's.** `resolve(fingerprint, provider, { user })`, `anchor(fingerprint, document, onChange, { user })` and `scoreCandidates(fingerprint, candidates, { user })` compare a candidate's name and text both with the step's as captured and with the viewer's own value in each place the author's sat, and count the closer. For Kofi Mensah the menu captured as "Dana Kim" matches "Kofi Mensah", and the avatar captured as "DW" matches "KM", each with no flag. Before, every user but the author got it only where a recorded selector found it, flagged for the author to confirm. A label that holds the author's data as a word of your app's own copy, such as "Mark all as read" captured by an author called Mark, still matches as captured. A value the viewer has no attribute for is compared as the author's. The step's remembered lookalikes are read the same way: capture remembered the author's own row in a users table, a comment of theirs in a feed or a task assigned to them by its look with their data, and the viewer's own is known as that one, so it is no rival to their account control.

Pass only the attributes a label may be made of, such as a name, first name, email or company.

What changes for you:

- A fingerprint keeps the author's values in its name and text, so a client that doesn't read `userData` compares them as before. No `schemaVersion` bump is needed.
- `ScoringOptions`, and so `ResolveOptions` and `AnchorOptions`, take `user`. `engine-core` exports `userDataOf`, which finds where a user's values sit in a set of signals, and the `UserAttributes` type. `rememberedLookalikes` takes the viewer's attributes as an optional second argument. `engine-web` exports `CaptureOptions`.
- `captureVersion` is now 26.
