import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { parseSearchResults } from "../src/adapters/openrent/parser.ts";

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, "fixtures/openrent/search_synthetic.html"), "utf8");

test("openrent parser recovers id, coords, beds, type, address and rendered price", () => {
  const page = parseSearchResults(html);
  assert.equal(page.listings.length, 3);

  const a = page.listings[0]!;
  assert.equal(a.portal, "openrent");
  assert.equal(a.transactionType, "rent");
  assert.equal(a.bedrooms, 1);
  assert.equal(a.propertyKind, "flat");
  assert.equal(a.price, 1250);
  assert.ok(a.coordinates && Math.abs(a.coordinates.lat - 53.8008) < 1e-6);
  assert.ok(a.address.includes("Park Square East"));

  assert.equal(page.listings[1]!.bedrooms, 0, "studio → 0 beds");
  assert.equal(page.listings[2]!.propertyKind, "terraced");
  assert.equal(page.listings[2]!.price, 1450);
});
