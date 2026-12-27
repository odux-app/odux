import { z } from "zod";
import { Signals } from "./signals.ts";
import { platforms } from "./values.ts";

export const Platform = z
  .enum(platforms)
  .describe(
    "Where a fingerprint was made: on the web, or in a mobile app through the iOS, the Android or the React Native SDK.",
  )
  .meta({ id: "Platform" });
export type Platform = z.infer<typeof Platform>;

export const AlikeTwins = z
  .object({
    before: z
      .int()
      .min(0)
      .describe("How many of them came before the element, in the page's order."),
    count: z.int().min(1).describe("How many they were, the element included."),
    rowContent: z
      .string()
      .regex(/^[0-9a-f]{8}$/)
      .optional()
      .describe("What the rows counted showed, hashed as signals.row.content is."),
    rowParts: z
      .array(z.string().regex(/^[0-9a-f]{8}$/))
      .min(1)
      .max(8)
      .optional()
      .describe("What the rows counted showed that no other twin's row did, each part hashed."),
    rowOrder: z
      .array(z.string().regex(/^[0-9a-f]{8}$/))
      .min(2)
      .max(32)
      .optional()
      .describe("What the rows around the rows counted showed, hashed, in the page's order."),
  })
  .describe(
    "Deprecated: written by capture versions 11 to 22, and no longer written or read (ODUX-158). The element's number among the twins nothing at capture told from it, such as two rows that showed exactly the same thing. Kept so fingerprints captured then still parse.",
  )
  .meta({ id: "AlikeTwins", deprecated: true });
export type AlikeTwins = z.infer<typeof AlikeTwins>;

export const UserPart = z
  .object({
    attribute: z
      .string()
      .min(1)
      .describe(
        "The user attribute whose value the text held here, as the host app passes it for the signed-in user: name, email, company.",
      ),
    start: z.int().min(0).describe("Where the value starts in the text, in UTF-16 code units."),
    end: z
      .int()
      .min(1)
      .describe("Where it ends, in UTF-16 code units, the first code unit after it."),
    initials: z
      .boolean()
      .optional()
      .describe(
        "True where the span held the initials of the attribute's value rather than the value: the first letter of its first and last words, as an avatar shows them, DW for Dana Whitfield. Resolution writes the viewer's initials there.",
      ),
  })
  .describe(
    "Where the signed-in user's own data sat in a text at capture: the attribute, and the span of the text that held its value.",
  )
  .meta({ id: "UserPart" });
export type UserPart = z.infer<typeof UserPart>;

export const UserData = z
  .object({
    accessibleName: z
      .array(UserPart)
      .min(1)
      .optional()
      .describe("Where the user's data sat in signals.accessibleName, in the order it appears."),
    textNormalized: z
      .array(UserPart)
      .min(1)
      .optional()
      .describe("Where the user's data sat in signals.textNormalized, in the order it appears."),
  })
  .describe(
    "Not scored. Where the signed-in user's own data, as the host app passed it at capture, sat in the element's name and text, such as an account menu named after the user, Dana Kim. Recorded only where the author said every user sees their own data in the element, as in an account menu. A record about the author, such as their row in a members list, reads the same for every user, and holds none. The name and text keep the author's values as they were, so a client that doesn't read this field compares them as written: the step is found for the author, and for everyone else shows only where a recorded selector finds it, flagged. Resolution puts the viewer's value of each attribute in its span, folded as the text is for textNormalized, and compares a candidate's name and text with those and with the name and text as captured, counting the closer, so the menu that reads Kofi Mensah for Kofi matches, and a label that holds the author's data as a word of the app's own copy, such as Mark all as read for an author called Mark, still matches as captured. A span whose attribute the viewer has no value for keeps the author's. The step's lookalikes were hashed with the author's data, so a candidate's look is also read with each of the viewer's values the spans name put back as the author's, as whole words, or for initials as the whole name: the viewer's own row in a users table is known as the row the author's was, and is no rival to their account menu. Attribute names and spans only, never a value.",
  )
  .meta({ id: "UserData" });
export type UserData = z.infer<typeof UserData>;

