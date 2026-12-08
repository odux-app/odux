import type { PageDeclaration } from "../../src/fixtures.ts";
import de from "./de.ts";

export default {
  relabel: {
    billing: { from: "Billing", to: "Billing and plans" },
    close: { from: "Close settings", to: "Dismiss settings" },
    "display-name": { from: "Display name", to: "Public display name" },
    "weekly-digest": { from: "Weekly digest", to: "Weekly summary" },
    "product-updates": { from: "Product updates", to: "Product Updates" },
    cancel: { from: "Cancel", to: "Discard" },
    save: {
      from: "Save changes",
      to: "Save all changes",
      // The module's primary style renamed, as a redesign renames it.
      restyle: [{ from: "Button_primary__VIPCG", to: "Button_accent__Q2mLx" }],
    },
  },
  // Each named section a step sits in, reworded as a release rewords a
  // heading, for the rename-section mutation.
  sections: [
    { from: "Settings", to: "Account settings" },
    { from: "Personal details", to: "Personal information" },
    { from: "Profile", to: "Your profile" },
    { from: "Email notifications", to: "Email preferences" },
  ],
  // The page in German, for the translate mutations.
  translation: { lang: "de", text: de },
} satisfies PageDeclaration;
