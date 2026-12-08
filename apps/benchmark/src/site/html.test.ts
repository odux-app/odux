import { describe, expect, it } from "vitest";
import { count, html } from "./html.ts";

describe("html", () => {
  it("escapes the text put into it, which can come from a page we didn't write", () => {
    const name = `<img src=x onerror="alert('x')"> & co`;
    expect(html`<td>${name}</td>`.html).toBe(
      "<td>&lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt; &amp; co</td>",
    );
  });

  it("keeps markup made by html as it is, and drops false, null and undefined", () => {
    const inner = html`<b>${"a<b"}</b>`;
    expect(html`<p>${inner}${false}${null}${undefined}${[inner, " "]}</p>`.html).toBe(
      "<p><b>a&lt;b</b><b>a&lt;b</b> </p>",
    );
  });

  it("writes counts with a comma every three digits", () => {
    expect(html`${14158}`.html).toBe("14,158");
    expect(count(0)).toBe("0");
  });
});
