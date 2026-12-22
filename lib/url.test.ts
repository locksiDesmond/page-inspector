import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

vi.mock("node:dns/promises", () => ({ lookup: vi.fn() }));

import { lookup } from "node:dns/promises";
import { InspectError } from "./errors";
import { assertPublicHost, isPrivateAddress, normalizeUrl } from "./url";

const mockLookup = lookup as unknown as Mock;

function codeOf(fn: () => unknown) {
  try {
    fn();
  } catch (error) {
    return (error as InspectError).code;
  }
}

describe("normalizeUrl", () => {
  it("adds https:// when the scheme is missing", () => {
    expect(normalizeUrl("  example.com/about \n").href).toBe(
      "https://example.com/about",
    );
  });

  it("keeps http", () => {
    expect(normalizeUrl("http://example.com").protocol).toBe("http:");
  });

  it("treats host:port as a host, not a scheme", () => {
    expect(normalizeUrl("example.com:8080").href).toBe(
      "https://example.com:8080/",
    );
  });

  it("rejects empty input", () => {
    expect(codeOf(() => normalizeUrl("   "))).toBe("EMPTY_URL");
  });

  it("rejects non-web schemes", () => {
    for (const url of [
      "ftp://x.com",
      "file:///etc/passwd",
      "mailto:a@b.com",
      "javascript:alert(1)",
    ]) {
      expect(codeOf(() => normalizeUrl(url))).toBe("UNSUPPORTED_PROTOCOL");
    }
  });

  it("rejects malformed URLs", () => {
    expect(codeOf(() => normalizeUrl("http://exa mple.com"))).toBe(
      "INVALID_URL",
    );
  });

  it("rejects URLs with credentials", () => {
    expect(codeOf(() => normalizeUrl("http://user:pass@example.com"))).toBe(
      "INVALID_URL",
    );
    expect(codeOf(() => normalizeUrl("someone@example.com"))).toBe("INVALID_URL");
  });

  it("rejects URLs over 2048 characters", () => {
    const long = "https://example.com/" + "a".repeat(2048);
    expect(codeOf(() => normalizeUrl(long))).toBe("INVALID_URL");
  });
});

describe("isPrivateAddress", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "fd00::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    "::7f00:1",
    "64:ff9b::a9fe:a9fe",
    "2002:a9fe:a9fe::",
    "2001:0:4136:e378:8000:63bf:3fff:fdd2",
    "fec0::1",
    "ff02::1",
    "100::1",
    "2001:db8::1",
  ])("flags %s as private", (ip) => {
    expect(isPrivateAddress(ip)).toBe(true);
  });

  it.each(["93.184.216.34", "8.8.8.8", "2606:4700::1111", "2001:4860:4860::8888"])(
    "allows %s",
    (ip) => {
      expect(isPrivateAddress(ip)).toBe(false);
    },
  );
});

describe("assertPublicHost", () => {
  beforeEach(() => {
    mockLookup.mockReset();
  });

  it("resolves for a public host", async () => {
    mockLookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    await expect(assertPublicHost("example.com")).resolves.toBeUndefined();
  });

  it("blocks a host if any resolved address is private", async () => {
    mockLookup.mockResolvedValue([
      { address: "93.184.216.34", family: 4 },
      { address: "10.0.0.1", family: 4 },
    ]);
    await expect(assertPublicHost("sneaky.example")).rejects.toMatchObject({
      code: "BLOCKED_HOST",
    });
  });

  it("maps an unknown domain to DNS_NOT_FOUND", async () => {
    mockLookup.mockRejectedValue(
      Object.assign(new Error("not found"), { code: "ENOTFOUND" }),
    );
    await expect(assertPublicHost("nope.invalid")).rejects.toMatchObject({
      code: "DNS_NOT_FOUND",
    });
  });

  it.each(["http://[::1]/", "http://2130706433/", "http://0x7f.1/"])(
    "blocks the disguised IP literal %s without a DNS lookup",
    async (url) => {
      await expect(
        assertPublicHost(normalizeUrl(url).hostname),
      ).rejects.toMatchObject({ code: "BLOCKED_HOST" });
      expect(mockLookup).not.toHaveBeenCalled();
    },
  );
});
