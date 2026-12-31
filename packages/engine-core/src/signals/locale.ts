/**
 * Whether text captured in one locale can be compared with text on a page in
 * another. Only the language counts: en-US and en-GB apps show the same
 * strings, de-DE and en-US don't.
 *
 * When either side is unknown, the answer is yes. Most apps have one
 * language, and skipping text whenever a page doesn't declare one would
 * throw away the signals that carry most matches.
 */
export function sameLanguage(captured: string | undefined, current: string | undefined): boolean {
  if (!captured || !current) return true;
  return language(captured) === language(current);
}

/** The primary language subtag of a BCP 47 tag, lowercased: "pt" in "pt-BR". Accepts "pt_BR" too. */
function language(tag: string): string {
  return tag.split(/[-_]/, 1)[0]?.toLowerCase() ?? "";
}
