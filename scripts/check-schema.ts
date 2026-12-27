// Checks that a change to the flow schema which an old client can't ignore
// raises `schemaVersion`. `pnpm check:schema` runs it, and CI on every PR
// (.github/workflows/ci.yml).
//
// A runtime stays installed for years: bundled into a customer's app from
// npm, or pinned to a version by an integrity hash. It ignores a field it
// doesn't know, so a new optional field is safe. Anything else it can't
// ignore, and a flow that needs it has to carry a higher `schemaVersion`, so
// that the API never sends that flow to a client which can't play it
// (`schemaVersion`'s description in packages/flow-schema/src/flow.ts has the
// rule). A missed bump reaches real users, and until this check only a
// reviewer could catch one.
//
// It compares packages/flow-schema/flow.schema.json, which is generated from
// the Zod schemas and snapshot-tested, with the base branch's. Two kinds of
// change are known to be ones an old client ignores:
// - a description, or the mark that a field is deprecated;
// - a new field that isn't required, whatever it holds.
// Every other change counts as one it can't ignore, the ones the rule names
// and the ones it doesn't: a new value of an enum, a new kind of step or of
// targeting rule, a field removed, renamed, made required or no longer
// required, a changed type or limit. Where a change of some other kind is in
// fact safe, teach it to this check with a named test, in the same PR.
//
// One thing it can't tell: a new optional field that an old client can't
// ignore after all, because ignoring it changes who a flow is for
// (`shownAttributes`, which version 4 added). The PR that adds such a field
// raises the version itself, and this check then passes it.
//
// It compares with the base branch as it is when it runs. So of two PRs that
// each raise the version to the same number, the second to merge passed
// against a base that has since taken that number: run it again on a PR
// whose base has changed the schema since.
//
// Run it locally, before or after committing:
//   node scripts/check-schema.ts            # against origin/master
//   node scripts/check-schema.ts <commit>   # against any commit or branch
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Where the schema is, from the repo's root. */
export const schemaFile = "packages/flow-schema/flow.schema.json";

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Node = { [key: string]: Json };

/** A change to the schema that an old client can't ignore. */
export interface Finding {
  /**
   * Where in the changed schema: a named schema and the fields down from it,
   * as in "TooltipStep.placement".
   */
  at: string;
  /** What changed there, as the end of a sentence. */
  what: string;
}

/**
 * What a schema says about itself that no client reads: its words, and the
 * names it is filed under, which the comparison follows by itself.
 */
const unread = new Set(["description", "deprecated", "$defs", "$ref"]);

const isNode = (value: Json | undefined): value is Node =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const same = (a: Json | undefined, b: Json | undefined) => JSON.stringify(a) === JSON.stringify(b);
const shown = (value: Json | undefined) => JSON.stringify(value) ?? "nothing";
const names = (value: Json | undefined): string[] =>
  Array.isArray(value) ? value.filter((each) => typeof each === "string") : [];

