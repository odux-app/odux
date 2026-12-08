import { z } from "zod";
import { attributeOperators } from "./values.ts";

// Basic targeting only: route, user attribute equality and flow completion.
// Richer segmentation is out of scope.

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
  .describe("Show only on matching routes or screens.")
  .meta({ id: "RouteRule" });
export type RouteRule = z.infer<typeof RouteRule>;

export const UserAttributeRule = z
  .object({
    type: z.literal("user_attribute"),
    attribute: z.string().min(1),
    operator: z.enum(attributeOperators),
    value: z.union([z.string(), z.number(), z.boolean()]),
  })
  .describe("Compare an attribute the host app passes in for the current user.")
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

export const TargetingRule = z
  .discriminatedUnion("type", [RouteRule, UserAttributeRule, FlowCompletionRule])
  .meta({ id: "TargetingRule" });
export type TargetingRule = z.infer<typeof TargetingRule>;
