import type { ClassRow, ClassTable, Looks, Misses } from "../tables/classes.ts";
import type { FindsTable } from "../tables/finds.ts";
import { flagged, sum } from "../tables/how.ts";
import { anotherPage } from "../mutations/another-page.ts";
import { anotherProject } from "../mutations/another-project.ts";
import { pairedGroupLabels, type PairedGroup, type PairedTable } from "../tables/paired.ts";
import type { RecordTable } from "../tables/records.ts";
import type { Report } from "../tables/report.ts";
import { routeSourceLabels, type RoutesTable } from "../tables/routes.ts";
import { baselineNames, countsOf, isBaseline, type Engine } from "../tables/tally.ts";
import type { UnchangedRow, UnchangedTable } from "../tables/unchanged.ts";
import { virtualizedGroupLabels, type VirtualizedTable } from "../tables/virtualized.ts";
import { labelOf, type WrapTable } from "../tables/wraps.ts";
import { columns, of, tallyLegend, tallyTable } from "./cells.ts";
import { kindTable } from "./headline.ts";
import { html, type Html } from "./html.ts";
import { engineLabels, mutationLabel, recordChangeLabel } from "./labels.ts";

/** Every table the report holds, each in a section that opens on request. */
export function tables(report: Report): Html {
  return html`${findsSection(report.finds)} ${unchangedSection(report.unchanged)}
  ${pairedSection(report.paired)} ${report.classes.map(classSection)}
  ${virtualizedSection(report.virtualized.whole_list)}
  ${virtualizedSection(report.virtualized.virtualized_list)} ${recordsSection(report.records)}
  ${wrapsSection(report.wraps)} ${routesSection(report.routes)}`;
}

function findsSection({ kinds, total }: FindsTable): Html {
  const others = baselineNames;
  const row = (label: string, r: FindsTable["total"]) =>
    html`<tr>
      <th scope="row">${label}</th>
      <td class="num">${r.looks}</td>
      <td class="num ours">${sum(r.found)}</td>
      ${others.map((other) => {
        const against = r.against[other];
        return html`<td class="num">${of(sum(against.oursToo), against.theirsFinds)}</td>
          <td class="num">${of(sum(against.oursFinds), against.theirsFails)}</td>`;
      })}
    </tr>`;
  return html`<details id="finds">
    <summary>
      What each baseline finds and misses, and what our engine finds of each, kind by kind
    </summary>
    <p>
      On every look where the step's element is on the page, on the fixtures. Beside each baseline:
      of the looks it is right on, how many our engine is right on too, then of the looks it shows
      nothing or another element on, how many our engine is right on.
    </p>
    <div class="scroll">
      <table class="tally">
        <thead>
          <tr>
            <th rowspan="2"></th>
            <th rowspan="2" class="num">Looks</th>
            <th rowspan="2" class="num ours">Ours right</th>
            ${others.map((other) => html`<th colspan="2" class="span">${engineLabels[other]}</th>`)}
          </tr>
          <tr>
            ${others.map(
              () =>
                html`<th class="num">It is right</th>
                  <th class="num">It misses</th>`,
            )}
          </tr>
        </thead>
        <tbody>
          ${kinds.map((kind) => row(mutationLabel(kind.kind), kind))}${row("Total", total)}
        </tbody>
      </table>
    </div>
    <p>How our engine found them: ${hows(total.found)}.</p>
  </details>`;
}

/** What our engine went on, in words. */
function hows(found: FindsTable["total"]["found"]): Html {
  return html`${found.score} on its own score, ${found.record} by the step's record and
  ${found.place} by its recorded place among identical twins, and ${flagged(found)} only by
  following a recorded selector, flagged for the author to confirm: ${found.followed_css} the CSS
  selector, ${found.followed_positionalPath} the nth-child path, ${found.followed_xpath} the XPath`;
}

function percent(part: number, whole: number): string {
  return whole === 0 ? "—" : `${((100 * part) / whole).toFixed(1)}%`;
}

