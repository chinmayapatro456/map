# Icon and visual system

One icon family, one geometry, one place to change it. This note is the
reference the audit asked for: if you add a control, match what is here.

## The icon set

Every symbol lives in a single inline sprite at the top of `index.html`
(`<svg id="icon-sprite">`). Controls reference a symbol by id:

```html
<button class="icon-btn" aria-label="Share this view" title="Share this view">
  <svg class="ico" aria-hidden="true"><use href="#i-share"/></svg>
</button>
```

Rules that hold for the whole set:

| Property | Value |
|---|---|
| Source viewBox | `24 × 24`, every symbol |
| Stroke | `1.75`, `currentColor` |
| Line caps and joins | round |
| Fill | none, except a deliberate solid dot inside an outline |
| Display size | 18 px compact controls, 20 px dock and primary navigation |
| Colour | inherited from the control; never hard-coded in the symbol |
| Accessible name | on the button (`aria-label`), never on the SVG |

Do not add a second icon library, an emoji, or a Unicode glyph (`×`, `⋯`, `⌖`,
`+`, `−`) as a control. If a symbol is missing, draw it on the same grid and add
it to the sprite.

## Mapping

| Area / action | Symbol | Where it appears |
|---|---|---|
| Explore | `i-map` | Mode nav, study actions, exit practice |
| Thematic Atlas | `i-layers` | Mode nav, "Show related layers" |
| Maps+ | `i-shapes` | Thematic menu |
| Economy | `i-chart` | Thematic menu |
| History & Art | `i-landmark` | Thematic menu, heritage study card |
| Practice | `i-clipboard` | Mode nav, first-run welcome |
| World | `i-globe` | Mode nav |
| Search | `i-search` | Tool dock |
| Layers | `i-layers` | Tool dock, drawer |
| Study notes | `i-book` | Tool dock |
| Measure | `i-ruler` | Tool dock |
| Notes / drawing | `i-pencil` | Tool dock |
| More | `i-ellipsis` | Tool dock |
| Options | `i-settings` | Header |
| Help | `i-help` | Header |
| Share | `i-share` | Header, options menu, study actions |
| Export image | `i-download` | Header, options menu, outline map |
| Fullscreen | `i-expand` / `i-collapse` | Header; the icon follows the state |
| Reset view | `i-reset` | Map control stack |
| Pan lock | `i-hand` | Map control stack |
| Zoom in / out | `i-plus` / `i-minus` | Map control stack |
| Drawer collapse | `i-chevron` | Layer and world drawers; rotates 180° |
| Close | `i-close` | Every panel, every active-layer chip |
| Check | `i-check` | Correct answers, "On" row state |
| Alert | `i-alert` | Boot banner, failed layer rows |
| Locate | `i-locate` | "Locate on map" |
| Pin | `i-pin` | Legend pin, UPSC overlay rows |
| Relief | `i-mountain` | Geographical toggle, physical study card |
| Blank map | `i-blank` | Blank toggle, Mains rail |
| Reference lines | `i-lines` | Drainage group, grid group, reference pills |

## Layer swatches

A layer row carries a swatch beside the name so colour and shape agree in the
drawer, on the map and in the legend. The swatch classes are `.sw-area`,
`.sw-line`, `.sw-point`, `.sw-river`, `.sw-wet`, `.sw-park`, `.sw-road`,
`.sw-range`, `.sw-glacier`, `.sw-special`, `.sw-grid`, `.sw-ramp`, `.sw-none`
and `.sw-upsc`. Meaning never rests on colour alone: each one also differs in
shape, dash pattern or fill.

## Surfaces

| Token | Use |
|---|---|
| `--surface` | Reading panels: drawers, modals, menus, legend, study cards (≈ 0.96 alpha) |
| `--surface-float` | Small floating controls: header, tool dock, pills (≈ 0.82 alpha) |
| `--shadow` | One shadow, used to lift a panel off the map |
| `--radius-card` | 14 px, panels and cards |
| `--radius-ctl` | 10 px, buttons and inputs |

Long-form study text sits on `--surface` and never on a translucent card over a
busy basemap.

## Type and spacing

| Element | Desktop size |
|---|---|
| Drawer / panel heading | 16 px |
| Card heading | 12.5–14 px |
| Body and study content | 12.5–15 px |
| Layer row | 13 px |
| Metadata and helper text | 10.5–11.5 px |

Spacing uses the scale `--s1` … `--s6` (4, 8, 12, 16, 24, 32 px). Sentence case
for headings; uppercase is reserved for small section markers such as a group
heading in the layer drawer.

## Contrast

All three themes are checked against WCAG 2.2 AA on the rendered panel surface:

| Theme | Ink | Secondary | Accent | Filled state |
|---|---|---|---|---|
| Light | 16.25:1 | 5.38:1 | 5.42:1 | white on accent 5.47:1 |
| Atlas | 14.92:1 | 4.93:1 | 5.11:1 | white on accent 5.41:1 |
| Dark | 14.89:1 | 7.00:1 | 9.67:1 | dark ink on accent 8.98:1 |

The Dark theme inverts its filled states to dark ink, because white on the
bright teal accent is only 1.86:1.

## Focus

Every interactive element shows `outline: 2px solid var(--accent)` with a 2 px
offset, including chips, drawer handles, menu items and `<summary>` elements.
The search field draws its own ring. `prefers-reduced-motion` removes every
transition and the spinner animation keeps a text label beside it.
