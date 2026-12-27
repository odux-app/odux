// Who a flow is for, and when: its targeting rules, held against the page,
// the signed-in user, the flows they have completed or dismissed, and the
// time it is.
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
  /**
   * The time it is, in milliseconds since 1970: by the API's clock where it
   * gave the time with the flows, counted on from then (answer.ts).
   */
  readonly now: number;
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
  /**
   * Set on a schedule rule: whether its start is still to come, or its stop
   * has passed. A start the runtime can't read counts as still to come, and
   * a stop it can't read as passed.
   */
  readonly when?: "before" | "after";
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
 * - **Schedule:** it is `from` or later, and not yet `until`. One left out
 *   sets no limit on its side. A moment this can't read, as a day with no
 *   time is, fails the rule: read loosely, "2027-03-01" would be midnight in
 *   each user's own time zone, and a sale would start ten hours early in
 *   Sydney.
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
      case "schedule":
        // No number is before or after a moment that can't be read, so
        // neither comparison holds and the rule fails.
        if (!(audience.now >= momentOf(rule.from, -Infinity))) {
          return { index, rule, when: "before" };
        }
        if (!(audience.now < momentOf(rule.until, Infinity))) {
          return { index, rule, when: "after" };
        }
        break;
    }
  }
  return undefined;
}

/** A moment as the schema has one written: a day, a time to the second or finer, and its offset from UTC. */
const written =
  /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.(\d+))?(?:Z|([+-])([01]\d|2[0-3]):([0-5]\d))$/;

/**
 * A schedule's moment in milliseconds since 1970: `unset` for one the rule
 * leaves out, and no number for one that isn't written as the schema writes
 * it.
 *
 * It is worked out here from its digits, never by the browser's own reading
 * of a date, which differs between browsers on what the schema refuses: one
 * takes 31 February for 3 March, and another for no date at all.
 */
function momentOf(moment: unknown, unset: number): number {
  if (moment === undefined) return unset;
  const parts = typeof moment === "string" ? written.exec(moment) : null;
  if (!parts) return Number.NaN;
  const [text, year, month, day, hour, minute, second, fraction = "", sign, hours, minutes] = parts;
  const onTheClock = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
  );
  // A day its month doesn't have, or a twenty-fifth hour, comes back as the
  // day or the hour after: another moment than the one written.
  if (new Date(onTheClock).toISOString().slice(0, 19) !== text.slice(0, 19)) return Number.NaN;
  // Nine in Paris, an hour ahead of UTC, is eight in UTC.
  const ahead = (sign === "-" ? -1 : 1) * (Number(hours ?? 0) * 60 + Number(minutes ?? 0));
  return onTheClock + Number(fraction.padEnd(3, "0").slice(0, 3)) - ahead * 60_000;
}

/**
 * The first moment after `now` that one of these rules names, in
 * milliseconds since 1970, or undefined where none is to come: when a flow
 * that waits for its start, or plays until its stop, is due to be looked at
 * again.
 */
export function nextMoment(rules: readonly TargetingRule[], now: number): number | undefined {
  const ahead = rules
    .flatMap((rule) => (rule.type === "schedule" ? [rule.from, rule.until] : []))
    .map((moment) => momentOf(moment, Number.NaN))
    .filter((moment) => moment > now);
  return ahead.length > 0 ? Math.min(...ahead) : undefined;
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
