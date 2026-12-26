"""Tests for the calculation. Run from the project folder: python -m unittest discover tests"""
import csv
import json
import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).parent.parent))
from calc import cbam
from calc.cbam import CannotTell, benchmark_range, decide, default_charge, embedded, proved_charge, route_benchmark

YEARS = range(2026, 2035)
PRICE = 82.32


def case(**changes):
    return {"year": 2026, "product": "7208", "route": "blast_furnace", "emissions": (2.4, 2.6), "price": PRICE,
            "tonnes": 100_000, "output": 1_000_000, "fee": 50_000, "kept": 1, "cuts": [], **changes}


class OfficialExamples(unittest.TestCase):
    """Guidance No. 5d, section 4."""

    def test_blast_furnace_rails_give_3690_certificates(self):
        y = cbam.year_rules(2027)
        pig_iron = embedded(y["pig_iron"], [(5.6 / 4.0, y["sinter"])])
        crude = embedded(y["products"]["7207"]["own_step"]["blast_furnace"], [(4.0 / 5.0, pig_iron)])
        rails = embedded(0.057, [(5.0 / 4.8, crude)])
        emissions = (7_387_085 + 132_797) / 4_800_000
        self.assertEqual(round(10_000 * (emissions - cbam.scaled(2027, rails))), 3690)

    def test_electric_furnace_pipes_give_95_9_certificates(self):
        slabs = embedded(0.128, [(t / 2_234_000, v) for t, v in
                                 ((80_540, 1.189), (346_773, 2.390), (331_213, 1.142), (60_595, 1.361))])
        pipes = embedded(0.057, [(1_227_000 / 1_133_000, slabs)])
        self.assertEqual(round(slabs, 3), 0.748)
        self.assertEqual(round(pipes, 3), 0.867)
        # 1.783 is the figure the guidance prints. Its own inputs add up to 1.803
        self.assertEqual(round(100 * (1.783 - cbam.scaled(2027, pipes)), 1), 95.9)

    def test_sheet_and_bar_allowances(self):
        self.assertEqual(round(route_benchmark(2026, "7208", "blast_furnace")[0], 3), 1.248)
        self.assertEqual(round(route_benchmark(2026, "7213", "blast_furnace")[0], 3), 1.242)


class Charge(unittest.TestCase):
    def test_default_charges_from_stage_1(self):
        for year, euros in ((2026, 277.60), (2030, 399.95), (2034, 458.03)):
            self.assertAlmostEqual(default_charge(year, "7208", PRICE), euros, places=2)

    def test_default_charge_rises_every_year(self):
        for product in cbam.RULES["products"]:
            charges = [default_charge(y, product, PRICE) for y in YEARS]
            self.assertEqual(charges, sorted(charges))

    def test_route_does_not_matter_once_the_allowance_is_zero(self):
        for route in cbam.ROUTES:
            low, high = proved_charge(2034, "7208", route, (2, 2), PRICE)
            self.assertAlmostEqual(low, 2 * PRICE)
            self.assertAlmostEqual(high, 2 * PRICE)

    def test_charge_is_never_negative(self):
        self.assertEqual(proved_charge(2026, "7208", "blast_furnace", (0.1, 0.2), PRICE), (0, 0))

    def test_not_sure_covers_every_route_and_mix(self):
        for product in cbam.RULES["products"]:
            low, high = benchmark_range(2026, product, "not_sure")
            for route in (*cbam.ROUTES, {"blast_furnace": 0.35, "direct_reduced_iron": 0.65}):
                a, b = benchmark_range(2026, product, route)
                self.assertTrue(low <= a <= b <= high)

    def test_known_routes_with_unknown_shares_leave_the_others_out(self):
        low, high = benchmark_range(2026, "7208", ["blast_furnace", "direct_reduced_iron"])
        self.assertEqual((low, high), (route_benchmark(2026, "7208", "direct_reduced_iron")[0], route_benchmark(2026, "7208", "blast_furnace")[1]))
        self.assertGreater(low, benchmark_range(2026, "7208", "not_sure")[0])
        with self.assertRaises(CannotTell):
            benchmark_range(2026, "7208", [])

    def test_mix_sits_between_its_parts(self):
        a, b = (benchmark_range(2026, "7208", r)[1] for r in ("direct_reduced_iron", "blast_furnace"))
        self.assertAlmostEqual(benchmark_range(2026, "7208", {"blast_furnace": 0.5, "direct_reduced_iron": 0.5})[1], (a + b) / 2)


