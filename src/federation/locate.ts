import type { PortalAdapter } from "../core/adapter.js";
import type { LocationRef } from "../core/types.js";
import type { EnrichmentClient } from "../enrichment/client.js";
import { resolveLocation } from "../mcp/intelligence.js";

/**
 * Resolve free text to a LocationRef carrying every adapter's portal id.
 * Combines open-data geocoding (for the centroid) with each portal's own
 * location resolution (typeahead / slug). Shared by the MCP tools and the web
 * API so both search the same way.
 */
export async function resolvePortalLocation(
  adapters: PortalAdapter[],
  enrichment: EnrichmentClient,
  query: string,
): Promise<LocationRef | undefined> {
  const base = await resolveLocation(enrichment, query);
  const portalRefs: Record<string, string> = { ...(base?.portalRefs ?? {}) };

  await Promise.all(
    adapters.map(async (a) => {
      try {
        const refs = await a.resolveLocation(query);
        const best = refs[0];
        if (best?.portalRefs[a.id]) portalRefs[a.id] = best.portalRefs[a.id]!;
      } catch {
        /* a portal's typeahead failing is non-fatal */
      }
    }),
  );

  if (!base && Object.keys(portalRefs).length === 0) return undefined;
  return {
    label: base?.label ?? query,
    kind: base?.kind ?? "town",
    outcodes: base?.outcodes,
    centroid: base?.centroid,
    portalRefs,
  };
}
