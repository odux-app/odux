// Holds the wait for npm to the answers npm really gave: each error text
// below is npm 11's own, for the case its test names. A wait that gave up on
// the first would end a release red with everything published, and one that
// went on after the third would hide a package npm can't serve at all.
import { describe, expect, test } from "vitest";
import { notServedYet, untilServed } from "./until-served.ts";

/** What `execFileSync` throws when npm exits with an error: its text is on `stderr`. */
const failed = (stderr: string) => Object.assign(new Error("Command failed: npm pack"), { stderr });

/**
 * The release of 0.15.0, 27 Dec 2026: `npm pack @odux/flow-schema@0.15.0`
 * one second after `npm view` had listed that version and its tarball.
 */
const notListed = failed(
  [
    "npm error code ETARGET",
    "npm error notarget No matching version found for @odux/flow-schema@0.15.0.",
    "npm error notarget In most cases you or one of your dependencies are requesting a package version that doesn't exist.",
    "npm error A complete log of this run can be found in: /home/runner/.npm/_logs/2026-12-27T18_31_45_145Z-debug-0.log",
    "",
  ].join("\n"),
);

/**
 * A version that is listed while its tarball isn't there yet, as engine-web
 * 0.1.0 was for three minutes on 12 Dec 2026.
 */
const noTarball = failed(
  [
    "npm error code E404",
    "npm error 404 Not Found - GET https://registry.npmjs.org/@odux/engine-web/-/engine-web-0.1.0.tgz - Not found",
    "npm error 404",
    "npm error 404  The requested resource 'https://registry.npmjs.org/@odux/engine-web/-/engine-web-0.1.0.tgz' could not be found or you do not have permission to access it.",
    "",
  ].join("\n"),
);

/** The registry not answering at all: nothing a wait for one version would mend. */
const unreachable = failed(
  [
    "npm error code ECONNREFUSED",
    "npm error syscall connect",
    "npm error errno ECONNREFUSED",
    "npm error FetchError: request to http://127.0.0.1:9/@odux%2fflow-schema failed, reason: connect ECONNREFUSED 127.0.0.1:9",
    "",
  ].join("\n"),
);

/** An `ask` that fails with each error in turn, then answers. */
function answering(errors: Error[]) {
  const asked = { times: 0, pauses: 0 };
  const ask = () => {
    const error = errors[asked.times++];
    if (error !== undefined) throw error;
    return "the tarball";
  };
  return { asked, ask, pause: () => void asked.pauses++ };
}

describe("what npm says of a version it doesn't serve yet", () => {
  test("a version it doesn't list", () => {
    expect(notServedYet(notListed)).toBe(true);
  });

  test("a version whose tarball isn't there", () => {
    expect(notServedYet(noTarball)).toBe(true);
  });

  test("not a registry that doesn't answer", () => {
    expect(notServedYet(unreachable)).toBe(false);
  });

  test("not an error that only mentions one of the codes", () => {
    const mentions = failed("npm error code EINTEGRITY\nnpm error after an earlier ETARGET\n");
    expect(notServedYet(mentions)).toBe(false);
  });

  test("not something that isn't npm's error at all", () => {
    expect(notServedYet(new Error("spawn npm ENOENT"))).toBe(false);
  });
});

describe("waiting until npm serves a version", () => {
  test("answers at once where npm serves it, without a pause", () => {
    const { asked, ask, pause } = answering([]);
    expect(untilServed(ask, { tries: 60, pause })).toBe("the tarball");
    expect(asked).toEqual({ times: 1, pauses: 0 });
  });

  test("asks again while the version isn't listed or its tarball isn't there", () => {
    const { asked, ask, pause } = answering([notListed, notListed, noTarball]);
    expect(untilServed(ask, { tries: 60, pause })).toBe("the tarball");
    expect(asked).toEqual({ times: 4, pauses: 3 });
  });

  test("fails at once on anything else", () => {
    const { asked, ask, pause } = answering([notListed, unreachable, notListed]);
    expect(() => untilServed(ask, { tries: 60, pause })).toThrow(unreachable);
    expect(asked).toEqual({ times: 2, pauses: 1 });
  });

  test("gives up with npm's own error once the tries are used up", () => {
    const { asked, ask, pause } = answering([notListed, notListed, notListed, notListed]);
    expect(() => untilServed(ask, { tries: 3, pause })).toThrow(notListed);
    expect(asked).toEqual({ times: 3, pauses: 2 });
  });

  test("asks once where it isn't told to wait", () => {
    const { asked, ask, pause } = answering([notListed]);
    expect(() => untilServed(ask, { tries: 1, pause })).toThrow(notListed);
    expect(asked).toEqual({ times: 1, pauses: 0 });
  });
});
