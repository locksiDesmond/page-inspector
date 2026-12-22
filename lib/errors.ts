export type ErrorCode =
  | "EMPTY_URL"
  | "INVALID_URL"
  | "UNSUPPORTED_PROTOCOL"
  | "BLOCKED_HOST"
  | "DNS_NOT_FOUND"
  | "CONNECTION_REFUSED"
  | "TIMEOUT"
  | "TLS_ERROR"
  | "HTTP_ERROR"
  | "TOO_MANY_REDIRECTS"
  | "NOT_HTML"
  | "TOO_LARGE"
  | "UNREACHABLE";

const ERRORS: Record<ErrorCode, { status: number; message: string }> = {
  EMPTY_URL: { status: 400, message: "Enter a URL to inspect." },
  INVALID_URL: {
    status: 400,
    message: "That doesn't look like a valid URL. Try something like example.com.",
  },
  UNSUPPORTED_PROTOCOL: {
    status: 400,
    message: "Only http and https URLs are supported.",
  },
  BLOCKED_HOST: {
    status: 400,
    message:
      "That address points to a private or local network, so it can't be inspected.",
  },
  DNS_NOT_FOUND: {
    status: 502,
    message: "Couldn't find that domain. Check the spelling.",
  },
  CONNECTION_REFUSED: { status: 502, message: "The site refused the connection." },
  TIMEOUT: {
    status: 504,
    message: "The site took longer than 10 seconds to respond.",
  },
  TLS_ERROR: {
    status: 502,
    message: "The site's security certificate couldn't be verified.",
  },
  HTTP_ERROR: { status: 502, message: "The page returned an error." },
  TOO_MANY_REDIRECTS: {
    status: 502,
    message: "The page redirected more than 5 times.",
  },
  NOT_HTML: { status: 422, message: "That URL isn't a web page." },
  TOO_LARGE: {
    status: 422,
    message: "The page is larger than 2 MB, so it wasn't analysed.",
  },
  UNREACHABLE: { status: 502, message: "Couldn't reach that site." },
};

export class InspectError extends Error {
  readonly code: ErrorCode;
  readonly status: number;

  constructor(code: ErrorCode, message?: string) {
    super(message ?? ERRORS[code].message);
    this.name = "InspectError";
    this.code = code;
    this.status = ERRORS[code].status;
  }
}

export function toInspectError(error: unknown): InspectError {
  if (error instanceof InspectError) return error;
  if (error instanceof Error && error.name === "TimeoutError") {
    return new InspectError("TIMEOUT");
  }

  // Node's fetch throws "TypeError: fetch failed" and puts the system error in `cause`.
  const code = (error as { cause?: { code?: unknown } } | null)?.cause?.code;
  if (typeof code !== "string") return new InspectError("UNREACHABLE");

  if (code === "ENOTFOUND" || code === "EAI_AGAIN") {
    return new InspectError("DNS_NOT_FOUND");
  }
  if (code === "ECONNREFUSED") return new InspectError("CONNECTION_REFUSED");
  if (code.includes("TIMEOUT") || code === "ETIMEDOUT") {
    return new InspectError("TIMEOUT");
  }
  // OpenSSL names: CERT_HAS_EXPIRED, UNABLE_TO_VERIFY_LEAF_SIGNATURE (an
  // incomplete chain), INVALID_CA, ERR_TLS_CERT_ALTNAME_INVALID and so on.
  if (/CERT|TLS|SSL|VERIFY|ISSUER|INVALID_CA/.test(code)) {
    return new InspectError("TLS_ERROR");
  }
  return new InspectError("UNREACHABLE");
}
