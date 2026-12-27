import { readFileSync } from "node:fs";
import ts from "typescript";
import { expect, expectTypeOf, it } from "vitest";
import { z } from "zod";
import { Flow, type StepType, type TargetingRule } from "./index.ts";
import {
  advanceConditions,
  attributeOperators,
  bannerEdges,
  placements,
  platforms,
  playModes,
  resourceItemTypes,
  rowIndexKinds,
  schemaVersion,
  stepTypes,
  targetingRuleTypes,
} from "./values.ts";

// The runtime refuses a flow it can't fully play by checking each enum and
// literal against values.ts, so values.ts must list every one of them, and
// must stay free of imports so the engine and runtime can load it without Zod.

const inFlow: readonly (readonly (string | number)[])[] = [
  stepTypes,
  resourceItemTypes,
  platforms,
  playModes,
  bannerEdges,
  placements,
  advanceConditions,
  targetingRuleTypes,
  attributeOperators,
  rowIndexKinds,
];

const enums: unknown[][] = [];
const literals: unknown[] = [];
const walk = (node: unknown): void => {
  if (Array.isArray(node)) return node.forEach(walk);
  if (typeof node !== "object" || node === null) return;
  if ("enum" in node && Array.isArray(node.enum)) enums.push(node.enum);
  if ("const" in node) literals.push(node.const);
  Object.values(node).forEach(walk);
};
walk(z.toJSONSchema(Flow, { io: "input" }));

it("imports nothing, so loading it never loads Zod", () => {
  const source = readFileSync(new URL("./values.ts", import.meta.url), "utf8");
  expect(ts.preProcessFile(source, true, true).importedFiles).toEqual([]);
});

it("lists every enum in flow.schema.json", () => {
  expect(enums.length).toBeGreaterThan(0);
  for (const values of enums) expect(inFlow).toContainEqual(values);
});

it("lists every literal in flow.schema.json", () => {
  expect(literals.length).toBeGreaterThan(0);
  for (const value of literals) expect(inFlow.flat()).toContain(value);
});

it("is where a flow's newest schemaVersion comes from: the schema takes every whole version from 1 to it", () => {
  const schema = z.toJSONSchema(Flow, { io: "input" }) as unknown as {
    $defs: { Flow: { properties: { schemaVersion: unknown } } };
  };
  expect(schema.$defs.Flow.properties.schemaVersion).toMatchObject({
    type: "integer",
    minimum: 1,
    maximum: schemaVersion,
  });
});

it("lists nothing flow.schema.json doesn't have", () => {
  expect([...new Set([...enums.flat(), ...literals])].sort()).toEqual(
    [...new Set(inFlow.flat())].sort(),
  );
});

it("names the same step types and targeting rules as the schema", () => {
  expectTypeOf<(typeof stepTypes)[number]>().toEqualTypeOf<StepType>();
  expectTypeOf<(typeof targetingRuleTypes)[number]>().toEqualTypeOf<TargetingRule["type"]>();
});
