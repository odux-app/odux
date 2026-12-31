import { readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { expect, it } from "vitest";

// engine-web runs in the end user's browser as part of the runtime, so its
// source may use the DOM and flow-schema, and not Node. The workspace
// tsconfig adds Node types for the tests, so `pnpm typecheck` alone can't
// hold that line. These tests compile src without them. They run in Node,
// not the browser, because they read files and run the compiler.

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

/**
 * What a file loads at runtime. The emitted JavaScript is what loads, and
 * `import type` leaves nothing in it.
 */
function loadedBy(file: string): string[] {
  const { outputText } = ts.transpileModule(read(file), { compilerOptions: options });
  return ts.preProcessFile(outputText, true, true).importedFiles.map(({ fileName }) => fileName);
}

/** Whether what a file imports is a module of this package: a path that stays inside src. */
const isOwn = (file: string, specifier: string): boolean =>
  specifier.startsWith(".") && join(dirname(file), specifier).startsWith(src);

/**
 * The shortest chain of engine-web's own modules from one file to another,
 * each loading the next, or undefined if nothing the first loads reaches it.
 * It stays inside the package: engine-core imports nothing of engine-web.
 */
function importChain(from: string, to: string): string[] | undefined {
  const importedBy = new Map<string, string | undefined>([[from, undefined]]);
  // Breadth first: files pushed onto the queue are visited by this same loop.
  const queue = [from];
  for (const file of queue) {
    if (file === to) {
      const chain = [file];
      for (let by = importedBy.get(file); by !== undefined; by = importedBy.get(by)) {
        chain.unshift(by);
      }
      return chain;
    }
    for (const specifier of loadedBy(file)) {
      if (!isOwn(file, specifier)) continue;
      const loaded = join(dirname(file), specifier);
      if (importedBy.has(loaded)) continue;
      importedBy.set(loaded, file);
      queue.push(loaded);
    }
  }
  return undefined;
}

// Type-checking the package takes 0.4 s on a MacBook, and took 1.7 to 4.4 s
// in CI from 23 to 26 Nov 2026, near Vitest's default limit of 5 seconds,
// which a slow runner went past on 4 Nov. How long it takes isn't what
// this checks.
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

it("loads nothing but its own modules, engine-core and flow-schema's Zod-free values", () => {
  // A value import from @odux/flow-schema can bring Zod, 93kb gzipped: twice
  // the runtime's whole budget.
  // @odux/flow-schema/values holds the enum values and imports nothing.
  // engine-core is the rest of the engine; capture and the candidates filter
  // generated ids and classes with its entropy heuristic, and the size check
  // in .size-limit.ts counts both packages together.
  // Any other package ships inside the runtime's 45 kB too, so adding one
  // means adding it here on purpose.
  const others = sources.flatMap((file) =>
    loadedBy(file).filter((specifier) => !isOwn(file, specifier)),
  );
  const allowed = ["@odux/engine-core", "@odux/flow-schema/values"];
  expect(others.filter((specifier) => !allowed.includes(specifier))).toEqual([]);
});

it("keeps capture out of what the snippet loads", () => {
  // The end user's snippet anchors a fingerprint that was stored at authoring
  // time and never captures one. Capture runs in the extension, which has no
  // size budget. So the engine's limit in .size-limit.ts is measured on
  // size-limit-snippet-entry.ts, which exports `anchor` alone, and that
  // figure is what the snippet loads only while nothing on anchor's side
  // loads capture.ts. When anchoring needs something capture.ts has, move it
  // to a module of its own that both import.
  const root = join(src, "..");
  const chainToCapture = (entry: string) =>
    importChain(join(root, entry), join(src, "capture/capture.ts"))?.map((file) =>
      relative(root, file),
    );

  expect(chainToCapture("size-limit-snippet-entry.ts")).toBeUndefined();
  // The whole API does load it, so the walk above would have found it.
  expect(chainToCapture("size-limit-entry.ts")).toEqual([
    "size-limit-entry.ts",
    "src/index.ts",
    "src/capture/capture.ts",
  ]);
});
