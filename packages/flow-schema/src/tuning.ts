import { z } from "zod";

/** A weight: how much a full match counts. Zero takes its signals out of the score. */
const weight = z.number().min(0).optional();

export const EngineWeights = z
  .object({
    highest: weight,
    high: weight,
    medium: weight,
    low: weight,
  })
  .describe(
    "How much a full match on a signal counts towards a candidate's score, by the weight the signal's description gives it (Signals): highest, high, medium or low. Zero or more. One left out keeps the client's own.",
  )
  .meta({ id: "EngineWeights" });
export type EngineWeights = z.infer<typeof EngineWeights>;

export const EngineThresholds = z
  .object({
    margin: z
      .number()
      .min(0)
      .max(1)
      .optional()
      .describe(
        "How far the best candidate's score must lead the runner-up's, from 0 to 1, for the client to pick it on its score. Never lowered to resolve more often: pointing a user at the wrong element is worse than showing nothing.",
      ),
    minimumEvidence: z
      .number()
      .min(0)
      .optional()
      .describe(
        "The least evidence the best candidate must carry, in the units of the weights. Changing the weights changes what clears it.",
      ),
    minimumNameSimilarity: z
      .number()
      .min(0)
      .max(1)
      .optional()
      .describe(
        "How close the best candidate's name must be to the captured one, from 0 to 1, when no stable id matched.",
      ),
  })
  .describe(
    "When a client trusts its best candidate enough to point at it. A threshold left out keeps the client's own.",
  )
  .meta({ id: "EngineThresholds" });
export type EngineThresholds = z.infer<typeof EngineThresholds>;

export const EngineTuning = z
  .object({
    weights: EngineWeights.optional(),
    thresholds: EngineThresholds.optional(),
  })
  .describe(
    "The engine's weights and thresholds, delivered with the flow, so that a tuning reaches clients already installed without an upgrade. A client finds the element of every step of this flow by these in place of the values it was built with. It keeps its own for a value that is left out, and for one that isn't a number in its range. A client that doesn't know this field ignores it and keeps its own values, so the field never raises `schemaVersion`. A value here reaches every installed client at once: it is measured on the benchmark before it is delivered.",
  )
  .meta({ id: "EngineTuning" });
export type EngineTuning = z.infer<typeof EngineTuning>;
