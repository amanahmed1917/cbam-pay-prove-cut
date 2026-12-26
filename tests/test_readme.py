"""The figures typed in README.md, worked out again. They are fixed examples for the third quarter of 2026."""
import csv
import json
import pathlib
import sys
import unittest

ROOT = pathlib.Path(__file__).parent.parent
sys.path.insert(0, str(ROOT))
from calc import cbam

PRICE = 82.32
TEXT = " ".join((ROOT / "README.md").read_text(encoding="utf-8").split())
RULES = cbam.RULES


class Readme(unittest.TestCase):
    def test_every_figure(self):
        plants = json.loads((ROOT / "data/tool/plants.json").read_text(encoding="utf-8"))
        def run(plant, year=2026, **more):
            low, high = cbam.emission_range(plant["figure"], "listed")
            return {"year": year, "product": plant["opens_on"], "route": plant["route"], "emissions": (low, high), "price": PRICE, "tonnes": 10_000,
                    "output": plant["output"], "fee": 150_000, "kept": 1, "cuts": [], **more}
        mill = next(p for p in plants if p["id"] == RULES["start"]["plant"])
        now = cbam.decide(run(mill))
        needs = sorted(cbam.flips(run(p), RULES["ranges"]["listed"])["tonnes"][0] for p in plants)
        facts = json.loads((ROOT / "data/tool/report.json").read_text(encoding="utf-8"))
        cuts = facts["cuts"]
        amount = cuts["average"] * RULES["ranges"]["listed"][0] * cuts["capture"]["share"]
        def shares(usd):
            c = run(mill, emissions=cbam.emission_range(cuts["average"], "listed"), route=cuts["route"], output=1e6, cuts=[{"amount": amount, "cost": usd / cuts["usd_per_eur"]}])
            return cbam.decide(c)["cuts"][0]["share_needed"]
        base, best = shares(cuts["capture"]["base_usd"]), sorted(shares(cuts["capture"]["best_usd"]))
        self.assertIn(None, base)
        for text in (f"EUR {now['pay']:.0f} a tonne, about half", f"reaches EUR {cbam.default_charge(2034, '7208', PRICE):.0f} a tonne in 2034", f"EUR {now['prove'][0]:.0f} to {now['prove'][1]:.0f} a tonne, plus EUR 15",
                     f"need {needs[0]:,.0f} to {needs[-2]:,.0f} tonnes", f"One needs {needs[-1]:,.0f}", f"at least {100 * min(x for x in base if x is not None):.0f}% of output", f"needs {100 * best[0]:.0f} to {100 * best[1]:.0f}%",
                     f"about EUR {RULES['border_price']['7208'] * RULES['out_of_quota_duty']:.0f} a tonne on hot-rolled", f"{facts['eu_example']['certificates']:,} certificates", f"times {RULES['ranges']['listed'][0]:.2f} to {RULES['ranges']['listed'][1]:.2f}"):
            self.assertIn(text, TEXT)
        self.assertAlmostEqual(now["pay"] / RULES["border_price"]["7208"], 0.5, delta=0.03)


if __name__ == "__main__":
    unittest.main()
