import type { Report } from "../tables/report.ts";
import { engineLabels } from "./labels.ts";
import { html, type Html, type Part } from "./html.ts";

/**
 * Every look our engine gets wrong, each with the tickets that fix it,
 * from the lists CI checks: a break isn't hidden behind a total.
 */
export function lists(report: Report): Html {
  const where = (key: string) => {
    const fixture = key.split(" · ")[0] ?? "";
    if (report.cases.includes(fixture)) return "case page";
    if (report.untuned.some((untuned) => untuned.fixture === fixture && untuned.tunedBy === null))
      return "never tuned on";
    return "fixture";
  };
  const tickets = (key: string) => (report.tickets[key] ?? []).join(", ") || "none yet";
  const table = (head: readonly string[], rows: readonly (readonly Part[])[]) =>
    rows.length === 0
      ? html`<p>None.</p>`
      : html`<div class="scroll">
          <table class="list">
            <thead>
              <tr>
                ${head.map((h) => html`<th>${h}</th>`)}
              </tr>
            </thead>
            <tbody>
              ${rows.map(
                (cells) =>
                  html`<tr>
                    ${cells.map((cell, i) => (i === 0 ? html`<td><code>${cell}</code></td>` : html`<td>${cell}</td>`))}
                  </tr>`,
              )}
            </tbody>
          </table>
        </div>`;
  const shown = ({ key, flagged }: { key: string; flagged: boolean }) => [
    key,
    where(key),
    flagged ? "flagged for the author" : html`<strong>no flag</strong>`,
    tickets(key),
  ];
  return html`<p>
      CI fails on any difference from these lists, kept in
      <code>apps/benchmark/src/tables/known-breaks.ts</code> with the ticket that fixes each look,
      so a change to the engine can only shrink them. Each look is named
      <code>page · change · step</code>. They hold every page: the fixtures, the case pages written
      to reproduce one look each, and the fixtures the engine was never tuned on.
    </p>
    <h3 id="parity">A baseline finds the step's element, and our engine doesn't</h3>
    ${table(
      ["Look", "Page", "Our engine", "Found by", "Ticket"],
      report.parityBreaks.map((found) => [
        found.key,
        where(found.key),
        found.engine === "wrong"
          ? html`<strong>another element, no flag</strong>`
          : html`nothing (<code>${found.reason ?? ""}</code>)`,
        found.rightBy.map((baseline) => engineLabels[baseline]).join(", "),
        tickets(found.key),
      ]),
    )}
    <h3 id="unstated">The same, on a page whose route nothing states</h3>
    <p>
      An app that serves each workspace's page under its name, on a router that leaves nothing on
      the page to say the name is a parameter, as Angular's, runs a second time with its developer's
      <code>data-odux-route</code> taken out, as for a customer who installed the snippet and did
      nothing else. Our engine never guesses a parameter, so a step captured on one workspace's page
      shows on that workspace's only. With the attribute, the same page shows every step on every
      workspace's. These are kept apart from the list above, and CI holds them the same way.
    </p>
    ${table(
      ["Look", "Our engine", "Found by", "Fixed by"],
      report.unstatedBreaks.map((found) => [
        found.key,
        found.engine === "wrong"
          ? html`<strong>another element, no flag</strong>`
          : html`nothing (<code>${found.reason ?? ""}</code>)`,
        found.rightBy.map((baseline) => engineLabels[baseline]).join(", "),
        html`the developer's <code>data-odux-route</code>`,
      ]),
    )}
    <h3 id="misses">
      Our engine misses an element still on the page, and no baseline finds it either
    </h3>
    ${table(
      ["Look", "Page", "Our engine", "Ticket"],
      report.misses.map((miss) => [
        miss.key,
        where(miss.key),
        miss.outcome === "findsNothing"
          ? html`nothing (<code>${miss.reason ?? ""}</code>)`
          : miss.outcome === "pointsElsewhereFlagged"
            ? "another element, flagged for the author"
            : html`<strong>another element, no flag</strong>`,
        tickets(miss.key),
      ]),
    )}
    <h3 id="another-page">Shown on another page of its app</h3>
    ${table(["Look", "Page", "Our engine", "Ticket"], report.shownOnAnotherPage.map(shown))}
    <h3 id="where-gone">Shown on another element once the step's own is gone</h3>
    ${table(["Look", "Page", "Our engine", "Ticket"], report.shownWhereGone.map(shown))}`;
}
