import type { LatLng } from "../../core/types.js";
import { politeFetch } from "../http.js";

/**
 * data.police.uk street-level crime — free, keyless. Returns crimes within
 * roughly a 1-mile area of a point for a given month (latest available if
 * omitted). Open Government Licence.
 */

const BASE = "https://data.police.uk/api";

export interface CrimeSummary {
  month: string;
  total: number;
  byCategory: Record<string, number>;
  /** The three most common categories, for a quick read. */
  topCategories: Array<{ category: string; count: number }>;
}

interface RawCrime {
  category: string;
  month: string;
}

export async function crimeNear(point: LatLng, month?: string): Promise<CrimeSummary | undefined> {
  const q = `${BASE}/crimes-street/all-crime?lat=${point.lat}&lng=${point.lng}${month ? `&date=${month}` : ""}`;
  try {
    const crimes = await politeFetch<RawCrime[]>(q, { timeoutMs: 25_000 });
    if (!Array.isArray(crimes) || crimes.length === 0) {
      return { month: month ?? "latest", total: 0, byCategory: {}, topCategories: [] };
    }
    const byCategory: Record<string, number> = {};
    for (const c of crimes) byCategory[c.category] = (byCategory[c.category] ?? 0) + 1;
    const topCategories = Object.entries(byCategory)
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3);
    return {
      month: crimes[0]?.month ?? month ?? "latest",
      total: crimes.length,
      byCategory,
      topCategories,
    };
  } catch {
    return undefined;
  }
}
