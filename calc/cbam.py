"""The charge on Indian steel entering the EU, and whether to pay, prove or cut.

Everything is per tonne of product unless a name says otherwise. Nothing is rounded here.
The JavaScript in tool/calc.js does the same steps. scripts/check_js.js compares the two.
"""
import json
import pathlib

RULES = json.loads((pathlib.Path(__file__).parent.parent / "data/tool/rules.json").read_text(encoding="utf-8"))
ROUTES = ("blast_furnace", "direct_reduced_iron", "scrap")


class CannotTell(ValueError):
    """The input is impossible, or there is no data for it. The message is shown to the user."""


def embedded(own_step, inputs):
    """The law's Equation 4: the last step, plus each input's value times the tonnes used per tonne made."""
    return own_step + sum(tonnes * value for tonnes, value in inputs)


def year_rules(year):
    if str(year) not in RULES["years"]:
        raise CannotTell("There are rules for 2026 to 2034 only.")
    return RULES["years"][str(year)]


def product_rules(product):
    if product not in RULES["products"]:
        raise CannotTell("There is no data for this product yet.")
    return RULES["products"][product]


def scaled(year, benchmark):
    """The benchmark after the yearly factor. This is what is taken off the emissions."""
    y = year_rules(year)
    return y["cbam_factor"] * y["correction_factor"] * benchmark


def route_benchmark(year, product, route):
    """Low and high benchmark for a plant that proves its emissions, before the yearly factor.

    One end is the EU's published figure for the whole chain. The other is built step by step
    with the material use in the EU's own example.
    """
    product_rules(product)
    y, example = year_rules(year), RULES["example"]
    crude, steel = y["products"]["7207"], y["products"][product]
    published = steel["full_chain"][route]
    if route == "blast_furnace":
        pig_iron = embedded(y["pig_iron"], [(example["sinter_per_pig_iron"], y["sinter"])])
        crude_value = embedded(crude["own_step"][route], [(example["pig_iron_per_crude"], pig_iron)])
    else:
        crude_value = crude["full_chain"][route]
    built = crude_value if product == "7207" else embedded(steel["own_step"][route], [(example["crude_per_product"], crude_value)])
    return min(published, built), max(published, built)


def benchmark_range(year, product, route):
    """route: one of ROUTES, "not_sure", a mix such as {"blast_furnace": 0.4, "direct_reduced_iron": 0.6},
    or a list of routes when the plant uses these but the shares are not known."""
    if route == "not_sure":
        route = ROUTES
    if isinstance(route, (list, tuple)):
        if not route or any(r not in ROUTES for r in route):
            raise CannotTell("Choose at least one known steel route.")
        ends = [route_benchmark(year, product, r) for r in route]
        return min(e[0] for e in ends), max(e[1] for e in ends)
    if isinstance(route, str):
        route = {route: 1}
    if not route or any(r not in ROUTES for r in route) or any(not 0 <= s <= 1 for s in route.values()) or abs(sum(route.values()) - 1) > 1e-6:
        raise CannotTell("The shares of each steel route must add up to 100%.")
    ends = [(share, route_benchmark(year, product, r)) for r, share in route.items()]
    return sum(s * e[0] for s, e in ends), sum(s * e[1] for s, e in ends)


def default_charge(year, product, price):
    """Pay: the default emissions with their mark-up, less the default allowance (Equation 6)."""
    p, y = product_rules(product), year_rules(year)
    benchmark = y["products"][product]["full_chain"][p["default_route"]]
    return max(p["default"] * (1 + y["mark_up"]) - scaled(year, benchmark), 0) * price


def price_for(period):
    """The certificate price for a period: "2026Q1" to "2026Q4", or a year from 2027.

    Returns (EUR, basis). Basis: "published", "not_published" (that quarter's price is not out) or "latest_known" (2027 on,
    when prices are weekly). The last two hold the latest published price.
    """
    latest = RULES["price"]["eur"]
    if isinstance(period, str) and "Q" in period:
        if period not in RULES["quarter_prices"]:
            raise CannotTell("There are rules for 2026 to 2034 only.")
        eur = RULES["quarter_prices"][period]
        return (latest, "not_published") if eur is None else (eur, "published")
    year_rules(int(period))
    return latest, "latest_known"


def emission_range(figure, kind):
    """The range behind the one figure the user sees. kind: "listed" or "own"."""
    low, high = RULES["ranges"][kind]
    return figure * low, figure * high


