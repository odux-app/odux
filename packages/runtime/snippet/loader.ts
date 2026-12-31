// The loader's file: what a customer's script tag loads (src/loader/loader.ts).
import type { Built } from "../src/loader/built.ts";
import { load } from "../src/loader/loader.ts";

/** Written in by the build: the runtime's file, its hash and its engine's version (build.ts). */
declare const ODUX_BUILT: Built;

void load(window, document.currentScript as HTMLScriptElement | null, ODUX_BUILT);
