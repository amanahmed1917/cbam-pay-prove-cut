"""Run a grid of made-up cases in Python and save the answers, for scripts/check_js.js to repeat in JavaScript.

No plant is used here.
"""
import itertools
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).parent.parent))
from calc.cbam import ROUTES, RULES, CannotTell, decide, flips, saving_parts

SPREAD = RULES["ranges"]["own"]

ROUTE_CHOICES = (*ROUTES, "not_sure", ["blast_furnace", "direct_reduced_iron"], {"blast_furnace": 0.35, "direct_reduced_iron": 0.65},
                 {"blast_furnace": 0.6, "direct_reduced_iron": 0.25, "scrap": 0.15})
EMISSIONS = ((0.4, 0.5), (1.9, 2.4), (3.3, 3.9), (4.4, 5.2), (6.5, 7.0))
MONEY = ((60, 400, 50_000, 1), (82.32, 120_000, 50_000, 1), (120, 120_000, 150_000, 0.4))
CUTS = [{"amount": 0.15, "cost": -12}, {"amount": 0.35, "cost": 45}, {"amount": 0.4, "cost": 5, "route": "direct_reduced_iron"},
        {"amount": 0.3, "cost": 2, "route": {"blast_furnace": 0.5, "scrap": 0.5}}]
cases = [{"year": year, "product": product, "route": route, "emissions": emissions, "price": price, "tonnes": tonnes,
          "output": 1_500_000, "fee": fee, "kept": kept, "cuts": CUTS}
         for year, product, route, emissions, (price, tonnes, fee, kept)
         in itertools.product(range(2026, 2035), RULES["products"], ROUTE_CHOICES, EMISSIONS, MONEY)]
base = cases[0]
plain = {**base, "year": 2026, "product": "7208", "route": "blast_furnace", "price": 82.32, "tonnes": 100_000, "output": 1_000_000}
# Cuts that test the rule: one on a plant that stays on the default, one that hits a zero charge, one that changes the steel route
cases += [{**plain, "emissions": (6.0, 6.3), "cuts": [{"amount": 0.2, "cost": 10}]},
          {**plain, "emissions": (1.3, 1.4), "cuts": [{"amount": 0.5, "cost": 20}]},
          {**plain, "emissions": (2.5, 2.5), "cuts": [{"amount": 1.0, "cost": 10, "route": "direct_reduced_iron"}]},
          {**plain, "route": "direct_reduced_iron", "emissions": (4.18, 4.62), "tonnes": 10_000, "cuts": [{"amount": 1.0, "cost": 0}]}]
cases += [{**base, **change} for change in (
    {"year": 2025}, {"product": "7219"}, {"route": {"scrap": 0.5}}, {"route": "hydrogen"}, {"emissions": (3, 2)},
    {"emissions": (2, 24)}, {"price": 0}, {"tonnes": 0}, {"tonnes": 2_000_000}, {"fee": -1}, {"kept": 0},
    {"cuts": [{"amount": 3, "cost": 1}]})]
answers = []
for c in cases:
    try:
        answers.append({**decide(c), "flips": flips(c, SPREAD), "parts": saving_parts(c)})
    except CannotTell as refusal:
        answers.append({"refused": str(refusal)})
pathlib.Path("data/check").mkdir(exist_ok=True)
json.dump({"cases": cases, "answers": answers}, open("data/check/js_cases.json", "w", encoding="utf-8"))
print(len(cases), "cases,", sum("refused" in a for a in answers), "of them impossible on purpose")
