import type { PageDeclaration } from "../../src/fixtures.ts";

export default {
  pages: {
    captured: "#/admin?page=settings/general",
    others: ["#/admin?page=settings/billing", "#/admin?page=projects"],
  },
} satisfies PageDeclaration;
