import { describe, expect, it } from "vitest";
import { iconCorpus } from "../../test/icon-corpus.ts";
import { render } from "../../test/render.ts";
import { readIcon } from "./icon.ts";
import { readSignals } from "./signals.ts";

/** The button around an icon, as an icon button holds it, with the stylesheet that draws it. */
const buttonAround = (markup: string, css = "") =>
  render(`${css && `<style>${css}</style>`}<button data-target>${markup}</button>`);

describe("real icons, as each library writes them", () => {
  // test/icon-corpus.ts says where each came from. Every rendering of one
  // icon reads the same, at any size, in any colour and from any build, and
  // no two icons of a library read alike.
  for (const { case: name, css, icons } of iconCorpus) {
    it(name, async () => {
      for (const { icon, reads, renderings } of icons) {
        for (const markup of renderings) {
          expect(readIcon(await buttonAround(markup, css)), `${icon}: ${markup}`).toBe(reads);
        }
      }
      const read = icons.flatMap(({ reads }) => (reads === undefined ? [] : [reads]));
      expect(new Set(read).size).toBe(read.length);
    });
  }
});

const bell = `<svg viewBox="0 0 24 24"><path d="M6 17V11a6 6 0 0 1 12 0v6l2 2H4z"/><circle cx="12" cy="21" r="2"/></svg>`;
const gear = `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>`;

describe("which icon an element holds", () => {
  it("the one inside it, however deep", async () => {
    // MUI wraps an icon button's SVG in nothing, Ant Design's in a <span>.
    const direct = readIcon(await buttonAround(bell));
    expect(direct).toBe("0dde8956");
    expect(readIcon(await buttonAround(`<span class="anticon">${bell}</span>`))).toBe(direct);
  });

  it("none for a toolbar that holds two, since neither says which toolbar it is", async () => {
    const toolbar = await render(
      `<div data-target><button>${bell}</button><button>${gear}</button></div>`,
    );
    expect(readIcon(toolbar)).toBeUndefined();
  });

  it("the one on screen, for Flowbite's theme toggle, which holds a moon and a hidden sun", async () => {
    // Flowbite hides the other with its `hidden` class, display: none.
    const hiddenSun = gear.replace("<svg", `<svg style="display: none"`);
    const toggle = await buttonAround(`${bell}${hiddenSun}`);
    expect(readIcon(toggle)).toBe("0dde8956");
  });

  it("none for the icon itself, which isn't what a guide points at", async () => {
    // Were the <svg> to show the button's icon too, it would come within
    // the margin of the button as soon as the button changed at all.
    expect(readIcon(await render(bell.replace("<svg", "<svg data-target")))).toBeUndefined();
    expect(readIcon(await render(`<i class="add icon" data-target></i>`))).toBeUndefined();
  });

  it("none for an <i> that is italics, or that has no class to tell it by", async () => {
    expect(readIcon(await buttonAround(`<i class="term">ibid.</i>`))).toBeUndefined();
    expect(readIcon(await buttonAround(`<i></i>`))).toBeUndefined();
    // Emotion's hash is all it has, and that changes with the next build.
    expect(readIcon(await buttonAround(`<i class="css-1x2y3z"></i>`))).toBeUndefined();
  });

  it("none for an SVG with nothing drawn in it", async () => {
    expect(readIcon(await buttonAround(`<svg viewBox="0 0 24 24"></svg>`))).toBeUndefined();
  });

  it("the one a custom element names, whatever it draws in its own shadow root", async () => {
    // Shoelace's <sl-icon name="gear"> draws the gear's SVG in its shadow
    // root, which the button's own markup doesn't hold.
    const button = await buttonAround(
      `<sl-icon name="gear"><template shadowrootmode="open">${gear}</template></sl-icon>`,
    );
    expect(readIcon(button)).toBe("gear");
  });

  it("the shape a custom element draws in its open shadow root, where nothing names it", async () => {
    // An app's own icon component, which takes its icon as a property.
    const shadow = await buttonAround(
      `<app-icon><template shadowrootmode="open">${gear}</template></app-icon>`,
    );
    expect(readIcon(shadow)).toBe(readIcon(await buttonAround(gear)));
  });

  it("the custom element's own name, where it names the icon, as Spectrum's sp-icon-bell", async () => {
    const named = await buttonAround(
      `<sp-icon-bell><template shadowrootmode="open">${bell}</template></sp-icon-bell>`,
    );
    expect(readIcon(named)).toBe("sp-icon-bell");
  });

  it("the SVG beside a photo, which is no icon: an account button's avatar and its chevron", async () => {
    const chevron = `<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>`;
    const account = await buttonAround(`<img src="/avatars/8f3a9c.jpg" alt="">${chevron}`);
    expect(readIcon(account)).toBe(readIcon(await buttonAround(chevron)));
  });

  it("none for two SVG images, as for two inline SVGs", async () => {
    const pair = await buttonAround(
      `<img src="/icons/bell.svg" alt=""><img src="/icons/gear.svg" alt="">`,
    );
    expect(readIcon(pair)).toBeUndefined();
  });

  it("the glyph of an icon font on an empty <span> beside an empty <span> that draws none", async () => {
    // A badge's dot, drawn with a background colour, is no icon, so it
    // doesn't count as a second one.
    const css = `.glyph::before { content: "\\e003"; } .dot { display: inline-block; width: 8px; height: 8px; background: red; }`;
    const button = await buttonAround(
      `<span class="glyph search"></span><span class="dot"></span>`,
      css,
    );
    expect(readIcon(button)).toBe("glyph search");
  });
});