class Decision(unittest.TestCase):
    def test_low_emissions_prove(self):
        self.assertEqual(decide(case())["decision"], "prove")

    def test_emissions_above_the_default_pay(self):
        self.assertEqual(decide(case(emissions=(6, 6.5)))["decision"], "pay")

    def test_range_across_the_tipping_point_is_too_close(self):
        self.assertEqual(decide(case(emissions=(4.3, 5)))["decision"], "too_close")

    def test_tipping_emissions_are_the_break_even(self):
        for route in cbam.ROUTES:
            for i, point in enumerate(decide(case(route=route))["tipping_emissions"]):
                at = decide(case(route=route, emissions=(point, point)))["net_saving"][i]
                self.assertAlmostEqual(at, 0, places=6)

    def test_tipping_tonnes_are_the_break_even(self):
        worst = decide(case())["tipping_tonnes"][0]
        self.assertAlmostEqual(decide(case(tonnes=worst))["net_saving"][0], 0, places=6)

    def test_too_few_tonnes_to_cover_the_fee_pays(self):
        self.assertEqual(decide(case(tonnes=100))["decision"], "pay")

    def test_2026_is_settled_and_later_years_are_provisional(self):
        self.assertEqual(decide(case())["provisional"], [])
        self.assertTrue(all(decide(case(year=y))["provisional"] for y in YEARS if y > 2026))

    def test_impossible_inputs_are_refused(self):
        bad = ({"emissions": (-1, 2)}, {"emissions": (3, 2)}, {"emissions": (2, 24)}, {"emissions": (float("nan"), 2)},
               {"price": 0}, {"tonnes": 0}, {"tonnes": 2_000_000}, {"fee": -1}, {"kept": 0}, {"year": 2025},
               {"product": "7219"}, {"route": {"scrap": 0.5}}, {"route": "hydrogen"}, {"cuts": [{"amount": 3, "cost": 1}]})
        for change in bad:
            with self.subTest(change), self.assertRaises(CannotTell):
                decide(case(**change))


class Cuts(unittest.TestCase):
    def cut(self, amount, cost, **changes):
        route = changes.pop("new_route", None)
        run = decide(case(cuts=[{"amount": amount, "cost": cost, **({"route": route} if route else {})}], **changes))
        return run, run["cuts"][0]

    def test_no_eu_saving_if_the_plant_still_stays_on_the_default(self):
        run, cut = self.cut(0.2, 10, emissions=(6.0, 6.3))
        self.assertEqual((run["decision"], cut["decision_after"]), ("pay", "pay"))
        self.assertEqual((cut["worth_it"], cut["eu_saving"], cut["gain"]), ("no", "none", (0, 0)))
        self.assertEqual(cut["share_needed"], (None, None))

    def test_too_close_after_the_cut_depends_on_proving(self):
        run, cut = self.cut(0.3, 10, emissions=(4.7, 5.2), tonnes=1_000_000)
        self.assertEqual((cut["decision_after"], cut["eu_saving"], cut["worth_it"]), ("too_close", "depends_on_proving", "depends"))

    def test_share_needed_comes_from_the_real_drop(self):
        _, cut = self.cut(0.5, 20, emissions=(1.3, 1.4))
        least_kind, kindest = cut["share_needed"]
        self.assertEqual(cut["drop_if_proved"][0], 0)
        self.assertIsNone(kindest)  # at 1.3 the charge is already zero, so no share is enough
        self.assertAlmostEqual(least_kind, 0.5 * 20 / cut["drop_if_proved"][1])
        self.assertEqual(cut["worth_it"], "no")

    def test_new_route_brings_its_own_allowance(self):
        _, cut = self.cut(1.0, 10, emissions=(2.5, 2.5), new_route="direct_reduced_iron")
        self.assertEqual([round(d) for d in cut["drop_if_proved"]], [16, 21])
        _, same = self.cut(1.0, 10, emissions=(2.5, 2.5))
        self.assertEqual([round(d) for d in same["drop_if_proved"]], [82, 82])

    def test_new_route_can_raise_the_charge(self):
        _, cut = self.cut(0.3, 10, emissions=(2.5, 2.5), new_route="direct_reduced_iron")
        self.assertLess(cut["drop_if_proved"][1], 0)
        self.assertEqual((cut["worth_it"], cut["share_needed"]), ("no", (None, None)))

    def test_share_needed_is_the_break_even(self):
        # Semi-finished steel from scrap has one allowance, so both ends of the range are the same
        one = {"product": "7207", "route": "scrap"}
        for changes in ({"emissions": (2.4, 2.4)}, {"emissions": (3.6, 3.6)}, {"emissions": (3.3, 3.3), "fee": 3_000_000}):
            _, cut = self.cut(0.6, 20, **one, **changes)
            share = cut["share_needed"][0]
            for factor, sign in ((0.999, -1), (1.001, 1)):
                _, at = self.cut(0.6, 20, **one, **{**changes, "tonnes": 1_000_000 * share * factor})
                with self.subTest(changes, factor=factor):
                    self.assertGreater(sign * (at["gain"][0] * share * factor - 0.6 * 20), 0)
                    self.assertEqual(at["worth_it"], "yes" if sign > 0 else "no")

    def test_gain_when_the_cut_opens_the_way_to_proving(self):
        run, cut = self.cut(0.8, 1, emissions=(4.8, 4.9))
        self.assertEqual((run["decision"], cut["worth_it"]), ("cut_then_prove", "yes"))
        # Measured from the default, which is what the plant pays today, and after the fee
        self.assertAlmostEqual(cut["gain"][0], run["pay"] - cut["charge_after"][1] - 0.5)
        self.assertLess(cut["gain"][0], cut["drop_if_proved"][0])

    def test_a_cut_that_costs_more_than_it_brings_in_does_not_change_the_advice(self):
        run, cut = self.cut(0.8, 40, emissions=(4.8, 4.9))
        self.assertEqual((run["decision"], cut["decision_after"], cut["worth_it"]), ("pay", "prove", "no"))

    def test_cut_that_pays_for_itself(self):
        for emissions in ((2.4, 2.6), (6.0, 6.3)):
            _, cut = self.cut(0.2, -15, emissions=emissions, tonnes=1_000)
            self.assertEqual((cut["kind"], cut["worth_it"]), ("pays_for_itself", "yes"))

    def test_the_default_charge_ignores_every_cut(self):
        run, _ = self.cut(1.0, 10)
        self.assertEqual(run["pay"], default_charge(2026, "7208", PRICE))


