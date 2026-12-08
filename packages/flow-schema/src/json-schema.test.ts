import { expect, it } from "vitest";
import { z } from "zod";
import { Flow } from "./index.ts";

// flow.schema.json is the contract the Swift and Kotlin SDKs generate their
// types from. Input mode leaves every object open, so clients generated from
// it ignore fields they don't know. After a deliberate change, regenerate it:
// pnpm --filter @odux/flow-schema test -u

const schema = z.toJSONSchema(Flow, { io: "input" });

it("matches the committed flow.schema.json", async () => {
  await expect(`${JSON.stringify(schema, null, 2)}\n`).toMatchFileSnapshot("../flow.schema.json");
});

it("leaves every object open, so old clients ignore fields added later", () => {
  expect(JSON.stringify(schema)).not.toContain('"additionalProperties":false');
});