def proved_charge(year, product, route, emissions, price):
    """Prove: (lowest, highest) charge for a range of emissions and the allowance range of the route."""
    low, high = emissions
    small, large = benchmark_range(year, product, route)
    return max(low - scaled(year, large), 0) * price, max(high - scaled(year, small), 0) * price


def check(case):
    low, high = case["emissions"]
    if not 0 <= low <= high <= 10:
        raise CannotTell("Emissions must be between 0 and 10 tonnes of CO2 per tonne of steel.")
    if not 0 < case["price"] <= 1000:
        raise CannotTell("The certificate price must be above zero and at most EUR 1,000.")
    if not 0 < case["tonnes"] <= case["output"]:
        raise CannotTell("Tonnes to Europe must be above zero and no more than the plant makes.")
    if case["fee"] < 0 or not 0 < case["kept"] <= 1:
        raise CannotTell("The fee cannot be negative, and the share of the saving must be between 1% and 100%.")
    for cut in case["cuts"]:
        if not 0 < cut["amount"] <= low:
            raise CannotTell("A cut must be above zero and no larger than the plant's emissions.")


def verdict(net_low, net_high):
    """Prove if it wins at both ends of the range, pay if it loses at both ends."""
    return "prove" if net_low > 0 else "pay" if net_high <= 0 else "too_close"


def share_needed(cost, fee, before, after):
    """Smallest share of output sold to Europe at which a cut earns back its cost. None if no share is enough.

    cost and fee are EUR a year per tonne of output. before and after are what the decider saves on each tonne
    sold to Europe by proving instead of paying the default, without and with the cut, before the fee.
    """
    if after <= 0 or after <= before:
        return None
    share = (cost + fee) / after  # the cut is what makes proving worthwhile
    if before > 0 and share > fee / before:
        share = cost / (after - before)  # proving already pays, so only the extra drop counts
    return share if share <= 1 else None


def assess_cut(case, cut, pay):
    """What one cut is worth: the charge the plant would really pay without it, against the charge with it.

    A plant that stays on the default gains nothing. The cut may bring a new steel route and so a new allowance.
    """
    year, product, price, kept = case["year"], case["product"], case["price"], case["kept"]
    low, high = case["emissions"]
    fee_a_tonne = case["fee"] / case["tonnes"]
    before = proved_charge(year, product, case["route"], (low, high), price)
    after = proved_charge(year, product, cut.get("route") or case["route"], (low - cut["amount"], high - cut["amount"]), price)
    # Each list is (least kind end, kindest end)
    save_before, save_after = ([(pay - c) * kept for c in reversed(charges)] for charges in (before, after))
    gains = [max(a - fee_a_tonne, 0) - max(b - fee_a_tonne, 0) for a, b in zip(save_after, save_before)]
    decision_after = verdict(*(s - fee_a_tonne for s in save_after))
    share, cost = case["tonnes"] / case["output"], cut["cost"] * cut["amount"]
    left = [g * share - cost for g in gains]
    if cut["cost"] <= 0:
        worth = "yes" if min(left) >= 0 else "no" if max(left) < 0 else "depends"
    else:
        worth = "yes" if min(left) > 0 else "no" if max(left) <= 0 else "depends"
    drops = [b - a for a, b in zip(after, before)]
    return {
        "kind": "pays_for_itself" if cut["cost"] <= 0 else "costs_money",
        "decision_after": decision_after,
        "eu_saving": {"prove": "counts", "pay": "none", "too_close": "depends_on_proving"}[decision_after],
        "charge_after": after,
        "drop_if_proved": (min(drops), max(drops)),
        # EUR per tonne sold to Europe that the decider really gains, after the fee where the cut is what makes proving pay
        "gain": (min(gains), max(gains)),
        "worth_it": worth,
        # The full cost: the charge, the fee and the cut on all the steel the plant makes, per tonne sold to Europe
        "cost_a_tonne_sold": cost / share,
        "total_a_tonne": tuple(c + fee_a_tonne + cost / share for c in after),
        "total_a_year": tuple((c + fee_a_tonne + cost / share) * case["tonnes"] for c in after),
        # The cut pays on the EU charge alone below this cost, in EUR per tonne of CO2, even at the least kind end
        "pays_below": min(gains) * share / cut["amount"],
        "share_needed": None if cut["cost"] <= 0 else tuple(
            share_needed(cost, case["fee"] / case["output"], b, a) for b, a in zip(save_before, save_after))}


