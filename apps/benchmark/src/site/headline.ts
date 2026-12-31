import type { Counted } from "../tables/classes.ts";
import type { GroupCounts, GroupKind, GroupsTable, GroupTotals } from "../tables/groups.ts";
import { flagged, sum } from "../tables/how.ts";
import { countsOf, isBaseline, type Engine } from "../tables/tally.ts";
import { columns, of } from "./cells.ts";
import { count, html, type Html } from "./html.ts";
import { engineLabels, groupTexts, mutationLabel, recordChangeLabel } from "./labels.ts";

/**
 * The main goal's three counts, by whose page has the change: the figures
 * the page leads with (groups.ts). The changes every end user sees come
 * first, and the author's own records last, a page only the author's
 * account has.
 */
export function headline(groups: GroupsTable): Html {
  return html`${groups.groups.map(
    ({ group, total, kinds }, i) =>
      html`<section class="group" id="${group}">
        <h3>${groupTexts[group].title}</h3>
        <p class="who">${groupTexts[group].who}</p>
        ${ours(total)} ${countsTable(total)} ${i === 0 ? toldLegend : null}
        <details>
          <summary>Kind by kind</summary>
          ${kindTable(kinds.map((kind) => ({ label: kindLabel(kind), ...kind })))}
        </details>
      </section>`,
  )}
  ${wrongBeforeAnyChange(groups)}`;
}

/** What our engine did on a group's looks, in words, with what it went on. */
export function ours({ onPage, gone }: GroupCounts): Html {
  const engine = onPage.tally.fingerprint;
  const { by } = engine;
  const wrongGone = gone.tally.fingerprint;
  const flags = (wrong: number, flaggedWrong: number) =>
    wrong === 0
      ? ""
      : flaggedWrong === wrong
        ? ", each flagged for the author"
        : `, ${count(flaggedWrong)} of them flagged and ${count(wrong - flaggedWrong)} with nothing to say so`;
  return html`<p class="ours-summary">
    Of <strong>${onPage.looks}</strong> looks with the step's element on the page, our engine shows
    it on <strong>${engine.right}</strong>: ${by.right.score} on its own evidence,
    ${by.right.record} told from identical twins by the step's record and ${by.right.place} by its
    recorded place, and <strong>${flagged(by.right)}</strong> only by following a selector recorded
    with the step, flagged for the author to confirm. It shows nothing on ${engine.nothing}, and
    another element on <strong>${engine.wrong}</strong>${flags(engine.wrong, flagged(by.wrong))}.
    ${
      gone.looks > 0
        ? html`Of the ${gone.looks} looks where the step's element is gone, it shows another element
            on
            <strong>${wrongGone.wrong}</strong
            >${flags(wrongGone.wrong, flagged(wrongGone.by.wrong))}.`
        : null
    }
  </p>`;
}

/**
 * Every engine's verdicts on a group's looks, and beside each baseline the
 * main goal's first two counts: of the looks it finds, how many ours finds
 * too, and of those it misses, how many ours finds.
 */
export function countsTable(
  counts: GroupCounts,
  engines: readonly Engine[] = columns(counts.onPage.tally, false),
): Html {
  const { onPage, gone, against } = counts;
  const row = (engine: Engine) => {
    const on = countsOf(onPage.tally, engine);
    const off = countsOf(gone.tally, engine);
    const theirs = engine === "fingerprint" ? undefined : against[engine];
    const flags = (n: number) =>
      engine === "fingerprint" ? html` <small>(${n} flagged)</small>` : null;
    return html`<tr
      class="${engine === "fingerprint" ? "ours" : isBaseline(engine) ? "" : "product"}"
    >
      <th scope="row">${engineLabels[engine]}</th>
      <td class="num r">${on.right}${flags(flagged(onPage.tally.fingerprint.by.right))}</td>
      <td class="num w">${on.wrong}${flags(flagged(onPage.tally.fingerprint.by.wrong))}</td>
      <td class="num n">${on.nothing}</td>
      <td class="num w">${off.wrong}${flags(flagged(gone.tally.fingerprint.by.wrong))}</td>
      <td class="num">${theirs ? of(sum(theirs.oursToo), theirs.theirsFinds) : "—"}</td>
      <td class="num">${theirs ? of(sum(theirs.oursFinds), theirs.theirsFails) : "—"}</td>
    </tr>`;
  };
  return html`<div class="scroll">
    <table class="counts">
      <thead>
        <tr>
          <th rowspan="2"></th>
          <th colspan="3" class="span">The step's element on the page: ${onPage.looks} looks</th>
          <th class="span">It is gone: ${gone.looks}</th>
          <th colspan="2" class="span">Beside our engine</th>
        </tr>
        <tr>
          <th class="num">Right</th>
          <th class="num">Wrong element</th>
          <th class="num">Nothing</th>
          <th class="num">Wrong element</th>
          <th class="num">Of the looks it is right on, ours is right on</th>
          <th class="num">Of the looks it misses, ours is right on</th>
        </tr>
      </thead>
      <tbody>
        ${engines.map(row)}
      </tbody>
    </table>
  </div>`;
}

