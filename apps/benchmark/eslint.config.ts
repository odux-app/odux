import { base, oneWay } from "@odux/config/eslint";
import { defineConfig } from "eslint/config";

export default defineConfig(
  // A product's own install snippet, copied unchanged from its repo
  // (src/products), and Selenium IDE's recorder, copied unchanged from its
  // release (vendor/selenium-ide/README.md).
  { ignores: ["products/*/loader.js", "vendor/"] },
  base(import.meta.dirname),
  oneWay(
    "results.ts",
    "fixtures.ts",
    "page",
    "harness",
    "mutations",
    "products",
    "tables",
    "site",
    "commands",
  ),
);
