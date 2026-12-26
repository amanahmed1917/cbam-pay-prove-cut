// The twelve report pages. Every number is calculated here from the rules, the plants and the source files.
// One mill is followed from start to finish, and every page has the same grid: title, chart, words, source
const calc = makeCalc(RULES), price = RULES.price.eur, NB = "\u00a0", $ = n => document.getElementById(`p${n}`);
const n0 = x => Math.round(x).toLocaleString("en-US"), n2 = x => x.toFixed(2), E = x => `EUR${NB}${n0(x)}`, eur = `EUR${NB}${n2(price)}`, pc = x => `${n0(100 * x)}%`;
const span = ([a, b], show = n0) => show(a) === show(b) ? show(a) : `${show(a)} to ${show(b)}`, million = x => (x / 1e6).toFixed(1);
const word = n => ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"][n] ?? n0(n), cap = s => s[0].toUpperCase() + s.slice(1);
const quarter = {Q1: "first", Q2: "second", Q3: "third", Q4: "fourth"}[RULES.price.quarter.slice(0, 2)], hot = `<span class="keep">hot-rolled</span>`;
const text = (x, y, s, cls = "", anchor = "start") => `<text x="${(+x).toFixed(1)}" y="${(+y).toFixed(1)}" class="${cls}" text-anchor="${anchor}">${s}</text>`;
const box = (x, y, w, h, fill, more = "") => `<rect x="${(+x).toFixed(1)}" y="${(+y).toFixed(1)}" width="${Math.max(w, 0).toFixed(1)}" height="${Math.max(h, 0).toFixed(1)}" fill="${fill}"${more}/>`;
const svg = (h, inside, label) => `<svg width="540pt" height="${h}pt" viewBox="0 0 540 ${h}" role="img" aria-label="${label}">${inside}</svg>`;
const STEPS = [["Pay", "--pay"], ["Prove", "--prove"], ["Cut", "--cut"], ["Act", "--ink"]], colour = s => STEPS.find(([name]) => name === s)[1];
const steps = now => `<div class="steps"><span>Pay, prove or cut</span>${STEPS.map(([s, c]) => `<span${s === now ? ` class="on" style="--now:var(${c})"` : ""}>${s}</span>`).join("")}</div>`;
const foot = (source, page) => `<footer><span>${source}</span><span>${page}</span></footer>`;
const chartPage = (page, step, title, heading, picture, words, source) => { $(page).innerHTML = `${steps(step)}<h1>${title}</h1><div class="chart"><p class="b">${heading}</p>${picture}</div><div class="words" style="--now:var(${colour(step)})">${words.map(w => `<p>${w}</p>`).join("")}</div>${foot(source, page)}`; };
const fullPage = (page, step, title, inside, source) => { $(page).innerHTML = `${steps(step)}<h1>${title}</h1><div class="full">${inside}</div>${foot(source, page)}`; };
// A title makes a claim. If a new price breaks the claim, the build stops here, so nobody publishes a title that is no longer true
const claim = (ok, page) => { if (!ok) throw new Error(`The title of page ${page} is no longer true. Rewrite it.`); };
const LAW = "Regulations (EU) 2025/2620, 2025/2621 and 2026/1740", at = `at the ${quarter}-quarter 2026 certificate price of ${eur}`, STAND = "The example mill's figure is a stand-in from India's draft list of June 2026.";

// The example mill: the plant the tool opens on. The pages never name it
const mill = PLANTS.find(p => p.id === RULES.start.plant), y26 = RULES.years[2026], d = RULES.products[7208].default, range = calc.emissionRange(mill.figure, "listed");
const example = (more = {}) => ({year: 2026, product: "7208", route: mill.route, emissions: range, price, tonnes: RULES.start.tonnes, output: mill.output, fee: RULES.start.fee, kept: 1, cuts: [], ...more});
const now = calc.decide(example()), fee = RULES.start.fee / RULES.start.tonnes, assumed = d * (1 + y26.mark_up), CUT = 0.2;
const later = calc.decide(example({cuts: [{amount: CUT, cost: 1}]})).cuts[0].charge_after, lower = now.prove[0] - later[0];
// A horizontal bar with its name above and its amount at the end. Every bar in the report starts at zero
const bar = (y, name, parts, amount, k, H = 30, x0 = 0) => { let x = x0; const drawn = parts.map(([w, fill, more]) => { const b = box(x, y, w * k, H, fill, more); x += w * k; return b; }).join(""); return `${text(x0, y - 9, name)}${drawn}${text(x + 12, y + H / 2 + 5.5, amount, "b")}`; };
const PAY = "var(--pay)", PROVE = "var(--prove)", PROVE2 = "var(--prove-2)", open = ` stroke="var(--prove)" stroke-width="1.2"`;

