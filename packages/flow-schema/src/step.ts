import { z } from "zod";
import { Fingerprint } from "./fingerprint.ts";
import { advanceConditions, bannerEdges, placements } from "./values.ts";

// Tooltip, modal, beacon, banner, checklist and resource centre. A hotspot and an
// announcement pop-up need no step of their own: a hotspot is a beacon in a
// flow that plays alongside the others, and an announcement is a flow of one
// modal.

const content = {
  id: z.string().min(1),
  title: z.string().min(1).optional(),
  // Plain text, never HTML: the renderer sets it as text, so a flow can't
  // inject markup into the host page.
  body: z.string().min(1),
};

export const Placement = z.enum(placements).meta({ id: "Placement" });
export type Placement = z.infer<typeof Placement>;

export const Advance = z
  .enum(advanceConditions)
  .describe(
    "What moves the guide on from a step. `button`: the step shows a button, and pressing it moves the guide on. `target_click`: the user clicking the step's element moves the guide on, with a pointer, a finger or the keyboard, and the step shows no button for it. The click still does in the app what it does without a guide.",
  )
  .meta({ id: "Advance" });
export type Advance = z.infer<typeof Advance>;

/** On each step that has an element. A modal has none, and always has the button. */
const advance = Advance.optional().describe("Omit for `button`.");

/**
 * Where a step with an element points: on the platform it was first
 * captured on, and on each other platform the guide plays on. One guide then
 * plays on the web and in the mobile apps, with its words, its order and its
 * rules written once, and only the element of each step captured again.
 *
 * It holds that element once more for each version of a platform's capture
 * rules that a client still in use reads: a snippet a customer pinned, an
 * engine bundled from npm and an app in a store keep the engine they were
 * built with. Which of them a client plays is one rule, stated on
 * `captureVersion` in fingerprint.ts and built as `fingerprintFor` in
 * engine-core.
 */
const pointing = {
  target: Fingerprint.describe(
    "The step's element, as one version of one platform's capture recorded it. A client plays the step by the fingerprint made for it, of this one and of `alternates`: one made on its own platform (`platform`), and of those the one its engine's version of the capture rules picks (`captureVersion`). Which of them is written here says nothing: the API puts each client's own here as it sends the flow.",
  ),
  alternates: z
    .array(Fingerprint)
    .min(1)
    .optional()
    .describe(
      "The same element as captured on other platforms, so that one guide plays on each of them, and by other versions of a platform's capture rules, so that it plays on each engine still in use. A client plays the step by the one fingerprint made for it, of `target` and of these, and leaves the others alone: one made on its own platform, and of those the one its engine's version of the capture rules picks (`captureVersion`). A step that has none made on the client's platform isn't shown there: the guide goes from the step before it to the step after it. A flow whose steps with an element all have none isn't played there at all, since its modals and banners alone would be a guide with its body missing. Omit for a step captured once.",
    ),
};

export const TooltipStep = z
  .object({
    type: z.literal("tooltip"),
    ...content,
    ...pointing,
    placement: Placement.optional().describe("Preferred side. Omit to let the renderer choose."),
    advance,
  })
  .describe("Anchored to an element.")
  .meta({ id: "TooltipStep" });
export type TooltipStep = z.infer<typeof TooltipStep>;

export const ModalStep = z
  .object({
    type: z.literal("modal"),
    ...content,
  })
  .describe(
    "Centered over the page; no target element. It always has a button that moves the guide on. A flow of one modal step is an announcement pop-up: it shows once to each user its rules pick.",
  )
  .meta({ id: "ModalStep" });
export type ModalStep = z.infer<typeof ModalStep>;

export const BeaconStep = z
  .object({
    type: z.literal("beacon"),
    ...content,
    ...pointing,
    advance,
  })
  .describe(
    "A pulsing marker on an element that reveals its content when clicked. A flow that plays alongside the others and holds one beacon step is a hotspot: its marker stays on its element, beside whatever else is playing, until the user closes it.",
  )
  .meta({ id: "BeaconStep" });
export type BeaconStep = z.infer<typeof BeaconStep>;

export const BannerEdge = z.enum(bannerEdges).meta({ id: "BannerEdge" });
export type BannerEdge = z.infer<typeof BannerEdge>;

export const BannerStep = z
  .object({
    type: z.literal("banner"),
    ...content,
    edge: BannerEdge.optional().describe("The edge of the window it lies along. Omit for `top`."),
  })
  .describe(
    "A bar across the top or the bottom of the window; no target element. It lies over the page and moves none of the page's content, so it covers what the page has at that edge until the user closes it or moves on from it. It takes neither the page nor keyboard focus from the user. In a flow that plays alongside the others it is a banner that stays until it is closed.",
  )
  .meta({ id: "BannerStep" });
export type BannerStep = z.infer<typeof BannerStep>;

