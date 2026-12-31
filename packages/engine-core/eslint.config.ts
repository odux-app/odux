import { engine, oneWay } from "@odux/config/eslint";
import { defineConfig } from "eslint/config";

export default defineConfig(
  engine(import.meta.dirname),
  oneWay("signals", "scoring", "rows", "resolve", "index.ts"),
);