// 1. Cover, with the way through the report
$(1).className = "page cover";
$(1).innerHTML = `<h1>Pay, prove or cut?</h1><p class="sub">What an Indian steel mill should do about Europe's carbon charge</p><p class="by"><b>Aman Ahmed</b><br><span class="s">${RULES.report_date ?? "December 2026"}</span></p>
  <aside>${[["Pay", "What it costs to do nothing"], ["Prove", "What changes once a verifier has checked your emissions"], ["Cut", "When a cut is worth making"], ["Act", "What to check, and by when"]].map(([s, t]) => `<div style="--now:var(${colour(s)})"><p class="b">${s}</p><p>${t}</p></div>`).join("")}</aside>`;

// 2. The answer
claim(now.decision === "prove", 2);
fullPage(2, "", "Prove first if you sell enough steel to Europe. Cut next", `<p class="lead">Europe now charges for the carbon in imported steel. The EU buyer pays it, but the mill's choice sets the amount.</p><table class="answer"><thead><tr><th>Choice</th><th>What it means</th><th>Charge on the example mill</th></tr></thead><tbody>
  ${[["Pay", "Do nothing. The EU uses one default figure for every Indian mill.", `<b>${E(now.pay)}</b> a tonne`], ["Prove", "A verifier checks the mill's real emissions, and the EU charges on those.", `<b>EUR${NB}${span(now.prove)}</b> a tonne, plus ${n0(fee)} for the verifier`], ["Cut", "The mill lowers its emissions. The charge falls only once they are proved.", `<b>${E(lower)}</b> a tonne less, for a cut of ${n2(CUT)} tonnes of CO2 a tonne`]].map(([s, m, c]) => `<tr><th><i style="background:var(${colour(s)})"></i>${s}</th><td>${m}</td><td>${c}</td></tr>`).join("")}</tbody></table>
  <p>The report follows one example mill. It sells ${n0(RULES.start.tonnes)} tonnes of blast furnace ${hot} steel a year to Europe.</p>`,
  `The charge is the EU's Carbon Border Adjustment Mechanism (CBAM), on steel imported since January 2026. The example tonnage is made up. ${STAND} Page 12 explains the method.`);

// 3. Pay: beside the price
{
  const steel = RULES.border_price[7208], share = p => calc.defaultCharge(2026, p, price) / RULES.border_price[p], k = 440 / steel; claim(Math.abs(share(7208) - 0.5) < 0.05, 3);
  chartPage(3, "Pay", `On ${hot} steel, the charge is about half the price`, `EUR for each tonne of ${hot} steel`, svg(270, `${bar(46, "Average price at the EU border", [[steel, "var(--grey)"]], n0(steel), k, 56)}${bar(168, "Carbon charge on the default", [[now.pay, PAY]], n0(now.pay), k, 56)}`, "Steel price and carbon charge"),
    [`The EU assumes ${n2(d)} tonnes of CO2 for each tonne of steel and adds ${pc(y26.mark_up)}. It takes off a free allowance and charges for the rest.`, `The charge is ${pc(share(7207))} of the price for semi-finished steel, ${pc(share(7209))} for cold-rolled and ${pc(share(7210))} for coated.`],
    `Prices: Eurostat DS-045409, average for January to October 2026. Charge: ${LAW}, ${at}.`);
}

