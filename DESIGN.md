# Design

The hosted surface is `public/index.html`. One file, no build step, no bundler, no
external JS. Google Fonts is the only thing it loads from anywhere else. Product truth
lives in `PRODUCT.md`; this file records how the surface is built and why.

## The direction

**The Departure Board.** A UK station information board rendered as printed white
vitreous enamel: black locator bands, hairline rules, split-flap rows.

The thesis: *the asking price is the timetable, the Land Registry is the board.* Every
property site ships the same photo-card grid, which is a shop window. A board is a
different instrument. It puts many homes in one scannable column set, gives every row
the same five slots, and treats the numbers as the content rather than the caption.

What that refuses, deliberately:

- no photo-card grid, no rounded cards, no drop shadows
- no portal colours (Rightmove green, Zoopla purple, OnTheMarket blue)
- no gradient, no glassmorphism, no accent-coloured everything
- one signal colour, spent only on the change since the last sale

## Ground

Light is the ground, not a theme option. `:root` is the white board. `[data-theme="dark"]`
is the night board, reached only by the toggle in the sign, never inherited from the OS,
and remembered in `localStorage` under `or_theme`.

## Tokens

| Token | Light | Role |
| --- | --- | --- |
| `--face` | `#ffffff` | the enamel sign face |
| `--face-2` | `#f2f1ec` | recessed panel, row hover, photo plate |
| `--face-3` | `#e8e7e0` | deepest recess, skeleton bars |
| `--line` | `#d8d7d0` | hairline rule between rows and cells |
| `--line-hard` | `#0b0c0e` | the sign edge: console border, column rule, buttons |
| `--text` / `--text-2` / `--text-3` | `#0b0c0e` / `#474a4e` / `#6b6f74` | body, secondary, label |
| `--band-bg` / `--band-fg` / `--band-fg-2` | `#0b0c0e` / `#ffffff` / `#9da1a6` | the black locator bands |
| `--signal` | `#d0021b` | the change since it last sold, and only that |
| `--epc-a … --epc-g` | official EPC band colours | the EPC chip, when a band exists |

The night board swaps the same names: `--face` goes to `#0c0d0f`, `--line-hard` and
`--band-bg` invert to `#e9e7e1`, `--signal` lifts to `#ff4d4d` so it still carries on
black. Nothing is defined only inside the dark block.

Spacing is a single `--pad` (24px, 16px below 860px). The sign height is `--hdr` (54px)
and the destination band sticks to it.

## Type

Two families, both variable, both loaded in one request.

- **Archivo** (`--sign`), the sign lettering. Set expanded (`font-stretch` 104 to 118%)
  and uppercase with wide tracking for anything that behaves like a printed plate:
  the brand, the thesis, band heads, column labels, chips, buttons.
- **Martian Mono** (`--data`), every figure. Condensed (`font-stretch` 75 to 80%) with
  `font-variant-numeric: tabular-nums`, so asking prices and sold prices align down the
  column and can be compared by eye.

The rule that keeps it honest: **sign lettering never carries a number, mono never
carries a sentence.**

The thesis is `clamp(34px, 6.1vw, 88px)`, line-height `.93`, with the last line set on
an inline black plate so the headline ends the way a sign does.

## Layout

The board is five columns, and the header row and every listing row share the exact
same grid so the columns actually line up:

```
200px        172px     minmax(0,1fr)   176px             108px
photo plate  asking    home            last sale nearby  vs nearby
```

Between 861px and 1080px the same five columns proportion down (156 / 138 / 1fr / 140 / 92).
At 860px the row folds into a three-area grid: the plate stays on the left, asking price
and change share the top line, the address sits under them, and the nearby sale becomes a
full width strip with its own `Nearby sale` label supplied by CSS. The column header row is
hidden there, because each cell now labels itself.

The search console below 1000px folds from five columns to two, with `Where` and the
search button spanning full width.

## Components

