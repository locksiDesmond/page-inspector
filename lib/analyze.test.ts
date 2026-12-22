import { describe, expect, it } from "vitest";
import { analyzeHtml } from "./analyze";

const page = (head: string, body: string) =>
  `<!doctype html><html><head>${head}</head><body>${body}</body></html>`;

describe("analyzeHtml", () => {
  it("collapses whitespace in the title", () => {
    expect(analyzeHtml(page("<title>  Hello\n  World </title>", "")).title).toBe(
      "Hello World",
    );
  });

  it("returns null for a missing or empty title", () => {
    expect(analyzeHtml(page("", "")).title).toBeNull();
    expect(analyzeHtml(page("<title> </title>", "")).title).toBeNull();
  });

  it("ignores a <title> inside inline SVG", () => {
    expect(
      analyzeHtml(page("", "<svg><title>icon</title></svg>")).title,
    ).toBeNull();
  });

  it("finds the title when the parser closes <head> early", () => {
    const html =
      "<!doctype html><html><head><my-widget></my-widget><title>Late title</title></head><body></body></html>";
    expect(analyzeHtml(html).title).toBe("Late title");
  });

  it("reads the meta description case-insensitively", () => {
    const html = page('<meta name="Description" content="  Best jollof in Lagos ">', "");
    expect(analyzeHtml(html).description).toBe("Best jollof in Lagos");
  });

  it("returns null for a missing or empty description", () => {
    expect(analyzeHtml(page("", "")).description).toBeNull();
    expect(
      analyzeHtml(page('<meta name="description" content="">', "")).description,
    ).toBeNull();
  });

  it("counts H1 headings", () => {
    const html = page("", "<h1>a</h1><section><h1>b</h1></section><h2>c</h2>");
    expect(analyzeHtml(html).h1Count).toBe(2);
  });

  it("ignores H1s inside <template>", () => {
    const html = page("", "<h1>a</h1><template><h1>b</h1></template>");
    expect(analyzeHtml(html).h1Count).toBe(1);
  });

  it("counts visible words only", () => {
    const html = page(
      "<title>Not counted</title>",
      "<p>Hello, world! — 2026</p>" +
        "<script>var a = 1</script><style>p { color: red }</style>" +
        "<noscript>enable js</noscript><template><p>hidden</p></template>" +
        '<img alt="not counted">',
    );
    expect(analyzeHtml(html).wordCount).toBe(3);
  });

  it("splits words across block elements", () => {
    const html = page("", "<p>one</p><p>two</p><ul><li>three</li></ul>");
    expect(analyzeHtml(html).wordCount).toBe(3);
  });

  it("counts words in other languages", () => {
    expect(analyzeHtml(page("", "<p>Ẹ káàbọ̀ sí Èkó</p>")).wordCount).toBe(4);
  });
});