// 4. Pay: year by year
{
  const years = Object.keys(RULES.years).map(Number), pay = years.map(y => calc.defaultCharge(y, "7208", price)), y0 = 246, k = 212 / Math.max(...pay), step = 60, wide = 40, up = y => pc(RULES.years[y].mark_up); claim(pay.every((p, i) => !i || p > pay[i - 1]), 4);
  chartPage(4, "Pay", "Doing nothing costs more every year to 2034", `EUR for each tonne of ${hot} steel, on the default`, svg(276, `<path d="M0 ${y0}H540" stroke="var(--edge)"/>${years.map((y, i) => { const x = i * step + (step - wide) / 2, h = pay[i] * k; return `${box(x, y0 - h, wide, h, y === 2026 ? PAY : "var(--pay-2)")}${text(x + wide / 2, y0 - h - 8, n0(pay[i]), "b", "middle")}${text(x + wide / 2, y0 + 22, y, "s", "middle")}`; }).join("")}`, "The default charge by year"),
    [`The EU adds ${up(2026)} to its default in 2026, ${up(2027)} in 2027 and ${up(2028)} from 2028. The free allowance shrinks to zero by 2034.`, "The pale years are provisional. In December 2026, new EU figures were still due, and the certificate price is held at the latest level."],
    `${LAW}. Yearly factors: Commission Guidance No. 4. Certificate price held at ${eur}, which is not a forecast.`);
}

// 5. Prove: what it does for the example mill
{
  const k = 440 / now.pay, [low, high] = now.prove, saved = now.net_saving.map(x => million(x * RULES.start.tonnes)); claim(high + fee < now.pay / 2, 5);
  chartPage(5, "Prove", "Proving cuts the example mill's charge by more than half", `EUR for each tonne of ${hot} steel`, svg(290, `${bar(46, "On the default", [[now.pay, PAY]], n0(now.pay), k, 56)}${bar(168, "Once proved", [[low, PROVE], [high - low, PROVE2], [fee, "#fff", open]], `${span(now.prove)}, plus ${n0(fee)} for the verifier`, k, 56)}
    ${box(0, 254, 12, 12, PROVE)}${text(19, 265, "Low end", "s")}${box(96, 254, 12, 12, PROVE2)}${text(115, 265, "Up to the high end", "s")}${box(262, 254, 12, 12, "#fff", open)}${text(281, 265, "Verifier's fee", "s")}`, "Default charge and proved charge"),
    [`The default assumes ${n2(assumed)} tonnes of CO2 a tonne. This mill's likely figure is ${span(range, n2)}.`, `On ${n0(RULES.start.tonnes)} tonnes a year, proving saves EUR${NB}${saved[0]} to ${saved[1]}${NB}million after the fee. The buyer pays the charge, so agree how to share the saving.`],
    `${LAW}, ${at}. ${STAND} The fee of ${E(RULES.start.fee)} a year is a vendor estimate.`);
}

// 6. Prove: enough tonnes
{
  const rows = PLANTS.map(p => ({name: p.name, p, t: calc.flips(example({product: p.opens_on, route: p.route, emissions: calc.emissionRange(p.figure, "listed"), output: p.output, tonnes: Math.min(RULES.start.tonnes, p.output)}), RULES.ranges.listed).tonnes[0]})).sort((a, b) => a.name.localeCompare(b.name));
  const all = rows.map(r => r.t).sort((a, b) => a - b), most = all.slice(0, -1), last = all.at(-1), semi = rows.filter(r => r.p.opens_on === "7207").length, x0 = 176, k = 312 / last, step = 23.4; claim(last > 2 * most.at(-1), 6);
  chartPage(6, "Prove", "It pays once you sell enough to cover the verifier's fee", "Tonnes a year to Europe at which proving clearly pays, stand-in figures", svg(284, rows.map((r, i) => `${text(0, i * step + 14, r.name)}${box(x0, i * step + 2, r.t * k, 15, PROVE)}${text(x0 + r.t * k + 9, i * step + 14.5, n0(r.t), "b")}`).join(""), "Tonnes that cover the fee, by plant"),
    ["A verifier checks the plant, not each tonne. The more you sell, the less the fee matters.", `At ${E(RULES.start.fee)} a year, ${word(most.length)} of the ${word(rows.length)} plants need ${n0(most[0])} to ${n0(most.at(-1))} tonnes.`],
    `Plant figures are stand-ins from India's draft list of June 2026, G.S.R. 517(E), not verified EU figures. ${cap(word(rows.length - semi))} plants with ${hot} steel, ${word(semi)} with semi-finished. Fee: vendor estimate. Certificate price ${eur}.`);
}

