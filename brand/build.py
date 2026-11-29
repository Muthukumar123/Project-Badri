#!/usr/bin/env python3
"""Builds the logo files from one definition. Run: python3 brand/build.py  (needs rsvg-convert, Pillow, Inter + Noto Sans Tamil fonts)
Change NAME below to re-brand; nothing else needs editing."""
import subprocess, os, sys
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__))
NAME, NAME_TA, DESC = "Naanayam", "நாணயம்", "Distribution OS"
NAVY, NAVY_DEEP, GOLD, SUB = "#16205A", "#0F1740", "#F2A900", "#5B6486"
MARK = f'''<rect width="96" height="96" rx="22" fill="{NAVY}"/>
<path d="M24 55 v10 a24 9 0 0 0 48 0 v-10Z" fill="#C98A00"/>
<ellipse cx="48" cy="55" rx="24" ry="9" fill="{GOLD}"/>
<path d="M24 43 v10 a24 9 0 0 0 48 0 v-10Z" fill="#C98A00"/>
<ellipse cx="48" cy="43" rx="24" ry="9" fill="{GOLD}"/>
<path d="M24 31 v10 a24 9 0 0 0 48 0 v-10Z" fill="#C98A00"/>
<ellipse cx="48" cy="31" rx="24" ry="9" fill="{GOLD}"/>
<path d="M39 31 L45 36 L57 26" fill="none" stroke="{NAVY}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>'''
GLYPH = MARK.split("\n", 1)[1]            # the V and the blade without the navy square (for maskable / reuse)
def svg(w, h, body, bg=None): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">' + (f'<rect width="{w}" height="{h}" fill="{bg}"/>' if bg else "") + body + "</svg>"
def lockup(dark=False):
    ink, sub = ("#FFFFFF", "#C7CCF0") if dark else (NAVY, SUB)
    body = f'''<g transform="translate(6,12) scale(.96)">{MARK}</g>
<text x="112" y="62" font-family="Inter" font-weight="700" font-size="48" letter-spacing="-1.2" fill="{ink}">{NAME}</text>
<text x="113" y="95" font-family="Noto Sans Tamil" font-weight="700" font-size="21" fill="{GOLD}">{NAME_TA}<tspan font-family="Inter" font-weight="500" font-size="13.5" letter-spacing="2.2" fill="{sub}" dx="12">{DESC.upper()}</tspan></text>'''
    return svg(430, 120, body, NAVY_DEEP if dark else None)
def write(name, text): open(f"{HERE}/src/{name}", "w").write(text)
def outline(src, dst):  # text -> shapes so the file looks the same on any computer
    subprocess.run(["rsvg-convert", "-f", "svg", f"{HERE}/src/{src}", "-o", f"{HERE}/{dst}"], check=True)
def png(src, dst, w, h=None, bg=None):
    cmd = ["rsvg-convert", "-w", str(w), "-h", str(h or w), f"{HERE}/src/{src}", "-o", f"{HERE}/png/{dst}"]
    if bg: cmd[1:1] = ["-b", bg]
    subprocess.run(cmd, check=True)
write("mark.svg", svg(96, 96, MARK)); write("logo-light.svg", lockup(False)); write("logo-dark.svg", lockup(True))
# maskable icon: full-bleed navy, artwork kept inside the central 60% safe zone
write("maskable.svg", svg(96, 96, f'<rect width="96" height="96" fill="{NAVY}"/><g transform="translate(14.4,14.4) scale(.7)">{GLYPH}</g>'))
# social/share banner 1200x630
write("share.svg", svg(1200, 630, f'''<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1B2766"/><stop offset="1" stop-color="{NAVY_DEEP}"/></linearGradient></defs><rect width="1200" height="630" fill="url(#g)"/>
<g transform="translate(90,100) scale(2.2)">{MARK.replace(NAVY, "#2B3CA8", 1)}</g>
<g fill="none" stroke="#fff" stroke-linecap="round"><path d="M640 340 C760 340 770 270 880 270 S1010 170 1110 160" stroke-width="5" stroke-dasharray="1 16" opacity=".55"/></g>
<circle cx="640" cy="340" r="11" fill="#fff"/><circle cx="880" cy="270" r="11" fill="#fff"/><circle cx="1110" cy="160" r="22" fill="none" stroke="{GOLD}" stroke-width="4"/><circle cx="1110" cy="160" r="11" fill="{GOLD}"/>
<text x="90" y="400" font-family="Inter" font-weight="700" font-size="96" letter-spacing="-3" fill="#fff">{NAME}</text>
<text x="94" y="470" font-family="Noto Sans Tamil" font-weight="700" font-size="44" fill="{GOLD}">{NAME_TA}</text>
<text x="94" y="540" font-family="Noto Sans Tamil" font-weight="400" font-size="34" fill="#DDE1FA">வசூல் · விநியோகம் · கணக்கு — எல்லாம் ஒரே இடத்தில்</text>
<text x="94" y="582" font-family="Inter" font-weight="500" font-size="24" fill="#AEB6E8">Collections · Delivery · Accounts — all in one place</text>'''))
outline("logo-light.svg", "logo-light.svg"); outline("logo-dark.svg", "logo-dark.svg"); outline("mark.svg", "mark.svg"); outline("share.svg", "share.svg")
for n, s in (("icon-192.png", 192), ("icon-512.png", 512), ("apple-touch-icon.png", 180), ("favicon-32.png", 32), ("favicon-16.png", 16)): png("mark.svg", n, s)
png("maskable.svg", "icon-maskable-512.png", 512); png("share.svg", "share-1200x630.png", 1200, 630)
png("logo-light.svg", "logo-light-860.png", 860, 240, bg="white"); png("logo-dark.svg", "logo-dark-860.png", 860, 240)
ico = [Image.open(f"{HERE}/png/favicon-{s}.png").convert("RGBA") for s in (16, 32)]
ico[1].save(f"{HERE}/favicon.ico", sizes=[(16, 16), (32, 32)], append_images=[ico[0]])
print("brand files written")
