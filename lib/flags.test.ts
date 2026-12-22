import { describe, expect, it } from "vitest";
import type { PageReport } from "./analyze";
import { getFlags } from "./flags";

const healthy: PageReport = {
  title: "Home",
  description: "A page about things",
  h1Count: 1,
  wordCount: 120,
};

describe("getFlags", () => {
  it("returns nothing for a healthy page", () => {
    expect(getFlags(healthy)).toEqual([]);
  });

  it("flags a missing title, description and H1", () => {
    expect(
      getFlags({ ...healthy, title: null, description: null, h1Count: 0 }),
    ).toEqual(["Missing <title> tag", "Missing meta description", "No H1 heading"]);
  });

  it("flags more than one H1", () => {
    expect(getFlags({ ...healthy, h1Count: 3 })).toEqual([
      "3 H1 headings (one is usually best)",
    ]);
  });
});
