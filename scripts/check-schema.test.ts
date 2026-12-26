// Holds the schema check to the changes it must tell apart. Each case is a
// change a real PR could make to the flow schema, and whether an old client
// can ignore it. A case let through wrongly sends an installed runtime a flow
// it doesn't understand.
//
// The cases change a schema written out here, not the one in flow-schema: a
// PR that changes the real schema must not change what these cases mean. It
// has the real one's shape as generated when the check was written: the flow
// at its root by name, the kinds of step and of targeting rule as a list of
// names, an enum with a name of its own, and a fingerprint two kinds of step
// share.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { findingsOf, readSchemas, schemaFile, verdictOf, versionOf } from "./check-schema.ts";

const root = join(import.meta.dirname, "..");

/** A schema as the test edits it: named schemas, each with whatever JSON Schema gives it. */
interface Schema {
  $defs: Record<string, Part>;
}
interface Part {
  properties: Record<string, Part & Record<string, unknown>>;
  required: string[];
  enum: unknown[];
  oneOf: unknown[];
  [key: string]: unknown;
}

const text = { type: "string", minLength: 1 };
const named = (name: string, description?: string) => ({
  $ref: `#/$defs/${name}`,
  ...(description === undefined ? {} : { description }),
});
const kind = (type: string) => ({ type: "string", const: type });

/** The schema every case starts from. */
const base = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $ref: "#/$defs/Flow",
  $defs: {
    Flow: {
      type: "object",
      properties: {
        schemaVersion: {
          type: "number",
          const: 1,
          description: "The oldest version that plays it.",
        },
        id: text,
        name: text,
        targeting: { type: "array", items: named("TargetingRule"), description: "All must match." },
        steps: { type: "array", items: named("Step"), minItems: 1 },
      },
      required: ["schemaVersion", "id", "name", "targeting", "steps"],
      description: "A guide: steps shown in order.",
    },
    TargetingRule: { oneOf: [named("RouteRule"), named("UserAttributeRule")] },
    RouteRule: {
      type: "object",
      properties: { type: kind("route"), pattern: text },
      required: ["type", "pattern"],
    },
    UserAttributeRule: {
      type: "object",
      properties: { type: kind("user_attribute"), attribute: text },
      required: ["type", "attribute"],
    },
    Step: { oneOf: [named("TooltipStep"), named("ModalStep"), named("BeaconStep")] },
    TooltipStep: {
      type: "object",
      properties: {
        type: kind("tooltip"),
        id: text,
        title: text,
        body: text,
        target: named("Fingerprint"),
        placement: named("Placement", "Preferred side."),
      },
      required: ["type", "id", "body", "target"],
    },
    ModalStep: {
      type: "object",
      properties: { type: kind("modal"), id: text, title: text, body: text },
      required: ["type", "id", "body"],
      description: "Centered over the page; no target element.",
    },
    BeaconStep: {
      type: "object",
      properties: {
        type: kind("beacon"),
        id: text,
        title: text,
        body: text,
        target: named("Fingerprint"),
      },
      required: ["type", "id", "body", "target"],
    },
    Fingerprint: {
      type: "object",
      properties: { captureVersion: { type: "integer", minimum: 1 }, signals: named("Signals") },
      required: ["captureVersion", "signals"],
    },
    Signals: { type: "object", properties: { role: text, accessibleName: text } },
    Placement: { type: "string", enum: ["top", "right", "bottom", "left"] },
  },
} as unknown as Schema;

/** The schema the cases start from, with a change made to it. */
function changed(change: (schema: Schema) => void): Schema {
  const copy = structuredClone(base);
  change(copy);
  return copy;
}

/** A named schema of the copy, or a failed test where the schema has none by that name. */
function part(schema: Schema, name: string): Part {
  const found = schema.$defs[name];
  if (!found) throw new Error(`The schema has no ${name}.`);
  return found;
}

/** The change, with the schema's version raised to 2 as well: it names both versions a flow may have. */
const bumped = (schema: Schema): Schema =>
  changed((copy) => {
    Object.assign(copy, structuredClone(schema));
    part(copy, "Flow").properties.schemaVersion = { type: "number", enum: [1, 2] } as never;
  });

const check = (after: Schema, before: Schema = base) => verdictOf(before as never, after as never);
const found = (after: Schema, before: Schema = base) =>
  findingsOf(before as never, after as never).map(({ at, what }) => `${at}: ${what}`);

/** A kind of step the schema doesn't have. */
const checklist = {
  type: "object",
  properties: { type: { type: "string", const: "checklist" }, id: { type: "string" } },
  required: ["type", "id"],
};

