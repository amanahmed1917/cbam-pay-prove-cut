"""Put the report into one page that a browser can print: the pages, the styles, the fonts, the data and the calculation."""
import base64
import json
import pathlib
import re

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
read = lambda path: path.read_text(encoding="utf-8")
font = lambda weight: "data:font/woff2;base64," + base64.b64encode((HERE / f"fonts/ibm-plex-sans-latin-{weight}-normal.woff2").read_bytes()).decode()
data = lambda name: json.dumps(json.loads(read(ROOT / f"data/tool/{name}.json")), separators=(",", ":"))
calc = re.sub(r"^export ", "", read(ROOT / "tool/calc.js"), flags=re.M)
script = f'"use strict";\n(() => {{\nconst RULES = {data("rules")};\nconst PLANTS = {data("plants")};\nconst FACTS = {data("report")};\n{calc}\n{read(HERE / "pages.js")}\n}})();'
style = read(HERE / "report.css").replace("/*FONT400*/", font(400)).replace("/*FONT600*/", font(600))
sections = "\n".join(f'<section class="page" id="p{n}"></section>' for n in range(1, 13))
page = f'<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>Pay, prove or cut</title>\n<style>{style}</style>\n</head>\n<body>\n{sections}\n<script>{script}</script>\n</body>\n</html>\n'
(HERE / "_report.html").write_text(page, encoding="utf-8")
print("report page built,", round(len(page) / 1024), "KB")
