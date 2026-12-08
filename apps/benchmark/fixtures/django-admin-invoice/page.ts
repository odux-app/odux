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
    history: { from: "History", to: "View history" },
    customer: { from: "Customer:", to: "Client:" },
    "add-customer": { from: "Add another customer", to: "Add another client" },
    "due-date": { from: "Due date:", to: "Payment due date:" },
    save: { from: "Save", to: "Save invoice" },
    "save-add-another": { from: "Save and add another", to: "Save and add new" },
    "save-continue": { from: "Save and continue editing", to: "Save and keep editing" },
    delete: { from: "Delete", to: "Delete invoice" },
  },
  // The page in German, for the translate mutations.
  translation: { lang: "de", text: de },
} satisfies PageDeclaration;
