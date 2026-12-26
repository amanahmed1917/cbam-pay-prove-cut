"""The limit on "prove first": how many tonnes a year cover the verifier's fee, and what happens at 1,000 t.

Plant figures are stand-ins from India's draft list. The fees are vendor estimates.
"""
import csv
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent.parent))
from calc import cbam

table = lambda name: list(csv.DictReader(open(f"data/clean/{name}.csv", encoding="utf-8")))
LISTED = {p["serial"]: p for p in table("plants")}
LOW, HIGH, PRICE = 0.88, 5.0 / 4.8, cbam.RULES["price"]["eur"]
rows = []
for plant in table("plant_routes"):
    figure, output = (float(LISTED[plant["serial"]][k]) for k in ("intensity_2023_24", "output_2023_24_t"))
    for product in plant["products"].split():
        for year in (2026, 2027, 2030):
            for fee in (50_000, 150_000):
                run = lambda tonnes: cbam.decide({
                    "year": year, "product": product, "route": json.loads(plant["route"]), "emissions": (figure * LOW, figure * HIGH),
                    "price": PRICE, "tonnes": tonnes, "output": output, "fee": fee, "kept": 1, "cuts": []})
                safe, best = run(10_000)["tipping_tonnes"]
                rows.append({"serial": plant["serial"], "plant": plant["plant"], "product": product, "year": year, "fee_eur": fee,
                             "tonnes_to_be_sure": round(safe), "tonnes_at_best": round(best),
                             "at_1000_t": run(1_000)["decision"], "at_10000_t": run(10_000)["decision"],
                             "status": "provisional" if year > 2026 else "in force"})
with open("data/clean/tonnage.csv", "w", newline="", encoding="utf-8") as out:
    writer = csv.DictWriter(out, rows[0])
    writer.writeheader()
    writer.writerows(rows)

# One product a plant, the one the tool opens on: hot-rolled flat steel where it is sold, semi-finished steel where it is not
OPENS_ON = {p["id"]: p["opens_on"] for p in json.load(open("data/tool/plants.json", encoding="utf-8"))}
main = lambda r: r["product"] == OPENS_ON[r["serial"]]
for fee in (50_000, 150_000):
    for year in (2026, 2027, 2030):
        chosen = [r for r in rows if r["fee_eur"] == fee and r["year"] == year and main(r)]
        needed = sorted(r["tonnes_to_be_sure"] for r in chosen)
        counts = {d: sum(r["at_1000_t"] == d for r in chosen) for d in ("prove", "too_close", "pay")}
        print(fee, year, "tonnes to be sure:", needed, "| at 1,000 t:", counts)
        if year == 2026:
            for r in chosen:
                print("    ", r["plant"], r["product"], r["tonnes_at_best"], "to", r["tonnes_to_be_sure"], r["at_1000_t"])
