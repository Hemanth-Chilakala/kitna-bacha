#!/bin/sh
# Rebuilds src/fonts/*.woff2 from the upstream Noto files (SIL Open Font License 1.1).
# Source: https://github.com/notofonts/notofonts.github.io, fonts/<Family>/unhinted/ttf/
# Needs fonttools and brotli (pip install fonttools brotli). Usage: sh scripts/fonts.sh <folder with the .ttf files>
#
# sha256 of the files used:
#   f3961a9cde016d41a4879aecda1474d3a36d6bf54fa0e4643de029cc2248b0e8  NotoSans-Regular.ttf
#   a7af8d4a11e8e49fea9a19786a6469210b512cd4061413e8036bdd2425722795  NotoSans-SemiBold.ttf
#   87cb2d84472a7d66da659ee47b6cdb9552326e8c128245231f191b6ac72529d9  NotoSans-Bold.ttf
#   4f5f40f178242ed30eb4c32f12d39469da086e7e9957cb2e3fa5f28e0e3d1efe  NotoSerif-SemiBold.ttf
#   24ad531e6b05ddad8c3d89572d2c93eb86a6b74e652ce7ee3c3e171de68e84c3  NotoSerif-Bold.ttf
#   c4b3c971741ecdb40f5a443bce754e8fe91efe761b6ea10c92be7c3597cdadc4  NotoSerif-Italic.ttf
set -e
SRC="$1"; OUT="$(dirname "$0")/../src/fonts"
# Basic Latin, the punctuation the text uses, the rupee sign (U+20B9), minus and arrow.
U="U+0020-007E,U+00A0,U+00B7,U+00D7,U+2013,U+2014,U+2018,U+2019,U+201C,U+201D,U+2022,U+2026,U+20B9,U+2212,U+2192"
for f in NotoSans-Regular NotoSans-SemiBold NotoSans-Bold NotoSerif-SemiBold NotoSerif-Bold NotoSerif-Italic; do
  pyftsubset "$SRC/$f.ttf" --unicodes="$U" --layout-features='kern,liga,tnum,lnum,pnum' \
    --flavor=woff2 --no-hinting --desubroutinize --output-file="$OUT/$f.woff2"
done
