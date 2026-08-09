import type { EpcRecord } from "../../core/types.js";
import { politeFetch } from "../http.js";

/**
 * EPC certificates from the "Get energy performance of buildings data" service
 * (the successor to epc.opendatacommunities.org, retired 30 May 2026).
 *
 * Requires a free API key (email + key, Basic auth). Without a key the source
 * degrades to `undefined` and the rest of the enrichment still works — EPC is
 * the one open source that isn't fully keyless.
 */

const NEW_BASE =
  process.env.EPC_API_BASE ?? "https://epc.opendatacommunities.org/api/v1/domestic/search";

interface RawEpcRow {
  "lmk-key"?: string;
  "current-energy-rating"?: string;
  "potential-energy-rating"?: string;
  "current-energy-efficiency"?: string;
  "total-floor-area"?: string;
  "inspection-date"?: string;
  "property-type"?: string;
  "built-form"?: string;
  tenure?: string;
}

function authHeader(): string | undefined {
  const email = process.env.EPC_API_EMAIL;
  const key = process.env.EPC_API_KEY;
  if (!email || !key) return undefined;
  return "Basic " + Buffer.from(`${email}:${key}`).toString("base64");
}

function normalise(r: RawEpcRow): EpcRecord {
  const eff = r["current-energy-efficiency"] ? Number(r["current-energy-efficiency"]) : undefined;
  const area = r["total-floor-area"] ? Number(r["total-floor-area"]) : undefined;
  return {
    lmkKey: r["lmk-key"],
    currentRating: r["current-energy-rating"],
    potentialRating: r["potential-energy-rating"],
    currentEnergyEfficiency: Number.isFinite(eff) ? eff : undefined,
    floorAreaSqm: Number.isFinite(area) ? area : undefined,
    inspectionDate: r["inspection-date"],
    propertyType: r["property-type"],
    builtForm: r["built-form"],
    tenure: r.tenure,
  };
}

export interface EpcAvailability {
  configured: boolean;
}

export function epcConfigured(): EpcAvailability {
  return { configured: authHeader() !== undefined };
}

/** Most recent EPC certificates for a postcode (newest first). */
export async function epcByPostcode(postcode: string, size = 25): Promise<EpcRecord[]> {
  const auth = authHeader();
  if (!auth) return []; // no key → degrade silently; caller reports "epc: not configured"
  const url = `${NEW_BASE}?postcode=${encodeURIComponent(postcode.trim())}&size=${size}`;
  try {
    const body = await politeFetch<{ rows?: RawEpcRow[] }>(url, {
      headers: { Authorization: auth, Accept: "application/json" },
      timeoutMs: 25_000,
    });
    return (body.rows ?? []).map(normalise);
  } catch {
    return [];
  }
}
