import { base, oneWay } from "@odux/config/eslint";
import { defineConfig } from "eslint/config";

export default defineConfig(
  base(import.meta.dirname),
  oneWay("ui", "progress", "flows", "steps", "player", "loader", "start.ts", "index.ts"),
);