/** The name a `$ref` points at, as in "TooltipStep" for "#/$defs/TooltipStep". */
const refOf = (node: Json | undefined): string | undefined =>
  isNode(node) && typeof node.$ref === "string" ? node.$ref.replace(/^#\/\$defs\//, "") : undefined;

/**
 * Every change between two versions of the schema that an old client can't
 * ignore, in the order the schema is read from its root.
 *
 * Both are read from the root down, through each `$ref`, so only what a flow
 * can hold is compared: a schema nothing refers to, or one reached only
 * through a new optional field, is never looked at. A named schema is
 * compared once, however many places refer to it.
 */
export function findingsOf(before: Json, after: Json): Finding[] {
  const found: Finding[] = [];
  const defsOf = (schema: Json) => (isNode(schema) && isNode(schema.$defs) ? schema.$defs : {});
  const defs = { before: defsOf(before), after: defsOf(after) };
  /** The pairs of named schemas compared so far, so that each is compared once. */
  const compared = new Set<string>();

  const add = (at: string, what: string) => {
    found.push({ at, what });
  };

  /** A member of a `oneOf`: the schema it names, or what it holds. */
  const memberName = (member: Json) => refOf(member) ?? shown(member);

  /**
   * What a place in the schema amounts to where the other side has no name
   * for it: the schema its reference names, with what stands beside the
   * reference.
   */
  const written = (node: Json | undefined, named: Node): Json | undefined => {
    const ref = refOf(node);
    if (ref === undefined || !isNode(node)) return node;
    const target = named[ref];
    const beside = Object.fromEntries(Object.entries(node).filter(([key]) => key !== "$ref"));
    return isNode(target) ? { ...target, ...beside } : target;
  };

  const compare = (old: Json | undefined, now: Json | undefined, at: string): void => {
    const oldRef = refOf(old);
    const nowRef = refOf(now);
    if (oldRef !== undefined && nowRef !== undefined && isNode(old) && isNode(now)) {
      // What stands beside a reference, such as a default of its own, is
      // compared where it stands, and what the reference names once.
      compareKeys(old, now, at);
      const pair = `${oldRef}>${nowRef}`;
      if (compared.has(pair)) return;
      compared.add(pair);
      compare(defs.before[oldRef], defs.after[nowRef], nowRef);
      return;
    }
    if (oldRef !== undefined || nowRef !== undefined) {
      // A schema one side names and the other writes out in place.
      compare(written(old, defs.before), written(now, defs.after), at);
      return;
    }

    if (!isNode(old) || !isNode(now)) {
      if (!same(old, now)) add(at, `changed from ${shown(old)} to ${shown(now)}`);
      return;
    }
    compareKeys(old, now, at);
  };

  const compareKeys = (old: Node, now: Node, at: string): void => {
    for (const key of new Set([...Object.keys(old), ...Object.keys(now)])) {
      if (unread.has(key)) continue;
      const was = old[key];
      const is = now[key];

      if (key === "properties") {
        const oldFields = isNode(was) ? was : {};
        const nowFields = isNode(is) ? is : {};
        const required = names(now.required);
        for (const field of Object.keys(oldFields)) {
          if (field in nowFields) compare(oldFields[field], nowFields[field], `${at}.${field}`);
          else add(at, `the field "${field}" is gone, which an old client still reads`);
        }
        for (const field of Object.keys(nowFields)) {
          // A new field that isn't required is the one change a client ignores.
          if (!(field in oldFields) && required.includes(field)) {
            add(at, `the new field "${field}" is required`);
          }
        }
      } else if (key === "required") {
        const oldFields = isNode(old.properties) ? old.properties : {};
        for (const field of names(is)) {
          if (!names(was).includes(field) && field in oldFields) {
            add(at, `the field "${field}" is now required`);
          }
        }
        for (const field of names(was)) {
          if (!names(is).includes(field) && isNode(now.properties) && field in now.properties) {
            add(at, `the field "${field}" is no longer required, and an old client expects it`);
          }
        }
      } else if (key === "enum" && Array.isArray(was) && Array.isArray(is)) {
        for (const value of is) {
          if (!was.some((each) => same(each, value))) add(at, `a new value, ${shown(value)}`);
        }
        for (const value of was) {
          if (!is.some((each) => same(each, value))) add(at, `the value ${shown(value)} is gone`);
        }
      } else if (key === "oneOf" && Array.isArray(was) && Array.isArray(is)) {
        const oldNames = was.map(memberName);
        const nowNames = is.map(memberName);
        for (const [index, name] of nowNames.entries()) {
          if (oldNames.includes(name)) compare(was[oldNames.indexOf(name)], is[index], at);
          else add(at, `a new kind, ${name}`);
        }
        for (const name of oldNames) {
          if (!nowNames.includes(name)) add(at, `the kind ${name} is gone`);
        }
      } else if (isNode(was) && isNode(is)) {
        // What a list or a map holds: `items`, `additionalProperties`.
        compare(was, is, `${at}.${key}`);
      } else if (!same(was, is)) {
        add(at, `"${key}" changed from ${shown(was)} to ${shown(is)}`);
      }
    }
  };

  compare(before, after, "the schema");
  return found;
}

/** Where a schema's root is: the schema it names, or itself. */
function rootOf(schema: Json): { name: string | undefined; flow: Json | undefined } {
  const name = refOf(schema);
  if (name === undefined) return { name, flow: schema };
  return { name, flow: isNode(schema) && isNode(schema.$defs) ? schema.$defs[name] : undefined };
}

/**
 * Every number a schema lets a value be, where it names them, and the top of
 * its range where it gives one.
 */
function numbersOf(field: Json | undefined): number[] {
  if (!isNode(field)) return [];
  const listed = (value: Json | undefined) => (Array.isArray(value) ? value : []);
  return [
    ...(typeof field.const === "number" ? [field.const] : []),
    ...listed(field.enum).filter((each) => typeof each === "number"),
    ...(typeof field.maximum === "number" ? [field.maximum] : []),
    ...listed(field.anyOf).flatMap(numbersOf),
  ];
}

/**
 * The newest `schemaVersion` a schema describes: what its flow's
 * `schemaVersion` may be at most, whether it names one version, lists
 * several or gives a range. Undefined where it says none of those.
 */
export function versionOf(schema: Json): number | undefined {
  const { flow } = rootOf(schema);
  const versions = numbersOf(
    isNode(flow) && isNode(flow.properties) ? flow.properties.schemaVersion : undefined,
  );
  return versions.length === 0 ? undefined : Math.max(...versions);
}

/** What the check says of a change: whether it may merge, and why. */
export interface Verdict {
  ok: boolean;
  /** What to print, a line each. */
  lines: string[];
}

/** The check's answer for the schema on the base branch and with the change. */
export function verdictOf(before: Json, after: Json): Verdict {
  const from = versionOf(before);
  const to = versionOf(after);
  if (from === undefined || to === undefined) {
    return {
      ok: false,
      lines: [
        `${schemaFile} doesn't say which schemaVersion a flow has, ${from === undefined ? "on the base branch" : "with this change"}, so it can't be told whether the version was raised.`,
      ],
    };
  }
  if (to < from) {
    return {
      ok: false,
      lines: [
        `schemaVersion went down, from ${String(from)} to ${String(to)}. Clients that know ${String(from)} are installed, and flows that need it are published.`,
      ],
    };
  }

  // The version itself is what a bump changes, and is no finding of its own.
  const versionAt = `${rootOf(after).name ?? "the schema"}.schemaVersion`;
  const findings = findingsOf(before, after).filter((finding) => finding.at !== versionAt);
  const listed = findings.map((finding) => `- ${finding.at}: ${finding.what}.`);
  if (findings.length === 0) {
    return {
      ok: true,
      lines: [
        to > from
          ? `schemaVersion goes from ${String(from)} to ${String(to)}, with no change to the schema that needs it.`
          : "The flow schema changes nothing an old client can't ignore.",
      ],
    };
  }
  if (to > from) {
    return {
      ok: true,
      lines: [
        `schemaVersion goes from ${String(from)} to ${String(to)}, as these changes to the schema need:`,
        ...listed,
      ],
    };
  }
  return {
    ok: false,
    lines: [
      `The flow schema changes in ${findings.length === 1 ? "a way" : "ways"} an old client can't ignore, and schemaVersion is still ${String(to)}:`,
      ...listed,
      "",
      "A runtime installed before this change would be sent a flow it doesn't understand. Either:",
      "- raise `schemaVersion` in packages/flow-schema/src/values.ts, so the API sends such a flow only to clients that know the new version (its description in src/flow.ts has the rule), or",
      "- if an old client can in fact ignore the change, teach that to scripts/check-schema.ts, with a test named for the case.",
    ],
  };
}

/** The schema on the base branch and in this checkout, uncommitted changes included. */
export function readSchemas(root: string, base: string): { before: Json; after: Json } {
  const onBase = execFileSync("git", ["show", `${base}:${schemaFile}`], {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  return {
    before: JSON.parse(onBase) as Json,
    after: JSON.parse(readFileSync(join(root, schemaFile), "utf8")) as Json,
  };
}

if (import.meta.main) {
  const root = join(import.meta.dirname, "..");
  // The base branch as it is now: a version the base took after this branch
  // left it is a version this branch has not raised.
  const { before, after } = readSchemas(root, process.argv[2] ?? "origin/master");
  const verdict = verdictOf(before, after);
  (verdict.ok ? console.log : console.error)(verdict.lines.join("\n"));
  if (!verdict.ok) process.exitCode = 1;
}