describe("a change an old client can't ignore fails without a bump, and passes with one", () => {
  const cases: { change: string; after: Schema; says: string[] }[] = [
    {
      change: "a new enum value: a fifth side for a tooltip",
      after: changed((schema) => part(schema, "Placement").enum.push("center")),
      says: ['Placement: a new value, "center"'],
    },
    {
      change: "a new step type: a checklist",
      after: changed((schema) => {
        schema.$defs.ChecklistStep = checklist as never;
        part(schema, "Step").oneOf.push({ $ref: "#/$defs/ChecklistStep" });
      }),
      says: ["Step: a new kind, ChecklistStep"],
    },
    {
      change: "a new targeting rule type: by the user's segment",
      after: changed((schema) => {
        schema.$defs.SegmentRule = {
          type: "object",
          properties: { type: { type: "string", const: "segment" } },
          required: ["type"],
        } as never;
        part(schema, "TargetingRule").oneOf.push({ $ref: "#/$defs/SegmentRule" });
      }),
      says: ["TargetingRule: a new kind, SegmentRule"],
    },
    {
      change: "a removed field: a tooltip's placement",
      after: changed((schema) => {
        delete part(schema, "TooltipStep").properties.placement;
      }),
      says: ['TooltipStep: the field "placement" is gone, which an old client still reads'],
    },
    {
      change: "a field made required: a modal's title",
      after: changed((schema) => part(schema, "ModalStep").required.push("title")),
      says: ['ModalStep: the field "title" is now required'],
    },
    {
      change: "a renamed field: a step's body called text",
      after: changed((schema) => {
        const modal = part(schema, "ModalStep");
        modal.properties.text = modal.properties.body as never;
        delete modal.properties.body;
        modal.required = modal.required.map((field) => (field === "body" ? "text" : field));
      }),
      says: [
        'ModalStep: the field "body" is gone, which an old client still reads',
        'ModalStep: the new field "text" is required',
      ],
    },
    {
      change: "a new step type listed ahead of the others",
      after: changed((schema) => {
        schema.$defs.ChecklistStep = checklist as never;
        part(schema, "Step").oneOf.unshift({ $ref: "#/$defs/ChecklistStep" });
      }),
      says: ["Step: a new kind, ChecklistStep"],
    },
    {
      change: "a schema taken away that a step still names",
      after: changed((schema) => {
        delete schema.$defs.Placement;
      }),
      says: [
        'Placement: changed from {"type":"string","enum":["top","right","bottom","left"]} to nothing',
      ],
    },
    {
      change: "a new field that is required",
      after: changed((schema) => {
        const modal = part(schema, "ModalStep");
        modal.properties.size = { type: "string" } as never;
        modal.required.push("size");
      }),
      says: ['ModalStep: the new field "size" is required'],
    },
    {
      change: "a field no longer required: a step's body",
      after: changed((schema) => {
        const modal = part(schema, "ModalStep");
        modal.required = modal.required.filter((field) => field !== "body");
      }),
      says: ['ModalStep: the field "body" is no longer required, and an old client expects it'],
    },
    {
      change: "a field of another type: a flow's name as a number",
      after: changed((schema) => {
        part(schema, "Flow").properties.name = { type: "number" } as never;
      }),
      says: [
        'Flow.name: "type" changed from "string" to "number"',
        'Flow.name: "minLength" changed from 1 to nothing',
      ],
    },
    {
      change: "a limit taken away: a flow with no steps",
      after: changed((schema) => {
        delete part(schema, "Flow").properties.steps?.minItems;
      }),
      says: ['Flow.steps: "minItems" changed from 1 to nothing'],
    },
    {
      change: "a value renamed: a modal step called a dialog",
      after: changed((schema) => {
        const type = part(schema, "ModalStep").properties.type;
        if (type) type.const = "dialog";
      }),
      says: ['ModalStep.type: "const" changed from "modal" to "dialog"'],
    },
    {
      change: "a value taken away: no tooltip on the left",
      after: changed((schema) => {
        const sides = part(schema, "Placement");
        sides.enum = sides.enum.filter((side) => side !== "left");
      }),
      says: ['Placement: the value "left" is gone'],
    },
    {
      change: "a kind of step taken away: the beacon",
      after: changed((schema) => {
        const step = part(schema, "Step");
        step.oneOf = step.oneOf.filter(
          (kind) => JSON.stringify(kind) !== '{"$ref":"#/$defs/BeaconStep"}',
        );
      }),
      says: ["Step: the kind BeaconStep is gone"],
    },
    {
      change: "a rule written beside a named schema: a tooltip's placement, bottom when left out",
      after: changed((schema) => {
        const placement = part(schema, "TooltipStep").properties.placement;
        if (placement) placement.default = "bottom";
      }),
      says: ['TooltipStep.placement: "default" changed from nothing to "bottom"'],
    },
    {
      change: "a field's own schema swapped for another: a tooltip's placement as free text",
      after: changed((schema) => {
        part(schema, "TooltipStep").properties.placement = { type: "string" } as never;
      }),
      says: [
        'TooltipStep.placement: "enum" changed from ["top","right","bottom","left"] to nothing',
      ],
    },
  ];

  test.each(cases)("$change", ({ after, says }) => {
    const listed = says.map((each) => `- ${each}.`);

    const without = check(after);
    expect(found(after)).toEqual(says);
    expect(without.ok).toBe(false);
    expect(without.lines.slice(0, says.length + 1)).toEqual([
      `The flow schema changes in ${says.length === 1 ? "a way" : "ways"} an old client can't ignore, and schemaVersion is still 1:`,
      ...listed,
    ]);

    expect(check(bumped(after))).toEqual({
      ok: true,
      lines: ["schemaVersion goes from 1 to 2, as these changes to the schema need:", ...listed],
    });
  });
});

