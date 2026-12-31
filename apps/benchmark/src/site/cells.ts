import { flagged } from "../tables/how.ts";
import { countsOf, enginesIn, isBaseline, type Engine, type Tally } from "../tables/tally.ts";
import { count, html, type Html, type Part } from "./html.ts";
import { engineLabels } from "./labels.ts";

/**
 * The engines whose columns a table shows: ours and the six baselines, and
 * a real product only where the page shows it on purpose. The headline
 * compares the engine with the baselines alone, and Usertour has a section
 * of its own (decided 24 Nov 2026, ODUX-62).
 */
export function columns(tally: Tally, products: boolean): readonly Engine[] {
  return enginesIn(tally).filter(
    (engine) => products || engine === "fingerprint" || isBaseline(engine),
  );
}

/** An engine's verdicts as one cell: right / wrong / nothing. */
export function verdicts(tally: Tally, engine: Engine): Html {
  const { right, wrong, nothing } = countsOf(tally, engine);
  return html`<span class="v"
    ><span class="r">${right}</span> / <span class="w">${wrong}</span> /
    <span class="n">${nothing}</span></span
  >`;
}

/** Of the engine's right and wrong elements, those shown only by following a recorded selector. */
export function flaggedCell(tally: Tally): Html {
  const { by } = tally.fingerprint;
  return html`<span class="v">${flagged(by.right)} / ${flagged(by.wrong)}</span>`;
}

export interface TallyRow {
  readonly label: Part;
  /** How many looks the row is out of, where the table counts them. */
  readonly looks?: number;
  readonly tally: Tally;
}

/**
 * Rows of looks with every engine's verdicts on them, right / wrong /
 * nothing, and beside the engine's own, how many of its right and wrong
 * elements it showed only flagged.
 */
export function tallyTable(rows: readonly TallyRow[], products = false): Html {
  const [first] = rows;
  if (!first) return html``;
  const engines = columns(first.tally, products);
  return html`<div class="scroll">
    <table class="tally">
      <thead>
        <tr>
          <th></th>
          <th class="num">Looks</th>
          ${engines.map((engine) =>
            engine === "fingerprint"
              ? html`<th class="ours">${engineLabels[engine]}</th>
                  <th class="ours">Flagged</th>`
              : html`<th>${engineLabels[engine]}</th>`,
          )}
        </tr>
      </thead>
      <tbody>
        ${rows.map(
          ({ label, looks, tally }) =>
            html`<tr>
              <th scope="row">${label}</th>
              <td class="num">${looks ?? "—"}</td>
              ${engines.map((engine) =>
                engine === "fingerprint"
                  ? html`<td class="ours">${verdicts(tally, engine)}</td>
                      <td class="ours">${flaggedCell(tally)}</td>`
                  : html`<td>${verdicts(tally, engine)}</td>`,
              )}
            </tr>`,
        )}
      </tbody>
    </table>
  </div>`;
}

/** How to read a table of verdicts, said once under each. */
export const tallyLegend = html`<p class="legend">
  Each cell is <span class="r">right</span> / <span class="w">wrong</span> /
  <span class="n">nothing</span>. Where the step's element is gone, nothing is the right answer and
  any element is a wrong one. <em>Flagged</em> is right / wrong among our engine's, shown only by
  following a selector recorded with the step, which asks the author to confirm it. Every other
  element, ours or a baseline's, is shown with nothing to say so.
</p>`;

/** A count with what it is out of: 14,158 of 14,160. */
export function of(part: number, whole: number): string {
  return `${count(part)} of ${count(whole)}`;
}
