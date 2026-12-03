# Brand: Naanayam · நாணயம்

The platform brand for the SaaS product (the company that sells it to traders). Each trader's own business name still shows in the app header.

**Name:** Naanayam (நாணயம்). In Tamil it means both "coin" and "honesty, good credit standing", which is what a credit-and-collections product sells. Chosen on 29 Nov 2026 from three rounds of options (earlier working name: Vazhi). Names dropped because software already uses them: Vanigam, Velan, Kanakku, Vasool. Sarakku was dropped because it is also Tamil slang for liquor. Name checks were short web searches only, not trademark searches: do a proper trademark search before printing or registering anything.

**Mark:** a stack of three gold coins, the top one ticked, on a rounded navy tile (option F of six; the owner chose it over the single coin and tick). Works from 16 px to a billboard.

| Use | Colour |
|---|---|
| Navy (headers, logo tile, wordmark) | `#16205A` |
| Deep navy (dark backgrounds) | `#0F1740` |
| Indigo (primary buttons, links, active menu) | `#2F3FA0` |
| Turmeric (coin, Tamil name, progress) | `#F2A900` |
| Go / wait / stop (status only, never decoration) | `#15803D` / `#92400E` / `#B91C1C` |

**Type:** Inter (Latin, numbers: always tabular) with Noto Sans Tamil for Tamil. Bold for names and money, medium for labels.

**Files:** `logo-light.svg` (on white), `logo-dark.svg` (on navy), `mark.svg`, `favicon.ico`, `png/` (app icons 192/512, maskable, Apple touch, 1200x630 share image). Text in the SVGs is converted to shapes, so they look the same on any computer.

**Rules:** keep clear space around the mark equal to the width of the tick stroke; do not recolour the coins; do not put the navy tile on a navy background (use the lighter `#2B3CA8` tile, as the app header does).

**Re-brand:** edit `NAME`, `NAME_TA`, `DESC` and `MARK` at the top of `build.py` and run `python3 brand/build.py` (needs `rsvg-convert`, Pillow, Inter and Noto Sans Tamil installed); change `app/web/src/brand.ts`, `Logo.tsx`, `i18n.ts` (`appName`), `index.html` and `public/manifest.webmanifest` to match, and copy `png/` and `mark.svg` into `app/web/public/`.
