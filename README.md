# Page Inspector

Paste a URL and it shows the page's title, meta description, how many H1 headings it has and how many words it contains. If the URL is bad or the site can't be reached, it tells you why in plain words.

Live: https://page-inspector-azure.vercel.app

## Running it locally

Needs Node 22 or later.

```bash
npm install
npm run dev    # http://localhost:3000
npm test       # unit tests
```

## How it works

The page posts the URL to `POST /api/analyze`, and the route does three things:

1. `lib/url.ts` normalises the URL. It adds `https://` if you left it off and refuses anything that isn't http or https.
2. `lib/fetch-page.ts` fetches the page on the server and checks every redirect hop against private network ranges.
3. `lib/analyze.ts` parses the HTML with cheerio and returns the four values as JSON.

Errors come back as `{ "error": { "code", "message" } }` with a matching status code, and the page shows the message as it is.

## Choices I made

The fetch has to happen on the server. A browser can't read another site's HTML because of CORS, so a client-only version would fail on almost every URL.

A server that fetches any URL you hand it is an SSRF risk. Someone could point it at `localhost`, an internal service or the cloud metadata address `169.254.169.254`. So before every request, including each redirect, I resolve the hostname and refuse loopback, private, link-local and reserved ranges. I follow redirects by hand (`redirect: "manual"`) for exactly that reason, because letting `fetch` follow them would skip the check. Tricks like `http://2130706433/` or `http://0x7f.1/` don't get through either, since the URL parser turns them into `127.0.0.1` before the check runs. IPv6 forms that wrap an IPv4 address (NAT64, 6to4, Teredo) are blocked outright instead of unpacked.

I picked cheerio over jsdom or a headless browser. It only parses HTML, it never runs the page's scripts, and it's small enough to sit comfortably in a serverless function.

The limits are 10 seconds for the fetch, from the first request to the last byte of the body, then 5 redirects and 2 MB of HTML. They stop one slow or huge page from tying up a function, and real pages fit well inside them.

For the word count I take the text of `<body>`, skip `script`, `style`, `noscript` and `template`, and count the whitespace-separated tokens that contain at least one letter or digit. A stray dash or pipe isn't a word, and words in other scripts count properly, Yoruba with tone marks included. Alt text and the `<title>` aren't counted.

Whitespace in the title and description is collapsed, and an empty tag counts as missing. Only the `<title>` inside `<head>` is used, because inline SVG icons often carry a `<title>` of their own.

The input is `type="text"`, not `type="url"`. The browser's built-in URL validation would reject `example.com` without the scheme, and that's how most people paste.

The UI is one client component with a CSS module, no UI library. The look borrows from portfolio sites: a big headline, one rounded search field, and the result as a card with the numbers set large. Every text colour passes WCAG AA contrast.

The SEO notes under a result (missing title, missing description, no H1 or more than one) weren't asked for. They felt like the obvious next question once you have the numbers.

## Errors

| Code | When | Status |
| --- | --- | --- |
| `EMPTY_URL` | Nothing was entered | 400 |
| `INVALID_URL` | It can't be parsed, it's over 2048 characters, or it contains a username or password | 400 |
| `UNSUPPORTED_PROTOCOL` | `ftp:`, `file:`, `mailto:`, `javascript:` and so on | 400 |
| `BLOCKED_HOST` | It points to a private or local address | 400 |
| `DNS_NOT_FOUND` | The domain doesn't exist | 502 |
| `CONNECTION_REFUSED` | Nothing is listening | 502 |
| `TLS_ERROR` | The certificate is invalid, expired or missing part of its chain | 502 |
| `TIMEOUT` | No full response within 10 seconds | 504 |
| `HTTP_ERROR` | The page returned a 4xx or 5xx. 401, 403 and 429 add a hint that the site may block bots | 502 |
| `TOO_MANY_REDIRECTS` | More than 5 redirects | 502 |
| `NOT_HTML` | A PDF, image, JSON and so on | 422 |
| `TOO_LARGE` | Over 2 MB | 422 |
| `UNREACHABLE` | Any other network failure | 502 |

## Tests

`npm test` runs 81 unit tests covering URL validation, the SSRF guard, fetching (redirects, size limits, charsets, timeouts), the HTML analysis and the API route. `fetch` and DNS are mocked, so the suite runs offline in under a second.

## Known limitations

- Pages that build their content with JavaScript, like many single-page apps, come back nearly empty. I read the HTML the server sends and don't run scripts.
- There's a small DNS rebinding window. I resolve the hostname to check it, then `fetch` resolves it again to connect, so a hostile DNS server could answer differently the second time.
- The charset comes from the `Content-Type` header only. A non-UTF-8 page that declares its charset only in `<meta charset>` may show garbled characters.
- Text split by inline tags, like `<b>Hel</b>lo`, counts as two words.
- Text hidden with CSS or the `hidden` attribute still counts, because I don't compute styles.
- The DNS check before each hop runs outside the 10-second timer, so a very slow resolver can stretch a request a little past it.
- Some sites block automated requests with a Cloudflare challenge or a 403. The tool reports that instead of trying to get around it.

## What I'd do next

- Pin the connection to the IP I checked, using an undici `Agent` with a custom `connect.lookup`. That closes the rebinding gap.
- Rate-limit the API, since right now it's an open fetch proxy.
- Offer an optional headless render with Playwright for JavaScript-heavy pages.
- Cache results per URL for a few minutes.
- Add the checks SEO people usually ask for next: canonical URL, robots meta, Open Graph tags, title and description length.
- Accept a list of URLs and export the results as CSV.
- Add a Playwright end-to-end test for the main flow.
