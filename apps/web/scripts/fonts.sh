#!/bin/sh
# Rebuilds src/fonts/*.woff2 from Anek by Ek Type (SIL Open Font License 1.1).
# Source: https://github.com/google/fonts, ofl/aneklatin and ofl/anekdevanagari, saved as AnekLatin.ttf and AnekDevanagari.ttf
# Needs fonttools and brotli (pip install fonttools brotli). Usage: sh scripts/fonts.sh <folder with the .ttf files>
#
# sha256 of the files used:
#   ef7077abf2166add6ab6a64b4a4a4407859bf4f9e5b9058b51ac01ada136b295  AnekLatin.ttf
#   b88cf0ff5705599b2f16fce4ba9ce2029f76106dd24f0419976c417d89f20888  AnekDevanagari.ttf
set -e
SRC="$1"; OUT="$(dirname "$0")/../src/fonts"; TMP="$(mktemp -d)"
# Basic Latin, the punctuation the text uses, the rupee sign (U+20B9), minus and arrow.
U="U+0020-007E,U+00A0,U+00B7,U+00D7,U+2013,U+2014,U+2018,U+2019,U+201C,U+201D,U+2022,U+2026,U+20B9,U+2212,U+2192"
for f in AnekLatin AnekDevanagari; do
  python3 -m fontTools.varLib.instancer "$SRC/$f.ttf" wdth=100 wght=400:800 -o "$TMP/$f.ttf"
done
python3 -m fontTools.subset "$TMP/AnekLatin.ttf" --unicodes="$U" --layout-features='kern,liga,tnum' \
  --flavor=woff2 --no-hinting --desubroutinize --output-file="$OUT/AnekLatin.woff2"
# Only the name in Hindi.
python3 -m fontTools.subset "$TMP/AnekDevanagari.ttf" --text="कितना बचा?" --layout-features='*' \
  --flavor=woff2 --no-hinting --desubroutinize --output-file="$OUT/AnekDevanagari.woff2"
rm -r "$TMP"