/** Who is told of each miss, said once under the first group's table. */
const toldLegend = html`<p class="legend">
  <strong>Who is told.</strong> A selector's wrong element is silent: nothing in a selector knows,
  so its author hears of it when a customer complains. Its <em>nothing</em> isn't measured here:
  whether a product built on it tells its author is the product's doing, not the selector's. Our
  engine's <em>nothing</em> is an abstain, which it reports, and a flagged element asks the author
  to confirm it. The health view that alerts on both is in a later milestone and isn't built yet.
</p>`;

function kindLabel({ mutation, change, steps }: GroupKind): string {
  const what = change === null ? mutationLabel(mutation) : recordChangeLabel(change);
  if (steps === "changed") return `${what}: the changed step`;
  if (steps === "other") return `${what}: the page's other steps`;
  return what;
}

/** Some looks under a label, split by whether the step's element is on the page. */
export interface KindRow {
  readonly label: string;
  readonly onPage: Counted;
  readonly gone: Counted;
}

/**
 * Looks row by row: per engine, right / wrong / nothing with the step's
 * element on the page, then the wrong elements where it is gone.
 */
export function kindTable(kinds: readonly KindRow[]): Html {
  const [first] = kinds;
  if (!first) return html``;
  const engines = columns(first.onPage.tally, false);
  return html`<div class="scroll">
      <table class="tally">
        <thead>
          <tr>
            <th></th>
            <th class="num">On the page</th>
            <th class="num">Gone</th>
            ${engines.map(
              (engine) =>
                html`<th class="${engine === "fingerprint" ? "ours" : ""}">
                  ${engineLabels[engine]}
                </th>`,
            )}
          </tr>
        </thead>
        <tbody>
          ${kinds.map((kind) => {
            return html`<tr>
              <th scope="row">${kind.label}</th>
              <td class="num">${kind.onPage.looks}</td>
              <td class="num">${kind.gone.looks}</td>
              ${engines.map((engine) => {
                const on = countsOf(kind.onPage.tally, engine);
                const off = countsOf(kind.gone.tally, engine);
                return html`<td class="${engine === "fingerprint" ? "ours" : ""}">
                  <span class="v"
                    ><span class="r">${on.right}</span> / <span class="w">${on.wrong}</span> /
                    <span class="n">${on.nothing}</span> · <span class="w">${off.wrong}</span></span
                  >
                </td>`;
              })}
            </tr>`;
          })}
        </tbody>
      </table>
    </div>
    <p class="legend">
      Each cell is <span class="r">right</span> / <span class="w">wrong</span> /
      <span class="n">nothing</span> with the step's element on the page, then · the
      <span class="w">wrong</span> elements where it is gone.
    </p>`;
}

/** The steps a selector gets wrong before anything changes, counted once and apart. */
function wrongBeforeAnyChange({ wrongBeforeAnyChange: apart }: GroupTotals): Html {
  if (apart.steps.length === 0) return html``;
  return html`<section class="group" id="wrong-before-any-change">
    <h3>Wrong before anything changed, counted once</h3>
    <p>
      ${apart.steps.length} steps are found on another element by some baseline on the page nobody
      changed: ${apart.steps.map((step, i) => html`${i > 0 ? ", " : ""}<code>${step}</code>`)}.
      Their look there is counted above, under nothing changed. Every change would count the same
      miss again, so their looks after each change are here, for every engine, and in no group
      above.
    </p>
    ${kindTable([{ label: "After each change", ...apart.after }])}
  </section>`;
}