describe("an icon a stylesheet draws on the element itself", () => {
  // The button holds nothing, so the caller says it may draw its own: it
  // is a button and shows no text (signals.ts).
  const own = () => true;
  const drawn = async (css: string, markup = `<button class="icon-btn" data-target></button>`) =>
    readIcon(await render(`<style>${css}</style>${markup}`), new Map(), undefined, own);
  const bellSvg = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M6 17V11a6 6 0 0 1 12 0v6l2 2H4z'/%3E%3Ccircle cx='12' cy='21' r='2'/%3E%3C/svg%3E")`;
  const size = "display: inline-block; width: 24px; height: 24px;";

  it("is Bootstrap's close button's ×, its background from an SVG in a data: URI", async () => {
    // Bootstrap 5.3.8's own rules, as vendored in the bootstrap-dashboard fixture.
    const close =
      ".btn-close{--bs-btn-close-color:#000;--bs-btn-close-bg:url(\"data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='%23000'%3e%3cpath d='M.293.293a1 1 0 0 1 1.414 0L8 6.586 14.293.293a1 1 0 1 1 1.414 1.414L9.414 8l6.293 6.293a1 1 0 0 1-1.414 1.414L8 9.414l-6.293 6.293a1 1 0 0 1-1.414-1.414L6.586 8 .293 1.707a1 1 0 0 1 0-1.414'/%3e%3c/svg%3e\");--bs-btn-close-opacity:0.5;--bs-btn-close-hover-opacity:0.75;--bs-btn-close-focus-shadow:0 0 0 0.25rem rgba(13, 110, 253, 0.25);--bs-btn-close-focus-opacity:1;--bs-btn-close-disabled-opacity:0.25;box-sizing:content-box;width:1em;height:1em;padding:.25em .25em;color:var(--bs-btn-close-color);background:transparent var(--bs-btn-close-bg) center/1em auto no-repeat;filter:var(--bs-btn-close-filter);border:0;border-radius:.375rem;opacity:var(--bs-btn-close-opacity)}";
    const icon = await drawn(
      close,
      `<button type="button" class="btn-close" data-target></button>`,
    );
    expect(icon).toBe("7f5e1c7a");
  });

  it("reads the same whether drawn as a background, a mask, or on ::before", async () => {
    const background = await drawn(`.icon-btn { ${size} background-image: ${bellSvg}; }`);
    const mask = await drawn(
      `.icon-btn { ${size} background-color: currentColor; mask-image: ${bellSvg}; -webkit-mask-image: ${bellSvg}; }`,
    );
    const before = await drawn(
      `.icon-btn::before { content: ""; ${size} background-image: ${bellSvg}; }`,
    );
    expect(background).toBe(readIcon(await buttonAround(bell)));
    expect(mask).toBe(background);
    expect(before).toBe(background);
  });

  it("tells a sprite's icons apart by where the stylesheet moves the file", async () => {
    const sprite = (x: number) =>
      drawn(`.icon-btn { ${size} background: url("/static/icons.svg") ${x}px 0; }`);
    const [first, second] = [await sprite(0), await sprite(-24)];
    expect(first).toBe("icons");
    expect(second).toBe("icons -24px 0px");
  });

  it("is none for a photo drawn as a background, as an avatar is", async () => {
    expect(
      await drawn(`.icon-btn { ${size} background-image: url("/avatars/8f3a9c.jpg"); }`),
    ).toBeUndefined();
  });

  it("is none where the caller says the element may not draw its own, as a checkbox drawing its check mark", async () => {
    const checked = await render(
      `<style>.box::before { content: url("/icons/check.svg"); }</style><span role="checkbox" class="box" data-target></span>`,
    );
    expect(readIcon(checked, new Map(), undefined, () => false)).toBeUndefined();
  });
});

