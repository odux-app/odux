import { useVirtualizer } from "@tanstack/react-virtual";
import { createElement as h, useRef } from "react";

/** Each row's height in pixels. The list shows ten at a time. */
export const rowHeight = 40;

const firstWords = (
  "Amber Birch Cedar Delta Ember Fable Granite Harbor Indigo Juniper Kestrel Lumen Maple " +
  "Nimbus Onyx Pinnacle Quarry Redwood Summit Tidal Umber Vertex Willow Zephyr Atlas Beacon " +
  "Cobalt Dune Echo Falcon Glacier Helix Iron Jade Keystone Lotus Meridian"
).split(" ");
const secondWords = (
  "Analytics Bakery Clinic Dental Electric Foods Garage Health Insurance Joinery Kitchens " +
  "Logistics Media Nursery Optics Pharmacy Quilts Roofing Studios Travel Upholstery " +
  "Ventures Wines Yoga Zoo Apparel Brewing Cycles Design"
).split(" ");

/**
 * A thousand businesses, such as Amber Analytics and Glacier Yoga. Rows
 * that share a word are 37 or 29 apart, so no two rendered at once do. While
 * the list is at the top, Ember Electric, row 4, is on screen and Iron
 * Electric, row 439, isn't.
 */
export const customers: readonly string[] = Array.from(
  { length: 1000 },
  (_, i) => `${firstWords[i % firstWords.length]} ${secondWords[i % secondWords.length]}`,
);

// Both in alphabetical order.
const firstNames = (
  "Aisha Amara Chloe Diego Elena Emeka Fatima Hiro Ingrid Kofi Lars Liam Luca Mateo Mei " +
  "Nadia Noah Omar Priya Rosa Sofia Tariq Yuki Zara"
).split(" ");
const surnames = (
  "Ali Andersen Brown Costa Dubois Fernandes Garcia Haddad Ivanova Johansson Kim Kowalski " +
  "Larsen Mensah Moreau Müller Nakamura Nguyen Novak Okafor Patel Rossi Schmidt Silva Smith " +
  "Tanaka Wright Yilmaz"
).split(" ");

/**
 * 672 people sorted by surname, as a CRM lists them: every row on screen
 * shares a surname with the rows around it, as Kofi Brown does with Sofia
 * Brown. No two first names are a typo apart, as Ana and Anna would be.
 */
export const customersBySurname: readonly string[] = surnames.flatMap((surname) =>
  firstNames.map((first) => `${first} ${surname}`),
);

/** How a list says each row's number, as a grid, a listbox and a virtualizer write it. */
export type Numbering = "aria-rowindex" | "aria-posinset" | "data-index";

export interface CustomerListProps {
  readonly names: readonly string[];
  /** Writes each row's number this way. By default it writes none, as most lists don't. */
  readonly numbering?: Numbering | undefined;
  /**
   * Each record's id, written on its row as `data-id`, as MUI's data grid
   * writes it, and marked on its link in data-name in place of the row's
   * index.
   */
  readonly ids?: readonly string[] | undefined;
  /** Renders every row in the page's flow, as the list was before it was virtualized. */
  readonly whole?: boolean;
}

/**
 * A customer list virtualized with TanStack Virtual, as a CRM shows one:
 * only the rows in view exist, plus five either side, each a link named
 * after the customer. Scrolling unmounts the rows that leave and mounts the
 * ones that arrive. Each link is marked with its row's index in data-name,
 * which no signal reads.
 *
 * Numbered with aria-rowindex, it is an ARIA grid, each link in a cell of
 * its row, as MUI's and AG Grid's are.
 */
export function CustomerList({ names, numbering, ids, whole = false }: CustomerListProps) {
  const scroller = useRef<HTMLElement>(null);
  const rows = useVirtualizer({
    count: names.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => rowHeight,
    overscan: 5,
  });
  const grid = numbering === "aria-rowindex";
  const items = whole
    ? names.map((_, index) => ({ key: index, index, start: index * rowHeight }))
    : rows.getVirtualItems();
  return h(
    "section",
    {
      ref: scroller,
      "aria-label": "Customers",
      style: { height: `${10 * rowHeight}px`, overflowY: "auto" },
    },
    h(
      "ul",
      {
        style: whole
          ? { margin: 0 }
          : { position: "relative", height: `${rows.getTotalSize()}px`, margin: 0 },
        ...(grid && { role: "grid", "aria-rowcount": names.length }),
      },
      items.map((row) => {
        const link = h(
          "a",
          {
            href: `#/customers/${row.index}`,
            "data-name": ids?.[row.index] ?? `row-${row.index}`,
          },
          names[row.index],
        );
        return h(
          "li",
          {
            key: row.key,
            style: whole
              ? { height: `${rowHeight}px` }
              : {
                  position: "absolute",
                  top: 0,
                  width: "100%",
                  height: `${rowHeight}px`,
                  transform: `translateY(${row.start}px)`,
                },
            ...numberOf(numbering, row.index, names.length),
            ...(ids && { "data-id": ids[row.index] }),
          },
          grid ? h("span", { role: "gridcell" }, link) : link,
        );
      }),
    ),
  );
}

/** The attributes that say a row's number, by the list's numbering. */
function numberOf(numbering: Numbering | undefined, index: number, count: number) {
  switch (numbering) {
    case "aria-rowindex":
      return { role: "row", "aria-rowindex": index + 1 };
    case "aria-posinset":
      return { "aria-posinset": index + 1, "aria-setsize": count };
    case "data-index":
      return { "data-index": index };
    case undefined:
      return {};
  }
}
