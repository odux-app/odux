import { z } from "zod";
import { attributeOperators } from "./values.ts";

// Basic targeting only: route, user attribute equality, whether the user has
// completed or dismissed another flow, and the dates a flow starts and stops
// on. Richer segmentation is out of scope.

export const RouteRule = z
  .object({
    type: z.literal("route"),
    pattern: z
      .string()
      .min(1)
      .describe(
        "Same syntax as the routePattern signal: a path, then the query parameters the page must have (?page=billing), then the route in the URL's hash (#/settings/billing, or #settings/billing for a hash with no slash, which only such a pattern counts as a route). In the path and in the hash's route, :name matches one segment and * matches the rest, so #/* matches whatever the hash routes to, and no hash. Inside a segment, :name after a character that is no letter, digit or colon matches one or more characters: PurchaseOrders(:key) matches PurchaseOrders('4500000001'). Screen name on mobile.",
      ),
  })
  .describe(
    "Start only on a matching route or screen. It says where the flow starts, not where its steps are: a flow that has started plays on across pages, and each step is looked for on its own.",
  )
  .meta({ id: "RouteRule" });
export type RouteRule = z.infer<typeof RouteRule>;

export const UserAttributeRule = z
  .object({
    type: z.literal("user_attribute"),
    attribute: z.string().min(1),
    operator: z.enum(attributeOperators),
    value: z.union([z.string(), z.number(), z.boolean()]),
  })
  .describe(
    'Compare an attribute the host app passes in for the current user. equals holds when the app passed the attribute with this value, of the same type and case: the text "5" is not the number 5, and Pro is not pro. not_equals holds when it passed the attribute with any other value. Neither holds for an attribute the app never passed, or while it hasn\'t said who the user is.',
  )
  .meta({ id: "UserAttributeRule" });
export type UserAttributeRule = z.infer<typeof UserAttributeRule>;

export const FlowCompletionRule = z
  .object({
    type: z.literal("flow_completion"),
    flowId: z.string().min(1),
    completed: z.boolean(),
  })
  .describe("Show only if another flow has (or has not) been completed by this user.")
  .meta({ id: "FlowCompletionRule" });
export type FlowCompletionRule = z.infer<typeof FlowCompletionRule>;

export const FlowDismissalRule = z
  .object({
    type: z.literal("flow_dismissal"),
    flowId: z.string().min(1),
    dismissed: z.boolean(),
  })
  .describe(
    "Show only if another flow has (or has not) been dismissed by this user: ended with a control that closes it, before its last step was done. A dismissed flow is not a completed one, and a flow the user has dismissed or completed doesn't start for them again.",
  )
  .meta({ id: "FlowDismissalRule" });
export type FlowDismissalRule = z.infer<typeof FlowDismissalRule>;

/** A moment, the same one for every user: a date and a time with its offset from UTC. */
const moment = () => z.iso.datetime({ offset: true });

export const ScheduleRule = z
  .object({
    type: z.literal("schedule"),
    from: moment()
      .optional()
      .describe("The first moment the rule holds. Omit for a flow that may start at once."),
    until: moment()
      .optional()
      .describe("The first moment the rule no longer holds. Omit for a flow with no last day."),
  })
  .describe(
    "Start only from one moment and until another: a guide for a launch, which goes live and comes down by itself. Each is one moment for every user, written with its seconds and its offset from UTC (2027-01-15T09:00:00Z, 2027-01-15T09:00:00+01:00), never a time of day on each user's own clock. A client holds the rule by the time the API gave with the flows, counted on from then, since a device's clock may be wrong, and by the device's own only where the API gave none. It holds the flow's rules again when either moment comes, so a flow starts on a page its user already has open. Like every rule it says when the flow starts, not when it ends: a guide that has started plays to its end, and a flow that plays alongside the others goes at `until`. A client fails a rule whose moment it can't read.",
  )
  .meta({ id: "ScheduleRule" });
export type ScheduleRule = z.infer<typeof ScheduleRule>;

export const TargetingRule = z
  .discriminatedUnion("type", [
    RouteRule,
    UserAttributeRule,
    FlowCompletionRule,
    FlowDismissalRule,
    ScheduleRule,
  ])
  .meta({ id: "TargetingRule" });
export type TargetingRule = z.infer<typeof TargetingRule>;
