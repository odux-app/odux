import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

/**
 * Lint config for any app or package. Call it from the workspace's
 * eslint.config.ts with `import.meta.dirname`, so type-aware rules resolve
 * that workspace's tsconfig.
 */
export function base(tsconfigRootDir: string) {
  return defineConfig(
    // What tools write, as in .gitignore, which ESLint doesn't read.
    { ignores: ["**/dist/", "**/.next/", "**/coverage/", "**/.turbo/", "**/.wrangler/"] },
    js.configs.recommended,
    // typescript-eslint's two presets for a project that lints with types.
    // Its strict one is left out: what is in it can change in any minor
    // version, so an update could fail CI on code nobody touched.
    tseslint.configs.recommendedTypeChecked,
    tseslint.configs.stylisticTypeChecked,
    {
      languageOptions: {
        parserOptions: { projectService: true, tsconfigRootDir },
      },
      rules: {
        "@typescript-eslint/no-explicit-any": "error",
        // `||` on text or a boolean is how this code says that empty text or
        // false counts as none, as in `label.trim() || undefined`. `??` there
        // would keep the empty text.
        "@typescript-eslint/prefer-nullish-coalescing": [
          "error",
          { ignorePrimitives: { boolean: true, string: true } },
        ],
        // A constant typed wider than its value says that the value may
        // change: `const key: string = "phc_…"` is still checked against "".
        "@typescript-eslint/no-inferrable-types": "off",
        // CSP-clean: enterprise deployments forbid eval and its relatives.
        // @typescript-eslint/no-implied-eval (from recommendedTypeChecked)
        // also catches string timers like setTimeout("code").
        "no-eval": "error",
        "no-new-func": "error",
      },
    },
    {
      // Plain JS (e.g. next.config.mjs) sits outside the tsconfig, so skip
      // the rules that need type information.
      files: ["**/*.{js,mjs,cjs}"],
      extends: [tseslint.configs.disableTypeChecked],
    },
  );
}

/**
 * Config for an app that renders with React: React's own lint rules on top,
 * which hold components and hooks to the Rules of React.
 */
export function react(tsconfigRootDir: string) {
  return defineConfig(base(tsconfigRootDir), reactHooks.configs.flat.recommended);
}

/**
 * Stricter config for engine-core and engine-web. A candidate that might be
 * missing has to be handled (abstain), never asserted present with `!`.
 */
export function engine(tsconfigRootDir: string) {
  return defineConfig(base(tsconfigRootDir), {
    rules: {
      "@typescript-eslint/no-non-null-assertion": "error",
    },
  });
}

/**
 * Keeps the imports between the folders of a workspace's `src` going one
 * way. `order` names its folders, and the files beside them that belong in
 * the order, from the lowest to the highest: each may import what comes
 * before it, and nothing that comes after. So a change to a folder can
 * break only the ones after it, and none can be moved or read alone only
 * with all the others.
 *
 * A test may import from any folder: one may play a whole guide to check the
 * one colour it is about.
 */
export function oneWay(...order: string[]) {
  return defineConfig(
    order.slice(0, -1).map((name, at) => {
      const isFile = name.endsWith(".ts");
      const later = order
        .slice(at + 1)
        .map((other) => (other.endsWith(".ts") ? `${other.replace(".", "\\.")}$` : `${other}/`));
      return {
        files: [isFile ? `src/${name}` : `src/${name}/**/*.ts`],
        ignores: ["**/*.test.ts"],
        rules: {
          "no-restricted-imports": [
            "error",
            {
              patterns: [
                {
                  regex: `^${isFile ? "\\./" : "(?:\\.\\./)+"}(?:${later.join("|")})`,
                  message: `src/${name} comes before it in the order of this workspace's eslint.config.ts, so it can't import from it.`,
                },
              ],
            },
          ],
        },
      };
    }),
  );
}