function unchangedSection(table: UnchangedTable): Html {
  const { total, cases, afterChanges } = table;
  const others = baselineNames;
  const row = (r: UnchangedRow, label = r.name) =>
    html`<tr>
      <th scope="row">${label}</th>
      <td class="num">${r.steps}</td>
      <td class="num ours">${r.shown.score}</td>
      <td class="num ours">${r.shown.record}</td>
      <td class="num ours">${r.shown.place}</td>
      <td class="num ours">${r.shown.flagged}</td>
      <td class="num ours w">${r.wrong}</td>
      <td class="num ours n">${r.abstained}</td>
      ${others.map((other) => {
        const v = r.baselines[other];
        return html`<td>
          <span class="v"
            ><span class="r">${v.right}</span> / <span class="w">${v.wrong}</span> /
            <span class="n">${v.nothing}</span></span
          >
        </td>`;
      })}
    </tr>`;
  const engines = columns(afterChanges.total.tally, false);
  const wrongRow = (
    label: string,
    looks: number,
    tally: typeof afterChanges.total.tally,
    rate: boolean,
  ) =>
    html`<tr>
      <th scope="row">${label}</th>
      <td class="num">${looks}</td>
      ${engines.map((engine) => {
        const wrong = countsOf(tally, engine).wrong;
        const cell = html`${wrong}${rate ? html` <small>(${percent(wrong, looks)})</small>` : null}`;
        if (engine !== "fingerprint") return html`<td class="num">${cell}</td>`;
        const flaggedWrong = flagged(tally.fingerprint.by.wrong);
        return html`<td class="num ours">${cell}</td>
          <td class="num ours">${wrong - flaggedWrong}</td>
          <td class="num ours">${flaggedWrong}</td>`;
      })}
    </tr>`;
  return html`<details id="unchanged" open>
    <summary>What strictness costs, beside what it buys</summary>
    <p>
      An engine that showed nothing on every step would never point at a wrong element, and would be
      useless. So the abstains on the pages nobody changed are read beside the wrong elements after
      each change, never one without the other.
    </p>
    <p>
      On the unchanged fixtures, of <strong>${total.steps}</strong> steps whose element is on the
      page, our engine shows nothing for <strong>${total.abstained}</strong>, an abstain rate of
      <strong>${percent(total.abstained, total.steps)}</strong>, and
      <strong>${total.shown.flagged}</strong> only flagged for the author to confirm. Nobody changed
      these pages, so each would be a bug.
    </p>
    <div class="scroll">
      <table class="tally">
        <thead>
          <tr>
            <th rowspan="2"></th>
            <th rowspan="2" class="num">Steps</th>
            <th colspan="6" class="span ours">Our engine</th>
            <th colspan="${others.length}" class="span">Each baseline: right / wrong / nothing</th>
          </tr>
          <tr>
            <th class="num ours">Own score</th>
            <th class="num ours">Record</th>
            <th class="num ours">Place</th>
            <th class="num ours">Flagged</th>
            <th class="num ours">Wrong</th>
            <th class="num ours">Nothing</th>
            ${others.map((other) => html`<th>${engineLabels[other]}</th>`)}
          </tr>
        </thead>
        <tbody>
          ${table.fixtures.map((r) => row(r))}${row(total)}${row(cases, "Case pages, in no total")}
        </tbody>
      </table>
    </div>
    <h4>What it buys: wrong elements after each change</h4>
    <p>
      How often each engine shows a step on a wrong element, on the fixtures, kind by kind: another
      element than the step's, or any element once the step's is gone. Ours are split by whether it
      flagged them for the author. Nobody is told of one with no flag, nor of any of a selector's.
      The total has no rate: the mix of changes is ours to choose, so an average over it would be
      ours too.
    </p>
    <div class="scroll">
      <table class="tally">
        <thead>
          <tr>
            <th></th>
            <th class="num">Looks</th>
            ${engines.map((engine) =>
              engine === "fingerprint"
                ? html`<th class="num ours">${engineLabels[engine]}</th>
                    <th class="num ours">No flag</th>
                    <th class="num ours">Flagged</th>`
                : html`<th class="num">${engineLabels[engine]}</th>`,
            )}
          </tr>
        </thead>
        <tbody>
          ${afterChanges.kinds.map((kind) => wrongRow(mutationLabel(kind.kind), kind.looks, kind.tally, true))}${wrongRow("Total", afterChanges.total.looks, afterChanges.total.tally, false)}
        </tbody>
      </table>
    </div>
  </details>`;
}

function pairedSection(table: PairedTable): Html {
  const row = ({ group, stableId, changes, tally }: PairedGroup) => ({
    label: html`${pairedGroupLabels[group]}${stableId ? html` <small>(stable id)</small>` : null}`,
    looks: changes,
    tally,
  });
  return html`<details id="paired">
    <summary>Label rewrites beside removals of the same steps</summary>
    <p>
      Without a stable id, nothing tells a renamed Save from another button that took Save's place,
      for any engine. The rewrites measure what our name check costs, and the removals what
      following a recorded selector costs, so neither is shown without the other: ${table.steps}
      steps on ${table.fixtures} fixtures, each reworded and each removed. A removal's right answer
      is nothing.
    </p>
    ${tallyTable([...table.rewrites, ...table.removals].filter(({ changes }) => changes > 0).map(row))}
    <p>
      Removals of steps with no label to reword, such as an icon button, which no rewrite pairs
      with:
    </p>
    ${tallyTable(table.unpaired.filter(({ changes }) => changes > 0).map(row))}
    <p>Every other step on the page, looked for again after each change:</p>
    ${tallyTable([
      { label: "After a rewrite", tally: table.untouched.relabel },
      { label: "After a removal", tally: table.untouched.removal },
    ])}
    ${tallyLegend}
  </details>`;
}

const urlNote = html`<p class="note">
  The baselines have no URL rule, so their numbers here show what a selector does with no page
  check. A competitor's guide is kept to its page by the URL rule its author writes.
</p>`;

