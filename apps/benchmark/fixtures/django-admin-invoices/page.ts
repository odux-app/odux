import type { PageDeclaration } from "../../src/fixtures.ts";
import de from "./de.ts";

// Django's own strings change between releases, and a model's labels change
// with the app. The admin's classes don't, so nothing here is restyled.
export default {
  // The user tools greet the user by first name: Welcome, Dana.
  viewer: {
    attributes: { firstName: { from: "Dana", to: "Kofi" } },
    shown: [{ from: "Dana", to: "Kofi" }],
  },
  relabel: {
    "nav-customers": { from: "Customers", to: "Clients" },
    "nav-add-customer": { from: "Add", to: "Add new", lookalikes: "#nav-sidebar a.addlink" },
    "add-invoice": { from: "Add invoice", to: "Add Invoice" },
    search: { from: "Search", to: "Search invoices" },
    "search-button": { from: "Search", to: "Find" },
    action: { from: "Action:", to: "Actions:" },
    go: { from: "Go", to: "Run" },
    "select-all": {
      from: "Select all objects on this page",
      to: "Select all invoices on this page",
    },
    "select-row": {
      from: "Select this object",
      to: "Select this invoice",
      lookalikes: "input.action-select",
    },
    // Its label is the invoice's number, which no release rewords.
    "row-link": null,
    "filter-paid": { from: "Paid", to: "Fully paid" },
  },
  // Each named section a step sits in, reworded as a release rewords a
  // heading, for the rename-section mutation.
  sections: [
    { from: "Sidebar", to: "Main navigation" },
    { from: "Filter", to: "Filters" },
  ],
  // The page in German, for the translate mutations.
  translation: { lang: "de", text: de },
} satisfies PageDeclaration;
