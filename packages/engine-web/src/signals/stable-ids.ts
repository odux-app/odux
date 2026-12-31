import { classifyToken } from "@odux/engine-core";
import type { StableId } from "@odux/flow-schema";
import { attribute } from "../dom/dom.ts";

/**
 * Where a developer-assigned id can be, best first. data-odux-id is ours, set
 * for us on purpose. data-testid is for tests, so it changes only when they
 * do. id and name also do work for the app itself, so a refactor renames
 * them more readily.
 */
const stableIdAttributes = ["data-odux-id", "data-testid", "id", "name"] as const;

/**
 * The element's stable ids, best first. Values the entropy heuristic calls
 * generated are left out, and so are partly generated ones: the name a CSS
 * Modules class keeps is shared by every element that class is on, so it
 * doesn't identify one.
 */
export function readStableIds(element: Element): StableId[] | undefined {
  const ids = stableIdAttributes.flatMap((name) => {
    const value = attribute(element, name);
    return value !== undefined && classifyToken(value).kind === "stable"
      ? [{ attribute: name, value }]
      : [];
  });
  return ids.length > 0 ? ids : undefined;
}