// 7. Prove: the steel route
{
  const factor = y26.cbam_factor * y26.correction_factor, limit = r => now.pay / price + factor * calc.benchmarkRange(2026, "7208", r)[0], rows = [["Blast furnace", "blast_furnace"], ["Direct reduced iron", "direct_reduced_iron"], ["Scrap", "scrap"]].map(([n, r]) => [n, limit(r)]), k = 440 / rows[0][1]; claim(rows[0][1] > rows[1][1] && rows[1][1] > rows[2][1], 7);
  chartPage(7, "Prove", "How low your emissions must be depends on your steel route", "Proving pays below this, tonnes of CO2 for each tonne of steel", svg(290, rows.map(([n, v], i) => bar(46 + i * 88, n, [[v, PROVE]], n2(v), k, 38)).join(""), "The limit by steel route"),
    ["Once you prove, the EU gives you the free allowance for your own route. Reduced iron and scrap get much less than a blast furnace.", "The EU had natural gas in mind for reduced iron. Many Indian plants use coal, so ask your verifier about it."],
    `Regulation (EU) 2025/2620, for ${hot} steel in 2026. These are the cautious ends of each range, before the verifier's fee.`);
}

// 8. Cut: nothing until proved
{
  const k = 440 / now.pay, two = ([a, b]) => [[a, PROVE], [b - a, PROVE2]];
  chartPage(8, "Cut", "A cut saves nothing on the charge until you prove", `EUR a tonne, before and after a cut of ${n2(CUT)} tonnes of CO2`, svg(290, `${bar(30, "On the default, before the cut", [[now.pay, PAY]], n0(now.pay), k)}${bar(100, "On the default, after the cut", [[now.pay, PAY]], n0(now.pay), k)}${bar(180, "Once proved, before the cut", two(now.prove), span(now.prove), k)}${bar(250, "Once proved, after the cut", two(later), span(later), k)}`, "One cut, on the default and once proved"),
    ["The default is one figure for every Indian mill, so your own cut isn't in it.", `Once the mill has proved its emissions, the same cut takes about ${E(lower)} a tonne off the charge.`, "A cut can still lower your own costs."],
    `${LAW}, ${at}. ${STAND} Before the verifier's fee and the cost of the cut.`);
}

// 9. Cut: which cuts, and how much must go to Europe
{
  const c = FACTS.cuts, run = usd => { const amount = c.average * RULES.ranges.listed[0] * c.capture.share; return calc.decide(example({route: c.route, emissions: calc.emissionRange(c.average, "listed"), output: 1e6, cuts: [{amount, cost: usd / c.usd_per_eur}]})).cuts[0].share_needed; };
  const need = r => [Math.min(...r.filter(x => x !== null)), r.includes(null) ? null : Math.max(...r)], [b1, b2] = need(run(c.capture.best_usd)), [a1, a2] = need(run(c.capture.base_usd)), W = 540; claim(b1 > 0.2 && b2 < a1 && a1 < 1, 9);
  const track = (y, name, from, to, label) => `${text(0, y - 9, `${name}: <tspan font-weight="600">${label}</tspan>`)}${box(0, y, W, 38, "var(--track)")}${box(from * W, y, (to - from) * W, 38, "var(--cut)")}`;
  chartPage(9, "Cut", "Costly cuts pay only with large sales to Europe", "Share of output that must go to Europe for the cut to pay", svg(296, `${track(46, "Energy efficiency", 0, 0, "none, it pays for itself")}${track(134, "Carbon capture, best-case cost", b1, b2, `${n0(100 * b1)} to ${pc(b2)}`)}${track(222, "Carbon capture, base cost", a1, 1, `at least ${pc(a1)}`)}${text(0, 282, "0%", "s")}${text(W, 282, "100%", "s", "end")}`, "Export share each cut needs"),
    [`Energy efficiency cuts emissions by ${pc(c.efficiency.share)} and production costs by ${-c.efficiency.cost_change_percent}%. Do it now.`, `You pay for a costly cut on every tonne you make, but save the charge only on tonnes sold to Europe.${a2 === null ? " In the weaker 2026 case, base-cost capture never pays on the charge alone." : ""}`],
    `National averages for blast furnace steel, once proved, ${at}. Efficiency: CEEW 2023. Capture: Ministry of Steel 2024, USD ${c.capture.base_usd} and ${c.capture.best_usd} a tonne of CO2.`);
}

