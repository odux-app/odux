import type { PageDeclaration } from "../../src/fixtures.ts";

export default {
  pages: {
    captured: "admin.php?page=settings/general",
    others: ["admin.php?page=settings/billing", "admin.php?page=projects"],
  },
} satisfies PageDeclaration;
