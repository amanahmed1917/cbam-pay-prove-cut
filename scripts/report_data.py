"""Collect the few figures the report needs that are not in rules.json: the cuts, and the EU's own example."""
import csv
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent.parent))
from calc import cbam
from run_cuts import CUTS, RATE

cuts = {name: (average, route, share, dollars) for name, average, route, share, dollars, _ in CUTS}
costs = {(r["steel_route"], r["measure"]): r for r in csv.DictReader(open("data/clean/cut_costs.csv", encoding="utf-8"))}
efficiency, base, best = (cuts[f"Blast furnace: {k}"] for k in ("energy efficiency", "carbon capture, base cost", "carbon capture, best cost"))
paid_back = costs["blast furnace", "Energy efficiency"]
assert float(paid_back["cut_share_of_emissions"]) == efficiency[2] and float(costs["blast furnace", "Carbon capture and storage"]["cost"]) == base[3]

# Guidance No. 5d, Tables 4-1 to 4-6: 10,000 tonnes of rails imported in 2027
y = cbam.year_rules(2027)
pig_iron = cbam.embedded(y["pig_iron"], [(5.6 / 4.0, y["sinter"])])
crude = cbam.embedded(y["products"]["7207"]["own_step"]["blast_furnace"], [(4.0 / 5.0, pig_iron)])
rails = cbam.embedded(0.057, [(5.0 / 4.8, crude)])
certificates = 10_000 * ((7_387_085 + 132_797) / 4_800_000 - cbam.scaled(2027, rails))

json.dump({
    "cuts": {"average": efficiency[0], "route": efficiency[1], "usd_per_eur": RATE,
             "efficiency": {"share": efficiency[2], "cost_change_percent": float(paid_back["cost"])},
             "capture": {"share": base[2], "base_usd": base[3], "best_usd": best[3]}},
    "eu_example": {"tonnes": 10_000, "certificates": round(certificates)},
}, open("data/tool/report.json", "w", encoding="utf-8"), indent=1)
print("report.json: certificates in the EU's own example", round(certificates, 1))
