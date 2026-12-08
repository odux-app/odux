import type { PageDeclaration } from "../../src/fixtures.ts";

export default {
  viewer: {
    attributes: { name: { from: "Dana Kim", to: "Kofi Mensah" } },
    // The user nav and the avatar on each of the user's own tasks.
    shown: [{ from: "DK", to: "KM" }],
    steps: ["account-menu"],
  },
} satisfies PageDeclaration;
