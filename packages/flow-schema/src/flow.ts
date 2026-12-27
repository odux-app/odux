import { z } from "zod";
import { Step } from "./step.ts";
import { TargetingRule } from "./targeting.ts";
import { schemaVersion } from "./values.ts";

export const Flow = z
  .object({
    schemaVersion: z
      .int()
      .min(1)
      .max(schemaVersion)
      .describe(
        "The oldest schema version a client must understand to play this flow: the lowest that has everything the flow holds, so that the most clients can play it. A client refuses a flow that needs a newer version than it knows. Bumped only by changes an old client can't safely ignore: a new step type, targeting rule or enum value, a renamed field, or an optional field becoming required. New optional fields don't bump it, because clients ignore fields they don't know. Version 2 added the flow_dismissal targeting rule.",
      ),
    id: z.string().min(1),
    name: z.string().min(1),
    targeting: z
      .array(TargetingRule)
      .describe(
        "All rules must match for the flow to start. Empty means everywhere, for everyone. A client holds them again when what they read changes, and not once the flow has started: it then plays to its end.",
      ),
    steps: z.array(Step).min(1),
  })
  .describe(
    "A guide: steps shown one at a time, in order, to users who match its targeting rules. Every step has a control that ends the guide there, which dismisses it. A guide its user has dismissed, or completed by moving on from its last step, doesn't start for them again.",
  )
  .meta({ id: "Flow" });
export type Flow = z.infer<typeof Flow>;
