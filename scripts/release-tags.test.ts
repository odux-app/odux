// Holds the release's tags to the cases a release has met. A tag on the wrong
// commit is public at once, and says a version was built from code it wasn't,
// so every case that isn't certain must come out with no tag.
import { describe, expect, test } from "vitest";
import { commitOf, partsOf, tagsToMake, type Known } from "./release-tags.ts";

/** The commit of the public repo that 0.15.0 was released from, on 27 Dec 2026. */
const released = "70797ea257ffa171bc22371d0ca9b3d195903eb8";
/** The commit a later run is on. */
const later = "4eee2ee4c42363d84f5d6eb005862c84d2d8b5e3";

const names = ["@odux/flow-schema", "@odux/engine-core", "@odux/engine-web"];
const all = (version: string) => names.map((name) => `${name}@${version}`);

/**
 * The public repo as a run after the release of 0.15.0 finds it: npm serves
 * every version up to 0.15.0, the repo has tags up to 0.14.0, and the
 * packages are at 0.15.0 from the commit that released it.
 */
const afterTheFailedRelease = (over: Partial<Known> = {}): Known => ({
  served: [...all("0.14.0"), ...all("0.15.0")],
  tagged: new Set(all("0.14.0")),
  published: [],
  head: later,
  builtFrom: (spec) => (partsOf(spec).version === "0.15.0" ? released : undefined),
  versionAt: (_name, commit) => (commit === released || commit === later ? "0.15.0" : undefined),
  ...over,
});

describe("the tags a release run makes", () => {
  test("a release that failed after publishing is tagged by the next run, where npm says it was built", () => {
    expect(tagsToMake(afterTheFailedRelease())).toEqual({
      tags: all("0.15.0").map((tag) => ({ tag, commit: released })),
      untagged: [],
    });
  });

  test("nothing where every version npm serves has its tag", () => {
    const known = afterTheFailedRelease({ tagged: new Set([...all("0.14.0"), ...all("0.15.0")]) });
    expect(tagsToMake(known)).toEqual({ tags: [], untagged: [] });
  });

  test("what this run published is tagged on its own commit, though npm doesn't list it yet", () => {
    const known = afterTheFailedRelease({
      served: all("0.14.0"),
      published: all("0.15.0"),
      head: released,
      builtFrom: () => undefined,
    });
    expect(tagsToMake(known).tags).toEqual(all("0.15.0").map((tag) => ({ tag, commit: released })));
  });

  test("what this run published is tagged once where npm lists it already", () => {
    const known = afterTheFailedRelease({ published: all("0.15.0"), head: released });
    expect(tagsToMake(known).tags).toEqual(all("0.15.0").map((tag) => ({ tag, commit: released })));
  });

  test("one package published and the next one failed: only the one npm has is tagged", () => {
    const known = afterTheFailedRelease({
      served: all("0.14.0"),
      published: ["@odux/flow-schema@0.15.0"],
      head: released,
    });
    expect(tagsToMake(known).tags).toEqual([{ tag: "@odux/flow-schema@0.15.0", commit: released }]);
  });

  // 0.1.0 and the placeholder before it: npm answers 404 for their provenance.
  test("a version npm records no commit for gets no tag", () => {
    const known = afterTheFailedRelease({
      served: ["@odux/flow-schema@0.0.0-stage", "@odux/flow-schema@0.1.0", ...all("0.14.0")],
    });
    expect(tagsToMake(known)).toEqual({
      tags: [],
      untagged: [
        { tag: "@odux/flow-schema@0.0.0-stage", why: "npm records no commit it was built from" },
        { tag: "@odux/flow-schema@0.1.0", why: "npm records no commit it was built from" },
      ],
    });
  });

  // A throwaway copy of the pipeline, or a history that was rewritten.
  test("a version built from a commit this repo doesn't have gets no tag", () => {
    const known = afterTheFailedRelease({ versionAt: () => undefined });
    expect(tagsToMake(known).tags).toEqual([]);
    expect(tagsToMake(known).untagged[0]).toEqual({
      tag: "@odux/flow-schema@0.15.0",
      why: `npm records it as built from ${released}, which this repo doesn't have`,
    });
  });

  test("a version whose recorded commit holds another version gets no tag", () => {
    const known = afterTheFailedRelease({ versionAt: () => "0.14.0" });
    expect(tagsToMake(known).tags).toEqual([]);
    expect(tagsToMake(known).untagged[0]).toEqual({
      tag: "@odux/flow-schema@0.15.0",
      why: `npm records it as built from ${released}, where @odux/flow-schema is at 0.14.0`,
    });
  });
});

