import type { PageDeclaration } from "../../src/fixtures.ts";

export default {
  pages: {
    captured: "acme/people",
    others: ["admin/people", "admin/settings", "globex/people"],
  },
} satisfies PageDeclaration;
