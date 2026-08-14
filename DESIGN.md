# Design

The hosted surface is `public/index.html`. One file, no build step, no bundler, no
external JS. Google Fonts is the only thing it loads from anywhere else. Product truth
lives in `PRODUCT.md`; this file records how the surface is built and why.

## The direction

**A calm, modern home search.** It should read as a real site for finding somewhere to
live: a clear search, a scannable list of homes, and one number no portal prints, sitting
in its own column where it can be compared down the page.

An earlier build of this surface was a station departure board, an enamel-sign metaphor
in expanded caps. The user removed it: metaphor was costing legibility, and the product
needs to look like what it is. What survived from it is the good part, which is that the
numbers are the content, not the caption.

What the design refuses:

- no purple or blue-violet gradients, no glassmorphism, no decorative blobs
- no three-column icon-in-a-circle feature grid
- no portal colours (Rightmove green, Zoopla purple, OnTheMarket blue)
- no colour except where it carries meaning: the price comparison, and nothing else
- no dark theme. Light is the only ground, by the user's decision.

## Tokens

| Token | Value | Role |
| --- | --- | --- |
| `--bg` | `#ffffff` | page |
| `--bg-2` | `#f7f7f5` | section wash, pills, segmented control |
| `--bg-3` | `#eeeeea` | photo plate, skeleton bars |
| `--line` / `--line-2` | `#e6e6e1` / `#d3d3cc` | hairline borders, control borders |
| `--ink` / `--ink-2` / `--ink-3` | `#15171a` / `#585d64` / `#7d838b` | body, secondary, label |
| `--up` / `--up-bg` | `#a8352c` / `#fdf1ef` | asking price above the nearby sale |
| `--down` / `--down-bg` | `#17614a` / `#edf6f2` | asking price below the nearby sale |
| `--epc-a … --epc-g` | official EPC band colours | the EPC pill, when a band exists |

Radii are `14px` for cards and panels, `10px` for controls, `999px` for pills and the
segmented control. One shadow token, used on the search panel and on card hover only.
Spacing runs off `--pad` (24px, 16px under 720px) and the header is `--hdr` (64px).

## Type

- **Instrument Serif** for the two display moments: the hero line and the connect
  heading. One weight, used large, with the italic carrying the emphasis.
- **Manrope** for everything else: UI, body, and every figure. Prices use
  `font-variant-numeric: tabular-nums` so they align down the price column.

Body is 16px. Nothing that carries meaning is below 12px. Labels are 11.5px uppercase
with `.04em` tracking, and they only ever label an adjacent value.

## Layout

`1180px` maximum, single column, generous but not empty.

**Header.** Sticky, 64px, white at 86% with a blur behind it and a hairline under it.
Brand left; connection status and "Connect to Claude" right. The status pill hides under
720px, where the brand and the one action are all that fit.

**Hero.** Left-aligned. Headline, one paragraph that states the two facts the product is
built on, then the search panel. The whole block is short enough that the first home is
visible in a 900px viewport: the proof is on screen without scrolling.

**Search panel.** A white card divided by hairlines into four fields and a black submit
button: Where, Buy or rent, Min beds, Max price. Below 1000px it folds to two columns
with Where and the button spanning full width.

**Results.** A heading that names the search in plain words ("Homes in Leeds, 2+ beds"),
a count line underneath, and a sort control on the right: price low to high, high to low,
or furthest below the nearby sales.

**The home card.** Three columns at desktop:

```
240px       minmax(0,1fr)                    250px
photo       price, address, spec, pills      last sale nearby, date, delta
```

Between 720px and 1080px the right column drops under the body as a full-width strip.
Under 720px the photo goes on top at 16:10 and the card becomes a single column.

The portal each listing came from sits as a pill on the photo. A home found on more than
one portal carries a black "Listed on N portals" pill, which is the deduplication made
visible.

## The claim the design is careful about

Portal search rows usually give a street and an outcode, no house number, so the Land
Registry record we can reach is the most recent sale in the same postcode rather than
that home's own history. The column says **Last sale nearby**, the chip says **above** or
**below** rather than implying the seller's own gain, and the postcode of the sale is
printed next to the date. On the rare row where the house number matches the deed, a
"This exact home" pill appears. The surface never claims the stronger version of the fact
than the data supports.

## Motion

One authored moment: homes fade and rise 8px as they land, 340ms on
`cubic-bezier(.22,.8,.3,1)`, staggered 22ms each. Appending a page animates only the new
cards, because a CSS animation runs when an element is created.

Everything else is functional: 160-180ms on hover and control transitions, a pulsing
skeleton while a search runs, a pulsing dot while the server is working.
`prefers-reduced-motion` turns off all three.

## States the surface has to be honest about

- **Live.** The server answered. Dot green, snapshot age printed under the results.
- **Preview.** No server reachable, or a static host. An amber strip says these are real
  cached homes and not a live search. Preview never masquerades as live.
- **Locked.** The API answered 401. A full-screen panel takes the token, probes
  `/api/ping`, then re-runs the search that was pending.
- **Empty.** Different copy for live and preview, each naming the actual fix.
- **Missing data.** No recorded sale nearby, no EPC, no floor area. Each is stated in
  place; nothing is invented to fill a slot.

## Accessibility

WCAG AA contrast throughout. Skip link to the results. A visible `:focus-visible` ring at
2px with offset. The buy/rent control is a labelled `role="group"` of buttons carrying
`aria-pressed`. Every card is one link with an accessible name of price plus address.
Controls are 44px or taller: the connect button, the sort select, the submit button, the
"show more" button and the token field all meet it.
