import type { PageDeclaration } from "../../src/fixtures.ts";

export default {
  // The app keeps the open tab in memory, so both tabs are at one URL. The
  // query only says which tab the page opens with.
  pages: { captured: "settings", others: ["settings?tab=billing"] },
} satisfies PageDeclaration;
