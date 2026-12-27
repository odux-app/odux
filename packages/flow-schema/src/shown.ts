import { z } from "zod";
import { Fingerprint } from "./fingerprint.ts";

// What the app's own screen says of its user, read where the app's developer
// passes nothing: the plan's name in the sidebar, the workspace's in the
// header. Basic attributes only, as targeting is.

export const ShownAttribute = z
  .object({
    attribute: z
      .string()
      .min(1)
      .describe("The attribute's name, as a user attribute rule names it: `plan`."),
    target: Fingerprint.describe(
      "The element that shows the attribute's value, as one platform's capture recorded it: without its accessible name and its text, which are what differs from one user to the next, and without a route where the element is on every page, as one in the app's sidebar is. A client reads the attribute from the element this fingerprint finds where it was made on the client's own platform (`platform`), and otherwise from the first of `alternates` that was.",
    ),
    alternates: z
      .array(Fingerprint)
      .min(1)
      .optional()
      .describe(
        "The same element as captured on other platforms, read as a step's `alternates` are. A client with no fingerprint made on its own platform has no value for the attribute. Omit for an element captured on one platform.",
      ),
  })
  .describe(
    "An attribute of the current user that the app's own screen shows, such as the name of their plan in the sidebar, and the element that shows it. The client finds the element as it finds a step's, and the attribute's value is the text the element shows: each run of whitespace made one space, the ends trimmed, in the case it is written in, and no more than its first 200 characters. It is always text, so a rule that compares it with a number or a boolean never holds. Where the element isn't found, or shows no text, the flow has no value for the attribute, and a rule on it doesn't hold, whichever its operator. The client reads it again whenever the element or its text changes, and holds the flow's rules again then. What is read stays on the user's device, in memory: a client never stores it and never sends it anywhere.",
  )
  .meta({ id: "ShownAttribute" });
export type ShownAttribute = z.infer<typeof ShownAttribute>;
