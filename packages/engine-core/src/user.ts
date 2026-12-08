import type { Fingerprint, Signals, UserData, UserPart } from "@odux/flow-schema";
import { foldText } from "./similarity.ts";

/**
 * The signed-in user's attributes, as the host app passes them to the
 * snippet: `{ name: "Dana Kim", email: "dana@fernhill.io" }`. Capture is
 * given the author's, and resolving the viewer's.
 *
 * Pass the attributes a label may be made of: the user's name, first name,
 * email, company. A value that is also a word of the app's own copy costs
 * nothing: a label that holds it reads as captured for everyone, and
 * matches that (scorer.ts).
 */
export type UserAttributes = Readonly<Record<string, string>>;

/**
 * A value this short is never looked for: one letter is part of too many
 * labels, and no name, email or company is that short.
 */
const shortestValue = 2;

/**
 * Where the author's data sits in a step's name and text, for capture to
 * record (`userData`), or undefined where it sits in neither. Whether
 * every user sees their own data there, as in an account menu, or the
 * label is a record about the author, as their row in a members list, is
 * the author's to say (CaptureOptions in engine-web's capture.ts).
 *
 * Each attribute's value is looked for as whole words, in any case, with
 * any run of whitespace between its words: Dana Kim's account menu is
 * named "Dana Kim", her workspace switcher "Dana's workspace" where the app
 * passes her first name, and shadcn's sidebar menu "CN Dana Kim
 * dana@fernhill.io", with her email. Never inside a word, so a first name
 * Al isn't found in Alerts. Where two values overlap, as a first name
 * inside a full name, the longer one is kept.
 *
 * A name or text that is nothing but the initials of a value of two words
 * or more is recorded as those initials: shadcn's avatar menu reads DW for
 * Dana Whitfield, and is looked for as KM on Kofi Mensah's page. Only the
 * whole name, so an author whose initials spell a word marks no label
 * that merely holds it: OK, got it, for Olivia King.
 */
export function userDataOf(signals: Signals, user: UserAttributes): UserData | undefined {
  const name = signals.accessibleName && partsIn(signals.accessibleName, user);
  const text = signals.textNormalized && partsIn(signals.textNormalized, user);
  if (!name && !text) return undefined;
  return { ...(name ? { accessibleName: name } : {}), ...(text ? { textNormalized: text } : {}) };
}

function partsIn(text: string, user: UserAttributes): UserPart[] | undefined {
  const found: UserPart[] = [];
  for (const [attribute, value] of Object.entries(user)) {
    const words = typeof value === "string" ? value.trim().split(/\s+/) : [];
    if (words.join(" ").length < shortestValue) continue;
    const pattern = new RegExp(
      `(?<![\\p{L}\\p{N}])${words.map(escaped).join("\\s+")}(?![\\p{L}\\p{N}])`,
      "giu",
    );
    for (const { index, 0: match } of text.matchAll(pattern)) {
      found.push({ attribute, start: index, end: index + match.length });
    }
  }
  // At each place the longest first, then by attribute, so the same
  // attributes always record the same parts.
  found.sort(
    (a, b) =>
      a.start - b.start ||
      b.end - a.end ||
      (a.attribute < b.attribute ? -1 : a.attribute > b.attribute ? 1 : 0),
  );
  const kept: UserPart[] = [];
  for (const part of found) {
    if (part.start >= (kept.at(-1)?.end ?? 0)) kept.push(part);
  }
  if (kept.length > 0) return kept;
  const whole = Object.keys(user)
    .sort()
    .find((attribute) => {
      const value = user[attribute];
      const initials = typeof value === "string" ? initialsOf(value) : "";
      return initials.length > 1 && initials === text.trim().toUpperCase();
    });
  return whole === undefined
    ? undefined
    : [{ attribute: whole, start: 0, end: text.length, initials: true }];
}

/**
 * The first letter of a value's first and last words, as most avatars
 * draw a name: DW for Dana Whitfield, KM for Kofi Ama Mensah. Empty for a
 * value of one word.
 */
function initialsOf(value: string): string {
  const words = value.trim().split(/\s+/);
  const [first, last] = [words[0], words.at(-1)];
  if (words.length < 2 || !first || !last) return "";
  return (first.charAt(0) + last.charAt(0)).toUpperCase();
}