describe("a tag's name", () => {
  test("splits at the last @, after a scope", () => {
    expect(partsOf("@odux/engine-web@0.1.1")).toEqual({
      name: "@odux/engine-web",
      version: "0.1.1",
    });
    expect(partsOf("@odux/flow-schema@0.0.0-stage")).toEqual({
      name: "@odux/flow-schema",
      version: "0.0.0-stage",
    });
  });
});

/**
 * What registry.npmjs.org answered for @odux/flow-schema@0.15.0 on 27 Dec
 * 2026, with only what is read here: npm's own note that it published the
 * version, then the provenance. Each payload is the statement, in base64.
 */
const answerFor0150 = {
  attestations: [
    {
      predicateType: "https://github.com/npm/attestation/tree/main/specs/publish/v0.1",
      bundle: {
        dsseEnvelope: {
          payload: [
            "eyJfdHlwZSI6Imh0dHBzOi8vaW4tdG90by5pby9TdGF0ZW1lbnQvdjAuMSIsInN1YmplY3QiOlt7Im5hbWUi",
            "OiJwa2c6bnBtLyU0MG9kdXgvZmxvdy1zY2hlbWFAMC4xNS4wIiwiZGlnZXN0Ijp7InNoYTUxMiI6IjdlZjZj",
            "MzI4MzE4NWUwMmViZjRhOGRjYTg5Y2FiZWIzZjRiY2I3OWRkMGU1ZjEwZTA2M2E3YWI3OGQxM2YwNDJmZDhj",
            "M2E3ZTMyYjlmMjMwNWY3NTcxZjI2NDExNThkOTVlZGJjZTc4MjJlYmZmMmQ3ZmMyNTUzN2EwN2E4OTMxIn19",
            "XSwicHJlZGljYXRlVHlwZSI6Imh0dHBzOi8vZ2l0aHViLmNvbS9ucG0vYXR0ZXN0YXRpb24vdHJlZS9tYWlu",
            "L3NwZWNzL3B1Ymxpc2gvdjAuMSIsInByZWRpY2F0ZSI6eyJuYW1lIjoiQG9kdXgvZmxvdy1zY2hlbWEiLCJ2",
            "ZXJzaW9uIjoiMC4xNS4wIiwicmVnaXN0cnkiOiJodHRwczovL3JlZ2lzdHJ5Lm5wbWpzLm9yZyJ9fQ==",
          ].join(""),
        },
      },
    },
    {
      predicateType: "https://slsa.dev/provenance/v1",
      bundle: {
        dsseEnvelope: {
          payload: [
            "eyJfdHlwZSI6Imh0dHBzOi8vaW4tdG90by5pby9TdGF0ZW1lbnQvdjEiLCJzdWJqZWN0IjpbeyJuYW1lIjoi",
            "cGtnOm5wbS8lNDBvZHV4L2Zsb3ctc2NoZW1hQDAuMTUuMCIsImRpZ2VzdCI6eyJzaGE1MTIiOiI3ZWY2YzMy",
            "ODMxODVlMDJlYmY0YThkY2E4OWNhYmViM2Y0YmNiNzlkZDBlNWYxMGUwNjNhN2FiNzhkMTNmMDQyZmQ4YzNh",
            "N2UzMmI5ZjIzMDVmNzU3MWYyNjQxMTU4ZDk1ZWRiY2U3ODIyZWJmZjJkN2ZjMjU1MzdhMDdhODkzMSJ9fV0s",
            "InByZWRpY2F0ZVR5cGUiOiJodHRwczovL3Nsc2EuZGV2L3Byb3ZlbmFuY2UvdjEiLCJwcmVkaWNhdGUiOnsi",
            "YnVpbGREZWZpbml0aW9uIjp7ImJ1aWxkVHlwZSI6Imh0dHBzOi8vc2xzYS1mcmFtZXdvcmsuZ2l0aHViLmlv",
            "L2dpdGh1Yi1hY3Rpb25zLWJ1aWxkdHlwZXMvd29ya2Zsb3cvdjEiLCJleHRlcm5hbFBhcmFtZXRlcnMiOnsi",
            "d29ya2Zsb3ciOnsicmVmIjoicmVmcy9oZWFkcy9tYXN0ZXIiLCJyZXBvc2l0b3J5IjoiaHR0cHM6Ly9naXRo",
            "dWIuY29tL29kdXgtYXBwL29kdXgiLCJwYXRoIjoiLmdpdGh1Yi93b3JrZmxvd3MvcmVsZWFzZS55bWwifX0s",
            "ImludGVybmFsUGFyYW1ldGVycyI6eyJnaXRodWIiOnsiZXZlbnRfbmFtZSI6InB1c2giLCJyZXBvc2l0b3J5",
            "X2lkIjoiMTQ4ODY5ODQ3OCIsInJlcG9zaXRvcnlfb3duZXJfaWQiOiIzNjQxNjUwNjUifX0sInJlc29sdmVk",
            "RGVwZW5kZW5jaWVzIjpbeyJ1cmkiOiJnaXQraHR0cHM6Ly9naXRodWIuY29tL29kdXgtYXBwL29kdXhAcmVm",
            "cy9oZWFkcy9tYXN0ZXIiLCJkaWdlc3QiOnsiZ2l0Q29tbWl0IjoiNzA3OTdlYTI1N2ZmYTE3MWJjMjIzNzFk",
            "MGNhOWIzZDE5NTkwM2ViOCJ9fV19LCJydW5EZXRhaWxzIjp7ImJ1aWxkZXIiOnsiaWQiOiJodHRwczovL2dp",
            "dGh1Yi5jb20vYWN0aW9ucy9ydW5uZXIvZ2l0aHViLWhvc3RlZCJ9LCJtZXRhZGF0YSI6eyJpbnZvY2F0aW9u",
            "SWQiOiJodHRwczovL2dpdGh1Yi5jb20vb2R1eC1hcHAvb2R1eC9hY3Rpb25zL3J1bnMvNTIxNDk1NjQxOTIv",
            "YXR0ZW1wdHMvMSJ9fX19",
          ].join(""),
        },
      },
    },
  ],
};

