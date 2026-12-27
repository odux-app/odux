// The allowed values of every enum and literal in a flow, plus the signal
// weights, as plain constants. This file imports nothing, so engine-core,
// engine-web and the runtime import it as @odux/flow-schema/values and never
// load Zod, which adds 93kb gzipped to a bundle: twice the runtime's
// whole budget.
//
// The Zod schemas are built from these, and values.test.ts checks that every
// enum and literal in flow.schema.json is covered. The runtime refuses a flow
// by checking it against these constants instead of parsing it with Zod: the
// API has already validated it on publish.

/**
 * The newest schemaVersion this package describes. A client refuses a flow
 * that needs a newer one. What each version added that an older client
 * can't ignore:
 * - 2: the `flow_dismissal` targeting rule.
 * - 3: the `banner` step, and a flow that plays alongside the others
 *   (`plays`).
 * - 4: the attributes a flow reads from what the screen shows
 *   (`shownAttributes`). An optional field, and still one an older client
 *   can't ignore: it would hold the flow's rules against what the app
 *   passes under the same names, and show the flow to other users.
 * - 5: the `schedule` targeting rule.
 * - 6: the `checklist` step, and `on_request` for a flow's `plays`.
 * - 7: the `resource_centre` step.
 */
export const schemaVersion = 7;

export const stepTypes = [
  "tooltip",
  "modal",
  "beacon",
  "banner",
  "checklist",
  "resource_centre",
] as const;

/**
 * What an item of a resource centre is (an item's `type`):
 * - `flow`: one of the customer's flows, a guide or a checklist, which
 *   picking the item starts.
 * - `link`: a page the item opens, such as an article on the customer's
 *   help site.
 */
export const resourceItemTypes = ["flow", "link"] as const;

/**
 * Where a fingerprint was made (a fingerprint's `platform`): the web, or a
 * mobile app through the iOS, the Android or the React Native SDK. A client
 * looks for an element only by a fingerprint made on its own platform. One
 * that names a platform the client has never heard of is another's, and no
 * reason to refuse its flow, so a new platform here needs no newer
 * `schemaVersion`.
 */
export const platforms = ["web", "ios", "android", "react_native"] as const;

/**
 * How a flow shares the screen with the others (a flow's `plays`):
 * - `in_turn`: one such flow plays at a time, and the next waits for it to
 *   end.
 * - `alongside`: the flow plays beside whatever else is playing. It waits
 *   for no other flow, and none waits for it.
 * - `on_request`: the flow never starts by itself. It takes its turn when
 *   its user asks for it, by picking it in a checklist or a resource centre.
 */
export const playModes = ["in_turn", "alongside", "on_request"] as const;

/** The edge of the window a banner step lies along (a banner's `edge`). */
export const bannerEdges = ["top", "bottom"] as const;

export const placements = ["top", "right", "bottom", "left"] as const;

/**
 * What moves a guide on from a step (a step's `advance`):
 * - `button`: the step shows a button, and pressing it moves the guide on.
 * - `target_click`: the user clicking the step's element moves the guide
 *   on, with a pointer, a finger or the keyboard, and the step shows no
 *   button for it.
 */
export const advanceConditions = ["button", "target_click"] as const;

export const targetingRuleTypes = [
  "route",
  "user_attribute",
  "flow_completion",
  "flow_dismissal",
  "schedule",
] as const;

export const attributeOperators = ["equals", "not_equals"] as const;

export const signalNames = [
  "stableIds",
  "role",
  "accessibleName",
  "icon",
  "containerChain",
  "textNormalized",
  "classTokens",
  "routePattern",
  "excludedRoutes",
  "routeTemplate",
  "routeSample",
  "statedRoute",
  "recordedSelectors",
  "row",
] as const;

export const weightClasses = [
  "highest",
  "high",
  "medium",
  "low",
  "context_filter",
  "unscored",
] as const;

/** How much each signal counts. The scorer in engine-core maps classes to numeric weights. */
export const signalWeightClasses = {
  stableIds: "highest",
  role: "high",
  accessibleName: "high",
  icon: "high",
  containerChain: "medium",
  textNormalized: "medium",
  classTokens: "low",
  routePattern: "context_filter",
  excludedRoutes: "context_filter",
  routeTemplate: "context_filter",
  routeSample: "context_filter",
  statedRoute: "context_filter",
  // Never scored. Resolution follows them only where it would otherwise
  // show nothing, so it never misses what a selector finds.
  recordedSelectors: "unscored",
  // Never scored. Resolution reads it only before following a recorded
  // selector, so it never follows one onto another record's row.
  row: "unscored",
} as const satisfies Record<(typeof signalNames)[number], (typeof weightClasses)[number]>;

/**
 * What the number a page writes on a row counts, so only numbers that count
 * the same way are compared (signals.row.index):
 * - `aria_rowindex`: the row's place in the whole grid, from 1, header rows
 *   included, as grids such as MUI X's and AG Grid's write it.
 * - `aria_posinset`: an item's place in its whole list, from 1.
 * - `list_index`: the row's place in its whole list, from 0, as a
 *   virtualized list writes it: `data-index` on web, which TanStack Virtual
 *   and react-virtuoso write.
 */
export const rowIndexKinds = ["aria_rowindex", "aria_posinset", "list_index"] as const;
