#!/usr/bin/env python
"""tools/subset-icons.py — cut the Phosphor icon font down to the icons the app uses.

The shipped font carries every Phosphor glyph (147 KB). The app names about 260 of
them as literals in js/, css/app.css and the HTML pages, and builds none of them by
string concatenation (checked by hand before this script was written). Subsetting to
those codepoints took the file to ~25 KB.

    python tools/subset-icons.py            # rewrite tools/vendor/phosphor/Phosphor.woff2
    python tools/subset-icons.py --check     # report only, change nothing

Run it again after adding a new `ph-*` icon to the app, then rebuild. Needs
`pip install fonttools brotli`. The vendored font is committed, so this is a
maintenance tool, not part of the build.
"""
import glob
import re
import sys
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
CSS = ROOT / 'tools' / 'vendor' / 'phosphor' / 'phosphor-regular.css'
FONT = ROOT / 'tools' / 'vendor' / 'phosphor' / 'Phosphor.woff2'

# name -> codepoint, from the icon sheet
sheet = {}
for m in re.finditer(r'\.ph-([a-z0-9-]+):before\s*\{\s*content:\s*"\\([0-9a-fA-F]+)"', CSS.read_text(encoding='utf-8')):
    sheet[m.group(1)] = int(m.group(2), 16)

sources = [p for p in glob.glob(str(ROOT / 'js' / '**' / '*.js'), recursive=True)]
sources += glob.glob(str(ROOT / '*.html'))
sources += glob.glob(str(ROOT / 'css' / '*.css'))

used = set()
unknown = set()
for p in sources:
    text = pathlib.Path(p).read_text(encoding='utf-8', errors='ignore')
    for m in re.finditer(r'\bph-([a-z0-9]+(?:-[a-z0-9]+)*)', text):
        name = m.group(1)
        if name in sheet:
            used.add(name)
        elif not re.fullmatch(r'(x|sm|lg|xl|2xl|fill|bold|thin|light|duotone|regular)', name):
            unknown.add(name)

codes = sorted(sheet[n] for n in used)
print('icons in sheet: %d, named by the app: %d, unknown names: %d' % (len(sheet), len(used), len(unknown)))
if unknown:
    print('  unknown (ignored): ' + ', '.join(sorted(unknown)[:20]))

if '--check' in sys.argv:
    sys.exit(0)

from fontTools.ttLib import TTFont  # noqa: E402
from fontTools import subset  # noqa: E402

before = FONT.stat().st_size
options = subset.Options()
options.flavor = 'woff2'
options.layout_features = ['*']
options.hinting = False
options.desubroutinize = True
font = subset.load_font(str(FONT), options)
subsetter = subset.Subsetter(options=options)
subsetter.populate(unicodes=codes)
subsetter.subset(font)
subset.save_font(font, str(FONT), options)

# Verify: every codepoint the app names must still be in the file.
check = TTFont(str(FONT))
have = set()
for table in check['cmap'].tables:
    have.update(table.cmap.keys())
missing = [n for n in used if sheet[n] not in have]
print('Phosphor.woff2: %d KB -> %d KB, glyphs %d, missing %d' % (
    before / 1024, FONT.stat().st_size / 1024, len(have), len(missing)))
if missing:
    print('  MISSING: ' + ', '.join(missing[:20]))
    sys.exit(1)
