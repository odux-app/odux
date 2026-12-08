import type { PageDeclaration } from "../../src/fixtures.ts";
import de from "./de.ts";

export default {
  relabel: {
    customers: { from: "Customers", to: "Customer list" },
    help: { from: "Help", to: "Help center" },
    export: { from: "Export invoices", to: "Download invoices" },
    import: { from: "Import invoices", to: "Import Invoices" },
    "new-invoice": {
      from: "New invoice",
      to: "Create invoice",
      restyle: [{ from: "btn-primary", to: "btn-accent" }],
    },
    search: { from: "Search invoices", to: "Search all invoices" },
    status: { from: "Status", to: "Payment status" },
  },
  // Each named section a step sits in, reworded as a release rewords a
  // heading, for the rename-section mutation.
  sections: [
    { from: "Main", to: "Main navigation" },
    { from: "Filter invoices", to: "Search invoices" },
  ],
  // The page in German, for the translate mutations.
  translation: { lang: "de", text: de },
} satisfies PageDeclaration;
