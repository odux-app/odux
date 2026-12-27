// Who a flow is for: its targeting rules, held against the page, the
// signed-in user and the flows they have completed or dismissed.
import type { TargetingRule } from "@odux/flow-schema";

/**
 * What the customer's app says of its signed-in user, by attribute:
 * `{ name: "Dana Kim", plan: "pro", seats: 5, admin: true }`. A flow's rules
 * read them, and the ones that are text are what a step's label may be made
 * of (UserAttributes in engine-core).
 */
export type User = Readonly<Record<string, string | number | boolean>>;

/** What a flow's rules are held against. */
export interface Audience {
  /** Whether the page is on a route the pattern matches (pageOnRoute in engine-web). */
  readonly onRoute: (pattern: string) => boolean;
  /**
   * The user's attributes as the flow knows them: what the app said, and
   * what the flow reads from the page (shown.ts). Undefined while the app
   * hasn't said who the user is, for a flow that reads none.
   */
  readonly user: User | undefined;
  /** The flows this user has completed, by id. */
  readonly completed: readonly string[];
  /** The flows this user has dismissed, by id. */
  readonly dismissed: readonly string[];
}

/**
 * The rule that keeps a flow from starting. It holds nothing of the page or
 * the user: not the page's address, which may carry what a sign-in returned,
 * and not the user's value of an attribute.
 */
export interface FailedRule {
  /** Where the rule is in the flow's `targeting`. */
  readonly index: number;
  readonly rule: TargetingRule;
  /**
   * Set on a user attribute rule whose attribute the app never passed, or
   * while it hasn't said who the user is, and on one whose attribute the
   * flow reads from the page (`shownAttributes`) where the page doesn't
   * show it. Such a rule fails whatever its operator, so this tells "the
   * app doesn't pass `plan`" from "this user's plan is another".
   */
  readonly missing?: true;
}

/**
 * The first of a flow's rules that doesn't hold, or undefined where all do,
 * as they do for a flow with none.
 *
 * - **Route:** the page is on a route the rule's pattern matches.
 * - **User attribute:** `equals` holds when the app passed the attribute
 *   with the rule's value, of the same type: the text "5" is not the number
 *   5, and Pro is not pro. `not_equals` holds when it passed the attribute
 *   with any other value. Neither holds for an attribute the app never
 *   passed. odux can't say a user's plan isn't Enterprise when nobody told
 *   it the plan, and a rule that held then would show an upgrade offer to
 *   every Enterprise user of an app that misspelt `plan`.
 * - **Flow completion:** the other flow is completed, or isn't, as the
 *   rule says.
 * - **Flow dismissal:** the user dismissed the other flow, or didn't, as
 *   the rule says. A dismissed flow is not a completed one.
 */
export function failedRule(
  rules: readonly TargetingRule[],
  audience: Audience,
): FailedRule | undefined {
  for (const [index, rule] of rules.entries()) {
    switch (rule.type) {
      case "route":
        if (!audience.onRoute(rule.pattern)) return { index, rule };
        break;
      case "user_attribute": {
        const value = audience.user?.[rule.attribute];
        // Anything but these three isn't an attribute's value: a name the
        // app never passed, or one every object has, such as `constructor`.
        if (!isValue(value)) return { index, rule, missing: true };
        if ((value === rule.value) !== (rule.operator === "equals")) return { index, rule };
        break;
      }
      case "flow_completion":
        if (audience.completed.includes(rule.flowId) !== rule.completed) return { index, rule };
        break;
      case "flow_dismissal":
        if (audience.dismissed.includes(rule.flowId) !== rule.dismissed) return { index, rule };
        break;
    }
  }
  return undefined;
}

/** Whether something is a value an attribute can have. A number that isn't one, such as NaN, is not. */
export function isValue(value: unknown): value is string | number | boolean {
  return (
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  );
}

/**
 * The attributes a step's label may be made of, for the engine: the ones
 * that are text. Undefined where there are none.
 */
export function namesOf(user: User | undefined): Readonly<Record<string, string>> | undefined {
  const names = Object.entries(user ?? {}).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string",
  );
  return names.length > 0 ? Object.fromEntries(names) : undefined;
}
