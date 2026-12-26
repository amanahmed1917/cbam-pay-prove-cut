"""Store the EU rules by import year, and write the one file that both the Python and the JavaScript read.

When a new benchmark act is published: add its values as a new set, change ACT_BY_YEAR, and run this again.
"""
import csv
import json

table = lambda name: list(csv.DictReader(open(f"data/clean/{name}.csv", encoding="utf-8")))
ACT = "2025/2620"
ACT_BY_YEAR = {year: ACT for year in range(2026, 2035)}
ROUTES = {"C": "blast_furnace", "D": "direct_reduced_iron", "E": "scrap"}
# One 8-digit code stands for each product. Every rolled code under the heading has the same values
PRODUCTS = {
    "7207": ("Semi-finished steel, rolled or cast", "72071210", "72071210"),
    "7208": ("Hot-rolled flat steel", "7208", "72083900"),
    "7209": ("Cold-rolled flat steel", "7209", "72091690"),
    "7210": ("Coated flat steel", "7210", "72104900"),
    "7213": ("Wire rod", "7213", "72139149"),
    "7214": ("Hot-rolled bars", "72142000", "72142000"),
}


def provisional(year):
    """Why a result for this year can still change. An empty list means the rules are settled."""
    why = []
    if year >= 2027:
        why.append("The EU says updated benchmarks should apply to imports from 1 January 2027. They were not published on 26 December 2026.")
    if year >= 2028:
        why.append("The EU must revise its default values and mark-ups by December 2027.")
    if year >= 2031:
        why.append("Benchmarks and the correction factor are set only up to 2030. This uses the 2030 values.")
    return why


bench = {(r["cn"], r["column"], r["route"]): float(r["tco2e_per_t"]) for r in table("benchmarks")}
default = {r["cn"]: r for r in table("default_values_india")}
pick = lambda cn, column, route: bench.get((cn, column, route), bench.get((cn, column, "")))
rows, years = [], {}
for r in table("yearly_factors"):
    year = int(r["year"])
    products = {}
    for product, (_, _, cn8) in PRODUCTS.items():
        own = {name: pick(cn8, "A", code) for code, name in ROUTES.items()}
        full = {name: pick(cn8, "B", code) for code, name in ROUTES.items()}
        products[product] = {"own_step": own, "full_chain": full}
        for name in ROUTES.values():
            rows.append([year, ACT_BY_YEAR[year], product, name, own[name], full[name], "provisional" if year >= 2027 else "in force"])
    years[year] = {
        "cbam_factor": float(r["cbam_factor"]), "correction_factor": float(r["correction_factor"]),
        "mark_up": float(r["default_mark_up"]), "benchmark_act": ACT_BY_YEAR[year], "provisional": provisional(year),
        "sinter": pick("26011200", "A", ""), "pig_iron": pick("72011019", "A", ""), "products": products}
with open("data/clean/benchmarks_by_import_year.csv", "w", newline="", encoding="utf-8") as out:
    csv.writer(out).writerows([["import_year", "act", "product", "steel_route", "own_step", "full_chain", "status"], *rows])
# The one place for a new certificate price: add a row to data/clean/certificate_price.csv, then run scripts/rebuild.sh
quarters = {f"{r['quarter'][-4:]}{r['quarter'][:2]}": float(r["eur"]) for r in table("certificate_price")}
trade = {}
for r in table("eu_imports_from_india"):
    if "2026-01" <= r["month"] <= "2026-10":
        t = trade.setdefault(r["product"], [0, 0])
        t[0] += float(r["tonnes"])
        t[1] += float(r["eur"] or 0)
quota = {r["category"]: {"own": round(float(r["jan_mar_t"])), "shared": round(float(r["shared_quarter_t"]))} for r in table("quota_india")}
QUOTAS = {"7207": None, "7213": [], "7214": [], "7209": [["cold-rolled sheet", "2"]],
          "7208": [["hot-rolled sheet", "1.A"], ["plate", "7"]],
          "7210": [["metal-coated, first group", "4.A"], ["metal-coated, second group", "4.B"], ["organic coated", "5"], ["tin mill products", "6"]]}
rules = {
    "price": {"eur": float(table("certificate_price")[-1]["eur"]), "quarter": table("certificate_price")[-1]["quarter"]},
    # 2026 imports use the price of their own quarter. None: not published yet
    "quarter_prices": {f"2026Q{q}": quarters.get(f"2026Q{q}") for q in range(1, 5)},
    "first_declaration": "2027-09-30",
    # How a figure becomes a range: a listed plant (a stand-in) and a figure the user typed (the verifier's tolerance)
    "ranges": {"listed": [0.88, 5.0 / 4.8], "own": [0.95, 1.05]},
    "start": {"fee": 150000, "tonnes": 10000, "output": 1000000, "plant": "16", "product": "7208", "period": max(q for q in quarters if q.startswith("2026"))},
    # Average customs value of EU imports from India, January to October 2026. None: too few tonnes for an average
    "border_price": {p: trade[p][1] / trade[p][0] if trade[p][0] >= 10_000 else None for p in PRODUCTS},
    # Tonnes the EU took from all of India, January to October 2026
    "imports": {p: trade[p][0] for p in PRODUCTS},
    # Tonnes a quarter from 1 July 2026. None: the product is not in the quota list. Empty: India has no quota of its own
    "quotas": {p: q and [{"name": n, **quota[c]} for n, c in q] for p, q in QUOTAS.items()},
    "out_of_quota_duty": 0.5,
    # Material used per tonne in the EU's own blast furnace example (Guidance No. 5d, Tables 4-4 and 4-6)
    "example": {"sinter_per_pig_iron": 1.4, "pig_iron_per_crude": 0.8, "crude_per_product": 5.0 / 4.8},
    # A verifier must act on errors above this share (2025/2546, Article 5)
    "verifier_tolerance": 0.05,
    "products": {p: {"name": name, "default": float(default[cn]["total_tco2e_per_t"]),
                     "default_route": ROUTES[default[cn]["route"]]} for p, (name, cn, _) in PRODUCTS.items()},
    "years": years}
listed = {p["serial"]: p for p in table("plants")}
plants = [{"id": r["serial"], "name": r["plant"], "products": r["products"].split(), "route": json.loads(r["route"]),
           "figure": float(listed[r["serial"]]["intensity_2023_24"]), "output": float(listed[r["serial"]]["output_2023_24_t"]),
           # Hot-rolled flat steel where the plant sells it. Otherwise semi-finished steel, because hardly any bars reach the EU from India
           "opens_on": "7208" if "7208" in r["products"].split() else "7207",
           "plate_only": "plate only" in r["evidence"]} for r in table("plant_routes")]
json.dump(plants, open("data/tool/plants.json", "w", encoding="utf-8"), indent=1)
json.dump(rules, open("data/tool/rules.json", "w", encoding="utf-8"), indent=1)
print(len(rows), "benchmark rows by import year;", len(PRODUCTS), "products;", len(years), "years")
