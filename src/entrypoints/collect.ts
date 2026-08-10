import { RightmoveAdapter } from "../adapters/rightmove/index.js";
import { OnTheMarketAdapter } from "../adapters/onthemarket/index.js";
import { EnrichmentClient } from "../enrichment/client.js";
import { MemoryCache } from "../enrichment/cache.js";
import { collect, writeSnapshot, DEFAULT_PLAN } from "../collect/collector.js";

/**
 * CLI: build the listings snapshot. Run from a non-blocked IP (locally) or a
 * host with the unblocker configured. Output feeds the hosted site's store.
 *
 *   npx tsx src/entrypoints/collect.ts [outputPath]
 */
const OUT = process.argv[2] ?? "data/listings.json";
const delay = () => new Promise<void>((r) => setTimeout(r, 1500));

const adapters = [new RightmoveAdapter({ delay }), new OnTheMarketAdapter({ delay })];
const enrichment = new EnrichmentClient(new MemoryCache());

const snapshot = await collect(adapters, enrichment, DEFAULT_PLAN, (m) => process.stderr.write(m + "\n"));
writeSnapshot(snapshot, OUT);
process.stderr.write(`\nWrote ${snapshot.listings.length} listings to ${OUT} (collected ${snapshot.collectedAt})\n`);
