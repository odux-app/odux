import { engine, oneWay } from "@odux/config/eslint";
import { defineConfig } from "eslint/config";

export default defineConfig(
  engine(import.meta.dirname),
  oneWay("dom", "signals", "route", "candidates", "capture", "anchor", "index.ts"),
);
