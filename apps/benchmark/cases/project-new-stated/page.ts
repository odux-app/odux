import type { PageDeclaration } from "../../src/fixtures.ts";

export default {
  pages: {
    captured: "projects/acme-website",
    others: ["projects/new", "projects/globex-portal"],
  },
} satisfies PageDeclaration;