export const ChecklistItem = z
  .object({
    flowId: z
      .string()
      .min(1)
      .describe(
        "The id of the flow the item is for: the guide that picking the item starts, and the one whose completion ticks it.",
      ),
    label: z.string().min(1).describe("What the item says, as plain text."),
  })
  .describe(
    "One line of a checklist: a guide to do. It is ticked once its user has completed the flow, by moving on from its last step, whether they started it from the checklist or it started by itself, and never by dismissing it. Picking the item starts the flow from its first step, in the turn of any guide then on screen, whatever the flow's targeting rules say, and again for a user who has ended it before. A client leaves out an item whose flow it wasn't sent, unless the item is ticked.",
  )
  .meta({ id: "ChecklistItem" });
export type ChecklistItem = z.infer<typeof ChecklistItem>;

export const ChecklistStep = z
  .object({
    type: z.literal("checklist"),
    id: z.string().min(1),
    title: z
      .string()
      .min(1)
      .describe("What the list is called, as plain text: the words on the button that opens it."),
    body: z.string().min(1).optional().describe("A line under the title, as plain text."),
    items: z.array(ChecklistItem).min(1),
  })
  .describe(
    "A list of guides for the user to do in the order they choose, each ticked once it is done; no target element. It shows as a button in a corner of the window, with the list's title and how many of its items are ticked, and the button opens the list over the page. It takes neither the page nor keyboard focus from the user. A flow with a checklist plays alongside the others, whatever its `plays` says: it lists guides, and may hold none of them back. Its user moves on from the step only once every item is ticked, which completes a flow it is the last step of, and can dismiss the flow at any time.",
  )
  .meta({ id: "ChecklistStep" });
export type ChecklistStep = z.infer<typeof ChecklistStep>;

export const ResourceFlow = z
  .object({
    type: z.literal("flow"),
    flowId: z
      .string()
      .min(1)
      .describe(
        "The id of the flow that picking the item starts: a guide, or a flow with a checklist.",
      ),
    label: z.string().min(1).describe("What the item says, as plain text."),
  })
  .describe(
    "An item of a resource centre that starts one of the customer's flows. A client lists it only where it was sent the flow and every targeting rule of the flow but its `route` rules holds for this user now: who they are, what they have completed or dismissed, and the dates. A rule on the page says where a flow starts by itself, and a user who looks in the resource centre is asking for it here. A flow its user has ended is listed too: this is how they find it again. Picking the item starts a guide from its first step, in the turn of any guide then on screen, whatever the flow's `route` rules say. Picking a flow that plays alongside the others, as one with a checklist does, puts it on the page where it wasn't, though its user ended it before, and opens its list.",
  )
  .meta({ id: "ResourceFlow" });
export type ResourceFlow = z.infer<typeof ResourceFlow>;

export const ResourceLink = z
  .object({
    type: z.literal("link"),
    url: z
      .string()
      .regex(/^https:\/\/[^\s/?#]+[^\s]*$/)
      .describe(
        "The address of the page the item opens, in full and over https, as `https://help.example.com/invoices`. A client refuses any other kind of address: one that ran script, or loaded over plain http, would be the flow's way into the customer's page.",
      ),
    label: z.string().min(1).describe("What the item says, as plain text."),
  })
  .describe(
    "An item of a resource centre that opens a page, such as an article on the customer's help site. It opens apart from the app, in a new tab on the web, so the user's place in the app is kept, and the page it opens is told nothing of the one it was opened from.",
  )
  .meta({ id: "ResourceLink" });
export type ResourceLink = z.infer<typeof ResourceLink>;

export const ResourceItem = z
  .discriminatedUnion("type", [ResourceFlow, ResourceLink])
  .meta({ id: "ResourceItem" });
export type ResourceItem = z.infer<typeof ResourceItem>;

export const ResourceCentreStep = z
  .object({
    type: z.literal("resource_centre"),
    id: z.string().min(1),
    title: z
      .string()
      .min(1)
      .describe(
        'What the resource centre is called, as plain text: the words on the button that opens it, such as "Help".',
      ),
    body: z.string().min(1).optional().describe("A line under the title, as plain text."),
    items: z.array(ResourceItem).min(1),
  })
  .describe(
    "A place where a user finds the customer's guides, checklists and help articles; no target element. It shows as a button in a corner of the window, with its title, and the button opens the list of its items over the page. It takes neither the page nor keyboard focus from the user. A flow with a resource centre plays alongside the others, whatever its `plays` says: it lists guides, and may hold none of them back. Its user never moves on from the step and can't end its flow, so a step after it never shows: it is on the page wherever the flow's targeting rules hold.",
  )
  .meta({ id: "ResourceCentreStep" });
export type ResourceCentreStep = z.infer<typeof ResourceCentreStep>;

export const Step = z
  .discriminatedUnion("type", [
    TooltipStep,
    ModalStep,
    BeaconStep,
    BannerStep,
    ChecklistStep,
    ResourceCentreStep,
  ])
  .meta({ id: "Step" });
export type Step = z.infer<typeof Step>;
export type StepType = Step["type"];
