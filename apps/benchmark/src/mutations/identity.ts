import type { PageMutation } from "../harness.ts";

/**
 * Changes nothing. Every step should resolve to its own element, so any
 * other outcome is a bug in the harness, the fixture or the engine. It
 * applies to every fixture: it is the page the other mutations are read
 * against.
 */
export const identity: PageMutation = {
  name: "identity",
  apply: () => Promise.resolve("applied"),
};
