"""List the fonts inside a PDF and stop if any is Type 3.   python pdf_fonts.py file.pdf"""
import pathlib
import re
import sys
import zlib

raw = pathlib.Path(sys.argv[1]).read_bytes()
parts = [raw]
for found in re.finditer(rb"stream\r?\n", raw):
    try:
        parts.append(zlib.decompressobj().decompress(raw[found.end():]))
    except zlib.error:
        pass
text = b"\n".join(parts)
types = {kind: len(re.findall(rb"/Subtype\s*/" + kind + rb"\b", text)) for kind in (b"Type3", b"Type0", b"TrueType", b"CIDFontType2", b"CIDFontType0", b"Type1")}
names = sorted({name.decode() for name in re.findall(rb"/BaseFont\s*/([\w+-]+)", text)})
print("PDF fonts:", ", ".join(names), "|", ", ".join(f"{k.decode()} {n}" for k, n in types.items() if n))
if types[b"Type3"] or not names or any("IBMPlexSans" not in name for name in names):
    sys.exit("The PDF must embed IBM Plex Sans only, and no Type 3 font")
