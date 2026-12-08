import type { PageDeclaration } from "../../src/fixtures.ts";

export default {
  route: { path: "projects/:slug/settings", slugs: ["acme-website", "globex-portal"] },
} satisfies PageDeclaration;
