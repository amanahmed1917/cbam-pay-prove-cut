"""What typical cuts are worth, by steel route. National averages, never a named plant."""
import csv
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent.parent))
from calc import cbam

RATE = float(list(csv.DictReader(open("data/raw/ecb_usd_eur.csv", encoding="utf-8")))[-1]["OBS_VALUE"])  # USD for one euro
LOW, HIGH = 0.88, 5.0 / 4.8
PRICE = cbam.RULES["price"]["eur"]
BLAST = "blast_furnace"
COAL_ARC = {"blast_furnace": 0.62, "direct_reduced_iron": 0.26, "scrap": 0.12}  # CEEW 2023, page 61
GAS_ARC = {"blast_furnace": 0.29, "direct_reduced_iron": 0.58, "scrap": 0.13}   # CEEW 2023, Table ES1
# name, average emissions (CEEW 2023, Table ES1), route, share cut, USD per tonne of CO2 (None: no usable cost), new route
CUTS = (("Blast furnace: energy efficiency", 2.46, BLAST, 0.07, 0, None),
        ("Blast furnace: carbon capture, base cost", 2.46, BLAST, 0.59, 64, None),
        ("Blast furnace: carbon capture, best cost", 2.46, BLAST, 0.59, 26, None),
        ("Coal reduced iron with arc furnace: energy efficiency", 2.51, COAL_ARC, 0.06, 0, None),
        ("Blast furnace to gas reduced iron with arc furnace", 2.46, BLAST, 1 - 1.91 / 2.46, None, GAS_ARC))
rows = []
for name, average, route, share, dollars, new_route in CUTS:
    for year in (2026, 2030, 2034):
        cut = {"amount": average * LOW * share, "cost": (dollars or 0) / RATE}  # counted at the low end, to be careful
        if new_route:
            cut["route"] = new_route
        r = cbam.decide({"year": year, "product": "7208", "route": route, "emissions": (average * LOW, average * HIGH), "price": PRICE,
                         "tonnes": 10_000, "output": 1_000_000, "fee": 150_000, "kept": 1, "cuts": [cut]})["cuts"][0]
        needed = r["share_needed"]
        show = lambda s: "no share is enough" if s is None else f"{100 * s:.0f}%"
        rows.append([name, year, round(cut["amount"], 3), "not known" if dollars is None else round(cut["cost"], 2),
                     round(r["drop_if_proved"][0], 2), round(r["drop_if_proved"][1], 2),
                     "cost not known" if dollars is None else "none needed" if needed is None else f"{show(needed[0])} / {show(needed[1])}",
                     "provisional" if year > 2026 else "in force"])
with open("data/clean/cuts_by_route.csv", "w", newline="", encoding="utf-8") as out:
    csv.writer(out).writerows([["cut", "year", "tonnes_co2_per_t", "eur_per_t_co2", "charge_drop_low", "charge_drop_high",
                                "export_share_needed_at_each_end", "status"], *rows])
for r in rows:
    print(*r, sep=" | ")
