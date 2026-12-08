import { z } from "zod";
import { Fingerprint } from "./fingerprint.ts";
import { placements } from "./values.ts";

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

export const TooltipStep = z
  .object({
    type: z.literal("tooltip"),
    ...content,
    target: Fingerprint,
    placement: Placement.optional().describe("Preferred side. Omit to let the renderer choose."),
  })
  .describe("Anchored to an element.")
  .meta({ id: "TooltipStep" });
export type TooltipStep = z.infer<typeof TooltipStep>;

export const ModalStep = z
  .object({
    type: z.literal("modal"),
    ...content,
  })
  .describe("Centered over the page; no target element.")
  .meta({ id: "ModalStep" });
export type ModalStep = z.infer<typeof ModalStep>;

export const BeaconStep = z
  .object({
    type: z.literal("beacon"),
    ...content,
    target: Fingerprint,
  })
  .describe("A pulsing marker on an element that reveals its content when clicked.")
  .meta({ id: "BeaconStep" });
export type BeaconStep = z.infer<typeof BeaconStep>;

export const Step = z
  .discriminatedUnion("type", [TooltipStep, ModalStep, BeaconStep])
  .meta({ id: "Step" });
export type Step = z.infer<typeof Step>;
export type StepType = Step["type"];
