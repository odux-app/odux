import type { PageDeclaration } from "../../src/fixtures.ts";

export default {
  relabel: {
    send: { from: "Send", to: "Submit" },
    // An icon button with no name: it has no label a release would reword.
    expand: null,
  },
} satisfies PageDeclaration;
