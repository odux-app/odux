import { readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { expect, it } from "vitest";

// engine-core runs unchanged on web and React Native, so its source may use
// flow-schema's types and nothing else: no DOM, no Node, no engine-web. The
// workspace tsconfig adds Node types for the tests, so `pnpm typecheck` alone
// can't hold that line. These tests compile src without them.

const src = fileURLToPath(new URL("./", import.meta.url));
const read = (file: string) => readFileSync(file, "utf8");
const sources = readdirSync(src, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
  .map((file) => join(src, file));

const tsconfig = ts.getParsedCommandLineOfConfigFile(join(src, "../tsconfig.json"), undefined, {
  ...ts.sys,
  onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
    throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"));
  },
});
if (!tsconfig) throw new Error("Could not read tsconfig.json");
const options = { ...tsconfig.options, types: [] };
const program = ts.createProgram(sources, options);

// The nearest package.json with a name. Some packages, Zod among them, nest
// nameless ones in subdirectories.
const packageOf = (dir: string): string | undefined => {
  const manifest = ts.findConfigFile(dir, (path) => ts.sys.fileExists(path), "package.json");
  if (!manifest) return undefined;
  const { name } = JSON.parse(read(manifest)) as { name?: string };
  return name ?? packageOf(dirname(dirname(manifest)));
};

/** Whether what a file imports is a module of this package: a path that stays inside src. */
const isOwn = (file: string, specifier: string): boolean =>
  specifier.startsWith(".") && join(dirname(file), specifier).startsWith(src);

// Type-checking the package takes 0.3 s on a MacBook, and took 0.8 to 2.0 s
// in CI from 23 to 26 Nov 2026. A slow runner went past Vitest's default
// limit of 5 seconds on 9 Nov. How long it takes isn't what this checks.
it("uses no DOM or Node globals", { timeout: 60_000 }, () => {
  const libs = program
    .getSourceFiles()
    .filter((file) => program.isSourceFileDefaultLibrary(file))
    .map((file) => basename(file.fileName));
  expect(libs.filter((lib) => !/^lib\.(es\d|esnext|decorators)/.test(lib))).toEqual([]);

  const errors = ts.formatDiagnostics(ts.getPreEmitDiagnostics(program), {
    getCanonicalFileName: (file) => file,
    getCurrentDirectory: () => src,
    getNewLine: () => "\n",
  });
  expect(errors).toBe("");
});

it("depends on flow-schema and nothing else", () => {
  // Zod is here because flow-schema's types are built from it.
  const packages = new Set(
    program
      .getSourceFiles()
      .filter((file) => !program.isSourceFileDefaultLibrary(file))
      .map((file) => packageOf(dirname(file.fileName))),
  );
  expect([...packages].sort()).toEqual(["@odux/engine-core", "@odux/flow-schema", "zod"]);
});

it("loads nothing from flow-schema but its Zod-free values", () => {
  // The emitted JavaScript is what loads at runtime, and `import type` leaves
  // nothing in it. A value import from @odux/flow-schema can bring Zod, 93kb
  // gzipped: any schema does, and anything else does unless the bundler
  // tree-shakes, which React Native's Metro doesn't by default.
  // @odux/flow-schema/values holds the enum values and imports nothing.
  const others = sources.flatMap((file) => {
    const { outputText } = ts.transpileModule(read(file), { compilerOptions: options });
    return ts
      .preProcessFile(outputText, true, true)
      .importedFiles.map(({ fileName }) => fileName)
      .filter((specifier) => !isOwn(file, specifier));
  });
  expect(others.filter((specifier) => specifier !== "@odux/flow-schema/values")).toEqual([]);
});