describe("an SVG's shape", () => {
  const svg = (inner: string, attributes = "") =>
    buttonAround(`<svg viewBox="0 0 24 24" ${attributes}>${inner}</svg>`);

  it("is the same whatever colours it, sizes it or labels it", async () => {
    const plain = readIcon(await svg(`<path d="M6 9l6 6 6-6"/>`));
    const dressed = await svg(
      `<title>Expand</title><path d="M6 9l6 6 6-6" fill="none" stroke="#c00" stroke-width="1.5" class="stroke-current" style="opacity: .8"/>`,
      `width="32" height="32" class="h-8 w-8 text-red-500" fill="none" aria-label="Expand"`,
    );
    expect(readIcon(dressed)).toBe(plain);
  });

  it("is the same when a formatter breaks a long path over lines, at one of its spaces", async () => {
    const oneLine = readIcon(await svg(`<path d="M6 17V11a6 6 0 0 1 12 0v6l2 2H4z"/>`));
    const broken = await svg(`<path d="M6 17V11a6 6 0 0 1
          12 0v6l2 2H4z"/>`);
    expect(readIcon(broken)).toBe(oneLine);
  });

  it("tells a chevron from the same path turned to point the other way", async () => {
    const down = readIcon(await svg(`<path d="M6 9l6 6 6-6"/>`));
    const up = readIcon(await svg(`<path d="M6 9l6 6 6-6" transform="rotate(180 12 12)"/>`));
    expect(up).not.toBe(down);
  });

  it("tells shapes apart that are drawn without a path", async () => {
    const circle = readIcon(await svg(`<circle cx="12" cy="12" r="9"/>`));
    const square = readIcon(await svg(`<rect x="3" y="3" width="18" height="18" rx="2"/>`));
    const cross = readIcon(
      await svg(`<line x1="4" y1="4" x2="20" y2="20"/><line x1="20" y1="4" x2="4" y2="20"/>`),
    );
    const triangle = readIcon(await svg(`<polygon points="12 3 21 21 3 21"/>`));
    expect(new Set([circle, square, cross, triangle]).size).toBe(4);
    expect([circle, square, cross, triangle]).not.toContain(undefined);
  });

  it("is read from its first 2,000 characters, so a chart costs no more than an icon", async () => {
    // A line chart is an inline SVG too, and its path can run to 50,000
    // characters.
    const line = (points: number) =>
      Array.from({ length: points }, (_, i) => `L${i * 3} ${(i * 37) % 200}`).join(" ");
    const chart = readIcon(await svg(`<path d="M0 0 ${line(2000)}"/>`));
    const longer = readIcon(await svg(`<path d="M0 0 ${line(2000)} L9 9"/><circle r="4"/>`));
    const another = readIcon(await svg(`<path d="M5 5 ${line(2000)}"/>`));
    expect(longer).toBe(chart);
    expect(another).not.toBe(chart);
  });
});

