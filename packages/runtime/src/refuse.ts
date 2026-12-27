// Whether this runtime can play a flow: a flow that holds anything it has
// never heard of is refused whole.
import {
  advanceConditions,
  attributeOperators,
  bannerEdges,
  placements,
  playModes,
  rowIndexKinds,
  schemaVersion,
  stepTypes,
  targetingRuleTypes,
} from "@odux/flow-schema/values";
import { ownTarget } from "./platform.ts";

/** What the runtime doesn't know in a flow. */
export interface Refusal {
  /** Where it is in the flow: `schemaVersion`, `steps[2].type`, `targeting[0].operator`. */
  readonly at: string;
  /** What was found there. */
  readonly value: unknown;
}

type Fields = Readonly<Record<string, unknown>>;

function fieldsOf(value: unknown): Fields | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Fields)
    : undefined;
}

const known = (values: readonly unknown[], value: unknown): boolean => values.includes(value);

/**
 * What stops this runtime playing a flow, or undefined where nothing does.
 *
 * A runtime stays installed for years, bundled into a customer's app or
 * pinned to a version, and meets flows published long after it was built.
 * Such a flow can hold a kind of step, a targeting rule or a value this
 * runtime has never heard of. Playing the rest of it would show a guide with
 * a step missing, and skipping a rule would show it to users it wasn't meant
 * for. So the first thing it doesn't know refuses the whole flow, and the
 * caller plays none of it.
 *
 * What is checked is every place the flow's schema allows only named values:
 * the flow's `schemaVersion` and how it shares the screen (`plays`), each
 * targeting rule's `type` and a user attribute rule's `operator`, each
 * step's `type`, a tooltip's `placement`, a banner's `edge`, what moves the
 * guide on from a step (`advance`), and what the number on its element's
 * row counts (`target.signals.row.index.kind`). Each is held against the values this
 * runtime was built with (`@odux/flow-schema/values`).
 *
 * A field this runtime doesn't know is ignored, wherever it is: new optional
 * fields are how a flow grows without leaving old runtimes behind, and
 * anything they can't safely ignore raises `schemaVersion` instead.
 *
 * The engine's weights and thresholds, where a flow delivers them
 * (`engine`), are not read here. They hold no named value, and one the
 * engine can't use is the engine's to leave out, keeping its own (`tuningOf`
 * in engine-core): a margin sent as text is no reason to take a customer's
 * guides down. A flow's own look (`theme`) is not read here either, for the
 * same reason: a colour that isn't one is drawn as odux's own (`lookOf` in
 * theme.ts).
 *
 * This is no check that the flow is well formed. odux's API validates a flow
 * against the whole schema when it is published. Doing that here would take
 * Zod, which is twice the runtime's whole size budget. A flow that isn't an
 * object, or whose steps or targeting rules aren't a list, is refused all the
 * same: nothing in it can be checked.
 */
export function refusalOf(flow: unknown): Refusal | undefined {
  const fields = fieldsOf(flow);
  if (!fields) return { at: "", value: flow };

  // The oldest version a client must understand to play the flow. A newer
  // runtime plays an older flow.
  const version = fields.schemaVersion;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    return { at: "schemaVersion", value: version };
  }
  if (version > schemaVersion) return { at: "schemaVersion", value: version };

  // How it shares the screen, where it says. One this runtime doesn't know
  // can't be played in its turn instead: the flow would hold the others back.
  if (fields.plays !== undefined && !known(playModes, fields.plays)) {
    return { at: "plays", value: fields.plays };
  }

  const { targeting, steps } = fields;
  if (!Array.isArray(targeting)) return { at: "targeting", value: targeting };
  if (!Array.isArray(steps)) return { at: "steps", value: steps };

  for (const [index, rule] of targeting.entries()) {
    const at = `targeting[${String(index)}]`;
    const fieldsOfRule = fieldsOf(rule);
    const refusal = fieldsOfRule ? inRule(fieldsOfRule, at) : { at, value: rule as unknown };
    if (refusal) return refusal;
  }
  for (const [index, step] of steps.entries()) {
    const at = `steps[${String(index)}]`;
    const fieldsOfStep = fieldsOf(step);
    const refusal = fieldsOfStep ? inStep(fieldsOfStep, at) : { at, value: step as unknown };
    if (refusal) return refusal;
  }
  return undefined;
}

function inRule(rule: Fields, at: string): Refusal | undefined {
  if (!known(targetingRuleTypes, rule.type)) return { at: `${at}.type`, value: rule.type };
  if (rule.type === "user_attribute" && !known(attributeOperators, rule.operator)) {
    return { at: `${at}.operator`, value: rule.operator };
  }
  return undefined;
}

function inStep(step: Fields, at: string): Refusal | undefined {
  if (!known(stepTypes, step.type)) return { at: `${at}.type`, value: step.type };
  if (step.type === "tooltip" && step.placement !== undefined) {
    if (!known(placements, step.placement)) return { at: `${at}.placement`, value: step.placement };
  }
  if (step.type === "banner" && step.edge !== undefined && !known(bannerEdges, step.edge)) {
    return { at: `${at}.edge`, value: step.edge };
  }
  if (step.type === "tooltip" || step.type === "beacon") {
    // What moves the guide on from the step, where it says.
    if (step.advance !== undefined && !known(advanceConditions, step.advance)) {
      return { at: `${at}.advance`, value: step.advance };
    }
    // What the number on the element's row counts, where the fingerprint the
    // step is played by has one: the one made on the web (platform.ts).
    // Another platform's is never read, whatever it holds.
    const own = ownTarget(step);
    const index = fieldsOf(fieldsOf(fieldsOf(own?.fingerprint.signals)?.row)?.index);
    if (own && index && !known(rowIndexKinds, index.kind)) {
      return { at: `${at}.${own.at}.signals.row.index.kind`, value: index.kind };
    }
  }
  return undefined;
}
