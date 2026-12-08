import type { PageDeclaration } from "../../src/fixtures.ts";
import de from "./de.ts";

export default {
  relabel: {
    browse: { from: "Browse", to: "Explore" },
    help: { from: "Help", to: "Help & support" },
    inbox: { from: "Inbox", to: "Primary inbox" },
    spam: { from: "Spam", to: "Junk" },
    "search-mail": { from: "Search mail...", to: "Search mail…" },
    settings: { from: "Settings", to: "Preferences" },
    "display-options": { from: "Display Options", to: "Display options" },
    // Named only by a CSS tooltip, which neither a browser nor the engine reads.
    "add-users": null,
    approve: {
      from: "Approve",
      to: "Accept",
      restyle: [{ from: "green", to: "teal" }],
      // The same buttons on the other card.
      lookalikes: ".two.buttons .green.button",
    },
    decline: { from: "Decline", to: "Reject", lookalikes: ".two.buttons .red.button" },
  },
  // The page in German, for the translate mutations.
  translation: { lang: "de", text: de },
} satisfies PageDeclaration;
