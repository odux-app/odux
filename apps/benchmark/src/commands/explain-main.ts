// `pnpm bench:explain <fixture> [step …]`, from the repo root: why the
// engine resolved or abstained on each step named, or on every step of the
// fixture where none is (explain.ts). For each it prints the outcome, the
// fingerprint's signals with their weights, the best candidate's evidence
// against the floor and its lead over the runner-up against the margin, in
// points, what capture recorded to tell the step from its twins, and the
// top candidates with each signal's points. Options:
//   --mutation <key>  resolves after that mutation instead of on the
//                     unchanged page, named as a look's key names it: its
//                     name, and for one that changes one step at a time,
//                     the change in brackets, as in src/tables/known-breaks.ts:
//                     --mutation "relabel (export: Export → Export CSV, restyled)".
//                     Given the name alone, it lists the changes
//   --seed <n>        seeds the mutation's randomness, as pnpm bench's (default 1)
//   --top <n>         how many candidates of the ranking to list (default 3),
//                     besides the best, the runner-up, the step's own element
//                     and the one shown, wherever they rank
//   --json            prints the same as JSON
import { parseArgs } from "node:util";
import { explain, ExplainError, formatExplanation } from "../harness/explain.ts";
import { listFixtures } from "../fixtures.ts";
import { mutations } from "../mutations/index.ts";
import { listedByDefault } from "../page/explain.ts";

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      mutation: { type: "string" },
      seed: { type: "string", default: "1" },
      top: { type: "string", default: String(listedByDefault) },
      json: { type: "boolean", default: false },
    },
  });
  const [name, ...steps] = positionals;
  const fixtures = await listFixtures();
  if (name === undefined) {
    throw new ExplainError(
      "Name a fixture, and any of its steps: pnpm bench:explain <fixture> [step …]. " +
        `The fixtures: ${fixtures.map((f) => f.name).join(", ")}.`,
    );
  }
  const fixture = fixtures.find((f) => f.name === name);
  if (!fixture) {
    throw new ExplainError(
      `No fixture is named "${name}". The fixtures: ${fixtures.map((f) => f.name).join(", ")}.`,
    );
  }
  const seed = Number(values.seed);
  if (!Number.isSafeInteger(seed)) {
    throw new ExplainError(`--seed takes a whole number, not "${values.seed}".`);
  }
  const listed = Number(values.top);
  if (!Number.isSafeInteger(listed) || listed < 1) {
    throw new ExplainError(`--top takes a whole number above 0, not "${values.top}".`);
  }
  const explanation = await explain({
    fixture,
    steps,
    seed,
    listed,
    mutations,
    ...(values.mutation === undefined ? {} : { mutation: values.mutation }),
  });
  if (values.json) console.log(JSON.stringify(explanation, null, 2));
  else for (const line of formatExplanation(explanation)) console.log(line);
} catch (error) {
  if (!(error instanceof ExplainError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}
