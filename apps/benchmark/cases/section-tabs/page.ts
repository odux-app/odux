import type { PageDeclaration } from "../../src/fixtures.ts";

export default {
  pages: {
    captured: "settings",
    others: [
      // A Workspace section with its own Billing tab added above Account.
      "settings?release=2",
      // Workspace added and Account removed: the step's tab is gone.
      "settings?release=3",
      // Account renamed Your account.
      "settings?release=4",
    ],
  },
} satisfies PageDeclaration;
