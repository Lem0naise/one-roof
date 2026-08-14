---
version: 1
slug: "public-index-html"
primary_target: "public/index.html"
related_targets: []
---

## Scope

`public/index.html` — the whole hosted surface. One self-contained file; no build step.

## Visitor mode

Persuade, with an Operate-grade console embedded. The search board is both the hero and
the proof; the MCP pitch sits below it as the conversion. Confirmed by the user.

## Audience and job

A UK house hunter mid-search, portal tabs already open, on a laptop in the evening or a
phone outside a viewing. Their job: see whether this asking price is reasonable, without
opening three sites and a Land Registry lookup. They do not know what MCP is and the page
never requires them to.

## Action and proof

Primary action: run a search. Proof, in order: one row per home with the portal stamps
showing the merge; the last-sold price and the change since; honest blanks where the data
is missing. Secondary action: connect the MCP server, below the board.

## Constraints

- No build step, no bundler, no external JS. Google Fonts is the only permitted external
  resource. The file is read off disk and served as a string by `src/entrypoints/http.ts`.
- The page may only display fields `/api/search` returns. The snapshot has no EPC and no
  £/sqft, so those slots must degrade honestly rather than sit visibly dead.
- Preview mode is the default for any static host, so it must read as honest, not broken.
- Token gate stays functional; its presentation is free.

## Chosen direction and memorable moment

The Departure Board (roll seed `b3f93992`, candidate 7 of 7). White vitreous enamel, black
locator bands, hairline rules. The memorable moment is the board flapping over as rows
land, and the change plate in the platform-number position carrying the one number the
portals never print.

## Resolved during the finish review

- **The sold number was overclaiming.** An audit of the snapshot found only 15 of 1,101
  "last sold" figures matched the listed address; the other 1,086 were the most recent
  sale in the same postcode, shown as if it were this home's own history. The live path
  had no address filter at all. Fixed at the source (`saleFor` in `src/mcp/intelligence.ts`,
  used by `/api/search` and the MCP rows) and relabelled on the board: the column reads
  `Last sale nearby`, the plate reads `Vs nearby`, the sale carries its postcode, and the
  rare address match wears a `This home` tag. The user chose this over showing sold data
  on 15 rows only.

## Unresolved

- The name "One Roof" was left open by the user and kept as-is; a rename would cascade
  into README, package repo URL and the deploy configs.
- Zoopla is named in the copy but is absent from the cached snapshot (it needs an
  unblocker key). The copy claims it as a searched portal because the live path does query
  it; if the key is never set, that line needs revisiting.
