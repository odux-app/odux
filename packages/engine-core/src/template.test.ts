import { describe, expect, it } from "vitest";
import { sameTemplate } from "./template.ts";

// Each fixture is a route as a router writes it: the step's, in the release
// it was captured under, then the page's, in a later release or beside it
// (ODUX-149, ODUX-151).
describe("sameTemplate", () => {
  it("tells a fixed route from the parameter beside it: the New project form isn't a project's page", () => {
    expect(sameTemplate("/projects/[slug]", "/projects/new")).toBe(false);
    expect(sameTemplate("/projects/:slug", "/projects/import")).toBe(false);
    expect(sameTemplate("projects/:1", "projects/import")).toBe(false);
    expect(sameTemplate("PurchaseOrders({key})", "PurchaseOrders('new')")).toBe(false);
  });

  it("tells a team's page from the fixed folder Next.js serves beside it", () => {
    expect(sameTemplate("/[team]/[page]", "/admin/settings")).toBe(false);
    expect(sameTemplate("/[team]/[page]", "/projects/[slug]")).toBe(false);
  });

  // A release renames the parameter and keeps the URLs.
  it("is the same route with a parameter renamed, in each router's syntax", () => {
    expect(sameTemplate("/projects/:slug", "/projects/:projectSlug")).toBe(true);
    expect(sameTemplate("/projects/[slug]", "/projects/[projectId]")).toBe(true);
    expect(sameTemplate("/files/[...path]", "/files/[...rest]")).toBe(true);
    expect(sameTemplate("PurchaseOrders({key})", "PurchaseOrders({order})")).toBe(true);
    expect(sameTemplate("/reports/report-{year}", "/reports/report-{fiscalYear}")).toBe(true);
    expect(sameTemplate("/teams/team-:name", "/teams/team-:team")).toBe(true);
  });

  // Vue Router may send numeric ids to one page and slugs to another.
  it("keeps what a parameter may match, which can tell two routes apart", () => {
    expect(sameTemplate("/projects/:id(\\d+)", "/projects/:slug")).toBe(false);
    expect(sameTemplate("/projects/:id(\\d+)", "/projects/:projectId(\\d+)")).toBe(true);
  });

  // A release hands the rest of the path to routes inside the project's
  // component, and the project's own page is still at /projects/acme-website.
  it("is the same route with a splat added at the end", () => {
    expect(sameTemplate("/projects/:slug", "/projects/:slug/*")).toBe(true);
    expect(sameTemplate("/projects/[slug]", "/projects/[slug]/[[...tab]]")).toBe(true);
    expect(sameTemplate("/projects/:slug", "/projects/:slug/:rest*")).toBe(true);
  });

  it("is the same route with an optional segment the URL leaves out", () => {
    expect(sameTemplate("/projects/:slug", "/:lang?/projects/:slug")).toBe(true);
  });

  it("is another route where a fixed segment differs, or one is longer", () => {
    expect(sameTemplate("/projects/:slug/settings", "/projects/:slug/billing")).toBe(false);
    expect(sameTemplate("/projects/:slug", "/projects/:slug/settings")).toBe(false);
    expect(sameTemplate("/", "/projects/:slug")).toBe(false);
  });
});

// Vue Router and React Router 5 list the routes they have, and a parameter
// there may say what it matches. Release one routes /projects/:id to a
// project's page. Release two makes it /projects/:id(\d+), to leave room
// for a team's page at /projects/:slug, and /projects/42 is still the
// project's (ODUX-151's pattern-added case pages).
describe("sameTemplate, with the routes the router has now", () => {
  const releaseTwo = ["/projects/:id(\\d+)", "/projects/:slug"];

  it("is the step's route where a release says what its parameter may match", () => {
    expect(sameTemplate("/projects/:id", "/projects/:id(\\d+)", releaseTwo)).toBe(true);
    expect(sameTemplate("/projects/:id", "/projects/:id(\\d+)")).toBe(false);
  });

  it("isn't the team's page the release adds beside it, though it has the step's shape", () => {
    expect(sameTemplate("/projects/:id", "/projects/:slug", releaseTwo)).toBe(false);
    expect(sameTemplate("/projects/:id", "/projects/:slug")).toBe(true);
  });

  it("is another page wherever the step's route is still there as it was", () => {
    const both = ["/projects/:slug", "/projects/:projectSlug(\\d+)", "/projects/import"];
    expect(sameTemplate("/projects/:slug", "/projects/:projectSlug(\\d+)", both)).toBe(false);
    expect(sameTemplate("/projects/:slug", "/projects/import", both)).toBe(false);
  });

  it("is the one route of the step's shape, with its parameter renamed", () => {
    const renamed = ["/projects/import", "/projects/:projectSlug"];
    expect(sameTemplate("/projects/:slug", "/projects/:projectSlug", renamed)).toBe(true);
  });

  // Vue Router 3 writes a child route with an empty path as its parent's
  // path with a slash at the end, and lists both.
  it("reads a child route at its parent's path as the parent's", () => {
    const nested = ["/projects/:id(\\d+)", "/projects/:id(\\d+)/", "/projects/:slug"];
    expect(sameTemplate("/projects/:id/", "/projects/:id(\\d+)/", nested)).toBe(true);
    expect(sameTemplate("/projects/:id/", "/projects/:slug", nested)).toBe(false);
  });

  // A release that renames the parameter as it adds the pattern leaves two
  // routes of the step's shape, neither named as it was. Either may be the
  // step's, so the template says nothing, and the step's route pattern
  // decides, as where the router says nothing.
  it("says nothing where several have the step's shape and none kept its name", () => {
    const renamed = ["/projects/:projectId(\\d+)", "/projects/:slug"];
    expect(sameTemplate("/projects/:id", "/projects/:projectId(\\d+)", renamed)).toBeUndefined();
    expect(sameTemplate("/projects/:id", "/projects/:slug", renamed)).toBeUndefined();
  });

  it("tells them apart by what the step's parameter may match, where it said", () => {
    const renamed = ["/projects/:projectId(\\d+)", "/projects/:projectSlug"];
    expect(sameTemplate("/projects/:id(\\d+)", "/projects/:projectId(\\d+)", renamed)).toBe(true);
    expect(sameTemplate("/projects/:id(\\d+)", "/projects/:projectSlug", renamed)).toBe(false);
  });

  // The step's route had a pattern, and a release renames the parameter
  // and writes the pattern another way. Nothing in the list says which is
  // the step's, and comparing them showed nothing on a project's page,
  // where every selector finds the step.
  it("says nothing where a release rewrites the step's pattern and renames it", () => {
    const rewritten = ["/projects/:projectId([0-9]+)", "/projects/:projectSlug"];
    expect(
      sameTemplate("/projects/:id(\\d+)", "/projects/:projectId([0-9]+)", rewritten),
    ).toBeUndefined();
    expect(
      sameTemplate("/projects/:id(\\d+)", "/projects/:projectSlug", rewritten),
    ).toBeUndefined();
  });

  // The list of a router beside the one that served the page, such as a
  // widget's, doesn't hold the page's route.
  it("is compared without a list that doesn't hold the page's route", () => {
    const widget = ["/help/:topic"];
    expect(sameTemplate("/projects/:id", "/projects/:id(\\d+)", widget)).toBe(false);
    expect(sameTemplate("/projects/:slug", "/projects/:projectSlug", widget)).toBe(true);
  });
});
