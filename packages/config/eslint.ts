import js from "@eslint/js";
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
    tseslint.configs.recommendedTypeChecked,
    {
      languageOptions: {
        parserOptions: { projectService: true, tsconfigRootDir },
      },
      rules: {
        "@typescript-eslint/no-explicit-any": "error",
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