function classSection(table: ClassTable): Html {
  const urls = table.mutation === anotherPage.name || table.mutation === anotherProject.name;
  const stepAtATime = (r: ClassRow) => r.others.onPage.looks + r.others.gone.looks > 0;
  const rows = (r: ClassRow, name = r.name) =>
    stepAtATime(r)
      ? [
          { label: `${name}: the changed step`, ...r.changed },
          { label: `${name}: the page's other steps`, ...r.others },
        ]
      : [{ label: name, ...r.changed }];
  const all = [
    ...(table.fixtures.length > 0
      ? [...table.fixtures.flatMap((r) => rows(r)), ...rows(table.total)]
      : []),
    ...table.cases.flatMap((r) => rows(r)),
    ...(table.cases.length > 0 ? rows(table.caseTotal, "Case pages, in no total") : []),
  ];
  return html`<details id="class-${table.mutation}">
    <summary>${mutationLabel(table.mutation)} <code>${table.mutation}</code></summary>
    ${urls ? urlNote : null} ${kindTable(all)} ${missLines("On the fixtures", table.total)}
    ${table.cases.length > 0 ? missLines("On the case pages", table.caseTotal) : null}
    ${table.notApplicable.length > 0 ? html`<p class="legend">Nothing to change, so not run, on ${table.notApplicable.join(", ")}.</p>` : null}
  </details>`;
}

/** Each engine's misses on a row, by who is told. */
function missLines(where: string, r: ClassRow): Html {
  const line = (looks: Looks) => {
    const engines = columns(looks.onPage.tally, false);
    return engines.map((engine: Engine) => {
      const missed: Misses | undefined = looks.misses[engine];
      if (!missed) return null;
      return engine === "fingerprint" || !isBaseline(engine)
        ? html`<li>
            ${engineLabels[engine]}: ${missed.reported} reported, ${missed.silent} silent
          </li>`
        : html`<li>
            ${engineLabels[engine]}: ${missed.silent} silent, ${missed.notMeasured} not measured
          </li>`;
    });
  };
  const stepped = r.others.onPage.looks + r.others.gone.looks > 0;
  return html`<p class="legend">
      ${where}, each engine's misses by who is told${stepped ? ", on the changed step" : ""}:
    </p>
    <ul class="misses">
      ${line(r.changed)}
    </ul>
    ${
      stepped
        ? html`<p class="legend">and on the page's other steps:</p>
            <ul class="misses">
              ${line(r.others)}
            </ul>`
        : null
    }`;
}

function virtualizedSection(table: VirtualizedTable): Html {
  const captured =
    table.captured === "whole_list"
      ? "captured on the whole list, before a team virtualized it"
      : "captured on a list virtualized as it loads, each step after scrolling to its row";
  return html`<details id="virtualized-${table.captured}">
    <summary>A virtualized list, ${captured}</summary>
    <p>
      ${table.steps} steps on the rows of ${table.fixtures} fixtures' lists, each looked for with
      the list at the top and after scrolling to each row. Where the step's row is off the page,
      nothing is the right answer.
    </p>
    ${tallyTable(table.groups.map(({ group, looks, tally }) => ({ label: virtualizedGroupLabels[group], looks, tally })))}
    ${tallyLegend}
  </details>`;
}

function recordsSection(table: RecordTable): Html {
  const part = table.fixtures;
  return html`<details id="records">
    <summary>Each change to a step's record</summary>
    <p>
      On the ${part.steps} steps with identical twins, such as the same button on every row, or told
      by an icon alone, on ${part.pages} fixtures: the step's own record removed, moved, edited or
      replaced, records added or removed around it, and another customer's records in the list. Each
      change is counted apart, and none is added to another.
    </p>
    ${kindTable(
      part.changes.map((r) => ({
        label: r.change === "total" ? "Every change" : recordChangeLabel(r.change),
        onPage: r.onPage,
        gone: r.gone,
      })),
    )}
  </details>`;
}

function wrapsSection(table: WrapTable): Html {
  return html`<details id="wraps">
    <summary>Wrapped, moved and shadow-rooted steps, with twins apart</summary>
    <p>
      A wrapper doesn't change how a step looks, but it moves the step away from its row, which is
      how a step is told from identical twins. So the steps that had twins are counted apart.
    </p>
    ${tallyTable(table.fixtures.rows.map((r) => ({ label: labelOf(r), looks: r.looks, tally: r.tally })))}
    ${tallyLegend}
  </details>`;
}

function routesSection(table: RoutesTable): Html {
  if (table.rows.length === 0) return html``;
  return html`<details id="routes">
    <summary>Another project's page, by what says which part of the path names it</summary>
    <p>
      A step captured on one project's page has to show on every other project's. Each fixture is
      read from its app's router where the router states the route, as Next.js's does. Where it
      leaves nothing to read, as Angular's, the page states its route in
      <code>data-odux-route</code>, as its developer would write it, and runs again with nothing
      stated, for a customer who installed the snippet and did nothing else. No row is added to
      another.
    </p>
    ${urlNote}
    ${tallyTable(table.rows.map((r) => ({ label: `${r.fixture}, ${routeSourceLabels[r.route]}`, looks: r.looks, tally: r.tally })))}
    ${tallyLegend}
  </details>`;
}
