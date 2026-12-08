import type { PageDeclaration } from "../../src/fixtures.ts";
import de from "./de.ts";

export default {
  // The signed-in user, Neil Sims, is also the users table's first record,
  // which reads the same for anyone, so only the user menu's dropdown
  // changes for the other user.
  viewer: {
    attributes: {
      name: { from: "Neil Sims", to: "Kofi Mensah" },
      email: { from: "neil.sims@flowbite.com", to: "kofi.mensah@flowbite.com" },
    },
    shown: [
      { from: "Neil Sims", to: "Kofi Mensah", within: "#dropdown-2" },
      { from: "neil.sims@flowbite.com", to: "kofi.mensah@flowbite.com", within: "#dropdown-2" },
    ],
  },
  relabel: {
    notifications: { from: "View notifications", to: "View all notifications" },
    // Upstream gives the apps button the bell's hidden text. A release that
    // fixes it swaps a word.
    apps: { from: "View notifications", to: "View apps" },
    // An icon button whose only label is a tooltip elsewhere on the page.
    "theme-toggle": null,
    "user-menu": { from: "Open user menu", to: "Open account menu" },
    "nav-users": { from: "Users", to: "All users" },
    "nav-settings": { from: "Settings", to: "Preferences" },
    search: {
      from: "Search",
      to: "Search users",
      restyle: [{ from: "bg-gray-50", to: "bg-white" }],
    },
    // Icon links with no name and no text.
    "toolbar-settings": null,
    "toolbar-delete": null,
    "add-user": {
      from: "Add user",
      to: "Invite user",
      restyle: [{ from: "bg-primary-700", to: "bg-blue-700" }],
    },
    export: {
      from: "Export",
      to: "Export users",
      restyle: [{ from: "bg-white", to: "bg-gray-50" }],
    },
    // Upstream labels both checkboxes "checkbox". A release that fixes it
    // swaps the word.
    "select-all": { from: "checkbox", to: "Select all users" },
    "select-row": {
      from: "checkbox",
      to: "Select user",
      lookalikes: "tbody input[type=checkbox]",
    },
    "edit-user": {
      from: "Edit user",
      to: "Edit User",
      lookalikes: "button[data-modal-target=edit-user-modal]",
    },
    "delete-user": {
      from: "Delete user",
      to: "Remove user",
      restyle: [{ from: "bg-red-600", to: "bg-red-700" }],
      lookalikes: "button[data-modal-target=delete-user-modal]",
    },
    previous: { from: "Previous", to: "Previous page" },
    next: { from: "Next", to: "Next page" },
  },
  // Each named section a step sits in, reworded as a release rewords a
  // heading, for the rename-section mutation.
  sections: [{ from: "Sidebar", to: "Main menu" }],
  // The page in German, for the translate mutations.
  translation: { lang: "de", text: de },
} satisfies PageDeclaration;