// 10. Act: the quota
{
  const duty = RULES.out_of_quota_duty * RULES.border_price[7208], q = RULES.quotas[7208][0], k = 440 / Math.max(duty, now.pay); claim(Math.abs(duty / now.pay - 1) < 0.1, 10);
  chartPage(10, "Act", "Check the quota: beyond it, a duty costs as much again", `EUR for each tonne of ${hot} steel`, svg(290, `${bar(46, "Duty beyond the quota", [[duty, "var(--grey-2)"]], n0(duty), k, 38)}${bar(134, "Carbon charge on the default", [[now.pay, PAY]], n0(now.pay), k, 38)}${bar(222, "Carbon charge once proved", [[now.prove[0], PROVE], [now.prove[1] - now.prove[0], PROVE2]], span(now.prove), k, 38)}`, "Duty beside the carbon charge"),
    [`Each quarter, ${n0(q.own)} tonnes of Indian ${hot} sheet enter without the duty. Then India can use a shared quota of ${n0(q.shared)} tonnes, first come, first served.`, `The ${pc(RULES.out_of_quota_duty)} duty comes on top of the carbon charge. Ask your buyer what is left before you ship.`],
    `Regulations (EU) 2026/1384 and 2026/1457, from 1 July 2026. Duty on the average border price, January to October 2026. ${STAND} The tool has the limits for other products.`);
}

// 11. Act: who does what, by when
{
  const by = new Date(`${RULES.first_declaration}T00:00:00Z`).toLocaleDateString("en-GB", {day: "numeric", month: "long", year: "numeric", timeZone: "UTC"}).replace(/ /g, NB);
  fullPage(11, "Act", "Count now, prove by September 2027 if it pays, then cut", `<table class="todo"><thead><tr><th></th><th>Now</th><th>By ${by}</th><th>Before 2030</th></tr></thead><tbody>
    ${[["The mill", "Add up your 2026 tonnes to Europe and ask two verifiers for a price", "If proving pays, get your 2026 emissions verified", "Test each costly cut against your export share"], ["The EU buyer", "Ask each mill if it will prove", "File the first declaration, for 2026 imports", "Put verified emissions in the contract"], ["The bank", "Ask which figure the mill's forecast uses", "Ask for the verified report", "Test loans for cuts against tonnes sold to Europe"]].map(r => `<tr>${r.map((c, i) => i ? `<td>${c}</td>` : `<th>${c}</th>`).join("")}</tr>`).join("")}</tbody></table>`,
    "Deadline: Regulation (EU) 2023/956. By law the EU importer files the declaration and pays. The first check needs a visit to the plant: Regulation (EU) 2025/2546.");
}

// 12. Method and limits
fullPage(12, "", "How the figures were worked out, and what could change", `<div class="two"><div><h2>Method</h2>
  <p>Charge = (emissions less free allowance) x certificate price. On the default: ${n2(assumed)} less ${n2(assumed - now.pay / price)}, x ${eur} = ${E(now.pay)}.</p>
  <p>The same calculation gives ${n0(FACTS.eu_example.certificates)} certificates for the EU's own example of ${n0(FACTS.eu_example.tonnes)} tonnes of rails.</p>
  <p>Each plant's range is India's figure times ${RULES.ranges.listed.map(n2).join(" to ")}. "Clearly pays" means it saves money at both ends.</p>
  <p>A mill that mixes routes gets a weighted allowance. That is my reading, because the EU does not spell it out.</p></div>
  <div><h2>Limits</h2>
  <p>India's figures count some emissions the EU leaves out, so they are stand-ins until a verifier has checked the plant.</p>
  <p>By December 2026, no published figure was found for what each plant sells to Europe, or for how mills and buyers share the saving.</p>
  <p>Results from 2027 are provisional. In December 2026, new benchmarks and default values were still due.</p>
  <p>The verifier's fee is a vendor estimate. The costs of cutting are national averages.</p></div></div>`,
  "Sources, data and the calculation: github.com/amanahmed1917/cbam-pay-prove-cut. Independent work from public sources, with no company involved.");
