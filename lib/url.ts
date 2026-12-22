import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { InspectError } from "./errors";

const MAX_URL_LENGTH = 2048;

// Loopback, private, link-local (includes the 169.254.169.254 cloud metadata
// endpoint), carrier-grade NAT, benchmarking, multicast and reserved ranges.
// IPv6 forms that wrap an IPv4 address (IPv4-compatible, NAT64, 6to4, Teredo)
// are blocked outright rather than unpacked.
const privateRanges = new BlockList();
const ipv4Ranges: [string, number][] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];
const ipv6Ranges: [string, number][] = [
  ["::", 96],
  ["64:ff9b::", 96],
  ["64:ff9b:1::", 48],
  ["100::", 64],
  ["2001::", 32],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["fc00::", 7],
  ["fe80::", 10],
  ["fec0::", 10],
  ["ff00::", 8],
];
for (const [network, prefix] of ipv4Ranges) {
  privateRanges.addSubnet(network, prefix, "ipv4");
}
for (const [network, prefix] of ipv6Ranges) {
  privateRanges.addSubnet(network, prefix, "ipv6");
}

export function normalizeUrl(input: string): URL {
  const trimmed = input.trim();
  if (!trimmed) throw new InspectError("EMPTY_URL");
  if (trimmed.length > MAX_URL_LENGTH) throw new InspectError("INVALID_URL");

  // A colon followed by a digit is a port ("example.com:8080"), not a scheme.
  const hasScheme = /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(trimmed);

  let url: URL;
  try {
    url = new URL(hasScheme ? trimmed : `https://${trimmed}`);
  } catch {
    throw new InspectError("INVALID_URL");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new InspectError("UNSUPPORTED_PROTOCOL");
  }
  // fetch refuses URLs with credentials, and "someone@example.com" is usually
  // a pasted email address.
  if (url.username || url.password) throw new InspectError("INVALID_URL");
  return url;
}

export function isPrivateAddress(ip: string): boolean {
  const family = isIP(ip);
  // Not an IP at all: refuse rather than guess.
  if (family === 0) return true;
  return privateRanges.check(ip, family === 6 ? "ipv6" : "ipv4");
}

export async function assertPublicHost(hostname: string): Promise<void> {
  // URL keeps the brackets on IPv6 hosts ("[::1]").
  const host = hostname.replace(/^\[|\]$/g, "");

  if (isIP(host)) {
    if (isPrivateAddress(host)) throw new InspectError("BLOCKED_HOST");
    return;
  }

  let addresses: { address: string }[];
  try {
    addresses = await lookup(host, { all: true });
  } catch {
    throw new InspectError("DNS_NOT_FOUND");
  }

  if (addresses.some(({ address }) => isPrivateAddress(address))) {
    throw new InspectError("BLOCKED_HOST");
  }
}
