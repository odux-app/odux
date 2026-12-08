import type { PageDeclaration } from "../../src/fixtures.ts";
import de from "./de.ts";

export default {
  relabel: {
    orders: { from: "Orders", to: "Order history" },
    customers: { from: "Customers", to: "Clients" },
    "add-report": { from: "Add a new report", to: "Create a new report" },
    "last-quarter": { from: "Last quarter", to: "Previous quarter" },
    settings: { from: "Settings", to: "Account settings" },
    share: {
      from: "Share",
      to: "Share report",
      restyle: [{ from: "btn-outline-secondary", to: "btn-outline-primary" }],
    },
    export: {
      from: "Export",
      to: "Export CSV",
      restyle: [{ from: "btn-outline-secondary", to: "btn-secondary" }],
    },
    "date-range": { from: "This week", to: "This Week" },
    recipient: { from: "Recipient:", to: "Recipients:" },
    message: { from: "Message:", to: "Your message:" },
    close: { from: "Close", to: "Cancel" },
    send: {
      from: "Send message",
      to: "Send email",
      restyle: [{ from: "btn-primary", to: "btn-success" }],
    },
  },
  // Each named section a step sits in, reworded as a release rewords a
  // heading, for the rename-section mutation.
  sections: [{ from: "Share this dashboard", to: "Share dashboard" }],
  // The page in German, for the translate mutations.
  translation: { lang: "de", text: de },
} satisfies PageDeclaration;
