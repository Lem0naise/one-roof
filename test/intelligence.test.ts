import { test } from "node:test";
import assert from "node:assert/strict";
import { extractPostcode, extractPaon, saleFor } from "../src/mcp/intelligence.ts";

test("extractPostcode normalises to canonical form", () => {
  assert.equal(extractPostcode("24 Otley Road, LS6 3AA"), "LS6 3AA");
  assert.equal(extractPostcode("sw111aa"), "SW11 1AA");
  assert.equal(extractPostcode("Flat 2, 10 High St, M1 1AD, Manchester"), "M1 1AD");
  assert.equal(extractPostcode("EC1A 1BB"), "EC1A 1BB");
  assert.equal(extractPostcode("no postcode here"), undefined);
});

test("extractPaon pulls the leading house number", () => {
  assert.equal(extractPaon("24 Otley Road"), "24");
  assert.equal(extractPaon("10a High Street"), "10a");
  assert.equal(extractPaon("Rose Cottage, The Green"), undefined);
});

const tx = (paon: string, price: number, date: string) => ({
  transactionId: `${paon}-${date}`,
  price,
  date,
  postcode: "LS9 8NQ",
  paon,
});

test("saleFor only claims a sale is this home when the house number matches", () => {
  const sales = [tx("12", 240_000, "2025-06-01"), tx("3", 180_000, "2024-02-02")];

  // Portal rows usually have no house number: the best we have is the postcode.
  const nearby = saleFor("Cross Green Lane, Leeds, LS9", sales);
  assert.equal(nearby?.match, "same-postcode");
  assert.equal(nearby?.price, 240_000); // the most recent one

  // House number on the listing matches a deed: this is the home itself.
  const own = saleFor("3 Cross Green Lane, Leeds, LS9", sales);
  assert.equal(own?.match, "this-address");
  assert.equal(own?.price, 180_000);

  // A house number with no matching deed must not be upgraded to a claim.
  const unmatched = saleFor("99 Cross Green Lane, Leeds, LS9", sales);
  assert.equal(unmatched?.match, "same-postcode");

  assert.equal(saleFor("Cross Green Lane, Leeds, LS9", []), undefined);
  assert.equal(saleFor("Cross Green Lane, Leeds, LS9", undefined), undefined);
});
