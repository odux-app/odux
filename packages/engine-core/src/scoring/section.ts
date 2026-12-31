import type { Container, Fingerprint } from "@odux/flow-schema";
import { sameContainer } from "./compare.ts";
import { sameLanguage } from "../signals/locale.ts";
import type { CandidateScore } from "./score.ts";

// The named sections a step sat in at capture, and what they say about a
// candidate (agreed 20 Nov 2026, ODUX-67).
//
// A section is a landmark or a dialog with an accessible name: a sidebar
// named Sidebar, a form named Billing settings, a dialog named by its title.
// A person tells two Billing tabs apart at a glance by the section each sits
// in. The score barely can: the container weighs 2 of a tab's 13, and the
// unnamed <main> both tabs share earns half of that, so the two score 1.00
// and 0.92, within the margin of each other. Weighing the container as much
// as the name was measured and rejected: it squeezed the lead of every
// candidate over its neighbours in the same section, and a relabelled Save
// and an edited grid cell were then flagged or missed. So the score is left
// as it is, and the sections are read beside it.

/** Whether a candidate sits in the step's named sections: in every one, some, or none. */
export type InSections = "all" | "some" | "none";

/**
 * The named sections around a step, nearest first, read for the two rules
 * below. Undefined where the step sat in none, or where the page is in
 * another language than the one it was captured in: a section's name is
 * text, which a translation changes.
 */
export function namedSections(
  fingerprint: Fingerprint,
  locale: string | undefined,
): readonly Container[] | undefined {
  if (!sameLanguage(fingerprint.locale, locale)) return undefined;
  const named = (fingerprint.signals.containerChain ?? []).filter(
    (container) => container.name !== undefined,
  );
  return named.length > 0 ? named : undefined;
}

/** Whether the candidate sits in every one of the sections, some of them, or none. */
export function inSections<Handle>(
  sections: readonly Container[],
  { candidate }: CandidateScore<Handle>,
): InSections {
  const chain = candidate.signals.containerChain ?? [];
  const found = sections.filter((section) =>
    chain.some((container) => sameContainer(section, container, true)),
  ).length;
  return found === sections.length ? "all" : found > 0 ? "some" : "none";
}

/**
 * Whether a rival sits in none of the step's named sections while the best
 * candidate still sits in all of them. Such a rival isn't the runner-up:
 * it is another section's control of the same name, which the step's
 * section, still on the page, says it isn't. Undefined where the step sat
 * in no named section or the best candidate has left one.
 *
 * An antd settings page shows a Billing tab in the section named Account. A
 * release adds a section named Workspace above it, with a Billing tab of its
 * own. The two look exactly alike but for the section, and score within the
 * margin of each other, so the engine followed the recorded CSS selector,
 * flagged, and it found Workspace's tab, as antd's ids count up in page
 * order. Workspace's tab sits in none of the step's sections, so the step's
 * own tab leads, and shows with no flag. Flowbite's sidebar Users link,
 * with a breadcrumb named Breadcrumb added after capture that also links
 * Users, is the same case.
 *
 * A rival in the same section still counts, so the margin still keeps apart
 * the step and its neighbours, and a rival in only some of the step's
 * sections still counts, as one nested in a section both share.
 */
export function otherSectionThan<Handle>(
  sections: readonly Container[] | undefined,
  best: CandidateScore<Handle>,
): ((score: CandidateScore<Handle>) => boolean) | undefined {
  if (sections === undefined || inSections(sections, best) !== "all") return undefined;
  return (score) => inSections(sections, score) === "none";
}

/**
 * Whether the best candidate sits in none of the step's named sections, so
 * the engine shouldn't take it on its score alone. It may be the step's
 * control in a section that was renamed, or another section's control of
 * the same name with the step's section gone from the page, and nothing on
 * the page says which. So the engine follows a recorded selector, flagged
 * for the author to confirm, and shows nothing where none finds an element
 * it may follow (`section_mismatch`).
 *
 * Settings tabs often share one URL, so the route can't tell them apart. A
 * step on General's Save changes, in the form named General settings, is
 * looked for while the Billing tab is open, and the only Save changes there
 * sits in the form named Billing settings. Every selector finds it, and the
 * engine took it on its score with no flag. It still shows there, as every
 * selector shows it, but flagged, so the author learns the guide is on
 * another tab's button. Two dialogs with their own Save, and a section
 * removed while another of its controls' name remains, are the same case.
 *
 * The cost: a section or dialog whose name is reworded, as Account becomes
 * Your account, shows its steps flagged where they showed with no flag, and
 * shows nothing where no recorded selector finds them.
 */
export function leftSections<Handle>(
  sections: readonly Container[] | undefined,
  best: CandidateScore<Handle>,
): boolean {
  return sections !== undefined && inSections(sections, best) === "none";
}
