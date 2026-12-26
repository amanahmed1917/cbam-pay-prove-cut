// Repeats every case in data/check/js_cases.json, and every plant in plant_cases.json, with the tool's own code and compares it with the Python answers.
// Run from the project folder, after scripts/js_cases.py and scripts/run_plants.py:   quarto run scripts/check_js.js
import {makeCalc, CannotTell} from "../tool/calc.js";
const read = async file => JSON.parse(await Deno.readTextFile(file));
const rules = await read("data/tool/rules.json"), calc = makeCalc(rules), {decide} = calc, grid = await read("data/check/js_cases.json");
const plants = await read("data/check/plant_cases.json"), cases = [...grid.cases, ...plants.cases], answers = [...grid.answers, ...plants.answers];
let numbers = 0, widest = 0;
const faults = [], seen = {};
function compare(ours, theirs, where) {
  if (typeof theirs === "number" && typeof ours === "number") {
    numbers++;
    const gap = Math.abs(ours - theirs);
    widest = Math.max(widest, gap);
    if (!(gap < 1e-6)) faults.push(`${where}: ${ours} against ${theirs}`);
  } else if (theirs && ours && typeof theirs === "object" && typeof ours === "object") {
    for (const key of new Set([...Object.keys(theirs), ...Object.keys(ours)])) compare(ours[key], theirs[key], `${where}.${key}`);
  } else if (ours !== theirs) faults.push(`${where}: ${ours} against ${theirs}`);
}
cases.forEach((c, i) => {
  let ours;
  const spread = rules.ranges[i < grid.cases.length ? "own" : "listed"];
  try { ours = {...decide(c), flips: calc.flips(c, spread), parts: calc.savingParts(c)}; } catch (e) { if (!(e instanceof CannotTell)) throw e; ours = {refused: e.message}; }
  const key = answers[i].decision ?? "refused";
  seen[key] = (seen[key] ?? 0) + 1;
  compare(ours, answers[i], `case ${i}`);
});
// Three cuts that test the rule, checked here on the JavaScript answers themselves
const cutOf = (low, high, cut) => decide({year: 2026, product: "7208", route: "blast_furnace", emissions: [low, high], price: 82.32,
  tonnes: 1e5, output: 1e6, fee: 5e4, kept: 1, cuts: [cut]}).cuts[0];
const expect = (name, ok) => { if (!ok) faults.push(`JavaScript test failed: ${name}`); };
const stays = cutOf(6.0, 6.3, {amount: 0.2, cost: 10}), floor = cutOf(1.3, 1.4, {amount: 0.5, cost: 20});
const switched = cutOf(2.5, 2.5, {amount: 1, cost: 10, route: "direct_reduced_iron"});
expect("a plant that stays on the default gains nothing", stays.worth_it === "no" && stays.eu_saving === "none" && stays.gain[1] === 0);
expect("no share is enough when the drop is zero", floor.share_needed[1] === null && Math.abs(floor.share_needed[0] - 10 / floor.drop_if_proved[1]) < 1e-9);
expect("a new route saves EUR 16 to 21", switched.drop_if_proved.map(Math.round).join() === "16,21");
// Fixed examples for the third quarter of 2026, checked on the JavaScript itself
const tata = (extra = {}) => ({year: 2026, product: "7208", route: "blast_furnace", emissions: calc.emissionRange(2.4891, "listed"), price: 82.32,
  tonnes: 1e4, output: 3464728, fee: 15e4, kept: 1, cuts: [], ...extra});
const open = decide(tata()), flip = calc.flips(tata(), rules.ranges.listed), fixed = (xs, d) => xs.map(x => x.toFixed(d)).join(" ");
expect("opening case", fixed([open.pay, ...open.prove], 2) === "277.60 70.36 113.30" && fixed(open.net_saving.map(x => x / 100), 2) === "1.49 1.92");
expect("opening flips", fixed(flip.tonnes, 0) === "913 724" && fixed(flip.emissions, 2) === "4.23 5.14"
  && fixed([flip.price[0], flip.fee[0] / 1e6, flip.kept[0] * 100], 2) === "7.52 1.64 9.13" && Math.round(flip.fewest_tonnes / 10) === 54);
expect("quarter prices", JSON.stringify(["2026Q1", "2026Q2", "2026Q3", "2026Q4", 2027].map(calc.priceFor))
  === JSON.stringify([[75.36, "published"], [75.28, "published"], [82.32, "published"], [rules.price.eur, rules.quarter_prices["2026Q4"] === null ? "not_published" : "published"], [rules.price.eur, "latest_known"]]));
expect("pay by quarter", fixed(["2026Q1", "2026Q2"].map(q => decide(tata({price: calc.priceFor(q)[0]})).pay), 2) === "254.13 253.86");
const own = {...tata({emissions: calc.emissionRange(2.1, "own"), tonnes: 25e3, output: 1e6}), cuts: [{amount: 0.3, cost: 40}]}, full = decide(own).cuts[0];
expect("full cost of a cut", fixed([...full.charge_after, full.cost_a_tonne_sold], 0) === "30 57 480" && fixed(full.total_a_year.map(x => x / 1e6), 1) === "12.9 13.6"
  && full.pays_below.toFixed(2) === "2.06" && fixed(calc.flips(own, rules.ranges.own).emissions, 2) === "4.30 4.88");
console.log(`${cases.length} cases (${plants.cases.length} of them plants), ${numbers} numbers compared, widest gap ${widest.toExponential(1)}, faults ${faults.length}`, seen);
faults.slice(0, 10).forEach(f => console.log(f));
if (faults.length || !cases.length) Deno.exit(1);
