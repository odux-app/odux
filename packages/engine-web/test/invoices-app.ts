/**
 * An invoices app: navigation, a toolbar, a 400-row table, project cards and
 * design-system chips. Classed as real apps are, with Tailwind utilities,
 * CSS Modules, Emotion hashes and state classes, since classes are read
 * from every element.
 */
export function invoicesApp(): string {
  const repeat = (n: number, html: (i: number) => string) =>
    Array.from({ length: n }, (_, i) => html(i)).join("");
  return `
    <header class="app-header"><nav aria-label="Main"><ul class="flex gap-2">${repeat(
      40,
      (i) =>
        `<li><a href="/p${i}" class="nav-link px-3 py-2 text-sm hover:bg-gray-100${i === 3 ? " active" : ""}">Page ${i}</a></li>`,
    )}</ul></nav></header>
    <main class="Layout_main__q8Ld2">
      <div role="toolbar" class="toolbar"><button class="btn btn-primary" data-name="export">Export invoices</button><button class="btn">Filter</button></div>
      <table class="table css-1q2w3e">
        <thead><tr><th>Invoice</th><th>Customer</th><th>Total</th><th>Status</th><th></th></tr></thead>
        <tbody>${repeat(
          400,
          (i) =>
            `<tr class="invoice-row css-a8x2kf"><td class="cell">INV-${i}</td><td class="cell">Acme ${i}</td><td class="cell text-right">€${i}.00</td>` +
            `<td class="cell"><span class="badge badge--paid">Paid</span></td>` +
            `<td class="cell"><button class="icon-button IconButton_root__a1B2c" aria-label="More actions for INV-${i}"><svg viewBox="0 0 4 16"><circle cx="2" cy="2" r="2"></circle></svg></button></td></tr>`,
        )}</tbody>
      </table>
      <section aria-label="Projects" class="grid grid-cols-3 gap-4">${repeat(
        150,
        (i) =>
          `<article class="card Card_root__x3Jk9"><h3 class="card-title">Project ${i}</h3><p class="text-sm text-gray-500">Updated ${i} days ago by <a href="/u/${i}">someone</a></p><button class="btn">Open</button></article>`,
      )}</section>
      <div class="chips">${repeat(
        100,
        (i) =>
          `<ds-chip><template shadowrootmode="open"><span class="chip"><button aria-label="Remove tag ${i}">×</button></span></template></ds-chip>`,
      )}</div>
    </main>`;
}