describe("a change an old client ignores passes with no bump", () => {
  const cases: { change: string; after: Schema; before?: Schema }[] = [
    { change: "no change at all", after: changed(() => undefined) },
    {
      change: "a new optional field, with a new enum of its own: how a step moves on",
      after: changed((schema) => {
        schema.$defs.Advance = { type: "string", enum: ["button", "target_click"] } as never;
        part(schema, "TooltipStep").properties.advance = {
          $ref: "#/$defs/Advance",
          description: "Omit for `button`.",
        } as never;
      }),
    },
    {
      change: "a new optional field deep in a fingerprint",
      after: changed((schema) => {
        part(schema, "Signals").properties.landmark = { type: "string", minLength: 1 } as never;
      }),
    },
    {
      change: "a description only",
      after: changed((schema) => {
        part(schema, "Flow").description = "A guide, said another way.";
        const steps = part(schema, "Flow").properties.steps;
        if (steps) steps.description = "Shown one at a time.";
      }),
    },
    {
      change: "a field marked as deprecated",
      after: changed((schema) => {
        const title = part(schema, "ModalStep").properties.title;
        if (title) title.deprecated = true;
      }),
    },
    {
      change: "a schema no flow can hold, added and then taken away",
      after: changed((schema) => {
        schema.$defs.Draft = checklist as never;
      }),
    },
    {
      change: "a named schema given another name, and holding what it held",
      after: changed((schema) => {
        schema.$defs.Side = part(schema, "Placement");
        delete schema.$defs.Placement;
        part(schema, "TooltipStep").properties.placement = {
          $ref: "#/$defs/Side",
          description: "Preferred side.",
        } as never;
      }),
    },
    {
      change: "a named schema written out where it was used, with the default beside it",
      after: changed((schema) => {
        part(schema, "TooltipStep").properties.placement = {
          ...structuredClone(part(schema, "Placement")),
          default: "bottom",
        } as never;
        delete schema.$defs.Placement;
      }),
      before: changed((schema) => {
        const placement = part(schema, "TooltipStep").properties.placement;
        if (placement) placement.default = "bottom";
      }),
    },
    {
      change: "a named schema written out where it was used, holding what it held",
      after: changed((schema) => {
        part(schema, "TooltipStep").properties.placement = structuredClone(
          part(schema, "Placement"),
        ) as never;
        delete schema.$defs.Placement;
      }),
    },
  ];

  test.each(cases)("$change", ({ after, before }) => {
    expect(found(after, before)).toEqual([]);
    expect(check(after, before)).toEqual({
      ok: true,
      lines: ["The flow schema changes nothing an old client can't ignore."],
    });
  });

  test("a schema taken away that no flow could hold", () => {
    const before = changed((schema) => {
      schema.$defs.Draft = checklist as never;
    });

    expect(check(base, before).ok).toBe(true);
  });
});

