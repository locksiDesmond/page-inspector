import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("node:dns/promises", () => ({
  lookup: vi.fn(async (host: string) => [
    { address: host === "localhost" ? "127.0.0.1" : "93.184.216.34", family: 4 },
  ]),
}));

import { POST } from "./route";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const post = (body: string) =>
  POST(new Request("http://localhost/api/analyze", { method: "POST", body }));

describe("POST /api/analyze", () => {
  it("returns the page report", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        '<html><head><title>Example Domain</title><meta name="description" content="For docs"></head>' +
          "<body><h1>Hi</h1><p>there</p></body></html>",
        { headers: { "content-type": "text/html" } },
      ),
    );

    const response = await post('{"url":"example.com"}');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      url: "https://example.com/",
      title: "Example Domain",
      description: "For docs",
      h1Count: 1,
      wordCount: 2,
    });
  });

  it("returns 400 EMPTY_URL when the url is missing", async () => {
    const response = await post("{}");

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("EMPTY_URL");
  });

  it("returns 400 INVALID_URL for a body that isn't JSON", async () => {
    const response = await post("nope");

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("INVALID_URL");
  });

  it("returns 400 BLOCKED_HOST for localhost without fetching it", async () => {
    const response = await post('{"url":"localhost:3000"}');

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("BLOCKED_HOST");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 502 when the page itself errors", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("missing", { status: 404, statusText: "Not Found" }),
    );

    const response = await post('{"url":"example.com/missing"}');

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      error: { code: "HTTP_ERROR", message: "The page returned 404 Not Found." },
    });
  });
});
