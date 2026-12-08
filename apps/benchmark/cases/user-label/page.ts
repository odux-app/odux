import type { PageDeclaration } from "../../src/fixtures.ts";

export default {
  viewer: {
    attributes: { name: { from: "Dana Kim", to: "Kofi Mensah" } },
    shown: [{ from: "Dana Kim", to: "Kofi Mensah" }],
    steps: ["account-menu"],
  },
} satisfies PageDeclaration;
