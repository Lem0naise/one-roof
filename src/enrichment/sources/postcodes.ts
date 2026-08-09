import type { LatLng } from "../../core/types.js";
import { politeFetch } from "../http.js";

/** postcodes.io — free, keyless UK postcode geocoding + admin geography. */

const BASE = "https://api.postcodes.io";

export interface PostcodeInfo {
  postcode: string;
  outcode: string;
  centroid: LatLng;
  adminDistrict?: string;
  region?: string;
  parliamentaryConstituency?: string;
  lsoa?: string;
  /** True when the postcode has been retired but historical data still maps to it. */
  terminated?: boolean;
}

interface RawPostcode {
  postcode: string;
  outcode: string;
  longitude: number;
  latitude: number;
  admin_district?: string;
  region?: string;
  parliamentary_constituency?: string;
  lsoa?: string;
}

interface TerminatedInfo {
  postcode: string;
  longitude: number;
  latitude: number;
}

function normalise(r: RawPostcode): PostcodeInfo {
  return {
    postcode: r.postcode,
    outcode: r.outcode,
    centroid: { lat: r.latitude, lng: r.longitude },
    adminDistrict: r.admin_district,
    region: r.region,
    parliamentaryConstituency: r.parliamentary_constituency,
    lsoa: r.lsoa,
  };
}

/**
 * Look up a postcode. Handles terminated postcodes: postcodes.io returns 404
 * with a `terminated` block carrying the historical centroid, which we still
 * surface (marked terminated) so enrichment works for retired postcodes.
 */
export async function lookupPostcode(postcode: string): Promise<PostcodeInfo | undefined> {
  const clean = postcode.trim().replace(/\s+/g, "");
  // Fetch raw so we can read the 404 body's `terminated` field.
  try {
    const res = await fetch(`${BASE}/postcodes/${encodeURIComponent(clean)}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json()) as {
      result?: RawPostcode | null;
      terminated?: TerminatedInfo;
    };
    if (res.ok && body.result) return normalise(body.result);
    if (body.terminated) {
      const t = body.terminated;
      return {
        postcode: t.postcode,
        outcode: t.postcode.split(" ")[0] ?? "",
        centroid: { lat: t.latitude, lng: t.longitude },
        terminated: true,
      };
    }
    return undefined;
  } catch {
    return undefined;
  }
}

/** Reverse-geocode a point to the nearest postcode(s). */
export async function postcodesNear(point: LatLng, limit = 5): Promise<PostcodeInfo[]> {
  try {
    const body = await politeFetch<{ status: number; result: RawPostcode[] | null }>(
      `${BASE}/postcodes?lon=${point.lng}&lat=${point.lat}&limit=${limit}`,
    );
    return (body.result ?? []).map(normalise);
  } catch {
    return [];
  }
}

/** Autocomplete an outward/partial postcode to candidate full postcodes. */
export async function autocompletePostcode(fragment: string): Promise<string[]> {
  try {
    const body = await politeFetch<{ result: string[] | null }>(
      `${BASE}/postcodes/${encodeURIComponent(fragment.trim())}/autocomplete`,
    );
    return body.result ?? [];
  } catch {
    return [];
  }
}
