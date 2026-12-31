// Whether this runtime can play a flow: a flow that holds anything it has
// never heard of is refused whole.
import {
  advanceConditions,
  attributeOperators,
  bannerEdges,
  placements,
  playModes,
  resourceItemTypes,
  rowIndexKinds,
  schemaVersion,
  stepTypes,
  targetingRuleTypes,
} from "@odux/flow-schema/values";
import { overHttps } from "./https.ts";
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
 * step's `type`, a tooltip's `placement`, a banner's `edge`, what each item
 * of a resource centre is (`type`), what moves the
 * guide on from a step (`advance`), and what the number on its element's
 * row counts (`target.signals.row.index.kind`), which is checked too for
 * each element the flow reads an attribute of its user from
 * (`shownAttributes`). Each is held against the values this runtime was
 * built with (`@odux/flow-schema/values`).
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
 * same: nothing in it can be checked. So is one whose `shownAttributes`
 * aren't a list of attributes with a name each: played without them, its
 * rules would be held against what the app passes, for other users.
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

  // What the flow reads of its user from the page, where it reads any. One
  // that can't be read is no reason to play the flow without it: its rules
  // would be held against what the app passes under the same name, and the
  // flow shown to other users.
  const shown = fields.shownAttributes;
  if (shown === undefined) return undefined;
  if (!Array.isArray(shown)) return { at: "shownAttributes", value: shown };
  for (const [index, entry] of shown.entries()) {
    const at = `shownAttributes[${String(index)}]`;
    const fieldsOfEntry = fieldsOf(entry);
    if (!fieldsOfEntry) return { at, value: entry as unknown };
    if (typeof fieldsOfEntry.attribute !== "string" || fieldsOfEntry.attribute === "") {
      return { at: `${at}.attribute`, value: fieldsOfEntry.attribute };
    }
    const refusal = inRow(fieldsOfEntry, at);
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
  if (step.type === "checklist") {
    // Its title is its button's words, and each item names a flow: one that
    // can't be read would be a button that says nothing, or starts nothing.
    if (typeof step.title !== "string" || step.title === "") {
      return { at: `${at}.title`, value: step.title };
    }
    if (!Array.isArray(step.items)) return { at: `${at}.items`, value: step.items };
    for (const [index, item] of step.items.entries()) {
      const of = `${at}.items[${String(index)}]`;
      const fields = fieldsOf(item);
      if (!fields) return { at: of, value: item as unknown };
      for (const name of ["flowId", "label"]) {
        const value = fields[name];
        if (typeof value !== "string" || value === "") return { at: `${of}.${name}`, value };
      }
    }
  }
  if (step.type === "resource_centre") {
    // Its title is its button's words, and each item starts a flow or opens
    // a page. One of a kind this runtime has never heard of can't be left
    // out: its user would look for it where its author put it.
    if (typeof step.title !== "string" || step.title === "") {
      return { at: `${at}.title`, value: step.title };
    }
    if (!Array.isArray(step.items)) return { at: `${at}.items`, value: step.items };
    for (const [index, item] of step.items.entries()) {
      const of = `${at}.items[${String(index)}]`;
      const fields = fieldsOf(item);
      if (!fields) return { at: of, value: item as unknown };
      if (!known(resourceItemTypes, fields.type)) return { at: `${of}.type`, value: fields.type };
      for (const name of [fields.type === "link" ? "url" : "flowId", "label"]) {
        const value = fields[name];
        if (typeof value !== "string" || value === "") return { at: `${of}.${name}`, value };
      }
      // A page's address is in full and over https. Any other could run
      // script in the customer's page, as `javascript:` does in a link.
      if (fields.type === "link" && !overHttps(fields.url as string)) {
        return { at: `${of}.url`, value: fields.url };
      }
    }
  }
  if (step.type === "tooltip" || step.type === "beacon") {
    // What moves the guide on from the step, where it says.
    if (step.advance !== undefined && !known(advanceConditions, step.advance)) {
      return { at: `${at}.advance`, value: step.advance };
    }
    return inRow(step, at);
  }
  return undefined;
}

/**
 * What the number on an element's row counts, where the fingerprint the
 * element is looked for by has one: the one made on the web (platform.ts),
 * of a step's or of an attribute the flow reads from the page. Another
 * platform's is never read, whatever it holds.
 */
function inRow(pointing: Fields, at: string): Refusal | undefined {
  const own = ownTarget(pointing);
  const index = fieldsOf(fieldsOf(fieldsOf(own?.fingerprint.signals)?.row)?.index);
  if (own && index && !known(rowIndexKinds, index.kind)) {
    return { at: `${at}.${own.at}.signals.row.index.kind`, value: index.kind };
  }
  return undefined;
}
