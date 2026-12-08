// Runs on every commit through the pre-commit hook. Prettier formats every
// staged file it understands; .prettierignore still applies.
import type { Configuration } from "lint-staged";

export default {
  "*": "prettier --write --ignore-unknown",
} satisfies Configuration;