describe("what it reports", () => {
  test("a change to what two kinds of step share is found once, under its own name", () => {
    // A tooltip and a beacon both point at an element by a Fingerprint.
    const after = changed((schema) => {
      delete part(schema, "Fingerprint").properties.signals;
    });

    expect(found(after)).toEqual([
      'Fingerprint: the field "signals" is gone, which an old client still reads',
    ]);
  });

  test("every change is listed, not the first alone", () => {
    const after = changed((schema) => {
      part(schema, "Placement").enum.push("center");
      part(schema, "ModalStep").required.push("title");
      delete part(schema, "BeaconStep").properties.title;
    });

    const verdict = check(after);

    expect(verdict.ok).toBe(false);
    expect(found(after)).toEqual([
      'Placement: a new value, "center"',
      'ModalStep: the field "title" is now required',
      'BeaconStep: the field "title" is gone, which an old client still reads',
    ]);
  });

  test("an ignorable change beside one that isn't doesn't hide it", () => {
    const after = changed((schema) => {
      part(schema, "Flow").description = "Reworded.";
      part(schema, "ModalStep").properties.size = { type: "string" } as never;
      part(schema, "Placement").enum.push("center");
    });

    expect(found(after)).toEqual(['Placement: a new value, "center"']);
  });

  test("says what to do about a failure: raise the version, or teach the check", () => {
    const verdict = check(changed((schema) => part(schema, "Placement").enum.push("center")));

    expect(verdict.lines.join("\n")).toContain("packages/flow-schema/src/values.ts");
    expect(verdict.lines.join("\n")).toContain("scripts/check-schema.ts");
  });
});

describe("the version", () => {
  test("the schema the cases start from says a flow is version 1", () => {
    expect(versionOf(base as never)).toBe(1);
  });

  test.each([
    { how: "by naming it", field: { type: "number", const: 3 }, version: 3 },
    {
      how: "by listing every version a flow may have",
      field: { type: "number", enum: [1, 2, 3] },
      version: 3,
    },
    { how: "by a range", field: { type: "integer", minimum: 1, maximum: 4 }, version: 4 },
    {
      how: "as one of several, each named",
      field: {
        anyOf: [
          { type: "number", const: 1 },
          { type: "number", const: 2 },
        ],
      },
      version: 2,
    },
  ])("is read where the schema gives it $how", ({ field, version }) => {
    const schema = changed((copy) => {
      part(copy, "Flow").properties.schemaVersion = field as never;
    });

    expect(versionOf(schema as never)).toBe(version);
  });

  test("raised with no other change passes, and says so", () => {
    expect(check(bumped(base))).toEqual({
      ok: true,
      lines: ["schemaVersion goes from 1 to 2, with no change to the schema that needs it."],
    });
  });

  test("a field called schemaVersion anywhere else is a field like any other", () => {
    const before = changed((schema) => {
      part(schema, "ModalStep").properties.schemaVersion = { type: "number", const: 1 } as never;
    });
    const after = changed((schema) => {
      part(schema, "ModalStep").properties.schemaVersion = { type: "number", const: 2 } as never;
    });

    expect(check(after, before).ok).toBe(false);
    expect(found(after, before)).toEqual(['ModalStep.schemaVersion: "const" changed from 1 to 2']);
  });

  test("named as one of several, a raised version passes a change that needs it", () => {
    const after = changed((schema) => {
      part(schema, "Placement").enum.push("center");
      part(schema, "Flow").properties.schemaVersion = {
        anyOf: [
          { type: "number", const: 1 },
          { type: "number", const: 2 },
        ],
      } as never;
    });

    expect(check(after).ok).toBe(true);
    expect(check(after).lines).toEqual([
      "schemaVersion goes from 1 to 2, as these changes to the schema need:",
      '- Placement: a new value, "center".',
    ]);
  });

  test("lowered fails, whatever else changed", () => {
    const verdict = check(base, bumped(base));

    expect(verdict.ok).toBe(false);
    expect(verdict.lines[0]).toContain("schemaVersion went down, from 2 to 1");
  });

  test("a schema that doesn't say its version fails, since a bump couldn't be told", () => {
    const silent = changed((schema) => {
      delete part(schema, "Flow").properties.schemaVersion;
    });

    expect(check(silent).ok).toBe(false);
    expect(check(silent).lines[0]).toContain("with this change");
    expect(check(base, silent).lines[0]).toContain("on the base branch");
  });
});

