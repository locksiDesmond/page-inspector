import { analyzeHtml } from "@/lib/analyze";
import { InspectError, toInspectError } from "@/lib/errors";
import { fetchPage } from "@/lib/fetch-page";
import { normalizeUrl } from "@/lib/url";

// DNS lookups and the SSRF check need Node APIs, not the edge runtime.
export const runtime = "nodejs";
// The page fetch alone can take up to 10 seconds.
export const maxDuration = 20;

export async function POST(request: Request): Promise<Response> {
  try {
    const body = await readJson(request);
    const url = normalizeUrl(typeof body?.url === "string" ? body.url : "");
    const page = await fetchPage(url);

    return Response.json({ url: page.finalUrl, ...analyzeHtml(page.html) });
  } catch (error) {
    if (!(error instanceof InspectError)) console.error(error);
    const { code, message, status } = toInspectError(error);
    return Response.json({ error: { code, message } }, { status });
  }
}

async function readJson(request: Request): Promise<{ url?: unknown } | null> {
  try {
    return await request.json();
  } catch {
    throw new InspectError("INVALID_URL");
  }
}
