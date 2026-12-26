// The charge on Indian steel entering the EU, and whether to pay, prove or cut.
// The same steps as calc/cbam.py, in the same order. scripts/check_js.js compares the two.
// Everything is per tonne of product unless a name says otherwise. Nothing is rounded here.

export const ROUTES = ["blast_furnace", "direct_reduced_iron", "scrap"];
export class CannotTell extends Error {}

export function makeCalc(rules) {
  // The law's Equation 4: the last step, plus each input's value times the tonnes used per tonne made
  const embedded = (ownStep, inputs) => ownStep + inputs.reduce((sum, [tonnes, value]) => sum + tonnes * value, 0);

  function yearRules(year) {
    if (!Object.hasOwn(rules.years, String(year))) throw new CannotTell("There are rules for 2026 to 2034 only.");
    return rules.years[String(year)];
  }
  function productRules(product) {
    if (!Object.hasOwn(rules.products, product)) throw new CannotTell("There is no data for this product yet.");
    return rules.products[product];
  }
  const scaled = (year, benchmark) => {
    const y = yearRules(year);
    return y.cbam_factor * y.correction_factor * benchmark;
  };

  // Low and high benchmark for a plant that proves its emissions, before the yearly factor
  function routeBenchmark(year, product, route) {
    productRules(product);
    const y = yearRules(year), example = rules.example;
    const crude = y.products["7207"], steel = y.products[product], published = steel.full_chain[route];
    let crudeValue = crude.full_chain[route];
    if (route === "blast_furnace") {
      const pigIron = embedded(y.pig_iron, [[example.sinter_per_pig_iron, y.sinter]]);
      crudeValue = embedded(crude.own_step[route], [[example.pig_iron_per_crude, pigIron]]);
    }
    const built = product === "7207" ? crudeValue : embedded(steel.own_step[route], [[example.crude_per_product, crudeValue]]);
    return [Math.min(published, built), Math.max(published, built)];
  }

  // route: one of ROUTES, "not_sure", a mix such as {blast_furnace: 0.4, direct_reduced_iron: 0.6},
  // or a list of routes when the plant uses these but the shares are not known
  function benchmarkRange(year, product, route) {
    if (route === "not_sure") route = ROUTES;
    if (Array.isArray(route)) {
      if (!route.length || route.some(r => !ROUTES.includes(r))) throw new CannotTell("Choose at least one known steel route.");
      const ends = route.map(r => routeBenchmark(year, product, r));
      return [Math.min(...ends.map(e => e[0])), Math.max(...ends.map(e => e[1]))];
    }
    const mix = Object.entries(typeof route === "string" ? {[route]: 1} : route);
    const total = mix.reduce((sum, [, share]) => sum + share, 0);
    if (!mix.length || mix.some(([r, share]) => !ROUTES.includes(r) || !(share >= 0 && share <= 1)) || Math.abs(total - 1) > 1e-6) {
      throw new CannotTell("The shares of each steel route must add up to 100%.");
    }
    const ends = mix.map(([r, share]) => [share, routeBenchmark(year, product, r)]);
    return [0, 1].map(i => ends.reduce((sum, [share, end]) => sum + share * end[i], 0));
  }

  // Pay: the default emissions with their mark-up, less the default allowance (Equation 6)
  function defaultCharge(year, product, price) {
    const p = productRules(product), y = yearRules(year);
    const benchmark = y.products[product].full_chain[p.default_route];
    return Math.max(p.default * (1 + y.mark_up) - scaled(year, benchmark), 0) * price;
  }

  // The certificate price for a period: "2026Q1" to "2026Q4", or a year from 2027. Returns [EUR, basis]
  function priceFor(period) {
    const latest = rules.price.eur;
    if (String(period).includes("Q")) {
      if (!Object.hasOwn(rules.quarter_prices, period)) throw new CannotTell("There are rules for 2026 to 2034 only.");
      const eur = rules.quarter_prices[period];
      return eur === null ? [latest, "not_published"] : [eur, "published"];
    }
    yearRules(period);
    return [latest, "latest_known"];
  }

  // The range behind the one figure the user sees. kind: "listed" or "own"
  const emissionRange = (figure, kind) => rules.ranges[kind].map(m => figure * m);

  // Prove: lowest and highest charge for a range of emissions and the allowance range of the route
  function provedCharge(year, product, route, [low, high], price) {
    const [small, large] = benchmarkRange(year, product, route);
    return [Math.max(low - scaled(year, large), 0) * price, Math.max(high - scaled(year, small), 0) * price];
  }

  function check(c) {
    const [low, high] = c.emissions;
    // Written so that a missing or broken number fails the test too
    if (!(low >= 0 && low <= high && high <= 10)) throw new CannotTell("Emissions must be between 0 and 10 tonnes of CO2 per tonne of steel.");
    if (!(c.price > 0 && c.price <= 1000)) throw new CannotTell("The certificate price must be above zero and at most EUR 1,000.");
    if (!(c.tonnes > 0 && c.tonnes <= c.output)) throw new CannotTell("Tonnes to Europe must be above zero and no more than the plant makes.");
    if (!(c.fee >= 0 && c.kept > 0 && c.kept <= 1)) throw new CannotTell("The fee cannot be negative, and the share of the saving must be between 1% and 100%.");
    if (c.cuts.some(cut => !(cut.amount > 0 && cut.amount <= low))) throw new CannotTell("A cut must be above zero and no larger than the plant's emissions.");
  }

  const verdict = ([netLow, netHigh]) => netLow > 0 ? "prove" : netHigh <= 0 ? "pay" : "too_close";

  // Smallest share of output sold to Europe at which a cut earns back its cost. null if no share is enough
  function shareNeeded(cost, fee, before, after) {
    if (after <= 0 || after <= before) return null;
    let share = (cost + fee) / after;                                             // the cut is what makes proving worthwhile
    if (before > 0 && share > fee / before) share = cost / (after - before);      // proving already pays, so only the extra drop counts
    return share <= 1 ? share : null;
  }

  // What one cut is worth: the charge the plant would really pay without it, against the charge with it
  function assessCut(c, cut, pay) {
    const {year, product, price, kept} = c, [low, high] = c.emissions, feeATonne = c.fee / c.tonnes;
    const before = provedCharge(year, product, c.route, [low, high], price);
    const after = provedCharge(year, product, cut.route ?? c.route, [low - cut.amount, high - cut.amount], price);
    // Each list is [least kind end, kindest end]
    const [saveBefore, saveAfter] = [before, after].map(([cheap, dear]) => [dear, cheap].map(x => (pay - x) * kept));
    const gains = saveAfter.map((a, i) => Math.max(a - feeATonne, 0) - Math.max(saveBefore[i] - feeATonne, 0));
    const decisionAfter = verdict(saveAfter.map(s => s - feeATonne));
    const share = c.tonnes / c.output, cost = cut.cost * cut.amount, free = cut.cost <= 0;
    const left = gains.map(g => g * share - cost), worst = Math.min(...left), best = Math.max(...left);
    const worth = free ? (worst >= 0 ? "yes" : best < 0 ? "no" : "depends") : (worst > 0 ? "yes" : best <= 0 ? "no" : "depends");
    const drops = before.map((b, i) => b - after[i]);
    return {
      kind: free ? "pays_for_itself" : "costs_money", decision_after: decisionAfter,
      eu_saving: {prove: "counts", pay: "none", too_close: "depends_on_proving"}[decisionAfter],
      charge_after: after, drop_if_proved: [Math.min(...drops), Math.max(...drops)], gain: [Math.min(...gains), Math.max(...gains)],
      worth_it: worth,
      cost_a_tonne_sold: cost / share, total_a_tonne: after.map(x => x + feeATonne + cost / share),
      total_a_year: after.map(x => (x + feeATonne + cost / share) * c.tonnes),
      pays_below: Math.min(...gains) * share / cut.amount,
      share_needed: free ? null : saveBefore.map((b, i) => shareNeeded(cost, c.fee / c.output, b, saveAfter[i])),
    };
  }

  // Applies the decision rule to one case. The fields are listed in calc/cbam.py
  function decide(c) {
    check(c);
    const {year, product, route, price} = c, feeATonne = c.fee / c.tonnes;
    const pay = defaultCharge(year, product, price), proved = provedCharge(year, product, route, c.emissions, price);
    const net = [proved[1], proved[0]].map(x => (pay - x) * c.kept - feeATonne), margin = feeATonne / (c.kept * price);
    const result = {
      pay, prove: proved, net_saving: net, decision: verdict(net),
      tipping_emissions: benchmarkRange(year, product, route).map(b => margin < pay / price ? pay / price + scaled(year, b) - margin : null),
      tipping_tonnes: [pay - proved[1], pay - proved[0]].map(s => s > 0 ? c.fee / (s * c.kept) : null),
      provisional: yearRules(year).provisional, cuts: c.cuts.map(cut => assessCut(c, cut, pay)),
    };
    if (result.decision === "pay" && result.cuts.some(x => x.decision_after === "prove" && x.worth_it === "yes")) result.decision = "cut_then_prove";
    return result;
  }

  // Where the answer changes, one input at a time. Each pair: the edge of "prove first", then of "stay on the default"
  function flips(c, spread) {
    check(c);
    const {year, product, price, kept, tonnes, fee} = c, [low, high] = c.emissions;
    const [small, large] = benchmarkRange(year, product, c.route).map(b => scaled(year, b));
    const pay = defaultCharge(year, product, 1), need = fee / (tonnes * kept * price);
    const savings = [pay - Math.max(high - small, 0), pay - Math.max(low - large, 0)];
    const over = (top, bottom) => bottom > 0 ? top / bottom : null;
    return {
      tonnes: savings.map(s => over(fee, s * price * kept)), price: savings.map(s => over(fee, s * tonnes * kept)),
      fee: savings.map(s => Math.max(s, 0) * price * kept * tonnes),
      kept: savings.map(s => over(fee, s * price * tonnes)).map(s => s !== null && s <= 1 ? s : null),
      emissions: need < pay ? [(pay + small - need) / spread[1], (pay + large - need) / spread[0]] : [null, null],
      fewest_tonnes: over(fee, pay * price * kept),
    };
  }

  // Where the saving comes from, EUR a tonne before the fee. The four parts add up to it
  function savingParts(c) {
    check(c);
    const {year, product, price} = c, y = yearRules(year), p = productRules(product);
    const given = scaled(year, y.products[product].full_chain[p.default_route]);
    const allowed = benchmarkRange(year, product, c.route).map(b => scaled(year, b)), e = [c.emissions[1], c.emissions[0]];
    return {
      emissions: e.map(x => (p.default - x) * price), mark_up: p.default * y.mark_up * price,
      allowance: allowed.map(a => (a - given) * price), floor: allowed.map((a, i) => -Math.max(a - e[i], 0) * price),
    };
  }
  return {routeBenchmark, benchmarkRange, defaultCharge, priceFor, emissionRange, provedCharge, decide, flips, savingParts};
}
