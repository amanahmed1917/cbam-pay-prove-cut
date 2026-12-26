"""Build the site into _site: one page for the opening, the tool and the story, one page for the data, and the files to download."""
import base64
import csv
import html
import json
import pathlib
import re
import shutil

import pypdfium2

HERE = pathlib.Path(__file__).resolve().parent
ROOT, OUT = HERE.parent, HERE.parent / "_site"
read = lambda path: path.read_text(encoding="utf-8")
table = lambda name: list(csv.DictReader(open(ROOT / f"data/clean/{name}.csv", encoding="utf-8")))
font = lambda weight: "data:font/woff2;base64," + base64.b64encode((HERE / f"fonts/ibm-plex-sans-latin-{weight}-normal.woff2").read_bytes()).decode()
data = lambda name: json.dumps(json.loads(read(ROOT / f"data/tool/{name}.json")), separators=(",", ":"))
style = read(HERE / "site.css").replace("/*FONT400*/", font(400)).replace("/*FONT600*/", font(600))
calc = re.sub(r"^export ", "", read(ROOT / "tool/calc.js"), flags=re.M)
code = "\n".join(read(HERE / f"{name}.js") for name in ("tool", "cut", "screens"))
script = f'"use strict";\n(() => {{\nconst RULES = {data("rules")};\nconst PLANTS = {data("plants")};\nconst FACTS = {data("report")};\n{calc}\n{code}\nrender();\n}})();'
assert "</script" not in script
OUT.mkdir(exist_ok=True)
(OUT / "index.html").write_text(read(HERE / "index.html").replace("/*STYLE*/", style).replace("/*SCRIPT*/", script), encoding="utf-8")

# The data page
FILES = (("results.csv", "Pay and prove for the twelve plants, by product, 2026 to 2034"),
         ("tonnage.csv", "Tonnes that cover the verifier's fee, and the answer at 1,000 and 10,000 tonnes"),
         ("cuts_by_route.csv", "Typical cuts by steel route, from national averages"),
         ("cut_costs.csv", "What cuts cost, from two published studies"),
         ("plants.csv", "India's draft figures for the twelve plants"),
         ("plant_routes.csv", "How each plant makes steel, with the evidence"),
         ("plant_products.csv", "What each of the twelve plants sells, with the evidence"),
         ("hazira_figures.csv", "Three published figures for one plant"),
         ("benchmarks_by_import_year.csv", "EU benchmarks, stored by year so new ones can replace them"),
         ("yearly_factors.csv", "The EU's yearly factors and mark-ups, 2026 to 2034"),
         ("default_values_india.csv", "The EU's default emissions for Indian steel"),
         ("certificate_price.csv", "Certificate price by quarter"),
         ("eu_imports_from_india.csv", "EU steel imports from India, by month"),
         ("quota_india.csv", "India's EU quota by product and quarter"))
SOURCES = ("eu_default_values_v2.xlsx", "eu_reg_2026_1740.xhtml", "eu_reg_2025_2620.xhtml", "eu_guidance_4_free_allocation.pdf", "eu_guidance_5d_iron_steel.pdf", "eu_cbam_price.html",
           "eu_reg_2026_1384.xhtml", "eu_reg_2026_1457_quota_split.xhtml", "eurostat_in_7208.json", "in_gsr517e.pdf", "ref_ceew_macc_steel.pdf", "in_mos_gsi_report.pdf", "ref_sandbag_updated.pdf")
source_rows = {cells[0]: cells for cells in ([c.strip() for c in line.strip("| \n").split(" | ")] for line in read(ROOT / "data/SOURCES.md").splitlines() if line.startswith("| ") and " | http" in line)}
rules, plants = json.loads(read(ROOT / "data/tool/rules.json")), json.loads(read(ROOT / "data/tool/plants.json"))
low, high = rules["ranges"]["listed"]
ROUTE = {"blast_furnace": "blast furnace", "direct_reduced_iron": "direct reduced iron", "scrap": "scrap"}
made = lambda route: ROUTE[route].capitalize() if isinstance(route, str) else ", ".join(f"{round(100 * share)}% {ROUTE[name]}" for name, share in route.items())
esc = html.escape
files = "".join(f'<tr><th scope="row">{name}</th><td>{esc(what)}</td><td><a href="data/{name}" download>Download</a></td></tr>' for name, what in (*FILES, ("SOURCES.md", "Link, date and checksum for every source")))
plant_rows = "".join(f'<tr><th scope="row">{esc(p["name"])}</th><td data-name="Made by">{esc(made(p["route"]))}</td><td class="num" data-name="India\'s figure">{p["figure"]:.2f}</td><td class="num" data-name="Likely EU figure">{p["figure"] * low:.2f} to {p["figure"] * high:.2f}</td></tr>' for p in sorted(plants, key=lambda p: p["name"].lower()))
hazira = table("hazira_figures")
most = max(float(r["tco2_per_t"]) for r in hazira)
bars = "".join(f'<div class="one-bar"><p>{esc(r["figure"])}, {esc(r["year"])}. <span class="soft">{esc(r["counts"])}</span></p><div><i class="price" style="width:calc((100% - 90px) * {float(r["tco2_per_t"]) / most:.4f})"></i><b>{float(r["tco2_per_t"]):.2f}</b></div></div>' for r in hazira)
sources = "".join(f'<tr><th scope="row"><a href="{esc(source_rows[name][3])}" rel="noreferrer">{esc(source_rows[name][1])}</a></th><td>{esc(source_rows[name][2])}</td></tr>' for name in SOURCES)
facts = json.loads(read(ROOT / "data/tool/report.json"))
page = read(HERE / "data.html")
for mark, text in (("/*STYLE*/", style), ("<!--FILES-->", files), ("<!--PLANTS-->", plant_rows), ("<!--HAZIRA-->", bars), ("<!--SOURCES-->", sources),
                   ("<!--CERTIFICATES-->", f'{facts["eu_example"]["certificates"]:,}'), ("<!--TONNES-->", f'{facts["eu_example"]["tonnes"]:,}'), ("<!--RANGE-->", f"{low:.2f} to {high:.2f}"), ("<!--COUNT-->", str(len(source_rows)))):
    assert mark in page, mark
    page = page.replace(mark, text)
(OUT / "data.html").write_text(page, encoding="utf-8")

(OUT / "data").mkdir(exist_ok=True)
for name, _ in FILES:
    shutil.copy(ROOT / "data/clean" / name, OUT / "data" / name)
shutil.copy(ROOT / "data/SOURCES.md", OUT / "data/SOURCES.md")
shutil.copy(HERE / "icon.svg", OUT / "icon.svg")
shutil.copy(HERE / "fonts/IBM_Plex_LICENSE.txt", OUT / "IBM_Plex_LICENSE.txt")
shutil.copy(ROOT / "report/pay-prove-or-cut.pdf", OUT / "report.pdf")
pypdfium2.PdfDocument(str(OUT / "report.pdf"))[0].render(scale=1.25).to_pil().save(OUT / "cover.png")   # the picture shown when someone shares the link
print("site built:", ", ".join(sorted(p.name for p in OUT.iterdir())))
