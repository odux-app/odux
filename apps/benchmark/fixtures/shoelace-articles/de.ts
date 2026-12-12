// The page in German, for the translate mutations: every text the app
// writes, as a translator words them, and nothing its records hold: the
// article's title, category and body, the linked articles' titles and
// summaries, the categories in the Category field, the signed-in user's
// name, and the help centre's own name in the header and the page's title.
//
// A Shoelace component is worded in an attribute, label="Title", and draws
// that inside its shadow root. An app passes the German text in the
// attribute, so both read German here (labelAttributes in page.ts). No text
// on the page is Shoelace's own: none of its components shows one of its
// built-in strings in the state the page is in.
export default {
  "Search articles": "Artikel suchen",
  "Your profile": "Ihr Profil",
  "Notification settings": "Benachrichtigungseinstellungen",
  "Sign out": "Abmelden",
  "Help centre": "Hilfecenter",
  Settings: "Einstellungen",
  Domain: "Domain",
  Languages: "Sprachen",
  Appearance: "Erscheinungsbild",
  Content: "Inhalte",
  Articles: "Artikel",
  Categories: "Kategorien",
  "Media library": "Mediathek",
  History: "Verlauf",
  Undo: "Rückgängig",
  Redo: "Wiederholen",
  Formatting: "Formatierung",
  Bold: "Fett",
  Italic: "Kursiv",
  Underline: "Unterstrichen",
  Alignment: "Ausrichtung",
  "Align Left": "Linksbündig",
  "Align Center": "Zentriert",
  "Align Right": "Rechtsbündig",
  Title: "Titel",
  Category: "Kategorie",
  Body: "Text",
  Published: "Veröffentlicht",
  "Discard changes": "Änderungen verwerfen",
  "Save changes": "Änderungen speichern",
  "Linked articles": "Verknüpfte Artikel",
  Preview: "Vorschau",
} satisfies Record<string, string>;
