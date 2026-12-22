import * as cheerio from "cheerio";

export type PageReport = {
  title: string | null;
  description: string | null;
  h1Count: number;
  wordCount: number;
};

const INVISIBLE = "script, style, noscript";

export function analyzeHtml(html: string): PageReport {
  const $ = cheerio.load(html);
  // <template> content is inert and never shown. It hangs off its own fragment
  // root, so descendant selectors like "template h1" can't reach it.
  $("template").remove();

  return {
    // Inline SVG icons can carry a <title> of their own.
    title: clean($("title").not("svg title").first().text()),
    description: clean($('meta[name="description" i]').attr("content")),
    h1Count: $("h1").length,
    wordCount: countWords($),
  };
}

function clean(text: string | undefined): string | null {
  const collapsed = text?.replace(/\s+/g, " ").trim();
  return collapsed || null;
}

function countWords($: cheerio.CheerioAPI): number {
  const body = $("body").clone();
  body.find(INVISIBLE).remove();

  // .text() would glue "<p>one</p><p>two</p>" into "onetwo", so join the
  // individual text nodes with spaces instead.
  const text = body
    .find("*")
    .addBack()
    .contents()
    .filter((_, node) => node.type === "text")
    .map((_, node) => $(node).text())
    .get()
    .join(" ");

  return text
    .split(/\s+/)
    .filter((token) => /[\p{L}\p{N}]/u.test(token)).length;
}