describe("the icon as a signal", () => {
  const iconOf = (element: Element) => readSignals(element, {}).icon;

  it("is the icon of a button that shows nothing else", async () => {
    expect(iconOf(await buttonAround(bell))).toBe("0dde8956");
  });

  it("is kept for a candidate named only by its aria-label, which shows nothing else either", async () => {
    // Capture drops it for one with a name (capture.ts). A candidate keeps
    // it, so a button labelled after capture still matches by its icon.
    const labelled = await render(
      `<button aria-label="Notifications" data-target>${bell}</button>`,
    );
    expect(iconOf(labelled)).toBe("0dde8956");
  });

  it("is none for a button with text beside its icon, which its text tells", async () => {
    expect(iconOf(await buttonAround(`${bell} Notifications`))).toBeUndefined();
  });

  it("is none for a button whose label only a screen reader gets, as Flowbite's bell", async () => {
    // .sr-only clips the text to a pixel. It is still the button's text.
    const srOnly = `<span style="position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0)">View notifications</span>`;
    expect(iconOf(await buttonAround(`${srOnly}${bell}`))).toBeUndefined();
  });

  it("is none for a table row whose text comes after an empty cell and its icon", async () => {
    // The text check stops at the first character on screen (text.ts), which
    // here is in the row's fourth cell.
    const row = await render(`
      <table><tbody><tr data-target>
        <td><input type="checkbox"></td><td><button>${bell}</button></td><td> </td><td>INV-204</td>
      </tr></tbody></table>`);
    expect(readIcon(row)).toBe("0dde8956");
    expect(iconOf(row)).toBeUndefined();
  });

  it("is the icon a button draws itself with a stylesheet, where it holds none and shows no text", async () => {
    const css = `<style>.bell-btn { width: 24px; height: 24px; background: url("/icons/bell.svg"); } .bell-btn::after { content: ""; }</style>`;
    expect(iconOf(await render(`${css}<button class="bell-btn" data-target></button>`))).toBe(
      "bell",
    );
    // A link may draw its own too. Text beside it tells it instead.
    expect(iconOf(await render(`${css}<a href="#" class="bell-btn" data-target></a>`))).toBe(
      "bell",
    );
    expect(
      iconOf(await render(`${css}<button class="bell-btn" data-target>Alerts</button>`)),
    ).toBeUndefined();
  });

  it("is none for an element with no role that draws one, as a span inside a button does", async () => {
    // The button holds it, and the span isn't what a guide points at: were
    // it to show the same icon, it would come within the margin of the button.
    const css = `<style>.glyph::before { content: "\\e003"; }</style>`;
    const span = await render(
      `${css}<button><span class="glyph search" data-target></span></button>`,
    );
    expect(iconOf(span)).toBeUndefined();
    expect(iconOf(span.parentElement ?? span)).toBe("glyph search");
  });

  it("is kept beside a tooltip nobody can see yet", async () => {
    const tooltip = `<span style="display: none">Notifications</span>`;
    expect(iconOf(await buttonAround(`${bell}${tooltip}`))).toBe("0dde8956");
  });

  it("is none for a column that holds one icon button among its cards", async () => {
    // Semantic UI's inbox: the Add users button, then two cards of text. The
    // column holds exactly one icon, the button's. Were it to show it, it
    // would match the button's fingerprint on 8 points of 9.
    const column = await render(`
      <div class="twelve wide column" data-target>
        <div class="ui icon button"><i class="add icon"></i></div>
        <div class="ui cards"><div class="card">Elliot Fu</div><div class="card">Jenny Hess</div></div>
      </div>`);
    expect(readIcon(column)).toBe("add icon");
    expect(iconOf(column)).toBeUndefined();
  });
});