def decide(case):
    """Apply the decision rule to one case. Prove first if proving saves money at both ends of the range, after the fee.
    Stay on the default if it saves at neither end. Otherwise it is too close to call.

    case: year, product, route, emissions (low, high), price, tonnes (to Europe, a year), output (all tonnes a year),
    fee (EUR a year), kept (share of the saving that reaches whoever is deciding),
    cuts (list of amount in direct tonnes of CO2 per tonne, cost in EUR per tonne of CO2, negative if it saves money,
    and route if the cut changes how the steel is made).
    """
    check(case)
    year, product, route, price = case["year"], case["product"], case["route"], case["price"]
    fee_a_tonne = case["fee"] / case["tonnes"]
    pay = default_charge(year, product, price)
    proved = proved_charge(year, product, route, case["emissions"], price)
    net = tuple((pay - c) * case["kept"] - fee_a_tonne for c in reversed(proved))
    margin = fee_a_tonne / (case["kept"] * price)
    result = {
        "pay": pay, "prove": proved, "net_saving": net, "decision": verdict(*net),
        # Above these emissions proving stops paying, once the fee is counted
        # None if the fee is larger than the whole default charge, because then no emissions figure is low enough
        "tipping_emissions": tuple(pay / price + scaled(year, b) - margin if margin < pay / price else None
                                   for b in benchmark_range(year, product, route)),
        # Tonnes a year that cover the fee. None if there is no saving to cover it with
        "tipping_tonnes": tuple(case["fee"] / (s * case["kept"]) if s > 0 else None for s in (pay - proved[1], pay - proved[0])),
        "provisional": year_rules(year)["provisional"],
        "cuts": [assess_cut(case, cut, pay) for cut in case["cuts"]]}
    # A cut that costs more than it brings in is no reason to change the advice
    if result["decision"] == "pay" and any(c["decision_after"] == "prove" and c["worth_it"] == "yes" for c in result["cuts"]):
        result["decision"] = "cut_then_prove"
    return result


def flips(case, spread):
    """Where the answer changes, one input at a time with the others held still.

    spread: the (low, high) multipliers behind the figure the user sees, so emissions flip on the user's own scale.
    Each value is a pair: the edge of "prove first", then the edge of "stay on the default". Between them it is too close.
    None: no value of that input gets there.
    """
    check(case)
    year, product, price, kept, tonnes, fee = (case[k] for k in ("year", "product", "price", "kept", "tonnes", "fee"))
    small, large = (scaled(year, b) for b in benchmark_range(year, product, case["route"]))
    low, high = case["emissions"]
    pay = default_charge(year, product, 1)  # in tonnes of CO2 charged
    savings = pay - max(high - small, 0), pay - max(low - large, 0)
    need = fee / (tonnes * kept * price)
    over = lambda top, bottom: top / bottom if bottom > 0 else None
    share = [over(fee, s * price * tonnes) for s in savings]
    return {
        "tonnes": tuple(over(fee, s * price * kept) for s in savings),
        "price": tuple(over(fee, s * tonnes * kept) for s in savings),
        "fee": tuple(max(s, 0) * price * kept * tonnes for s in savings),
        "kept": tuple(s if s is not None and s <= 1 else None for s in share),
        "emissions": ((pay + small - need) / spread[1], (pay + large - need) / spread[0]) if need < pay else (None, None),
        "fewest_tonnes": over(fee, pay * price * kept)}


def saving_parts(case):
    """Where the saving from proving comes from, EUR a tonne before the fee. Each pair: least kind end, kindest end.

    The four parts add up to the saving: lower emissions than the EU assumes, no mark-up, a different allowance,
    and nothing extra once the charge has reached zero.
    """
    check(case)
    year, product, price = case["year"], case["product"], case["price"]
    y, p = year_rules(year), product_rules(product)
    given = scaled(year, y["products"][product]["full_chain"][p["default_route"]])
    ends = list(zip(reversed(case["emissions"]), (scaled(year, b) for b in benchmark_range(year, product, case["route"]))))
    return {
        "emissions": tuple((p["default"] - e) * price for e, _ in ends),
        "mark_up": p["default"] * y["mark_up"] * price,
        "allowance": tuple((a - given) * price for _, a in ends),
        "floor": tuple(-max(a - e, 0) * price for e, a in ends)}
