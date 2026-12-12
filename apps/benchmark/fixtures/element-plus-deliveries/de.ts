// The page in German, for the translate mutations: every text the app and
// Element Plus's components write, as a translator words them, and nothing
// the shop's records hold, such as a delivery's date, customer or address,
// the signed-in user's name, or the shop's own name in the title. The dates
// are the records' own strings, which the table shows as they are stored.
//
// The table's and the pager's labels are Element Plus's own German (its de
// locale at 2.14.9, packages/locale/lang/de.ts), as an app gets them once it
// passes that locale to ElConfigProvider. That locale leaves three labels
// in English, each marked "to be translated": Select all rows, Select this
// row and Sort by {column}. So the checkboxes read as they did, and the sort
// button reads Sort by Datum, with the column's German name in the English
// phrase. German keeps Feedback, Name, Team and Webhooks as they are.
export default {
  "Deliveries · Larchgate Home": "Lieferungen · Larchgate Home",
  Deliveries: "Lieferungen",
  Schedule: "Zeitplan",
  Today: "Heute",
  "This week": "Diese Woche",
  History: "Verlauf",
  Completed: "Abgeschlossen",
  Returns: "Retouren",
  "Refund requests": "Erstattungsanträge",
  Customers: "Kunden",
  Accounts: "Konten",
  "All customers": "Alle Kunden",
  "Trade accounts": "Gewerbekunden",
  Feedback: "Feedback",
  Reviews: "Bewertungen",
  Imports: "Importe",
  "Upload a list": "Liste hochladen",
  Settings: "Einstellungen",
  Team: "Team",
  Drivers: "Fahrer",
  Dispatchers: "Disponenten",
  Billing: "Abrechnung",
  "Payment methods": "Zahlungsarten",
  Integrations: "Integrationen",
  Webhooks: "Webhooks",
  Profile: "Profil",
  Notifications: "Benachrichtigungen",
  "Sign out": "Abmelden",
  "Select all rows": "Select all rows",
  "Select this row": "Select this row",
  Date: "Datum",
  "Sort by Date": "Sort by Datum",
  Name: "Name",
  Address: "Adresse",
  "Type to search": "Zum Suchen tippen",
  Edit: "Bearbeiten",
  Delete: "Löschen",
  "Clear selection": "Auswahl aufheben",
  "Total 32": "Gesamt 32",
  "10/page": "10 pro Seite",
  "20/page": "20 pro Seite",
  "30/page": "30 pro Seite",
  "Go to previous page": "Zur vorherigen Seite gehen",
  "page 1": "Seite 1",
  "page 2": "Seite 2",
  "page 3": "Seite 3",
  "page 4": "Seite 4",
  "Go to next page": "Zur nächsten Seite gehen",
  "Go to": "Gehe zu",
  Page: "Seite",
} satisfies Record<string, string>;
