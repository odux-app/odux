import { z } from "zod";
import { Fingerprint } from "./fingerprint.ts";
import { advanceConditions, placements } from "./values.ts";

// Only tooltip, modal and beacon. Other step types are out of scope.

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
    "Centered over the page; no target element. It always has a button that moves the guide on.",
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
  .describe("A pulsing marker on an element that reveals its content when clicked.")
  .meta({ id: "BeaconStep" });
export type BeaconStep = z.infer<typeof BeaconStep>;

export const Step = z
  .discriminatedUnion("type", [TooltipStep, ModalStep, BeaconStep])
  .meta({ id: "Step" });
export type Step = z.infer<typeof Step>;
export type StepType = Step["type"];
