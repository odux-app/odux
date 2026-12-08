// `pnpm --filter @odux/benchmark usertour:setup`: sets a local Usertour up
// for a run. Usertour must be running (products/usertour/README.md). It
// makes the admin account on a fresh instance, or signs in with the one in
// local.json, makes an API token, then makes and publishes a guide for
// every step in picks.json: a flow of one tooltip on the selector the
// picker saved, with everything else as the builder leaves it. It writes
// products/usertour/local.json, which the run reads.
//
// Running it again replaces the guides it made before.
import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { chromium, type Page } from "playwright";
import { listFixtures, pageUrl, urlAt, type Fixture } from "../fixtures.ts";
import { picksFile, type Picks } from "./picks.ts";
import type { Guide } from "./product.ts";
import { localFile, onlyGuide, type UsertourLocal } from "./usertour.ts";

const base = process.env.USERTOUR_URL ?? "http://localhost:8011";
/** Every guide this makes is named with it, so a second run finds the first's. */
const prefix = "bench: ";

/** The scopes the token needs: to make, publish and delete guides, and to read what Usertour reports. */
const scopes = [
  "content:read",
  "content:create",
  "content:update",
  "content:delete",
  "content:publish",
  "attribute:read",
  "attribute:create",
  "theme:read",
  "environment:read",
  "session:read",
  "analytics:read",
];

const picks = JSON.parse(await readFile(picksFile, "utf8")) as Picks;
const previous = await readFile(localFile, "utf8").then(
  (text) => JSON.parse(text) as UsertourLocal,
  () => undefined,
);
const admin = previous?.admin ?? {
  email: process.env.USERTOUR_EMAIL ?? "bench@bench.test",
  password: process.env.USERTOUR_PASSWORD ?? `${randomBytes(12).toString("base64url")}aA1!`,
};

