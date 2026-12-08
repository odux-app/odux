// Conventional commits, plus a Linear ticket named with one of Linear's magic
// words. Closing words ("Closes ODUX-12") move the ticket to Done when the PR
// merges; contributing words ("Part of ODUX-12") only link it.
//
// The same rules lint a PR's title + description in CI, because that is the
// commit message GitHub writes to master on squash and merge commits.
import type { UserConfig } from "@commitlint/types";

const closing = [
  "close",
  "closes",
  "closed",
  "closing",
  "fix",
  "fixes",
  "fixed",
  "fixing",
  "resolve",
  "resolves",
  "resolved",
  "resolving",
  "complete",
  "completes",
  "completed",
  "completing",
  "implement",
  "implements",
  "implemented",
  "implementing",
];
const contributing = ["ref", "references", "part of", "contributes to", "towards", "updates"];

export default {
  extends: ["@commitlint/config-conventional"],
  parserPreset: {
    parserOpts: {
      issuePrefixes: ["ODUX-"],
      referenceActions: [...closing, ...contributing],
    },
  },
  plugins: [
    {
      rules: {
        // Bare IDs are allowed for mentioning other tickets, as long as at
        // least one ticket carries a magic word.
        "linear-ticket": ({ references }) => [
          references.some((ref) => ref.action !== null),
          'name the Linear ticket with a magic word, e.g. "Closes ODUX-12" or "Part of ODUX-12"',
        ],
      },
    },
  ],
  rules: {
    "linear-ticket": [2, "always"],
    // PR descriptions become commit bodies and are Markdown with long lines.
    "body-max-line-length": [0],
    "footer-max-line-length": [0],
  },
} satisfies UserConfig;
