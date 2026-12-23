// CSS that real pages carry and that would restyle a guide drawn in the
// page's own DOM. Each test that draws something shows it on a page with
// one of these and on a page with none, and expects the same look.
export const hostile: readonly { case: string; css: string }[] = [
  {
    case: "a rule for every element, as a reset or a forced font is, important or not",
    css: `* {
      box-sizing: border-box !important;
      margin: 12px !important;
      padding: 9px !important;
      border: 3px solid rgb(255, 0, 0) !important;
      font: italic 700 30px/3 fantasy !important;
      color: rgb(255, 0, 0) !important;
      background: rgb(255, 255, 0) !important;
      letter-spacing: 3px !important;
      text-transform: uppercase !important;
      position: relative !important;
      top: 10px !important;
      z-index: 1 !important;
      pointer-events: none !important;
    }`,
  },
  {
    case: "a rule that hides every div",
    css: `div { display: none !important; }`,
  },
  {
    case: "a page-wide font, colour and line height, on a root font size of 62.5%",
    css: `html { font-size: 62.5%; }
      body {
        font: 2rem/2.5 "Comic Sans MS", cursive;
        color: rgb(0, 128, 0);
        letter-spacing: 2px;
        word-spacing: 9px;
        text-align: center;
        text-transform: uppercase;
        white-space: nowrap;
        cursor: wait;
        visibility: hidden;
      }`,
  },
  {
    case: "custom elements hidden until they are defined, so that they don't flash unstyled",
    css: `:not(:defined) { visibility: hidden; display: none; }`,
  },
];
