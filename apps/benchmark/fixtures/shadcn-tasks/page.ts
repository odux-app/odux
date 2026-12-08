import type { PageDeclaration } from "../../src/fixtures.ts";
import de from "./de.ts";

export default {
  // A project's tasks, as a tracker serves them. The page's script keeps
  // the route's tree in history.state, as Next.js's app router does.
  route: { path: "projects/:slug/tasks", slugs: ["checkout-redesign", "mobile-app"] },
  // The user menu shows only the user's initials, which the app makes of
  // the name it passes.
  viewer: {
    attributes: {
      name: { from: "Dana Whitfield", to: "Kofi Mensah" },
      email: { from: "dana@fernhill.io", to: "kofi@fernhill.io" },
    },
    shown: [{ from: "DW", to: "KM" }],
    steps: ["user-menu"],
  },
  relabel: {
    // Its label is the signed-in user's initials, which change with the user.
    "user-menu": null,
    filter: { from: "Filter tasks...", to: "Search tasks..." },
    "status-filter": { from: "Status", to: "Task status" },
    "priority-filter": { from: "Priority", to: "Priorities" },
    view: { from: "View", to: "Columns" },
    "add-task": {
      from: "Add Task",
      to: "Add task",
      restyle: [
        { from: "bg-primary", to: "bg-secondary" },
        { from: "text-primary-foreground", to: "text-secondary-foreground" },
      ],
    },
    "select-all": { from: "Select all", to: "Select all tasks" },
    "sort-title": { from: "Title", to: "Task" },
    "sort-status": { from: "Status", to: "State" },
    "select-row": {
      from: "Select row",
      to: "Select task",
      lookalikes: "tbody button[role=checkbox]",
    },
    "row-menu": {
      from: "Open menu",
      to: "More actions",
      lookalikes: "tbody button[data-slot=dropdown-menu-trigger]",
    },
    // Its only text is the number of rows chosen, and it has no name.
    "rows-per-page": null,
    "next-page": { from: "Go to next page", to: "Go to the next page" },
  },
  // The page in German, for the translate mutations.
  translation: { lang: "de", text: de },
} satisfies PageDeclaration;
