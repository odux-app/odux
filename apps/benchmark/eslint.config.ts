import { base } from "@odux/config/eslint";

export default [
  // A product's own install snippet, copied unchanged from its repo
  // (src/products), and Selenium IDE's recorder, copied unchanged from its
  // release (vendor/selenium-ide/README.md).
  { ignores: ["products/*/loader.js", "vendor/"] },
  ...base(import.meta.dirname),
];
