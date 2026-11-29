# Brand: Vazhi · வழி

The platform brand for the SaaS product (the company that sells it to traders). Each trader's own business name still shows in the app header.

**Name:** Vazhi (வழி, "the way / the route"). Alternatives considered: Thirumal (Perumal), Kandan (Murugan). Names that are already taken by software companies in this space and were dropped: Velan, Kanakku, Vasool. This was a web check only, not a trademark search: file a proper trademark search before printing anything.

**Mark:** a V (the way) with a golden leaf-blade rising from it (the vel, and growth). Works from 16 px to a billboard.

| Use | Colour |
|---|---|
| Navy (headers, logo tile, wordmark) | `#16205A` |
| Deep navy (dark backgrounds) | `#0F1740` |
| Indigo (primary buttons, links, active menu) | `#2F3FA0` |
| Turmeric (logo blade, Tamil name, progress) | `#F2A900` |
| Go / wait / stop (status only, never decoration) | `#15803D` / `#92400E` / `#B91C1C` |

**Type:** Inter (Latin, numbers: always tabular) with Noto Sans Tamil for Tamil. Bold for names and money, medium for labels.

**Files:** `logo-light.svg` (on white), `logo-dark.svg` (on navy), `mark.svg`, `favicon.ico`, `png/` (app icons 192/512, maskable, Apple touch, 1200x630 share image). Text in the SVGs is converted to shapes, so they look the same on any computer.

**Rules:** keep clear space equal to the width of the V's stroke around the mark; do not recolour the blade; do not put the navy tile on a navy background (use the lighter `#2B3CA8` tile, as the app header does).

**Re-brand:** edit `NAME`, `NAME_TA`, `DESC` at the top of `build.py` and run `python3 brand/build.py` (needs `rsvg-convert`, Pillow, Inter and Noto Sans Tamil installed); change `app/web/src/brand.ts` to match and copy `png/` and `mark.svg` into `app/web/public/`.
