import type { MutationContext, MutationOutcome, PageMutation } from "../harness/harness.ts";

// A user who switches the app to German sees every label change: Export
// invoices becomes Rechnungen exportieren. The text signals can't be
// compared across languages, so the engine has to resolve on what is left,
// and follow the recorded selectors, flagged, where that isn't enough.
// A CSS selector doesn't read the
// labels, so a selector-based DAP's guide still shows, and ours must too.
//
// Capture records the page's language, and the engine leaves the text
// signals out where the page now says another. That works only where the
// app updates `<html lang>`. An app that translates its strings and keeps
// the `lang` its template wrote gets its text compared across languages.
// So the translation runs twice, once each way, and the two are counted
// apart.

/**
 * Shows the page in the language its page.ts declares, with `<html lang>`
 * saying so, as an app that switches its language properly does.
 */
export const translate: PageMutation = {
  name: "translate",
  apply: (context) => translateIt(context, true),
};

/**
 * Shows the page in the language its page.ts declares, with `<html lang>`
 * still saying the old one, as an app does that translates its strings and
 * leaves the attribute its template wrote.
 */
export const translateLangKept: PageMutation = {
  name: "translate-lang-kept",
  apply: (context) => translateIt(context, false),
};

async function translateIt(
  { page, fixture }: MutationContext,
  updateLang: boolean,
): Promise<MutationOutcome> {
  const { translation, relabel } = fixture.declares;
  if (!translation) {
    if (fixture.kind === "app") {
      throw new Error(
        `${fixture.name} declares no translation in its page.ts. Every fixture says how it ` +
          "reads in another language, so the translate mutations run on every one.",
      );
    }
    return "not_applicable";
  }
  // A step with a label a release would reword has one a translator
  // translates too. One with none, such as an icon button with no name or a
  // cell that shows a record's data, keeps what it shows.
  const labelled = Object.entries(relabel ?? {}).flatMap(([step, rewrite]) =>
    rewrite ? [step] : [],
  );
  const { unchanged } = await page.evaluate(
    ([t, u, s, a]) => window.dapBench.translatePage(t, u, s, a),
    [translation, updateLang, labelled, fixture.declares.labelAttributes ?? []] as const,
  );
  if (unchanged.length > 0) {
    throw new Error(
      `${fixture.name}'s translation leaves the label of ${unchanged.join(", ")} as it was. ` +
        "A translator translates every label the app writes.",
    );
  }
  return "applied";
}