def published_prices():
    path = pathlib.Path(__file__).parent.parent / "data/clean/certificate_price.csv"
    with path.open(encoding="utf-8") as file:
        return [float(r["eur"]) for r in csv.DictReader(file) if r["quarter"].endswith("2026")]


class Prices(unittest.TestCase):
    def test_2026_imports_use_the_price_of_their_own_quarter(self):
        self.assertEqual([cbam.price_for(f"2026Q{q}") for q in (1, 2, 3)], [(75.36, "published"), (75.28, "published"), (82.32, "published")])

    def test_the_fourth_quarter_holds_the_latest_price_until_it_is_published(self):
        prices = published_prices()
        self.assertEqual(cbam.price_for("2026Q4"), (prices[-1], "published" if len(prices) == 4 else "not_published"))

    def test_from_2027_the_latest_known_price_is_held(self):
        self.assertTrue(all(cbam.price_for(y) == (published_prices()[-1], "latest_known") for y in range(2027, 2035)))

    def test_other_periods_are_refused(self):
        for period in ("2026Q5", "2027Q1", 2025, 2035):
            with self.subTest(period), self.assertRaises(CannotTell):
                cbam.price_for(period)


class Flips(unittest.TestCase):
    """Each flip point is checked by stepping just past it on both sides."""
    SPREAD = (0.95, 1.05)

    def setUp(self):
        self.cases = [case(), case(route="direct_reduced_iron", emissions=(3.2, 3.5), fee=150_000), case(route="not_sure", emissions=(2.0, 2.2), kept=0.5),
                      case(emissions=(2.4, 2.6), tonnes=600, fee=150_000, year=2030)]

    def test_each_flip_is_where_the_decision_changes(self):
        for c in self.cases:
            found = cbam.flips(c, self.SPREAD)
            for name, more_helps in (("tonnes", True), ("price", True), ("kept", True), ("fee", False)):
                for value, end, answer in zip(found[name], (0, 1), ("prove", "pay")):
                    if value is None or value == 0:
                        continue
                    good, bad = (value * 1.0001, value * 0.9999) if more_helps else (value * 0.9999, value * 1.0001)
                    if name == "kept" and good > 1 or name == "tonnes" and good > c["output"]:
                        continue
                    with self.subTest(name=name, end=end, value=value):
                        a, b = (decide({**c, name: v})["decision"] for v in (good, bad))
                        self.assertEqual((a == "prove", b == "prove") if end == 0 else (a == "pay", b == "pay"), (True, False) if end == 0 else (False, True))

    def test_emissions_flip_on_the_scale_the_user_sees(self):
        for c in self.cases:
            prove, stay = cbam.flips(c, self.SPREAD)["emissions"]
            at = lambda figure: decide({**c, "emissions": tuple(figure * m for m in self.SPREAD)})["decision"]
            self.assertEqual((at(prove * 0.9999), at(prove * 1.0001) == "prove"), ("prove", False))
            self.assertEqual((at(stay * 1.0001), at(stay * 0.9999) == "pay"), ("pay", False))

    def test_a_fee_above_the_whole_charge_leaves_no_way_to_prove(self):
        c = case(tonnes=500, fee=150_000)
        self.assertEqual(cbam.flips(c, self.SPREAD)["emissions"], (None, None))
        self.assertEqual(decide(c)["tipping_emissions"], (None, None))
        self.assertEqual(decide({**c, "emissions": (0, 0)})["decision"], "pay")

    def test_no_value_helps_when_proving_loses_before_the_fee(self):
        found = cbam.flips(case(emissions=(6, 6.3)), self.SPREAD)
        self.assertEqual((found["tonnes"], found["price"], found["kept"], found["fee"]), ((None, None),) * 3 + ((0, 0),))

    def test_parts_of_the_saving_add_up(self):
        for c in (*self.cases, case(emissions=(0.4, 0.9)), case(year=2034)):
            run, parts = decide(c), cbam.saving_parts(c)
            for end in (0, 1):
                total = parts["emissions"][end] + parts["mark_up"] + parts["allowance"][end] + parts["floor"][end]
                self.assertAlmostEqual(total, run["pay"] - run["prove"][1 - end])


