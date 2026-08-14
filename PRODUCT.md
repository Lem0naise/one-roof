# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary: **UK house hunters** — ordinary people buying or renting a home, mid-search,
with fifteen browser tabs open across Rightmove, Zoopla and OnTheMarket. They are
comparing the same handful of homes over and over, they suspect the asking price is
not the whole story, and they do not know or care what MCP is. Nothing on the surface
may require them to learn that term to get value.

Secondary (never at the primary's expense): people who already use Claude or ChatGPT
daily and will connect the server once they trust the data.

## Product Purpose

Search every major UK portal at once, show each home **once** rather than once per
portal, and attach the facts the asking price leaves off: what it last sold for and
when, real floor area and £/sqft, EPC band, plus crime and flood context. Success is
a house hunter closing their other tabs.

## Positioning

Two mechanisms a portal cannot truthfully copy, because a portal has no reason to
build them:

1. **Cross-portal dedup.** The same flat listed on Rightmove, Zoopla and OnTheMarket
   is merged into one record by geo + beds + price + address signals. Verified live:
   a Leeds search merged 9 cross-portal duplicates.
2. **Open-data join.** Every result is matched against HM Land Registry Price Paid,
   EPC (MHCLG), data.police.uk and Environment Agency flood data. The most recent
   recorded sale in the listing's postcode, and the delta against today's asking price,
   is the fact portals never surface. Portal search rows rarely carry a house number, so
   that sale is usually a comparable in the same postcode rather than the listed home's
   own history; the surface says which of the two it has (only 15 of the 1,281 snapshot
   rows can be matched to the exact address).

## Operating Context

- The visitor arrives mid-search, usually with portal tabs already open, often on a
  phone in the evening or standing outside a viewing.
- Two live states the surface must handle honestly: **live** (token accepted, real
  federated search) and **preview** (sample data, no server reachable — how a
  shareable link or static host behaves). Preview must never masquerade as live.
- The hosted deployment runs open (`UK_PROPERTY_PUBLIC=true`): anyone with the link
  searches the board and can point Claude or ChatGPT at `/mcp` with no token. The
  bearer-token gate still exists in the server and the page still handles it, so the
  same build can be locked back down by flipping one environment variable.

## Capabilities and Constraints

- Ships as one self-contained `public/index.html`. `src/entrypoints/http.ts` reads
  it off disk and serves it as a string. **No build step, no bundler, no external JS
  dependency.** Fonts may load from Google Fonts; everything else is inline.
- API surface the page may call: `POST /api/ping` (auth probe) and `POST /api/search`
  with `{location, transactionType, minBedrooms, maxBedrooms, minPrice, maxPrice}`,
  both requiring an `x-uk-token` header. `POST /api/intelligence` exists for a single
  address. Search returns `{status, source, collectedAt, coveredAreas, coverage,
  results[]}`.
- Per-result fields available: `portal, id, price, rentPeriod, bedrooms, bathrooms,
  kind, address, url, image, seenOn[{portal,price,url}], pricePerSqft, floorAreaSqm,
  epcRating, lastSale{price,date,postcode,match}` where `match` is `"this-address"` or
  `"same-postcode"`. Nothing else exists — the page may not display a field the API does
  not return, and it may not present a `same-postcode` sale as the listed home's own.
- Cached snapshot covers **London, Leeds, Manchester only** (1,281 listings collected
  2026-08-10). Any other location falls through to a live portal fetch. The surface
  must say which areas are covered rather than implying national coverage.
- EPC floor area is optional (needs a free MHCLG key), so `floorAreaSqm` and
  `pricePerSqft` are legitimately missing on many rows. Missing data is a designed
  state, not an error.
- Ten MCP tools exist, including `search_listings`, `get_property_intelligence`,
  `find_comparables`, `market_stats`, `compare_listings`, `commute_search`.

## Brand Commitments

- **Pinned by the user for this build: a white / light surface.** Light is the ground,
  not a theme option.
- **No dark theme.** The toggle was removed at the user's request; light is the only
  ground the surface ships.
- **No metaphor.** An earlier build dressed the surface as a station departure board.
  The user removed it: it should read as a real site for finding a home.
- The Connect-to-Claude setup content stays as real page content: local Claude
  Desktop/Code config, hosted connector URL + bearer header, and the tool list.
- The name "One Roof" is **not** binding — the user left it open for this redesign.
- MIT licensed, open source, `github.com/vedzilla/one-roof`, a private personal build
  rather than a company.

## Evidence on Hand

- Real: 1,281 deduped listings in `data/listings.json` across London, Leeds and
  Manchester, 1,101 of them carrying Land Registry last-sold prices.
- Real: 22 offline tests pass; adapters verified against live UK data.
- Real: open-data sources named above, under the Open Government Licence.
- **Absent, and must not be fabricated:** users, user counts, testimonials, press,
  pricing, uptime or accuracy benchmarks, company identity, funding, any claim of a
  commercial product. Sample listings shown in preview mode are real cached rows and
  must be labelled as sample when not live.

## Product Principles

1. **One home, one row.** Deduplication is the product's first promise; the surface
   should make a merged record legible at a glance.
2. **The number under the number.** Asking price is the question; last-sold, £/sqft
   and EPC are the answer. Never show one without reaching for the others.
3. **Say what you don't know.** Missing EPC, missing sold record, preview mode,
   partial coverage — each is stated plainly, never hidden or faked.
4. **No portal vocabulary.** This is not a fourth portal skin. It owes nothing to
   Rightmove green, Zoopla purple or OnTheMarket blue.
5. **A house hunter never has to learn "MCP" to get value.** The Claude connection is
   an upgrade offered after trust, not an entry requirement.

## Accessibility & Inclusion

No user-specific requirement was established. Standard applies: WCAG AA contrast on
the light ground, real focus states, 44px minimum tap targets on mobile, keyboard
operable search console and token gate, and `prefers-reduced-motion` honored.
