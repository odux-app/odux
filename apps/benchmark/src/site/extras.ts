import type { GroupTotals } from "../tables/groups.ts";
import type { Report } from "../tables/report.ts";
import { productNames } from "../tables/tally.ts";
import { countsTable, kindTable } from "./headline.ts";
import { html, type Html } from "./html.ts";
import { engineLabels, groupTexts } from "./labels.ts";

/**
 * The fixtures the engine was never tuned on, each with its first run's
 * numbers beside the ones since, and whether a rule has changed because of
 * it (untuned.ts).
 */
export function untunedSection({ untuned }: Report): Html {
  if (untuned.length === 0) return html``;
  // Each group's first run above its numbers now.
  const rows = (now: GroupTotals, first: GroupTotals | null) =>
    now.groups.flatMap(({ group, total }) => {
      const before = first?.groups.find((then) => then.group === group);
      const title = groupTexts[group].title;
      return [
        ...(before ? [{ label: `${title}: first run`, ...before.total }] : []),
        { label: `${title}: now`, ...total },
      ];
    });
  return html`<section id="untuned">
    <h2>Pages the engine was never tuned on</h2>
    <p>
      Every rule of the engine was measured on the other fixtures and changed until their numbers
      were good. These were built afterwards, from libraries no other fixture uses, with their steps
      picked before any run, so they say how the engine does on a page it has never seen. Their
      first numbers were recorded as they came out. Once a rule changes because of one, it counts as
      tuned, and joins the totals above.
    </p>
    ${untuned.map(
      ({ fixture, firstRun, tunedBy, now, first }) =>
        html`<h3><code>${fixture}</code></h3>
          <p>
            First run on ${firstRun.date}, at commit <code>${firstRun.commit.slice(0, 12)}</code>.
            ${
              tunedBy === null
                ? html`<strong>Still untuned</strong>, so it is in none of the totals above.`
                : html`<strong>Tuned since</strong> by ${tunedBy}, a rule changed because of it, so
                    it is in the totals above too.`
            }
          </p>
          ${kindTable(rows(now, first))}`,
    )}
  </section>`;
}

/**
 * Usertour, the one real product whose results may be published, in a
 * section of its own, where the run also ran it (decided 24 Nov 2026,
 * ODUX-62). The headline compares the engine with the baselines alone,
 * which one command reproduces. A product needs its own server.
 */
export function productsSection(report: Report): Html {
  const products = productNames.filter((product) => report.run.products?.includes(product));
  if (products.length === 0) return html``;
  return html`<section id="usertour">
    <h2>A real product: ${products.map((product) => engineLabels[product]).join(", ")}</h2>
    <p>
      Usertour is an open-source product tour tool, under the MIT licence. It ran as its customer
      runs it: its own picker saved each step's element on the unchanged page, its own builder's
      format made a guide of one tooltip, and its own script played the guide on the changed page.
      The harness read where its tooltip was drawn, and never asked it which element it found. On
      another page of the app, its guide carries the URL rule its author would write.
    </p>
    ${report.groups.groups.map(
      ({ group, total }) =>
        html`<h3>${groupTexts[group].title}</h3>
          ${countsTable(total, ["fingerprint", ...products])}`,
    )}
    <h3>Looks a product shows on the right element and our engine doesn't</h3>
    ${
      (report.productBreaks ?? []).length === 0
        ? html`<p>None.</p>`
        : html`<ul>
            ${(report.productBreaks ?? []).map(
              (found) =>
                html`<li>
                  <code>${found.key}</code>: ${engineLabels[found.product]},
                  ${(report.tickets[found.key] ?? []).join(", ") || "no ticket yet"}
                </li>`,
            )}
          </ul>`
    }
    <p>
      To run it too: Docker and a local Usertour, set up as
      <code>apps/benchmark/products/usertour/README.md</code> says, then
      <code>pnpm bench --with usertour</code>, which took 2 hours 17 minutes a seed on an M-series
      Mac on 25 Nov 2026. Our engine's and the baselines' numbers in such a run are the same as in a
      run without it.
    </p>
  </section>`;
}
