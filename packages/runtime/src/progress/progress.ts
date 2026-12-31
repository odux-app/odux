// Where a guide is up to, kept between the pages of a customer's app, so
// that the next page carries on where the last one left off.

/** A step of a flow, by the ids the flow gives them. */
export interface Place {
  readonly flow: string;
  readonly step: string;
}

/** What is kept: the steps the user is on, and the flows that have ended. */
export interface Kept {
  /** The step of the guide on screen, or undefined while no guide is playing. */
  readonly at?: Place | undefined;
  /**
   * The id of the guide on screen where its user asked for it, by picking it
   * in a checklist: it carries on after a page load though they have ended
   * it before, which a guide that started by itself wouldn't.
   */
  readonly asked?: string | undefined;
  /**
   * The ids of the flows beside the guide that their user asked for, by
   * picking each in a resource centre: a checklist they had closed, say. It
   * is on every page of the tab from then on, whatever its rules say and
   * though they ended it before, until they end it again.
   */
  readonly askedBeside: readonly string[];
  /**
   * The step each flow that plays beside the guide is at (`plays` in
   * flow-schema): a hotspot, a banner. One whose rules have taken it off the
   * page keeps its place for when it is back, and one that has ended has none.
   */
  readonly beside: readonly Place[];
  /**
   * The flows the user ended in this tab, by id, which don't start again in
   * it. What keeps them from starting in every tab is kept apart (ended.ts):
   * this holds where the browser keeps nothing there.
   */
  readonly ended: readonly string[];
}

/** As much of the browser's storage as the guide's place needs. */
export type Store = Pick<Storage, "getItem" | "setItem">;

/** The one entry odux keeps in the store. */
export const key = "odux:guide";

const nothing: Kept = { askedBeside: [], beside: [], ended: [] };

/**
 * The tab's own storage, which the browser keeps for as long as the tab is
 * open: across a reload, and across every page of the same site opened in
 * it. It holds ids of the customer's flows and steps, and nothing of the
 * user.
 *
 * It is the tab's and not the browser's (`localStorage`), so that a place
 * never outlives the visit it belongs to: a guide left half way doesn't wait
 * at its third step for a user who comes back next week on another page. A
 * second tab starts its own.
 *
 * Undefined where the browser refuses storage, as it does in a frame the
 * page has sandboxed, or with site data blocked. The guide then plays within
 * one page and starts again on the next.
 */
export function storeOf(view: Window): Store | undefined {
  try {
    return view.sessionStorage;
  } catch {
    return undefined;
  }
}

/** What the store holds, or nothing where it holds none, or holds what isn't odux's to read. */
export function readKept(store: Store | undefined): Kept {
  if (!store) return nothing;
  try {
    const kept: unknown = JSON.parse(store.getItem(key) ?? "null");
    // Nothing kept yet is null, and reading these off null throws, as text that isn't JSON does.
    const { at, asked, askedBeside, beside, ended } = kept as {
      at?: unknown;
      asked?: unknown;
      askedBeside?: unknown;
      beside?: unknown;
      ended?: unknown;
    };
    return {
      at: placeOf(at),
      ...(typeof asked === "string" ? { asked } : {}),
      askedBeside: Array.isArray(askedBeside)
        ? askedBeside.filter((id) => typeof id === "string")
        : [],
      beside: Array.isArray(beside) ? beside.flatMap((place: unknown) => placeOf(place) ?? []) : [],
      ended: Array.isArray(ended) ? ended.filter((id) => typeof id === "string") : [],
    };
  } catch {
    return nothing;
  }
}

/**
 * Keeps this in the store. A store that is full or refuses the write keeps
 * what it had. The places beside the guide and the flows asked for beside
 * it are written only while there are some, and the guide asked for only
 * while one is on screen.
 */
export function writeKept(
  store: Store | undefined,
  { at, asked, askedBeside, beside, ended }: Kept,
): void {
  try {
    store?.setItem(
      key,
      JSON.stringify({
        at,
        asked,
        ...(askedBeside.length > 0 ? { askedBeside } : {}),
        ...(beside.length > 0 ? { beside } : {}),
        ended,
      }),
    );
  } catch {
    // Nothing to do: the guide plays on from memory on this page.
  }
}

function placeOf(value: unknown): Place | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { flow, step } = value as { flow?: unknown; step?: unknown };
  return typeof flow === "string" && typeof step === "string" ? { flow, step } : undefined;
}
