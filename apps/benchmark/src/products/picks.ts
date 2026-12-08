import { fileURLToPath } from "node:url";

/** What Usertour's picker saved for one step. */
export interface Pick {
  /** The CSS selector the pick returned, which the builder saves as the step's target. */
  readonly selector: string;
  /** How many elements the selector matched on the page, as the picker reported it. */
  readonly matches: number;
}

/**
 * products/usertour/picks.json: what the picker saved for every step, as
 * pick-usertour.ts wrote it. It is checked in, so a run needs no picker and
 * a reader can see what Usertour was given to find each step by.
 */
export interface Picks {
  /** The picker the picks were made with. */
  readonly picker: { readonly name: string; readonly version: string; readonly commit: string };
  /** By fixture or case page, then step. Null for a step the picker can't pick. */
  readonly pages: Readonly<Record<string, Readonly<Record<string, Pick | null>>>>;
}

export const picksFile = fileURLToPath(
  new URL("../../products/usertour/picks.json", import.meta.url),
);