const { api, environmentToken } = await signedIn(async (page) => {
  // The dashboard's own GraphQL API, as its Settings pages call it: there is
  // no other way to make a personal API token.
  const graphql = <T>(query: string, variables: object = {}): Promise<T> =>
    page.evaluate(
      async ([q, v]) => {
        const response = await fetch("/graphql", {
          method: "POST",
          headers: { "content-type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ query: q, variables: v }),
        });
        const { data, errors } = (await response.json()) as { data?: unknown; errors?: unknown };
        if (!data) throw new Error(`GraphQL refused: ${JSON.stringify(errors)}`);
        return data as T;
      },
      [query, variables] as const,
    );
  const { me } = await graphql<{ me: { projects: { project: { id: string } }[] } }>(
    "query { me { projects { project { id } } } }",
  );
  const projectId = me.projects[0]?.project.id;
  if (!projectId) throw new Error("The admin account has no project.");
  const { userEnvironments } = await graphql<{
    userEnvironments: { id: string; token: string; isPrimary: boolean }[];
  }>(
    "query ($projectId: String!) { userEnvironments(projectId: $projectId) { id token isPrimary } }",
    {
      projectId,
    },
  );
  const environment = userEnvironments.find(({ isPrimary }) => isPrimary) ?? userEnvironments[0];
  if (!environment) throw new Error("The project has no environment.");
  const { createApiToken } = await graphql<{ createApiToken: { token: string } }>(
    "mutation ($input: CreateApiTokenInput!) { createApiToken(input: $input) { token } }",
    {
      input: {
        name: `benchmark ${new Date().toISOString()}`,
        projectIds: [projectId],
        environmentIds: [environment.id],
        scopes,
      },
    },
  );
  return {
    api: { projectId, environmentId: environment.id, token: createApiToken.token },
    environmentToken: environment.token,
  };
});

/** Usertour's v2 REST API, within the project. */
async function call<T>(method: string, path: string, body?: object): Promise<T> {
  const response = await fetch(`${base}/v2/projects/${api.projectId}${path}`, {
    method,
    headers: { authorization: `Bearer ${api.token}`, "content-type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path} came to ${response.status}: ${text}`);
  return (text ? JSON.parse(text) : undefined) as T;
}

interface Listed<T> {
  readonly results: readonly T[];
  readonly next: string | null;
}

// Replace the guides an earlier run made.
for (;;) {
  const { results } = await call<Listed<{ id: string; name: string }>>("GET", "/content?limit=100");
  const ours = results.filter(({ name }) => name.startsWith(prefix));
  if (ours.length === 0) break;
  for (const { id } of ours) {
    // The instance refuses to delete a guide that is still published.
    await call("POST", `/content/${id}/unpublish`, { environmentId: api.environmentId });
    await call("DELETE", `/content/${id}`);
  }
}

const themes = await call<Listed<{ id: string; isDefault: boolean }>>("GET", "/themes");
const themeId = (themes.results.find(({ isDefault }) => isDefault) ?? themes.results[0])?.id;
if (!themeId) throw new Error("Usertour has no theme.");

// The user attribute a guide with a URL rule is also kept to (`onlyGuide`).
const attributes = await call<Listed<{ scope: string; codeName: string }>>(
  "GET",
  "/attribute-definitions?limit=100",
);
if (!attributes.results.some((a) => a.scope === "user" && a.codeName === onlyGuide)) {
  await call("POST", "/attribute-definitions", {
    scope: "user",
    dataType: "string",
    codeName: onlyGuide,
    displayName: "Benchmark guide",
  });
}

/**
 * Makes and publishes a flow of one tooltip on the selector. `urlRule`, a
 * URL pattern, makes it start by itself on the pages that match it, for
 * the users who carry its id (`only` in RealProduct's install); without
 * one it has no start rule, as the builder leaves a new flow.
 */
async function makeGuide(
  name: string,
  fixture: Fixture,
  selector: string,
  urlRule?: string,
): Promise<string> {
  const content = await call<{ id: string; editedVersionId: string }>("POST", "/content", {
    name: `${prefix}${name}`,
    type: "flow",
    themeId,
    buildUrl: fixture.url,
  });
  await call("PATCH", `/content/${content.id}/versions/${content.editedVersionId}`, {
    steps: [
      {
        name: "Step",
        type: "tooltip",
        target: { selector },
        content: [{ object: "block", type: "text", markdown: "This is the step." }],
      },
    ],
    ...(urlRule
      ? {
          startRules: {
            when: [
              { type: "current_url", includes: [urlRule] },
              {
                type: "attribute",
                scope: "user",
                attribute: onlyGuide,
                op: "is",
                value: content.id,
              },
            ],
          },
        }
      : {}),
  });
  await call("POST", `/content/${content.id}/publish`, {
    environmentId: api.environmentId,
    versionId: content.editedVersionId,
  });
  return content.id;
}

/**
 * The URL rule an author writes to keep a guide to the step's page, for a
 * fixture that is an app of several URLs: the page's own path, query and
 * fragment, with `:slug` where the project's name goes, which Usertour's
 * patterns read as any one segment. Undefined for a fixture of one URL.
 */
function urlRuleFor(fixture: Fixture): string | undefined {
  const { route, pages } = fixture.declares;
  if (!route && !pages) return undefined;
  const { pathname, search, hash } = new URL(
    route ? urlAt(fixture, ":slug") : pageUrl(fixture, pages?.captured ?? ""),
  );
  return decodeURIComponent(`${pathname}${search}${hash}`);
}

const guides: Record<string, Record<string, Guide | null>> = {};
let made = 0;
// A fixture's -unstated version is the same page, and its product isn't run there (run.ts).
for (const fixture of (await listFixtures()).filter(({ unstated }) => !unstated)) {
  const steps = picks.pages[fixture.name];
  if (!steps) throw new Error(`picks.json has no picks for ${fixture.name}. Run usertour:pick.`);
  const urlRule = urlRuleFor(fixture);
  const ofFixture: Record<string, Guide | null> = {};
  for (const [step, pick] of Object.entries(steps)) {
    if (!pick) {
      ofFixture[step] = null;
      continue;
    }
    const name = `${fixture.name} / ${step}`;
    const started = await makeGuide(name, fixture, pick.selector);
    const onItsPage = urlRule
      ? await makeGuide(`${name}, on ${urlRule}`, fixture, pick.selector, urlRule)
      : undefined;
    ofFixture[step] = { selector: pick.selector, started, ...(onItsPage ? { onItsPage } : {}) };
    made += onItsPage ? 2 : 1;
  }
  guides[fixture.name] = ofFixture;
}

const local: UsertourLocal = { base, environmentToken, api, admin, guides };
await writeFile(localFile, `${JSON.stringify(local, null, 2)}\n`);
console.log(`${made} guides made and published at ${base}. Written to ${localFile}`);

/**
 * Runs `use` on Usertour's dashboard, signed in as the admin: on a fresh
 * instance it makes the first admin account, which Usertour asks for.
 */
async function signedIn<T>(use: (page: Page) => Promise<T>): Promise<T> {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(base, { waitUntil: "networkidle" });
    if (page.url().includes("/auth/setup-admin")) {
      await page.fill('input[name="name"]', "Benchmark");
      await page.fill('input[name="email"]', admin.email);
      await page.fill('input[name="password"]', admin.password);
      await page.fill('input[name="confirmPassword"]', admin.password);
    } else {
      if (!previous && !process.env.USERTOUR_PASSWORD) {
        throw new Error(
          `${base} already has an admin account and ${localFile} isn't there. Set USERTOUR_EMAIL ` +
            "and USERTOUR_PASSWORD to its admin's, or start from a fresh instance.",
        );
      }
      await page.goto(`${base}/auth/signin`, { waitUntil: "networkidle" });
      await page.fill('input[name="email"]', admin.email);
      await page.fill('input[name="password"]', admin.password);
    }
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/env\//);
    return await use(page);
  } finally {
    await browser.close();
  }
}
