import type { LatLng } from "../../core/types.js";
import { politeFetch } from "../http.js";

/**
 * Environment Agency real-time flood-monitoring — free, keyless. Reports ACTIVE
 * flood warnings/alerts near a point. Note: this is current warnings, not the
 * long-term flood-zone classification (a separate spatial dataset); the field
 * is labelled accordingly so it is never mistaken for a flood-zone rating.
 */

const BASE = "https://environment.data.gov.uk/flood-monitoring";

export interface FloodStatus {
  /** Active warnings/alerts within `distKm` of the point right now. */
  activeWarnings: number;
  /** Highest active severity (1 = severe … 4 = warning no longer in force). */
  highestSeverity?: number;
  highestSeverityLabel?: string;
}

interface RawFlood {
  severity?: string;
  severityLevel?: number;
}

export async function floodStatusNear(point: LatLng, distKm = 5): Promise<FloodStatus | undefined> {
  const q = `${BASE}/id/floods?lat=${point.lat}&long=${point.lng}&dist=${distKm}`;
  try {
    const body = await politeFetch<{ items?: RawFlood[] }>(q, { timeoutMs: 20_000 });
    const items = body.items ?? [];
    if (items.length === 0) return { activeWarnings: 0 };
    const most = items.reduce((a, b) => ((b.severityLevel ?? 99) < (a.severityLevel ?? 99) ? b : a));
    return {
      activeWarnings: items.length,
      highestSeverity: most.severityLevel,
      highestSeverityLabel: most.severity,
    };
  } catch {
    return undefined;
  }
}
