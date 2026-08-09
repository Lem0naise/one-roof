import { test } from "node:test";
import assert from "node:assert/strict";
import { dedupeListings, listingSimilarity, distanceM } from "../src/federation/dedup.ts";
import type { Listing } from "../src/core/types.ts";

function L(over: Partial<Listing>): Listing {
  return {
    portal: "rightmove",
    portalListingId: "1",
    url: "u",
    transactionType: "sale",
    status: "available",
    price: 500000,
    title: "",
    address: "24 Webb's Road, London SW11",
    imageUrls: [],
    ...over,
  } as Listing;
}

test("distanceM is ~0 for identical points and grows with separation", () => {
  const a = { lat: 51.464, lng: -0.164 };
  assert.ok(distanceM(a, a) < 1);
  assert.ok(distanceM(a, { lat: 51.465, lng: -0.164 }) > 100);
});

test("same property on two portals is judged a match", () => {
  const rm = L({ portal: "rightmove", coordinates: { lat: 51.4640, lng: -0.1640 }, bedrooms: 2, price: 800000 });
  const otm = L({ portal: "onthemarket", coordinates: { lat: 51.4641, lng: -0.1639 }, bedrooms: 2, price: 800000 });
  assert.ok(listingSimilarity(rm, otm) >= 0.6);
});

test("different properties are not merged", () => {
  const a = L({ portal: "rightmove", coordinates: { lat: 51.50, lng: -0.10 }, bedrooms: 2, price: 500000, address: "1 High St" });
  const b = L({ portal: "onthemarket", coordinates: { lat: 51.52, lng: -0.14 }, bedrooms: 4, price: 1200000, address: "9 Other Rd" });
  assert.ok(listingSimilarity(a, b) < 0.6);
});

test("dedupeListings collapses cross-portal duplicates into one federated record", () => {
  const listings = [
    L({ portal: "rightmove", portalListingId: "A", coordinates: { lat: 51.4640, lng: -0.1640 }, bedrooms: 2, price: 800000 }),
    L({ portal: "onthemarket", portalListingId: "B", coordinates: { lat: 51.4641, lng: -0.1639 }, bedrooms: 2, price: 800000 }),
    L({ portal: "rightmove", portalListingId: "C", coordinates: { lat: 53.80, lng: -1.55 }, bedrooms: 3, price: 300000, address: "5 Leeds Rd" }),
  ];
  const fed = dedupeListings(listings);
  assert.equal(fed.length, 2, "two physical properties");
  const merged = fed.find((f) => f.portalListings.length === 2);
  assert.ok(merged, "the co-located pair must merge");
  assert.deepEqual(merged!.portalListings.map((l) => l.portal).sort(), ["onthemarket", "rightmove"]);
});
