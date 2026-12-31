import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse } from "acorn";
import { describe, expect, it, onTestFinished } from "vitest";
import { buildSnippet, loaderName } from "./build.ts";

// The two files as the build makes them. What they do on a page is the
// loader's tests (src/loader/loader.test.ts), which load these same files.

const integrityOf = (text: string): string =>
  `sha384-${createHash("sha384").update(text).digest("base64")}`;

const versionOf = (name: string): string =>
  (
    JSON.parse(readFileSync(join(import.meta.dirname, `../../${name}/package.json`), "utf8")) as {
      version: string;
    }
  ).version;

/** A file the runtime's could be built from in place of its own. */
function entry(source: string): string {
  const folder = mkdtempSync(join(tmpdir(), "odux-snippet-"));
  onTestFinished(() => {
    rmSync(folder, { recursive: true });
  });
  const file = join(folder, "runtime.ts");
  writeFileSync(file, source);
  return file;
}

describe("the runtime's file", () => {
  it("is named after the hash of its bytes, and is held to that hash", async () => {
    const { runtime } = await buildSnippet();

    const hash = createHash("sha384").update(runtime.text).digest("hex");
    expect(runtime.name).toBe(`runtime.${hash.slice(0, 16)}.js`);
    expect(runtime.integrity).toBe(integrityOf(runtime.text));
    expect(runtime.integrity).toMatch(/^sha384-[A-Za-z0-9+/]{64}$/);
  });

  it("gets another name and another hash when one byte of it changes", async () => {
    const one = await buildSnippet({ runtime: entry("window.name = 'one';") });
    const other = await buildSnippet({ runtime: entry("window.name = 'two';") });

    expect(other.runtime.name).not.toBe(one.runtime.name);
    expect(other.runtime.integrity).not.toBe(one.runtime.integrity);
    // And the loader built with it asks for that one.
    expect(other.loader.text).toContain(other.runtime.name);
    expect(other.loader.text).not.toContain(one.runtime.name);
  });

  it("holds the host and the engine, which the loader's doesn't", async () => {
    const { loader, runtime } = await buildSnippet();

    expect(runtime.text).toContain("attachShadow");
    expect(runtime.text).toContain("getBoundingClientRect");
    expect(loader.text).not.toContain("attachShadow");
    expect(loader.text).not.toContain("getBoundingClientRect");
  });
});

describe("the runtime's file, written for the oldest browsers it runs in", () => {
  it("has a class's static block written out, which Chrome 92 can't read", async () => {
    const source = entry(
      `class Guide { static { (globalThis as { oduxShown?: number }).oduxShown = 1; } }\nnew Guide();\n`,
    );
    const { runtime } = await buildSnippet({ runtime: source });

    expect(runtime.text).toContain("oduxShown=1");
    expect(runtime.text).not.toMatch(/static\s*\{/);
    // Static blocks came with the syntax of 2022: a parser held to the year before reads the file.
    expect(() => parse(runtime.text, { ecmaVersion: 2021, sourceType: "script" })).not.toThrow();
  });
});

describe("the loader's file", () => {
  it("is loader.js, and names the runtime's file, its hash and the engine's version", async () => {
    const { loader, runtime, engine } = await buildSnippet();

    expect(loader.name).toBe(loaderName);
    expect(loader.name).toBe("loader.js");
    expect(loader.text).toContain(`"${runtime.name}"`);
    expect(loader.text).toContain(`"${runtime.integrity}"`);
    expect(loader.text).toContain(`engine:"${engine}"`);
    expect(loader.integrity).toBe(integrityOf(loader.text));
  });

  // A browser below the floor has to read the file to get as far as its
  // check (src/loader/floor.ts). The parser stands for such a browser: it refuses
  // whatever was added to the language after the year it is held to.
  it("is written in the syntax of 2020, which browsers since Chrome 80, Firefox 74 and Safari 13.1 read", async () => {
    const { loader } = await buildSnippet();

    expect(() => parse(loader.text, { ecmaVersion: 2020, sourceType: "script" })).not.toThrow();
  });

  it("isn't written in an older one: a browser from before 2020 can't read it, and says so", async () => {
    const { loader } = await buildSnippet();

    expect(() => parse(loader.text, { ecmaVersion: 2019, sourceType: "script" })).toThrow(
      SyntaxError,
    );
  });

  it("tells the API the version of the engine the runtime is built from", async () => {
    const { engine } = await buildSnippet();

    expect(engine).toBe(versionOf("engine-web"));
    // One version for the three: the engine's parts are released together.
    expect(engine).toBe(versionOf("engine-core"));
    expect(engine).toBe(versionOf("flow-schema"));
  });
});

describe("a build", () => {
  it("of the same source gives the same two files, byte for byte", async () => {
    const [first, second] = await Promise.all([buildSnippet(), buildSnippet()]);

    expect(second).toEqual(first);
  });

  it.for(["loader", "runtime"] as const)(
    "leaves nothing in the %s's file that a strict policy refuses: no text is run as code",
    async (file) => {
      const { text } = (await buildSnippet())[file];

      expect(text).not.toMatch(/\beval\s*\(/);
      expect(text).not.toMatch(/\bFunction\s*\(/);
      expect(text).not.toMatch(/set(Timeout|Interval)\s*\(\s*["'`]/);
    },
  );

  it("makes each file one classic script, which a tag with no type loads", async () => {
    const { loader, runtime } = await buildSnippet();

    for (const { text } of [loader, runtime]) {
      expect(text).not.toMatch(/^\s*(import|export)\b/m);
      expect(text.trimEnd()).toMatch(/\}\)\(\);$/);
    }
  });

  it("is minified unless asked not to be, and loads the same file names either way round", async () => {
    const small = await buildSnippet();
    const readable = await buildSnippet({ minify: false });

    expect(readable.runtime.text.length).toBeGreaterThan(small.runtime.text.length * 1.5);
    expect(readable.loader.text).toContain(readable.runtime.name);
    expect(readable.runtime.integrity).toBe(integrityOf(readable.runtime.text));
  });
});
