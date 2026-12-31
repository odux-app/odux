import type { Fingerprint, Signals, StableId } from "@odux/flow-schema";
import { fnv1a } from "../signals/hash.ts";
import { foldText } from "../signals/similarity.ts";
import { authorsName, type UserAttributes } from "../signals/user.ts";

/**
 * An element's look, as a short hash: its role, its name and its class
 * names, in the form the scorer compares them. Names are folded, as text
 * similarity folds them, and class names are sorted, since their overlap
 * ignores order but counts repeats. So an element that matches a
 * fingerprint exactly on all three has the look the fingerprint's own
 * signals give.
 *
 * An element with no accessible name is named by its text, as the scorer
 * names it (scorer.ts). Without that, every clickable `<div>` of a toolbar
 * that shares one class has one look, the step's own, so none of them is
 * remembered: remove Export, and Import slides into its slot, where the
 * recorded selector finds it and nothing says it was Export's neighbour.
 * Named by their text, Import and Export look different.
 *
 * An element with neither is named by its icon, as the scorer names it too,
 * and the icon follows as a fourth part. A page header's search,
 * notifications and settings buttons share a role, have no name or text and
 * carry one hashed class, so without their icons the three have one look:
 * none is remembered for another, and capture counts the other two as the
 * bell's twins, which the score may never choose between (resolve.ts). With
 * them, each is a lookalike the other two remember: remove the bell, and
 * the settings button that slides into its slot is never taken for it.
 * Every other element hashes as it did before icons were read.
 *
 * Capture stores the looks of the step's lookalikes with the fingerprint,
 * and resolving compares candidates' looks with them, so both must call this.
 * flow-schema's Fingerprint describes the hash for a platform that can't run
 * engine-core.
 *
 * A hash and never the text, so no label of the page is copied into a flow.
 * That doesn't make it anonymous: anyone can hash a name they guess and
 * compare.
 */
export function signature(signals: Signals): string {
  const { role, accessibleName, classTokens } = signals;
  // Each read only for an element the one before leaves unnamed, so a named
  // candidate's text and icon are never computed for its look.
  const name = accessibleName ?? signals.textNormalized ?? "";
  const classes = [...(classTokens ?? [])].sort().join(" ");
  const icon = name === "" && signals.icon !== undefined ? `\u001f${signals.icon}` : "";
  return fnv1a(`${role ?? ""}\u001f${foldText(name)}\u001f${classes}${icon}`);
}

/**
 * Whether a candidate is one of the step's remembered lookalikes: it looks
 * exactly as an element that resembled the step, or sat near it, looked at
 * capture. Such an element is that element, not the step's, so it's never
 * taken for the step. Delete shadcn's
 * Status filter, and the Status column header, which has the filter's role
 * and name, is still the header.
 *
 * A candidate with the step's own look is never one, so a fingerprint that
 * lists its own look can't rule out its own element. Undefined for a
 * fingerprint that remembers none, captured before capture remembered them.
 *
 * On a step labelled with the signed-in user's data (`userData`), given the
 * viewer's attributes, a candidate is also looked at as the author would
 * have read it, with the viewer's data put back as theirs (authorsName in
 * user.ts): capture hashed the lookalikes with the author's. Kofi Mensah's
 * row in a users table is then known as the row Dana Whitfield's was, and
 * never taken for the account link above it.
 */
export function rememberedLookalikes(
  fingerprint: Fingerprint,
  user?: UserAttributes,
): ((signals: Signals) => boolean) | undefined {
  if (fingerprint.lookalikes === undefined) return undefined;
  const looks = new Set(fingerprint.lookalikes);
  const own = signature(fingerprint.signals);
  looks.delete(own);
  for (const id of fingerprint.signals.stableIds ?? []) looks.delete(identifiedLook(own, id));
  const remembered = (signals: Signals): boolean => {
    const look = signature(signals);
    if (looks.has(look)) return true;
    // Read only for an element with the step's own look, the one kind an
    // id is remembered for.
    return (
      look === own && (signals.stableIds ?? []).some((id) => looks.has(identifiedLook(look, id)))
    );
  };
  const asAuthors = authorsName(fingerprint, user);
  if (asAuthors === undefined) return remembered;
  return (signals) => {
    if (remembered(signals)) return true;
    const name = signals.accessibleName ?? signals.textNormalized;
    const back = name === undefined ? undefined : asAuthors(name);
    // Only what a look reads, since a candidate's signals are read lazily,
    // and copying them all would read every one.
    const { role, classTokens, stableIds } = signals;
    return back !== undefined && remembered({ role, accessibleName: back, classTokens, stableIds });
  };
}

/**
 * The look of an element that has the step's own look and is told from it
 * only by a stable id, with that id: Flowbite's users table gives each
 * row's checkbox an id, `checkbox-3` on the step's row and `checkbox-4` on
 * the next, and nothing else tells them apart. Remove the step's row, and
 * the next slides into the slot its nth-child path counts. Its look alone
 * is the step's, so it can't be remembered by it, and with its id it is.
 */
export function identifiedLook(look: string, id: StableId): string {
  return fnv1a(`${look}\u001f${id.attribute}=${id.value}`);
}