class FixedExamples(unittest.TestCase):
    """The figures the tool must return, worked out separately before it was built."""
    TATA = 2.4891

    def tata(self, **changes):
        return case(**{"emissions": cbam.emission_range(self.TATA, "listed"), "tonnes": 10_000, "output": 3_464_728, "fee": 150_000, **changes})

    def test_opening_case(self):
        run, found = decide(self.tata()), cbam.flips(self.tata(), cbam.RULES["ranges"]["listed"])
        r2 = lambda pair: tuple(round(x, 2) for x in pair)
        self.assertEqual((round(run["pay"], 2), r2(run["prove"]), run["decision"]), (277.60, (70.36, 113.30), "prove"))
        self.assertEqual(tuple(round(x * 10_000 / 1e6, 2) for x in run["net_saving"]), (1.49, 1.92))
        self.assertEqual(tuple(round(x) for x in found["tonnes"]), (913, 724))
        self.assertEqual(r2(found["emissions"]), (4.23, 5.14))
        self.assertEqual((round(found["price"][0], 2), round(found["fee"][0] / 1e6, 2), round(found["kept"][0] * 100, 1)), (7.52, 1.64, 9.1))
        self.assertEqual(round(found["fewest_tonnes"], -1), 540)

    def test_pay_in_each_quarter(self):
        self.assertEqual([round(decide(self.tata(price=cbam.price_for(f"2026Q{q}")[0]))["pay"], 2) for q in (1, 2, 3)], [254.13, 253.86, 277.60])

    def test_2034(self):
        run = decide(self.tata(year=2034))
        self.assertEqual((round(run["pay"], 2), tuple(round(x) for x in run["prove"])), (458.03, (180, 213)))

    def test_own_figure_with_a_cut(self):
        c = case(emissions=cbam.emission_range(2.1, "own"), tonnes=25_000, fee=150_000, cuts=[{"amount": 0.3, "cost": 40}])
        run, found = decide(c), cbam.flips(c, cbam.RULES["ranges"]["own"])
        cut = run["cuts"][0]
        self.assertEqual((tuple(round(x) for x in run["prove"]), c["fee"] / c["tonnes"]), ((54, 81), 6))
        self.assertEqual((tuple(round(x) for x in cut["charge_after"]), round(cut["cost_a_tonne_sold"])), ((30, 57), 480))
        self.assertEqual(tuple(round(x / 1e6, 1) for x in cut["total_a_year"]), (12.9, 13.6))
        self.assertEqual((round(cut["share_needed"][0] * 100), round(cut["pays_below"], 2), cut["worth_it"]), (49, 2.06, "no"))
        self.assertEqual(tuple(round(x, 2) for x in found["emissions"]), (4.30, 4.88))

    def test_plants_without_flat_steel_open_on_semi_finished_steel(self):
        plants = json.loads((pathlib.Path(__file__).parent.parent / "data/tool/plants.json").read_text(encoding="utf-8"))
        self.assertEqual({p["name"] for p in plants if p["opens_on"] == "7207"}, {"RINL Visakhapatnam", "SAIL Durgapur", "SAIL IISCO Burnpur"})
        self.assertTrue(all(p["opens_on"] in p["products"] for p in plants))

    def test_hardly_any_bars_or_wire_rod_reach_the_eu(self):
        self.assertEqual([round(cbam.RULES["imports"][p]) for p in ("7214", "7213")], [932, 2])


if __name__ == "__main__":
    unittest.main()
