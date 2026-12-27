import { z } from "zod";
import { ShownAttribute } from "./shown.ts";
import { Step } from "./step.ts";
import { TargetingRule } from "./targeting.ts";
import { Theme } from "./theme.ts";
import { EngineTuning } from "./tuning.ts";
import { playModes, schemaVersion } from "./values.ts";

export const Plays = z
  .enum(playModes)
  .describe(
    "How a flow shares the screen with the others. `in_turn`: one such flow plays at a time, and the next starts only once it has ended. `alongside`: the flow plays beside whatever else is playing: it waits for no other flow, and none waits for it. It is for what tells a user something without walking them through steps, as a hotspot or a banner does, and can stay on the page for days without holding a guide back. Its targeting rules say where it shows, and not only where it starts: a client takes it off the screen when they stop holding, and brings it back, at the step it was at, when they hold again. `on_request`: the flow never starts by itself, whatever its targeting rules say. It takes its turn when its user asks for it, by picking it in a checklist, as a guide that is one of several things to set up does.",
  )
  .meta({ id: "Plays" });
export type Plays = z.infer<typeof Plays>;

export const Flow = z
  .object({
    schemaVersion: z
      .int()
      .min(1)
      .max(schemaVersion)
      .describe(
        "The oldest schema version a client must understand to play this flow: the lowest that has everything the flow holds, so that the most clients can play it. A client refuses a flow that needs a newer version than it knows. Bumped only by changes an old client can't safely ignore: a new step type, targeting rule or enum value, a renamed field, or an optional field becoming required. New optional fields don't bump it, because clients ignore fields they don't know, except one that changes who the flow is for: a client that ignored it would show the flow to other users. Version 2 added the flow_dismissal targeting rule. Version 3 added the banner step, and flows that play alongside the others (`plays`). Version 4 added the attributes a flow reads from what the screen shows (`shownAttributes`). Version 5 added the schedule targeting rule. Version 6 added the checklist step, and `on_request` for `plays`.",
      ),
    id: z.string().min(1),
    name: z.string().min(1),
    targeting: z
      .array(TargetingRule)
      .describe(
        "All rules must match for the flow to start. Empty means everywhere, for everyone. A client holds them again when what they read changes, and not once the flow has started: it then plays to its end. A flow that plays alongside the others is the exception: it is on the screen only while its rules hold (`plays`).",
      ),
    shownAttributes: z
      .array(ShownAttribute)
      .min(1)
      .optional()
      .describe(
        "The attributes of the user that this flow reads from what the app's screen shows, where the host app passes none: the flow's user attribute rules are held against them, and its steps' labels made of the user's data are compared with them. For this flow, what the screen shows stands in for whatever the host app passes under the same name, found or not: its rules were written against the words on the screen, and the app's own value may be another word for the same plan. Each attribute is named once, and a client reads the first where two name the same. Omit for a flow that reads none. A flow that holds any needs schemaVersion 4: a client that ignored them would hold its rules against what the app passes.",
      ),
    plays: Plays.optional().describe("Omit for `in_turn`."),
    engine: EngineTuning.optional().describe("Omit for the client's own weights and thresholds."),
    theme: Theme.optional().describe("Omit for the client's own look."),
    steps: z.array(Step).min(1),
  })
  .describe(
    "A guide: steps shown one at a time, in order, to users who match its targeting rules. Every step has a control that ends the guide there, which dismisses it. A guide its user has dismissed, or completed by moving on from its last step, doesn't start for them again. A flow is also what a hotspot, a banner and an announcement pop-up are made of: a hotspot is a flow that plays alongside the others and holds one beacon step, a banner one that holds a banner step, and an announcement a flow of one modal step.",
  )
  .meta({ id: "Flow" });
export type Flow = z.infer<typeof Flow>;