describe("the commit npm records a release as built from", () => {
  test("is read from the provenance of a real release", () => {
    expect(commitOf(answerFor0150)).toBe(released);
  });

  test("is none where npm only notes that it published the version", () => {
    expect(commitOf({ attestations: [answerFor0150.attestations[0]] })).toBeUndefined();
  });

  // Only the provenance says where a release was built. Here the note that
  // npm published the version is given the provenance's statement.
  test("is none where another kind of statement names a commit", () => {
    const [note, provenance] = answerFor0150.attestations;
    const mislabelled = { ...provenance, predicateType: note?.predicateType };
    expect(commitOf({ attestations: [mislabelled] })).toBeUndefined();
  });

  test("is none where the provenance can't be read", () => {
    const broken = {
      attestations: [
        {
          predicateType: "https://slsa.dev/provenance/v1",
          bundle: { dsseEnvelope: { payload: "e30" } },
        },
        {
          predicateType: "https://slsa.dev/provenance/v1",
          bundle: { dsseEnvelope: { payload: "bm8=" } },
        },
        { predicateType: "https://slsa.dev/provenance/v1" },
      ],
    };
    expect(commitOf(broken)).toBeUndefined();
  });

  test("is none for an answer of another shape", () => {
    expect(commitOf({ error: "Not found" })).toBeUndefined();
    expect(commitOf(undefined)).toBeUndefined();
  });
});
