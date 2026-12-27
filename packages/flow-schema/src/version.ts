import type { Flow } from "./flow.ts";

/**
 * The lowest schemaVersion that has everything a flow holds, which is the
 * one to store it with: the API sends a flow only to clients that know its
 * version, so a flow stored with a higher one than it needs is kept from
 * clients that could play it.
 *
 * What each version after the first added is listed at `schemaVersion` in
 * values.ts. A change that raises it adds what it added here.
 */
export function versionNeededBy(
  flow: Pick<Flow, "targeting" | "steps" | "plays" | "shownAttributes">,
): number {
  if (flow.steps.some((step) => step.type === "resource_centre")) return 7;
  if (flow.plays === "on_request" || flow.steps.some((step) => step.type === "checklist")) {
    return 6;
  }
  if (flow.targeting.some((rule) => rule.type === "schedule")) return 5;
  if (flow.shownAttributes !== undefined) return 4;
  // Asking for its turn is what every client does with a flow that doesn't say.
  if (flow.plays === "alongside" || flow.steps.some((step) => step.type === "banner")) return 3;
  if (flow.targeting.some((rule) => rule.type === "flow_dismissal")) return 2;
  return 1;
}
