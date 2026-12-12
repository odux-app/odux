import type { PageDeclaration } from "../../src/fixtures.ts";
import de from "./de.ts";

export default {
  // The header shows the user's name, beside the settings menu.
  viewer: {
    attributes: {
      name: { from: "Mirela Novak", to: "Stefan Horvat" },
      email: { from: "mirela@larchgate.example", to: "stefan@larchgate.example" },
    },
    shown: [{ from: "Mirela Novak", to: "Stefan Horvat" }],
  },
  relabel: {
    "nav-today": { from: "Today", to: "Due today" },
    "nav-customers": { from: "Customers", to: "Clients" },
    "nav-drivers": { from: "Drivers", to: "Driver list" },
    // A gear icon made a button by its role, with no name and no text.
    "settings-menu": null,
    search: { from: "Type to search", to: "Search by name" },
    // Element Plus words the button from the column's label, so a release
    // that renames the column rewords it: Sort by Delivery date.
    "sort-date": { from: "Date", to: "Delivery date" },
    "select-all": { from: "Select all rows", to: "Select every row" },
    "select-row": {
      from: "Select this row",
      to: "Select this delivery",
      lookalikes: "tbody .el-checkbox",
    },
    "row-edit": {
      from: "Edit",
      to: "Edit delivery",
      lookalikes: "tbody .el-button:first-of-type",
    },
    "row-delete": {
      from: "Delete",
      to: "Remove",
      lookalikes: "tbody .el-button + .el-button",
      restyle: [{ from: "el-button--danger", to: "el-button--warning" }],
    },
    "clear-selection": { from: "Clear selection", to: "Deselect all" },
    "page-size": { from: "/page", to: " per page" },
    "next-page": { from: "Go to next page", to: "Next page" },
    "go-to-page": { from: "Page", to: "Page number" },
  },
  // Two deliveries booked since the guide was written, at the top of the
  // list sorted newest first. Each row reads: date, customer, address, Edit
  // and Delete. Element Plus writes no record id on a row.
  newRows: {
    list: ".el-table__body tbody",
    rows: [
      { text: ["2026-12-19", "Imogen Castellano", "18 Fossgate, York", "Edit", "Delete"] },
      { text: ["2026-12-19", "Reuben Akhtar", "52 Otley Road, Leeds", "Edit", "Delete"] },
    ],
  },
  // The page in German, for the translate mutations.
  translation: { lang: "de", text: de },
} satisfies PageDeclaration;