/** A value's word, with what a regular expression would read as syntax escaped. */
function escaped(word: string): string {
  return word.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

/**
 * The step's signals as the viewer would have captured them: their own
 * value of each attribute in the spans of the name and text where the
 * author's sat (`userData`). Undefined where the fingerprint records no
 * spans, no user is given, or the viewer's values change nothing, as for
 * the author.
 *
 * The scorer compares a candidate's name and text with these and with the
 * signals as captured, and counts the closer (scorer.ts). An account menu
 * Dana Kim captured as "Dana Kim" reads "Kofi Mensah" on Kofi's page, which
 * scores 0 against her name, and matches his exactly. A label that holds
 * the author's data as a word of the app's own copy still reads as
 * captured for everyone, and matches that: "Mark all as read", captured by
 * an author called Mark, isn't looked for as "Kofi all as read" alone.
 *
 * A span keeps the author's value where the viewer has none for its
 * attribute, as an app that passes the email at capture and not to the
 * snippet would leave it.
 */
export function viewersSignals(
  fingerprint: Fingerprint,
  user: UserAttributes | undefined,
): Signals | undefined {
  const parts = fingerprint.userData;
  if (parts === undefined || user === undefined) return undefined;
  const { accessibleName, textNormalized } = fingerprint.signals;
  const name =
    accessibleName !== undefined && parts.accessibleName
      ? withValues(accessibleName, parts.accessibleName, user, collapse)
      : accessibleName;
  const text =
    textNormalized !== undefined && parts.textNormalized
      ? withValues(textNormalized, parts.textNormalized, user, foldText)
      : textNormalized;
  if (name === accessibleName && text === textNormalized) return undefined;
  return { ...fingerprint.signals, accessibleName: name, textNormalized: text };
}

/**
 * The text with the user's value of each part's attribute in its span,
 * written as the text was (`write`): with whitespace collapsed for a name,
 * folded for the text. The text as it was where a span doesn't fit it,
 * since only capture writes them, and one that doesn't fit wasn't.
 */
function withValues(
  text: string,
  parts: readonly UserPart[],
  user: UserAttributes,
  write: (value: string) => string,
): string {
  let written = "";
  let at = 0;
  for (const { attribute, start, end, initials } of parts) {
    if (start < at || end <= start || end > text.length) return text;
    const value = user[attribute];
    const own = typeof value === "string" ? write(initials ? initialsOf(value) : value) : "";
    written += text.slice(at, start) + (own || text.slice(start, end));
    at = end;
  }
  return written + text.slice(at);
}

/**
 * A candidate's name as the author would have read it, for its look
 * (lookalikes.ts): each of the viewer's values that the fingerprint's
 * `userData` names put back as the author's, folded as a look folds it.
 * Undefined for a name that holds none of the viewer's data, and no
 * function where the fingerprint records no spans, no user is given, or
 * the viewer's values are the author's.
 *
 * The inverse of viewersSignals, for the step's remembered lookalikes,
 * which capture hashed with the author's data. A header link to Dana
 * Whitfield's profile, captured with her row in the users table below it,
 * remembers that row's look, named "Dana Whitfield". On Kofi Mensah's page
 * the table holds his row, named "Kofi Mensah", which reads as the step in
 * his version. As Dana would have read it, it is the row she saw, so it is
 * known for what it is.
 *
 * A value is put back as whole words, as capture found the author's
 * (userDataOf), and initials only as the whole name, as capture records
 * them.
 */
export function authorsName(
  fingerprint: Fingerprint,
  user: UserAttributes | undefined,
): ((name: string) => string | undefined) | undefined {
  const parts = fingerprint.userData;
  if (parts === undefined || user === undefined) return undefined;
  // The author's value, folded, for each of the viewer's, folded too.
  const values = new Map<string, string>();
  const initials = new Map<string, string>();
  const read = (text: string | undefined, spans: readonly UserPart[] | undefined) => {
    for (const { attribute, start, end, initials: isInitials } of spans ?? []) {
      const viewers = user[attribute];
      const author = foldText(text?.slice(start, end) ?? "");
      if (typeof viewers !== "string" || !author) continue;
      const [kept, key] = isInitials
        ? [initials, initialsOf(viewers).toLowerCase()]
        : [values, foldText(viewers).length >= shortestValue ? foldText(viewers) : ""];
      if (key && key !== author) kept.set(key, author);
    }
  };
  read(fingerprint.signals.accessibleName, parts.accessibleName);
  read(fingerprint.signals.textNormalized, parts.textNormalized);
  if (values.size === 0 && initials.size === 0) return undefined;
  // One pass, the longest value first, so a first name inside a full name
  // is put back as part of the full name, and a value put back is never
  // read again as another.
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${[...values.keys()]
      .sort((a, b) => b.length - a.length)
      .map(escaped)
      .join("|")})(?![\\p{L}\\p{N}])`,
    "gu",
  );
  return (name) => {
    const folded = foldText(name);
    const whole = initials.get(folded);
    if (whole !== undefined) return whole;
    if (values.size === 0) return undefined;
    let found = false;
    const back = folded.replace(pattern, (match) => {
      found = true;
      return values.get(match) ?? match;
    });
    return found ? back : undefined;
  };
}

/** Whitespace collapsed and trimmed, as a computed accessible name is. */
function collapse(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}
