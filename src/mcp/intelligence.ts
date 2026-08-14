import type { LocationRef, PropertyKind, Transaction } from "../core/types.js";
import type { EnrichmentClient } from "../enrichment/client.js";
import { postcodesNear } from "../enrichment/sources/postcodes.js";

const POSTCODE_RE = /[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}/i;
const OUTCODE_RE = /^[A-Z]{1,2}\d[A-Z\d]?$/i;

/**
 * Pull a full postcode out of free text and normalise it to canonical form
 * (a single space before the 3-character incode, e.g. "LS6 3AA").
 */
export function extractPostcode(text: string): string | undefined {
  const m = text.match(POSTCODE_RE);
  if (!m) return undefined;
  const compact = m[0].toUpperCase().replace(/\s+/g, "");
  return `${compact.slice(0, -3)} ${compact.slice(-3)}`;
}

/** Pull a house number / name (PAON) from the start of an address line. */
export function extractPaon(address: string): string | undefined {
  const m = address.trim().match(/^(\d+[A-Za-z]?)\b/);
  return m ? m[1] : undefined;
}

/**
 * Pick the Land Registry sale to show against a listing, and say which kind it
 * is. Portal search rows usually carry no house number ("Cross Green Lane,
 * Leeds, LS9"), so most of the time the closest we can get is the most recent
 * sale in the same postcode: a comparable, not this home's own history. Only
 * claim "this-address" when the house number on the listing matches the one on
 * the deed.
 */
export function saleFor(
  address: string,
  transactions: Transaction[] | undefined,
):
  | { price: number; date: string; postcode?: string; match: "this-address" | "same-postcode" }
  | undefined {
  const txs = transactions ?? [];
  if (!txs.length) return undefined;
  const paon = extractPaon(address)?.toUpperCase();
  const exact = paon ? txs.find((t) => (t.paon ?? "").toUpperCase() === paon) : undefined;
  const tx = exact ?? txs[0]!;
  return {
    price: tx.price,
    date: tx.date,
    postcode: tx.postcode,
    match: exact ? "this-address" : "same-postcode",
  };
}

/**
 * Resolve free text to a LocationRef using open data only (no portal ids yet;
 * adapters add their portalRefs in Phase 3). Handles full postcodes, outcodes,
 * and place-name fallbacks.
 */
export async function resolveLocation(
  client: EnrichmentClient,
  query: string,
): Promise<LocationRef | undefined> {
  const q = query.trim();

  // Full postcode → precise centroid.
  const pc = extractPostcode(q);
  if (pc) {
    const info = await client.resolvePostcode(pc);
    if (info) {
      return {
        label: `${info.postcode}${info.adminDistrict ? `, ${info.adminDistrict}` : ""}`,
        kind: "postcode",
        outcodes: [info.outcode],
        centroid: info.centroid,
        portalRefs: {},
      };
    }
  }

  // Bare outcode (e.g. "SW11") → autocomplete a representative postcode for a centroid.
  if (OUTCODE_RE.test(q)) {
    const candidates = await client.autocomplete(q);
    const first = candidates[0];
    const info = first ? await client.resolvePostcode(first) : undefined;
    return {
      label: q.toUpperCase(),
      kind: "outcode",
      outcodes: [q.toUpperCase()],
      centroid: info?.centroid,
      portalRefs: {},
    };
  }

  // Place-name fallback: no geocode without a portal typeahead yet.
  return {
    label: q,
    kind: "town",
    portalRefs: {},
  };
}

/** Median of a numeric array. */
function median(xs: number[]): number | undefined {
  if (xs.length === 0) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : Math.round((s[mid - 1]! + s[mid]!) / 2);
}

export interface Comparable extends Transaction {
  distanceNote?: string;
}

/**
 * Comparable recent sales near a postcode: the exact postcode plus a ring of
 * adjacent postcodes from the centroid, filtered by kind and recency.
 */
export async function findComparables(
  client: EnrichmentClient,
  postcode: string,
  opts: { kind?: PropertyKind; monthsBack?: number; limit?: number } = {},
): Promise<{ comparables: Comparable[]; postcodesSearched: string[] }> {
  const info = await client.resolvePostcode(postcode);
  const nearby = info ? await postcodesNear(info.centroid, 10) : [];
  const postcodes = Array.from(
    new Set([postcode.toUpperCase(), ...nearby.map((n) => n.postcode.toUpperCase())]),
  );

  const sinceIso = opts.monthsBack
    ? new Date(Date.UTC(2026, 7, 9) - opts.monthsBack * 30 * 24 * 3600 * 1000).toISOString().slice(0, 10)
    : undefined;

  const comps = await client.comparables(postcodes, {
    kind: opts.kind,
    sinceIso,
    limit: opts.limit ?? 50,
  });
  return { comparables: comps, postcodesSearched: postcodes };
}

export interface MarketStats {
  area: string;
  sampleSize: number;
  medianPrice?: number;
  minPrice?: number;
  maxPrice?: number;
  byKind: Record<string, { count: number; median?: number }>;
  window: string;
  note: string;
}

/** Area-level sold-price stats from Land Registry over a sample of postcodes. */
export async function marketStats(
  client: EnrichmentClient,
  location: string,
  opts: { kind?: PropertyKind; monthsBack?: number } = {},
): Promise<MarketStats> {
  const ref = await resolveLocation(client, location);
  const seedOutcode = ref?.outcodes?.[0] ?? extractPostcode(location)?.split(" ")[0];
  const candidates = seedOutcode ? await client.autocomplete(seedOutcode) : [];
  const postcodes = candidates.slice(0, 15);

  const sinceIso = new Date(Date.UTC(2026, 7, 9) - (opts.monthsBack ?? 24) * 30 * 24 * 3600 * 1000)
    .toISOString()
    .slice(0, 10);

  const sales =
    postcodes.length > 0
      ? await client.comparables(postcodes, { kind: opts.kind, sinceIso, limit: 500 })
      : [];

  const prices = sales.map((s) => s.price).filter((p) => p > 0);
  const byKind: Record<string, { count: number; median?: number }> = {};
  for (const kindKey of new Set(sales.map((s) => s.propertyKind ?? "unknown"))) {
    const group = sales.filter((s) => (s.propertyKind ?? "unknown") === kindKey);
    byKind[kindKey] = { count: group.length, median: median(group.map((g) => g.price)) };
  }

  return {
    area: ref?.label ?? location,
    sampleSize: prices.length,
    medianPrice: median(prices),
    minPrice: prices.length ? Math.min(...prices) : undefined,
    maxPrice: prices.length ? Math.max(...prices) : undefined,
    byKind,
    window: `last ${opts.monthsBack ?? 24} months`,
    note:
      postcodes.length === 0
        ? "Could not resolve an outcode to sample; provide a postcode or outcode."
        : `Sampled ${postcodes.length} postcodes in ${seedOutcode}. Achieved (sold) prices from HM Land Registry.`,
  };
}
