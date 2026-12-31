import type { StepMutation } from "../harness/harness.ts";
import { recordChanges, type RecordChange } from "../results.ts";

// Every other mutation changes a step's element or the page around it. This
// one changes the app's data: a task added to a table, a list sorted, a card
// deleted, another customer's rows. Real apps do that all day, and it is
// where a step on a row's control goes wrong. A selector recorded on the
// third row finds whatever is third now.
//
// It runs on the steps that had twins at capture, the same control on every
// other record: Approve on each request's card, the checkbox on each task's
// row. Their row is their record, the largest part of the page that holds
// the step and none of its twins, and the engine tells them from their twins
// by it. A step with no twin is told by
// its own look, which a record's data doesn't change, and the other
// mutations measure that.
//
// It also runs on every control told from its neighbours by its icon alone,
// with no name and no text: the header's bell among its settings and help
// buttons. Until the engine read icons drawn with images, masks, fonts and
// custom elements (ODUX-123), those buttons were each other's twins and ran
// here as such. Told apart by their icons now, they are still the case a
// selector gets wrong once a button is added, removed or moved beside them,
// so they keep running, with the control itself as the record and the
// controls beside it as the others (ODUX-154). Not every step with a row:
// a unique toolbar, search field or pager has no record of its own, and
// drawing a new one there calls a rebuilt control a new record. Every text
// on such a control is its label, the app's and not a customer's, so no
// change edits one or gives it another customer's. A control added beside
// it, or in its place, shows a label where the icon was, as a new Export
// button does, and the rest are moves and removals.
//
// Its looks are counted apart in a table of their own (src/tables/records.ts),
// change by change, since a count over all of them would say little: on
// semantic-ui-inbox, removing the card above Jenny's leaves Approve where it
// was and every selector right, and moving Jenny's card to the top leaves
// every selector on another person's Approve.

/** One way to change a step's records: at which depth they are, and how the looks are named. */
interface RecordSet {
  readonly depth: number;
  readonly among?: "siblings";
}

/**
 * Changes the record of each step that had twins at capture, and of each
 * control told by its icon alone, one change at a time, each on a page of
 * its own: every change in `recordChanges`, from nothing changed to another
 * customer's records. A change with nothing to change on the page, such as
 * removing the record above the first, has no rows.
 */
export const changeRecord: StepMutation = {
  name: "change-record",
  changes: (_fixture, steps) =>
    steps.flatMap(({ step, fingerprint }) => {
      const row = fingerprint.signals.row;
      const sets: RecordSet[] = [];
      if (fingerprint.twins !== undefined && row) sets.push({ depth: row.depth });
      // An icon control whose twins sit right beside it was changed at its
      // own element already.
      if (fingerprint.signals.icon !== undefined && sets[0]?.depth !== 0) {
        sets.push({ depth: 0, among: "siblings" });
      }
      return sets.flatMap(({ depth, among }) =>
        recordChanges.map((change) => ({
          step,
          apply: async ({ page }): Promise<RecordChange | "not_applicable"> => {
            const outcome = await page.evaluate(
              ([s, d, c, a]) => window.dapBench.changeRecord(s, d, c, a),
              [step, depth, change, among] as const,
            );
            if (outcome !== "applied") return outcome;
            return { type: "record", step, change, ...(among ? { among } : {}) };
          },
        })),
      );
    }),
};
