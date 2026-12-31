import { readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { expect, it } from "vitest";

// The runtime runs in the end user's browser, on a customer's page, so its
// source may use the DOM and not Node. The workspace tsconfig adds Node types
// for the tests, so `pnpm typecheck` alone can't hold that line. These tests
// compile src without them. They run in Node, not the browser, because they
// read files and run the compiler.

const src = fileURLToPath(new URL("./", import.meta.url));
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

/**
 * What a file loads at runtime. The emitted JavaScript is what loads, and
 * `import type` leaves nothing in it.
 */
function loadedBy(file: string): string[] {
  const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: options,
  });
  return ts.preProcessFile(outputText, true, true).importedFiles.map(({ fileName }) => fileName);
}

/** Whether what a file imports is a module of this package: a path that stays inside src. */
const isOwn = (file: string, specifier: string): boolean =>
  specifier.startsWith(".") && join(dirname(file), specifier).startsWith(src);

// The time limit is engine-web's for the same check: type-checking a package
// has taken CI's runner several seconds, near Vitest's default of five.
it("uses no Node globals", { timeout: 60_000 }, () => {
  const libs = program
    .getSourceFiles()
    .filter((file) => program.isSourceFileDefaultLibrary(file))
    .map((file) => basename(file.fileName));
  expect(libs.filter((lib) => !/^lib\.(es\d|esnext|decorators|dom)/.test(lib))).toEqual([]);

  const errors = ts.formatDiagnostics(ts.getPreEmitDiagnostics(program), {
    getCanonicalFileName: (file) => file,
    getCurrentDirectory: () => src,
    getNewLine: () => "\n",
  });
  expect(errors).toBe("");
});

it("loads nothing but its own modules, the engine and the schema's plain values", () => {
  // Everything the runtime loads ships inside its 45 kB, on every page of
  // every customer. A value import from @odux/flow-schema alone can bring
  // Zod, 93 kB gzipped. So a package is added here on purpose, by the change
  // that first needs it: the engine, which finds a step's element, and
  // flow-schema's values, which import nothing, to refuse a flow by.
  const others = new Set(
    sources.flatMap((file) => loadedBy(file).filter((specifier) => !isOwn(file, specifier))),
  );
  expect([...others].sort()).toEqual(["@odux/engine-web", "@odux/flow-schema/values"]);
});
