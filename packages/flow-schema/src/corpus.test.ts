import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Fingerprint, Flow } from "./index.ts";

// Fixtures stand in for fingerprints already captured and flows already stored,
// so every one ever committed must keep parsing unchanged. Add new fixtures;
// never edit or delete old ones. A change that needs an old fixture edited
// would break data in the wild.
//
// Rewritten once, on 12 Nov 2026 (ODUX-121), with that rule waived: `ordinal`
// and `geometry` left the schema before any flow was stored or any package
// published, so there was no data to break.

const schemas = { fingerprint: Fingerprint, flow: Flow };
const root = new URL("../fixtures/", import.meta.url);

it("has a schema for every fixtures directory", () => {
  expect(readdirSync(root).sort()).toEqual(Object.keys(schemas).sort());
});

describe.each(Object.entries(schemas))("%s fixtures", (dir, schema) => {
  it.each(readdirSync(new URL(`${dir}/`, root)))("parses %s unchanged", (file) => {
    const fixture: unknown = JSON.parse(readFileSync(new URL(`${dir}/${file}`, root), "utf8"));
    expect(schema.parse(fixture)).toEqual(fixture);
  });
});
