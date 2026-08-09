/**
 * Polite HTTP helper shared by the enrichment client and (later) portal adapters.
 * Uses Node's built-in fetch. Enforces a timeout, a contact User-Agent, and
 * bounded exponential backoff that honours Retry-After.
 */

export interface FetchOptions {
  timeoutMs?: number;
  headers?: Record<string, string>;
  /** Max retry attempts on 429/5xx/network error. */
  retries?: number;
  userAgent?: string;
  /** Parsed as JSON when true (default), else returns text. */
  json?: boolean;
}

const DEFAULT_UA =
  process.env.UK_PROPERTY_UA ??
  `uk-property-mcp/0.1 (personal use; contact: ${process.env.UK_PROPERTY_CONTACT ?? "unset"})`;

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly url: string,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function politeFetch<T = unknown>(url: string, opts: FetchOptions = {}): Promise<T> {
  const {
    timeoutMs = 20_000,
    headers = {},
    retries = 3,
    userAgent = DEFAULT_UA,
    json = true,
  } = opts;

  let attempt = 0;
  let lastErr: unknown;

  while (attempt <= retries) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": userAgent, Accept: json ? "application/json" : "text/*", ...headers },
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (res.status === 429 || res.status >= 500) {
        const retryAfter = Number(res.headers.get("retry-after"));
        const backoff = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2 ** attempt * 500;
        if (attempt < retries) {
          await sleep(backoff);
          attempt++;
          continue;
        }
        throw new HttpError(res.status, url, `${res.status} after ${retries} retries`);
      }

      if (!res.ok) throw new HttpError(res.status, url, `${res.status} ${res.statusText}`);

      return (json ? await res.json() : await res.text()) as T;
    } catch (err) {
      lastErr = err;
      // Retry transient network/timeout errors; rethrow HttpErrors we already classified.
      if (err instanceof HttpError) throw err;
      if (attempt < retries) {
        await sleep(2 ** attempt * 500);
        attempt++;
        continue;
      }
      break;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

/** SPARQL SELECT helper for the Land Registry endpoint. */
export async function sparqlSelect(
  endpoint: string,
  query: string,
  opts: FetchOptions = {},
): Promise<Array<Record<string, { value: string; type: string }>>> {
  const url = `${endpoint}?query=${encodeURIComponent(query)}`;
  const body = await politeFetch<{ results?: { bindings?: Array<Record<string, { value: string; type: string }>> } }>(
    url,
    { ...opts, headers: { Accept: "application/sparql-results+json", ...(opts.headers ?? {}) }, json: true },
  );
  return body.results?.bindings ?? [];
}
