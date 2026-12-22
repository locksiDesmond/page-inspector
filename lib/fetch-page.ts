import { InspectError, toInspectError } from "./errors";
import { assertPublicHost } from "./url";

export const TIMEOUT_MS = 10_000;
export const MAX_REDIRECTS = 5;
export const MAX_BYTES = 2 * 1024 * 1024;

const HTML_TYPES = ["text/html", "application/xhtml+xml"];
const BOT_BLOCK_STATUSES = [401, 403, 429];
const HEADERS = {
  "user-agent":
    "PageInspector/1.0 (+https://github.com/locksiDesmond/page-inspector)",
  accept: "text/html,application/xhtml+xml",
};

export async function fetchPage(
  url: URL,
): Promise<{ html: string; finalUrl: string }> {
  try {
    // One signal for the whole request, so a slow body times out too.
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    let current = url;

    for (let redirects = 0; ; redirects++) {
      // Checked on every hop: a public page can redirect to a private address.
      await assertPublicHost(current.hostname);
      const response = await fetch(current, {
        redirect: "manual",
        signal,
        headers: HEADERS,
      });

      const location = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && location) {
        // Frees the connection; a redirect body is never read.
        await response.body?.cancel();
        if (redirects === MAX_REDIRECTS) {
          throw new InspectError("TOO_MANY_REDIRECTS");
        }
        current = new URL(location, current);
        if (current.protocol !== "http:" && current.protocol !== "https:") {
          throw new InspectError("UNSUPPORTED_PROTOCOL");
        }
        continue;
      }

      assertUsable(response);
      return { html: await readBody(response), finalUrl: current.href };
    }
  } catch (error) {
    throw toInspectError(error);
  }
}

function assertUsable(response: Response) {
  if (!response.ok) {
    const status = `${response.status} ${response.statusText}`.trim();
    const hint = BOT_BLOCK_STATUSES.includes(response.status)
      ? " The site may be blocking automated requests."
      : "";
    throw new InspectError("HTTP_ERROR", `The page returned ${status}.${hint}`);
  }

  const mediaType = response.headers
    .get("content-type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();
  if (mediaType && !HTML_TYPES.includes(mediaType)) {
    throw new InspectError(
      "NOT_HTML",
      `That URL isn't a web page (it returned ${mediaType}).`,
    );
  }

  if (Number(response.headers.get("content-length")) > MAX_BYTES) {
    throw new InspectError("TOO_LARGE");
  }
}

async function readBody(response: Response): Promise<string> {
  if (!response.body) return "";

  // content-length can be missing or wrong, so count the bytes as they arrive.
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new InspectError("TOO_LARGE");
    }
    chunks.push(value);
  }

  return decoderFor(response.headers.get("content-type")).decode(
    Buffer.concat(chunks),
  );
}

function decoderFor(contentType: string | null): TextDecoder {
  const charset = contentType?.match(/charset=["']?([\w-]+)/i)?.[1];
  try {
    return new TextDecoder(charset ?? "utf-8");
  } catch {
    return new TextDecoder("utf-8");
  }
}