**The sign** (`header.sign`). A sticky black band: brand, a lamp pill carrying the
connection state, a Connect jump, and the day/night toggle. The lamp is the one place
state is reported: grey `Preview`, green `Connected`, blinking red `Calling portals`,
grey `No service`.

**The destination console** (`form.console`). A 2px black rectangle divided by hairlines
into four fields and one solid black `Search all portals` block. Fields carry 9.5px
uppercase labels above 17.5px inputs. The submit block turns signal red on hover. A
footer strip under it states the coverage honestly: which cities the snapshot holds, what
a nearby sale actually is, and that EPC and £/sqft appear once an MHCLG key is set.

**The destination band** (`.dest`). Sticks under the sign and names what the board is
currently showing, plus the tally: how many homes, how many merged across portals, how
many carry a nearby sale. The tally is the dedup promise, counted.

**The row** (`.brow`). One home, one row, the whole row an anchor to the source listing.
Photo plate with the portal stamps overlaid bottom-left (`RM`, `ZPL`, `OTM`, `OR`, `SR`),
asking price in condensed mono, address in expanded caps with spec and chips beneath, the
nearby sale price with its date and postcode, and the change plate in the platform-number
position.

**The change plate** (`.chgp`). The memorable slot: a bordered plate carrying the delta
between the nearby sale and today's asking price, in signal red with a triangle for
direction. When there is no Land Registry sale in the postcode it becomes a dashed plate
holding `—`. That is a designed state, not an error.

**The claim the board is careful about.** Portal search rows usually give a street and an
outcode, no house number ("Cross Green Lane, Leeds, LS9"), so the Land Registry record we
can reach is the latest sale in the same postcode, not that home's own history. The column
says `Last sale nearby`, the plate says `Vs nearby`, and the mobile strip labels itself
`Nearby sale`. On the rare row where the house number on the listing matches the one on
the deed, a black `This home` tag sits beside the price. The surface never claims the
stronger version of the fact than the data supports.

**Chips.** `One home · N listings` on black when the record was merged, the EPC band on
its official colour, `£/sqft` outlined. Any of them can be absent.

**Onward travel** (`.onwardsec`). The MCP pitch, below the board and after the proof:
three bordered panels with the local config, the hosted connector, and what you can then
ask. A house hunter never has to read this section to use the page.

## Motion

One authored moment. When rows land they flap over, `rotateX(-86deg)` to flat, 440ms on
`cubic-bezier(.16, 1, .3, 1)`, staggered 26ms per row via a `--i` custom property. That
is the board's own motion and the only place it appears.

Everything else is functional and fast: 140 to 160ms hover on rows and buttons, a
pulsing skeleton while a search is in flight, and a blinking lamp. `prefers-reduced-motion`
turns off the flap, the skeleton pulse and the lamp blink.

## States the surface has to be honest about

- **Live.** Token accepted, `/api/search` answering. Lamp green, snapshot age printed in
  the board footer.
- **Preview.** No server reachable, or a static host, or a shared link. A notice strip
  says these are real cached rows and not a live search, and the coverage line changes to
  match. Preview never masquerades as live.
- **Locked.** The API answered 401. A full-screen lock takes the token and probes
  `/api/ping` before letting the board go live.
- **Empty.** Different copy for live and preview, both naming the actual fix (widen the
  filters, or search one of the three covered cities).
- **Missing data.** No recorded sale in the postcode, no EPC, no floor area. Each one is
  stated in place.
  Nothing is invented to fill a slot.

## Accessibility

WCAG AA contrast on both boards. A skip link to the board. Real `:focus-visible` in
signal red at 2px. The buy/rent segment is a labelled `role="group"` of buttons carrying
`aria-pressed`; the theme toggle carries `aria-pressed` and swaps its label. Every row
anchor has an `aria-label` of price plus address, since the row itself is a grid of
fragments. Tap targets stay at or above 44px on mobile through the console minimum
heights and the folded row layout.