export const Fingerprint = z
  .object({
    platform: Platform.optional().describe(
      "The platform whose capture made this fingerprint. Omit for `web`. A client looks for an element only by a fingerprint made on its own platform, and leaves any other alone: one made in the iOS app describes that app's screen, and a button named Save is on both. A client takes a value it doesn't know for another platform's, and never refuses a flow for it.",
    ),
    captureVersion: z
      .int()
      .min(1)
      .optional()
      .describe(
        "Which version of its platform's capture rules made this fingerprint. Each platform's capture numbers its own versions, since a fingerprint is compared only on the platform it was made on (`platform`), and bumps its version whenever it would capture the same element differently. A step holds one fingerprint for each version of the rules that a client still in use reads (`alternates`), and a client plays the one made for it: of those made on its platform, the one with the highest version that isn't above its own engine's, and where every one is above it, the one with the lowest. A client reads a fingerprint made by older rules than its own as those rules read the element, so a guide captured before an engine was updated plays after it as it did before, and its step is listed for the author to capture again. One with no version counts as older than every version.",
      ),
    signals: Signals,
    lookalikes: z
      .array(z.string().regex(/^[0-9a-f]{8}$/))
      .min(1)
      .optional()
      .describe(
        "Not scored. The look of the elements that resembled this one or sat near it at capture, or that a recorded selector would find in its place once it or a row it sits in is gone, other than any that looked exactly like it, so an element still on the page with that look is known for what it is. Each look is a 32-bit FNV-1a hash, as 8 lowercase hex digits, of the role, the name with each run of whitespace made one space, trimmed and lowercased, and the class tokens sorted and joined by spaces, the three joined by U+001F, each UTF-16 code unit hashed as one value. The name is the accessible name, or textNormalized for an element that has none, as resolution names such an element by its text. For an element with neither that has an icon, U+001F and the icon follow the class tokens, as resolution names such an element by its icon. An element that looked exactly like this one and was told from it only by a stable id that no other element carried is remembered by its look with that id: the look's string as above, then U+001F, the id's attribute, = and its value, hashed the same way, one entry for each such id. Hashes only, never text. Resolution never takes an element with one of these looks, or with this element's own look and one of those ids, for this one, and against an exact match doesn't count it as the runner-up. Where userData is kept, a candidate's look is also read with the viewer's data put back as the author's (UserData).",
      ),
    twins: z
      .int()
      .min(1)
      .optional()
      .describe(
        "Not scored. How many other elements on the page at capture looked exactly like this one and scored within the uniqueness margin of it, such as the same Approve button on another record's card. No look can tell them apart, so none is in lookalikes. Left out when there were none. Resolution never takes a candidate for an element that had a twin on its score alone, even when it is the only one left on the page, since the score can't say which of them it is. Among candidates that match it exactly, it takes the one in the element's own row (signals.row's key or content, or once the record was edited its own link's target or most of its row's parts), or else the one the recorded selector finds, unless that sits in a twin's row (twinRows). Where a twin in other containers than the element's still scores within the margin, or nothing else says which candidate is the element, it follows the selectors recorded at capture, flagged for the author, or abstains.",
      ),
    twinRows: z
      .array(z.string().regex(/^[0-9a-f]{8}$/))
      .min(1)
      .optional()
      .describe(
        "Not scored. The rows of this element's twins at capture, each as a hash, nearest to the element first and at most 32, so a twin still in one of those rows is known to be another record's, and a row that is none of them is known to be one the author never saw. Where signals.row has a key, each is a 32-bit FNV-1a hash, as 8 lowercase hex digits, each UTF-16 code unit hashed as one value, of the value of a twin's row key in the same attribute. Where it has none, each is what a twin's row showed, hashed as signals.row.content is, including what the element's own row showed where a twin's row showed the same, so no row is taken for the element's record by that alone. Rows are read at signals.row's depth. Left out when the element had no twin, or no twin's row had either. Hashes only, never a key or text.",
      ),
    listRows: z
      .array(z.string().regex(/^[0-9a-f]{8}$/))
      .min(1)
      .optional()
      .describe(
        "Not scored. For an element with no twin whose row has a record's key (signals.row.key), such as a menu named after its invoice on a grid that keys each row: the keys of the other rows of its list at capture, each a 32-bit FNV-1a hash, as 8 lowercase hex digits, each UTF-16 code unit hashed as one value, of the value of a row's key in the same attribute, nearest to the element's row first, of two as near the one after it, at most 32. Resolution never follows a recorded selector into a row with one of these keys, since it holds another record. A row with a key none of them had holds a record the author never saw, such as one on another customer's list, and a recorded selector is followed into it, flagged, unless a row of the same list still has one of these keys, which makes the list the author's own and the row a new record in the element's place, or the number the page writes on the row says the list scrolled. Left out where the element had a twin (twinRows), where its row has no key, and where no other row of its list had one, and then any other key is taken for another record's. Hashes only, never a key.",
      ),
    alikeTwins: AlikeTwins.optional().describe(
      "Deprecated, and ignored by resolution: no longer written since capture version 23 (ODUX-158). Twins nothing on the page tells apart are told by the recorded selector, as a selector-based DAP tells them.",
    ),
    labelledIcon: z
      .string()
      .min(1)
      .optional()
      .describe(
        "Not scored. The one icon inside an element that has an accessible name, read as signals.icon is read for an element with neither a name nor text, such as a bell SVG beside a label only a screen reader gets. Resolution never scores it. Where the best candidate still holds this icon, a rival that comes within the uniqueness margin of it and holds another icon isn't counted as the runner-up, so a control reworded until its name comes close to this one's is still told from it by its icon. An icon that changed with its control's state then takes nothing away: the best candidate holds another, and every rival counts. Left out for an element with no accessible name, which signals.icon describes instead, and for one that holds no icon or more than one.",
      ),
    userData: UserData.optional(),
    locale: z
      .string()
      .min(1)
      .optional()
      .describe(
        "BCP 47 locale of the page or app at capture. An engine told the locale of the page it searches compares the text signals (accessibleName, textNormalized and container names) only on a page in the same language, and skips them in another. The web engine is told none, so it compares text in every language: a translated label no longer matches, while a record's data and the words a language keeps still do (ODUX-52).",
      ),
  })
  .describe("The weighted signals that identify one element, captured at authoring time.")
  .meta({ id: "Fingerprint" });
export type Fingerprint = z.infer<typeof Fingerprint>;
