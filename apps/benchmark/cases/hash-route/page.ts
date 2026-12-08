import type { PageDeclaration } from "../../src/fixtures.ts";

export default {
  pages: { captured: "#/settings/general", others: ["#/settings/billing", "#/projects"] },
} satisfies PageDeclaration;
