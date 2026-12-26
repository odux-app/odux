import { expect, it, vi } from "vitest";
import { refusalOf } from "./refuse.ts";

// The runtime a later odux ships, built when the schema is at version 2. No
// such schema exists yet, so this file stands one up: everything the runtime
// reads from the schema's values, with the version raised.
vi.mock("@odux/flow-schema/values", async (values) => ({
  ...(await values<typeof import("@odux/flow-schema/values")>()),
  schemaVersion: 2,
}));

const flow = (schemaVersion: number) => ({
  schemaVersion,
  id: "flow_welcome",
  name: "Welcome",
  targeting: [],
  steps: [{ type: "modal", id: "hello", body: "Welcome aboard." }],
});

it("plays a flow that needs only an older schemaVersion than its own", () => {
  // A flow published years ago still plays after the customer updates the snippet.
  expect(refusalOf(flow(1))).toBeUndefined();
});

it("plays a flow at its own schemaVersion, and refuses one that needs the next", () => {
  expect(refusalOf(flow(2))).toBeUndefined();
  expect(refusalOf(flow(3))).toEqual({ at: "schemaVersion", value: 3 });
});

it("refuses a schemaVersion between two versions, which is none", () => {
  expect(refusalOf(flow(1.5))).toEqual({ at: "schemaVersion", value: 1.5 });
});
