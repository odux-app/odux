import type { PageDeclaration } from "../../src/fixtures.ts";
import de from "./de.ts";

export default {
  // Each customer's workspace under its name. The users page states its
  // route in data-odux-route, since Angular's router leaves nothing to read.
  route: { path: ":slug/admin/users", slugs: ["fernhill", "harbourline"] },
  relabel: {
    "nav-dashboard": { from: "Dashboard", to: "Home" },
    "nav-users": { from: "Users", to: "People" },
    "nav-settings": { from: "Settings", to: "Workspace settings" },
    filter: { from: "Filter", to: "Search users" },
    "sort-name": { from: "Name", to: "Full name" },
    "sort-progress": { from: "Progress", to: "Onboarding progress" },
    "select-all": { from: "select all", to: "Select all" },
    "select-row": {
      from: "select row",
      to: "select user",
      lookalikes: "tbody input[type=checkbox]",
    },
    "row-actions": {
      from: "User actions",
      to: "More actions",
      restyle: [{ from: "mat-unthemed", to: "mat-primary" }],
      lookalikes: "tbody button.mat-mdc-menu-trigger",
    },
    "page-size": { from: "Items per page:", to: "Rows per page:" },
    "next-page": {
      from: "Next page",
      to: "Go to next page",
      restyle: [{ from: "mat-unthemed", to: "mat-primary" }],
    },
  },
  // The page in German, for the translate mutations.
  translation: { lang: "de", text: de },
} satisfies PageDeclaration;
