import { z } from "zod";
import { Fingerprint } from "./fingerprint.ts";
import { advanceConditions, bannerEdges, placements } from "./values.ts";

// Tooltip, modal, beacon and banner. A hotspot and an announcement pop-up
// need no step of their own: a hotspot is a beacon in a flow that plays
// alongside the others, and an announcement is a flow of one modal.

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

export const TooltipStep = z
  .object({
    type: z.literal("tooltip"),
    ...content,
    target: Fingerprint,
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
    target: Fingerprint,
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

export const Step = z
  .discriminatedUnion("type", [TooltipStep, ModalStep, BeaconStep, BannerStep])
  .meta({ id: "Step" });
export type Step = z.infer<typeof Step>;
export type StepType = Step["type"];
