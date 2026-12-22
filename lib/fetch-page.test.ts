import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("node:dns/promises", () => ({
  lookup: vi.fn(async (host: string) => [
    { address: host === "internal.test" ? "10.0.0.5" : "93.184.216.34", family: 4 },
  ]),
}));

import { InspectError, toInspectError } from "./errors";
import { fetchPage, MAX_BYTES } from "./fetch-page";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const encode = (text: string) => new TextEncoder().encode(text);

function htmlResponse(body: BodyInit | null, init: ResponseInit = {}) {
  return new Response(body, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8" },
    ...init,
  });
}

function redirect(location: string, status = 301) {
  return new Response(null, { status, headers: { location } });
}

function streamOf(...chunks: Uint8Array[]) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
}

const example = () => new URL("https://example.com/");

describe("fetchPage", () => {
  it("returns the html and the final URL", async () => {
    fetchMock.mockResolvedValueOnce(htmlResponse("<title>Hi</title>"));

    const page = await fetchPage(example());

    expect(page.html).toContain("Hi");
    expect(page.finalUrl).toBe("https://example.com/");
    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(URL),
      expect.objectContaining({ redirect: "manual" }),
    );
  });

  it("follows a relative redirect", async () => {
    fetchMock
      .mockResolvedValueOnce(redirect("/new"))
      .mockResolvedValueOnce(htmlResponse("<title>New</title>"));

    const page = await fetchPage(example());

    expect(page.finalUrl).toBe("https://example.com/new");
  });

  it("stops after 5 redirects", async () => {
    fetchMock.mockImplementation(async () => redirect("/loop", 302));

    await expect(fetchPage(example())).rejects.toMatchObject({
      code: "TOO_MANY_REDIRECTS",
    });
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });

  it("blocks redirects to private hosts", async () => {
    fetchMock.mockResolvedValueOnce(redirect("http://internal.test/", 302));

    await expect(fetchPage(example())).rejects.toMatchObject({
      code: "BLOCKED_HOST",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports HTTP errors with the status", async () => {
    fetchMock.mockResolvedValueOnce(
      htmlResponse("missing", { status: 404, statusText: "Not Found" }),
    );

    await expect(fetchPage(example())).rejects.toMatchObject({
      code: "HTTP_ERROR",
      message: "The page returned 404 Not Found.",
    });
  });

  it("hints at bot blocking on 403", async () => {
    fetchMock.mockResolvedValueOnce(
      htmlResponse("denied", { status: 403, statusText: "Forbidden" }),
    );

    await expect(fetchPage(example())).rejects.toMatchObject({
      code: "HTTP_ERROR",
      message: expect.stringContaining("blocking automated requests"),
    });
  });

  it("rejects responses that are not HTML", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("%PDF-1.7", { headers: { "content-type": "application/pdf" } }),
    );

    await expect(fetchPage(example())).rejects.toMatchObject({
      code: "NOT_HTML",
      message: expect.stringContaining("application/pdf"),
    });
  });

  it("accepts a response with no content-type", async () => {
    // A Uint8Array body, unlike a string body, gets no default content-type.
    fetchMock.mockResolvedValueOnce(new Response(encode("<title>x</title>")));

    await expect(fetchPage(example())).resolves.toMatchObject({
      html: "<title>x</title>",
    });
  });

  it("rejects a declared content-length over the cap", async () => {
    fetchMock.mockResolvedValueOnce(
      htmlResponse("small", {
        headers: { "content-type": "text/html", "content-length": "3000000" },
      }),
    );

    await expect(fetchPage(example())).rejects.toMatchObject({
      code: "TOO_LARGE",
    });
  });

  it("rejects a streamed body over the cap", async () => {
    fetchMock.mockResolvedValueOnce(
      htmlResponse(streamOf(new Uint8Array(MAX_BYTES), new Uint8Array(1))),
    );

    await expect(fetchPage(example())).rejects.toMatchObject({
      code: "TOO_LARGE",
    });
  });

  it("decodes the charset from the content-type", async () => {
    const body = new Uint8Array([
      ...encode("<title>caf"),
      0xe9,
      ...encode("</title>"),
    ]);
    fetchMock.mockResolvedValueOnce(
      htmlResponse(body, {
        headers: { "content-type": "text/html; charset=windows-1252" },
      }),
    );

    const page = await fetchPage(example());

    expect(page.html).toBe("<title>café</title>");
  });

  it("times out when the body stalls", async () => {
    const stalled = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.error(new DOMException("The operation timed out.", "TimeoutError"));
      },
    });
    fetchMock.mockResolvedValueOnce(htmlResponse(stalled));

    await expect(fetchPage(example())).rejects.toMatchObject({
      code: "TIMEOUT",
    });
  });
});

describe("toInspectError", () => {
  const networkError = (code: string) =>
    Object.assign(new TypeError("fetch failed"), { cause: { code } });

  it("maps a timeout", () => {
    const timeout = new DOMException("The operation timed out.", "TimeoutError");
    expect(toInspectError(timeout).code).toBe("TIMEOUT");
  });

  it.each([
    ["ENOTFOUND", "DNS_NOT_FOUND"],
    ["EAI_AGAIN", "DNS_NOT_FOUND"],
    ["ECONNREFUSED", "CONNECTION_REFUSED"],
    ["UND_ERR_CONNECT_TIMEOUT", "TIMEOUT"],
    ["ETIMEDOUT", "TIMEOUT"],
    ["CERT_HAS_EXPIRED", "TLS_ERROR"],
    ["ERR_TLS_CERT_ALTNAME_INVALID", "TLS_ERROR"],
    ["UNABLE_TO_VERIFY_LEAF_SIGNATURE", "TLS_ERROR"],
    ["UNABLE_TO_GET_ISSUER_CERT_LOCALLY", "TLS_ERROR"],
    ["INVALID_CA", "TLS_ERROR"],
  ])("maps a %s network error to %s", (cause, code) => {
    expect(toInspectError(networkError(cause)).code).toBe(code);
  });

  it("returns an InspectError unchanged", () => {
    const error = new InspectError("NOT_HTML");
    expect(toInspectError(error)).toBe(error);
  });

  it("falls back to UNREACHABLE", () => {
    expect(toInspectError(new Error("boom")).code).toBe("UNREACHABLE");
  });
});
