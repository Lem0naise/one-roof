import { test } from "node:test";
import assert from "node:assert/strict";
import { ListingStore } from "../src/store/listingStore.ts";
import type { FederatedListing, Listing } from "../src/core/types.ts";

function L(over: Partial<Listing>): Listing {
  return {
    portal: "rightmove",
    portalListingId: "1",
    url: "u",
    transactionType: "sale",
    status: "available",
    price: 250000,
    title: "",
    address: "Cross Green Lane, Leeds",
    imageUrls: [],
    ...over,
  } as Listing;
}

function F(over: Partial<Listing>): FederatedListing {
  const primary = L(over);
  return { primary, portalListings: [primary] } as FederatedListing;
}

function leedsStore(): ListingStore {
  const store = new ListingStore();
  store.add(
    [
      F({ portalListingId: "a", address: "Cross Green Lane, Leeds", price: 120_000 }),
      F({ portalListingId: "b", address: "Woodbridge Vale, Leeds LS6", price: 130_000 }),
      F({ portalListingId: "c", address: "Templegate Avenue, Leeds", price: 375_000 }),
    ],
    "Leeds",
  );
  return store;
}

test("coversArea is true only for areas the snapshot was collected for", () => {
  const store = leedsStore();

  assert.equal(store.coversArea("Leeds"), true);
  assert.equal(store.coversArea("leeds"), true);
  assert.equal(store.coversArea("Leeds city centre"), true);

  // Regression: a listing whose address text happens to contain "LS6" is not
  // coverage of LS6. Answering from the snapshot here returned one home and
  // suppressed the real portal search.
  assert.equal(store.coversArea("LS6"), false);
  assert.equal(store.coversArea("Headingley"), false);
  assert.equal(store.coversArea("Bristol"), false);
  assert.equal(store.coversArea(""), false);
});

test("searchAll still finds incidental text matches so they can be merged in", () => {
  const store = leedsStore();

  // The row is findable, which is why the API folds it into the live result
  // rather than discarding it.
  const incidental = store.searchAll("LS6", { transactionType: "sale" } as never);
  assert.equal(incidental.length, 1);
  assert.equal(incidental[0]!.primary.portalListingId, "b");

  // A covered area returns everything, cheapest first.
  const all = store.searchAll("Leeds", { transactionType: "sale" } as never);
  assert.deepEqual(all.map((l) => l.primary.price), [120_000, 130_000, 375_000]);
});

test("search caps what searchAll returns without changing the order", () => {
  const store = leedsStore();
  const capped = store.search("Leeds", { transactionType: "sale" } as never, 2);
  assert.deepEqual(capped.map((l) => l.primary.price), [120_000, 130_000]);
});
