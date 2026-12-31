import type { PageMutation } from "../harness/harness.ts";

// A list sorted newest first gets new records at the top: mail arrives,
// orders come in. Every row below moves down a slot and is numbered again,
// so a selector that counts rows finds another record in each slot. Each
// record keeps its own id where the list writes one, as MUI's grid writes
// data-id. How the rows are added is in src/page/new-rows.ts.
//
// On the version of a fixture virtualized as it loads, the rows are added
// before the list is virtualized, and the steps are looked for at the top.
// Ten new emails push email 3 to row 13, off the page, and email 3's
// selector, recorded with it in row 3, finds the new email numbered as
// email 3 was.

/**
 * Adds the records the page's page.ts declares at the top of its list. Not
 * applicable to a page that declares none.
 */
export const newRows: PageMutation = {
  name: "new-rows",
  apply: async ({ page, fixture }) => {
    const { newRows: declared } = fixture.declares;
    if (!declared) return "not_applicable";
    await page.evaluate((rows) => window.dapBench.addRowsAbove(rows), declared);
    return "applied";
  },
};
