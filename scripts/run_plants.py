"""Run the decision rule on every plant, product and year, then stress it. Writes the results, prints a summary."""
import contextlib
import copy
import csv
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent.parent))
from calc import cbam

table = lambda name: list(csv.DictReader(open(f"data/clean/{name}.csv", encoding="utf-8")))
LISTED = {p["serial"]: p for p in table("plants")}  # the plants in the tool, from India's draft list
PLANTS = [{**p, "route": json.loads(p["route"]), "products": p["products"].split()} for p in table("plant_routes")]
PRICE = cbam.RULES["price"]["eur"]
# India's figure as a stand-in for the EU figure: times 0.88 to 1.04
LOW, HIGH = cbam.RULES["ranges"]["listed"]
FEE = 150_000     # a vendor estimate, the cautious end
TONNES = 10_000   # not a plant's real exports, which nobody publishes. The same made-up amount for all


def case(plant, product, year, high=HIGH, **changes):
    listed = LISTED[plant["serial"]]
    figure = float(listed["intensity_2023_24"])
    return {"year": year, "product": product, "route": plant["route"], "emissions": (figure * LOW, figure * high), "price": PRICE,
            "tonnes": TONNES, "output": float(listed["output_2023_24_t"]), "fee": FEE, "kept": 1, "cuts": [], **changes}


def write(path, rows):
    with open(path, "w", newline="", encoding="utf-8") as out:
        writer = csv.DictWriter(out, rows[0])
        writer.writeheader()
        writer.writerows(rows)


results, cases, answers = [], [], []
for plant in PLANTS:
    listed = LISTED[plant["serial"]]
    cut = float(listed["intensity_2023_24"]) - float(listed["target_2026_27"])
    for product in plant["products"]:
        for year in range(2026, 2035):
            c = case(plant, product, year)
            r = cbam.decide(c)
            cases.append(c)
            answers.append({**r, "flips": cbam.flips(c, (LOW, HIGH)), "parts": cbam.saving_parts(c)})
            tonnes = r["tipping_tonnes"][0]
            results.append({
                "serial": plant["serial"], "plant": plant["plant"], "product": product, "year": year,
                "india_list_figure": listed["intensity_2023_24"], "pay": round(r["pay"], 2),
                "prove_low": round(r["prove"][0], 2), "prove_high": round(r["prove"][1], 2),
                "saving_low": round(r["pay"] - r["prove"][1], 2), "saving_high": round(r["pay"] - r["prove"][0], 2),
                "decision": r["decision"], "tonnes_to_cover_fee": "" if tonnes is None else round(tonnes),
                "tipping_emissions_low": round(r["tipping_emissions"][0], 2), "tipping_emissions_high": round(r["tipping_emissions"][1], 2),
                "india_target_drop_low": round(cut * LOW * PRICE, 2), "india_target_drop_high": round(cut * HIGH * PRICE, 2),
                "status": "provisional" if r["provisional"] else "in force"})
write("data/clean/results.csv", results)
pathlib.Path("data/check").mkdir(exist_ok=True)   # test files, not published
json.dump({"cases": cases, "answers": answers}, open("data/check/plant_cases.json", "w", encoding="utf-8"))


@contextlib.contextmanager
def rules(**change):
    """Run with changed rules, then put them back."""
    kept = copy.deepcopy(cbam.RULES)
    try:
        for y in cbam.RULES["years"].values():
            factor = change.get("benchmarks", 1)
            y["sinter"] *= factor
            y["pig_iron"] *= factor
            for values in y["products"].values():
                for column in values.values():
                    for route in column:
                        column[route] *= factor
        for p in cbam.RULES["products"].values():
            p["default"] *= change.get("defaults", 1)
        cbam.RULES["example"].update(change.get("example", {}))
        yield
    finally:
        cbam.RULES.clear()
        cbam.RULES.update(kept)


STRESSES = {
    "none": ({}, {}),
    "emissions +20% instead of +4%": ({"high": 1.2}, {}),
    "price EUR 60": ({"price": 60}, {}), "price EUR 120": ({"price": 120}, {}),
    "benchmarks 5% lower": ({}, {"benchmarks": 0.95}), "benchmarks 10% lower": ({}, {"benchmarks": 0.9}),
    "India's default 10% lower": ({}, {"defaults": 0.9}), "India's default 20% lower": ({}, {"defaults": 0.8}),
    "pig iron 1.0 t instead of 0.8": ({}, {"example": {"pig_iron_per_crude": 1.0}}),
    "no yield loss": ({}, {"example": {"crude_per_product": 1.0}}), "yield loss 10%": ({}, {"example": {"crude_per_product": 1.1}}),
    "fee EUR 50,000": ({"fee": 50_000}, {}), "fee EUR 500,000": ({"fee": 500_000}, {}),
    "1,000 t to Europe": ({"tonnes": 1_000}, {}), "100,000 t to Europe": ({"tonnes": 100_000}, {}),
    "mill keeps 25% of the saving": ({"kept": 0.25}, {}),
    "all against: +20%, default and benchmarks 10% lower": ({"high": 1.2}, {"benchmarks": 0.9, "defaults": 0.9}),
}
stress = []
for name, (changes, rule_change) in STRESSES.items():
    with rules(**rule_change):
        for plant in PLANTS:
            for product in plant["products"]:
                for year in (2026, 2027, 2030):
                    c = case(plant, product, year, **changes)
                    c["tonnes"] = min(c["tonnes"], c["output"])
                    r = cbam.decide(c)
                    stress.append({"stress": name, "plant": plant["plant"], "product": product, "year": year,
                                   "decision": r["decision"], "net_low": round(r["net_saving"][0], 2), "net_high": round(r["net_saving"][1], 2)})
write("data/check/stress.csv", stress)

if __name__ == "__main__":
    print("CN 7208 (or 7214 where no flat steel), 2026 at EUR", PRICE)
    for plant in PLANTS:
        product = "7208" if "7208" in plant["products"] else "7214"
        r = next(x for x in results if x["serial"] == plant["serial"] and x["product"] == product and x["year"] == 2026)
        print(f"  {r['plant'][:36]:36} {product} list {r['india_list_figure']}  pay {r['pay']:.0f}  prove {r['prove_low']:.0f} to {r['prove_high']:.0f}"
              f"  saves {r['saving_low']:.0f} to {r['saving_high']:.0f}  {r['decision']}  fee covered at {r['tonnes_to_cover_fee']} t")
    print("Decisions:", {d: sum(r["decision"] == d for r in results) for d in {r["decision"] for r in results}})
    base = {(s["plant"], s["product"], s["year"]): s["decision"] for s in stress if s["stress"] == "none"}
    for name in STRESSES:
        moved = [s for s in stress if s["stress"] == name and s["decision"] != base[s["plant"], s["product"], s["year"]]]
        print(f"  {name:52} changed {len(moved)} of {len(base)}", sorted({(s['plant'], s['year'], s['decision']) for s in moved})[:7])