describe("flow-schema's own schema, as it is in this checkout", () => {
  const real = JSON.parse(readFileSync(join(root, schemaFile), "utf8")) as Schema;

  test("says the version that values.ts gives it", () => {
    // Where this fails, the schema has a new way of saying its version, and
    // the check has to learn to read it before it can see a bump.
    const values = readFileSync(join(root, "packages/flow-schema/src/values.ts"), "utf8");
    const version = /^export const schemaVersion = (\d+);$/m.exec(values)?.[1];

    expect(version).toBeDefined();
    expect(versionOf(real as never)).toBe(Number(version));
  });

  test("changes nothing against itself", () => {
    expect(check(real, real)).toEqual({
      ok: true,
      lines: ["The flow schema changes nothing an old client can't ignore."],
    });
  });

  /**
   * Every place in the schema that has the keyword `key`, as the keys that
   * lead to it from the root. Not a field that happens to have that name.
   */
  function placesOf(node: unknown, key: string, path: string[] = []): string[][] {
    if (typeof node !== "object" || node === null) return [];
    const fields = path.at(-1) === "properties";
    return Object.entries(node).flatMap(([name, value]) => [
      ...(name === key && !fields && !Array.isArray(node) ? [[...path, name]] : []),
      ...placesOf(value, key, [...path, name]),
    ]);
  }

  /** The real schema with one place in it changed. */
  function withPlace(
    path: string[],
    change: (holder: Record<string, unknown>, key: string) => void,
  ) {
    const copy = structuredClone(real);
    let holder = copy as unknown as Record<string, unknown>;
    for (const name of path.slice(0, -1)) holder = holder[name] as Record<string, unknown>;
    change(holder, path.at(-1) ?? "");
    return copy;
  }

  // The three tests below are what holds the check to the real schema's
  // shape. Where one fails, the generated schema says something in a way
  // the check doesn't read yet, and a missed bump there would pass.
  test("every enum in it is read: one more value in any of them is found", () => {
    const places = placesOf(real, "enum");
    expect(places.length).toBeGreaterThan(0);

    for (const path of places) {
      const after = withPlace(path, (holder, key) => {
        (holder[key] as unknown[]).push("a value no client knows");
      });

      expect(found(after, real), path.join(".")).toEqual([
        expect.stringMatching(/: a new value, "a value no client knows"$/),
      ]);
    }
  });

  test("every list of kinds in it is read: one more kind in any of them is found", () => {
    const places = placesOf(real, "oneOf");
    expect(places.length).toBeGreaterThan(0);

    for (const path of places) {
      const after = withPlace(path, (holder, key) => {
        (holder[key] as unknown[]).push({ $ref: "#/$defs/AKindNoClientKnows" });
      });

      expect(found(after, real), path.join(".")).toEqual([
        expect.stringMatching(/: a new kind, AKindNoClientKnows$/),
      ]);
    }
  });

  test("every named value in it is read: any of them renamed is found", () => {
    const places = placesOf(real, "const");
    expect(places.length).toBeGreaterThan(0);

    for (const path of places) {
      const after = withPlace(path, (holder, key) => {
        holder[key] = "a value no client knows";
      });

      expect(found(after, real), path.join(".")).toEqual([
        expect.stringMatching(/: "const" changed from .+ to "a value no client knows"$/),
      ]);
    }
  });
});

describe("reading the two schemas", () => {
  let repo = "";
  afterEach(() => {
    if (repo) rmSync(repo, { recursive: true, force: true });
  });

  test("takes the base branch's from git and this checkout's from disk, uncommitted changes included", () => {
    repo = mkdtempSync(join(tmpdir(), "check-schema-"));
    const git = (...args: string[]) =>
      execFileSync("git", ["-c", "core.hooksPath=/dev/null", ...args], {
        cwd: repo,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
          GIT_AUTHOR_NAME: "check-schema.test.ts",
          GIT_AUTHOR_EMAIL: "check-schema@localhost",
          GIT_COMMITTER_NAME: "check-schema.test.ts",
          GIT_COMMITTER_EMAIL: "check-schema@localhost",
        },
      });
    const write = (schema: Schema) => {
      mkdirSync(dirname(join(repo, schemaFile)), { recursive: true });
      writeFileSync(join(repo, schemaFile), JSON.stringify(schema));
    };
    git("init", "--quiet", "--initial-branch=master");
    write(base);
    git("add", ".");
    git("commit", "--quiet", "-m", "the schema as it is");
    // A branch with a change committed, and another on top not committed yet.
    git("checkout", "--quiet", "-b", "work");
    write(changed((schema) => part(schema, "ModalStep").required.push("title")));
    git("commit", "--quiet", "-am", "a modal's title made required");
    const after = changed((schema) => {
      part(schema, "ModalStep").required.push("title");
      part(schema, "Placement").enum.push("center");
    });
    write(after);

    const read = readSchemas(repo, "master");

    expect(read.before).toEqual(base);
    expect(read.after).toEqual(after);
    expect(findingsOf(read.before, read.after)).toHaveLength(2);
  });
});
