/** When the engine trusts its best candidate enough to point at it. */
export interface Thresholds {
  /**
   * How far the best candidate's total must lead the runner-up's, from 0 to
   * 1. Below it the engine won't pick between lookalikes on their scores: it
   * follows the selector recorded at capture, flagged for the author, or
   * abstains. Never lower it to resolve
   * more often: pointing a user at the wrong element is worse than showing
   * nothing.
   *
   * Capture counts the lookalikes within this margin of the step that look
   * exactly like it, its twins, with the default below, so a deployment that
   * widens it for resolving doesn't change what was counted.
   */
  readonly margin: number;
  /**
   * The least evidence the best candidate must carry, in the units of the
   * weights. The margin alone lets a thin match win by default: on a page
   * with one button, a fingerprint holding only a role scores that button 1
   * and the runner-up, a link, 0.
   *
   * With the default weights, a role alone (4) or a role and class names (5)
   * falls short. A role and its container (6) clears it, which is what still
   * finds a button with no stable id on a translated page, where text isn't
   * compared. So do a stable id (8) and a role and accessible name (8).
   * Changing the weights changes what clears it.
   */
  readonly minimumEvidence: number;
  /**
   * How close the best candidate's name must be to the captured one, from 0
   * to 1, when no stable id matched. Without a stable id, the name is what
   * sets an element apart from others of its kind, since a role, a container
   * and class names are shared. When Save is removed and Delete is left alone
   * in the form, those give Delete enough evidence and the lead, but its name
   * scores 0 against "Save".
   *
   * The name is the accessible name or the visible text, whichever is
   * closer. Neither is compared when the fingerprint has no name or the page
   * is in another language, and then this check is skipped. A fingerprint
   * with neither a name nor text is named by its icon, which either matches
   * or doesn't, in any language: a bell is never taken for the gear that
   * replaced it.
   *
   * At 0.5 it also stops Save as draft (0.2) taking the place of a removed
   * Save, and Export invoices (0.2) a removed Archive invoices. The cost
   * falls on elements with no stable id whose label was rewritten with
   * another word: Save → Save changes (0.33), Delete invoice → Remove invoice
   * (0.2), Sign in → Log in (0.2) and Next → Continue (0) fail it. Each shows
   * only where the selector recorded at capture still finds it, flagged for
   * the author to confirm, and otherwise abstains. A label made of the
   * signed-in user's own data, such as an account menu named after them,
   * doesn't fail it: where capture recorded where the author's data sat,
   * the viewer's is compared in its place (user.ts).
   */
  readonly minimumNameSimilarity: number;
}

/** Starting values. The M2 benchmark measures them on real mutations. */
export const defaultThresholds: Thresholds = {
  margin: 0.25,
  minimumEvidence: 6,
  minimumNameSimilarity: 0.5,
};
