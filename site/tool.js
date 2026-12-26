const calc = makeCalc(RULES);
const $ = id => document.getElementById(id);
const PLANT = Object.fromEntries(PLANTS.map(p => [p.id, p]));
const ROUTE_NAMES = {blast_furnace: "Blast furnace", direct_reduced_iron: "Direct reduced iron", scrap: "Scrap", mix: "A mix", not_sure: "Not sure"};
const PRODUCT_ORDER = ["7207", "7208", "7209", "7210", "7213", "7214"];
const SHORT = {7207: "semi-finished steel", 7208: "hot-rolled flat steel", 7209: "cold-rolled flat steel", 7210: "coated flat steel", 7213: "wire rod", 7214: "bars"};
const ORDINAL = {Q1: "first", Q2: "second", Q3: "third", Q4: "fourth"};
const LATEST = RULES.price.eur;
// Three layouts: wide (the design at 1440), narrow (labels above the bars, one open view at a time), and single (one screen at a time, for phones)
const WIDE = matchMedia("(min-width: 1360px)"), SINGLE = matchMedia("(max-width: 899px)"), narrow = () => !WIDE.matches;

// ---------- what the visitor has set. Kept in memory only
const s = {
  plant: RULES.start.plant, figure: PLANT[RULES.start.plant].figure, moved: false, product: RULES.start.product, noData: false, period: RULES.start.period,
  route: "blast_furnace", mix: [50, 50, 0], tonnes: RULES.start.tonnes, tonnesSet: false, price: null, fee: RULES.start.fee, kept: 1,
  output: PLANT[RULES.start.plant].output, outputExample: false, cut: null, view: SINGLE.matches ? "" : "charge", settings: false, parts: WIDE.matches, storyCut: null,
};
const errors = {};

// ---------- numbers in words
const F = (weight, size) => `${weight} ${size}px "IBM Plex Sans"`;
const n0 = x => Math.round(x).toLocaleString("en-US");
const zero = x => Object.is(x, -0) ? 0 : x;
const signed = text => text.startsWith("-") ? "minus " + text.slice(1) : text;
const join = (a, b) => a === b ? signed(a) : `${signed(a)} to ${signed(b)}`;
const span = ([a, b], d = 0) => join(zero(+a.toFixed(d)).toLocaleString("en-US", {minimumFractionDigits: d}), zero(+b.toFixed(d)).toLocaleString("en-US", {minimumFractionDigits: d}));
// Yearly sums: millions with one decimal, or rounded thousands
function money(pair) {
  const [a, b] = pair, top = Math.max(Math.abs(a), Math.abs(b)), least = Math.min(...pair.map(Math.abs).filter(x => x >= 1), Infinity);
  if (top >= 1e9 && least >= 5e7) return join((a / 1e9).toFixed(1), (b / 1e9).toFixed(1)) + "\u00a0billion";
  if (top >= 5e5 && least >= 5e4) return join((a / 1e6).toFixed(1).replace(/^-0\.0$/, "0.0"), (b / 1e6).toFixed(1).replace(/^-0\.0$/, "0.0")).replace(/^((?:minus )?\d+)\.0$/, "$1") + "\u00a0million";
  const step = top >= 2e4 ? 1000 : top >= 2000 ? 100 : 10, r = x => zero(Math.round(x / step) * step).toLocaleString("en-US");
  return join(r(a), r(b));
}
const positive = pair => pair[0] < pair[1] ? pair : [pair[1], pair[0]];
const amount = n0;
const cents = x => x.toFixed(2);
const tidy = x => Number.isInteger(x) ? n0(x) : cents(x);
const esc = text => String(text).replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"})[c]);

// ---------- the case the calculation sees
const mixText = () => ["blast furnace", "direct reduced iron", "scrap"].map((n, i) => s.mix[i] ? `${s.mix[i]}% ${n}` : "").filter(Boolean).join(", ");
// EU imports of bars and wire rod from all of India are too small for an average price
const fewImports = () => RULES.border_price[s.product] ? "" : `The EU took only ${n0(RULES.imports[s.product])} t of ${SHORT[s.product]} from all of India, January to October 2026`;
const isQuarter = () => String(s.period).includes("Q");
const year = () => +String(s.period).slice(0, 4);
const price = () => s.price ?? calc.priceFor(s.period)[0];
const kind = () => s.plant ? "listed" : "own";
const spread = () => RULES.ranges[kind()];
const route = () => s.route === "mix" ? {blast_furnace: s.mix[0] / 100, direct_reduced_iron: s.mix[1] / 100, scrap: s.mix[2] / 100} : s.route;
const makes = () => s.plant || s.cut ? s.output : Infinity;
const cuts = () => s.cut ? [{amount: s.cut.amount, cost: s.cut.cost, ...(s.cut.route === "same" ? {} : {route: s.cut.route})}] : [];
const build = (changes = {}) => ({year: year(), product: s.product, route: route(), emissions: calc.emissionRange(s.figure, kind()), price: price(),
  tonnes: s.tonnes, output: makes(), fee: s.fee, kept: s.kept, cuts: cuts(), ...changes});
// 2026 in the year view keeps its own quarter's price. Later years hold the latest known one
const priceIn = y => s.price ?? (y === 2026 && isQuarter() ? calc.priceFor(s.period)[0] : LATEST);

const periodName = () => isQuarter() ? `${year()}, ${ORDINAL[s.period.slice(4)]} quarter` : String(year());
const plantName = () => s.plant ? PLANT[s.plant].name : "";
const indias = () => s.plant && !s.moved;

// ---------- the decision in words
function words(c, r) {
  const f = calc.flips(c, spread()), cut = r.cuts[0], t = c.tonnes, total = positive(r.prove.map(x => (r.pay - x) * t - c.fee)), mine = r.net_saving.map(x => x * t);
  const provisional = r.provisional.length > 0, loss = positive(r.net_saving.map(x => -x));
  const source = indias() ? `The ${cents(s.figure)} is a stand-in from India's draft list.` : s.plant ? `The ${cents(s.figure)} is your own change, not a listed figure.` : `We used ${span(c.emissions, 2)}: a verifier may let an error of 5% pass.`;
  const share = `${tidy(+(c.kept * 100).toFixed(1))}%`;
  const out = {title: "", lead: "", sub: "", brief: "", when: provisional ? "Provisional" : r.decision === "pay" ? "For now" : ""}; let short = "";
  if (r.decision === "prove") {
    out.title = "Prove first.";
    out.brief = `Saves EUR\u00a0${money(total)} a year`;
    out.lead = `You and your buyer together save ${narrow() ? "" : "about "}EUR\u00a0${money(total)}, after the fee.`;
    out.sub = c.kept < 1 ? `Your ${share} share comes to about EUR\u00a0${money(mine)}, after you pay the fee.` : `By law the buyer pays, so agree how you split the saving. ${source}`;
  } else if (r.decision === "too_close") {
    out.title = "Too close to call.";
    out.brief = `Between EUR\u00a0${n0(Math.max(-r.net_saving[0], 0))} lost and EUR\u00a0${n0(r.net_saving[1])} saved a tonne`;
    out.lead = `Proving could cost ${c.kept < 1 ? "you " : ""}EUR\u00a0${n0(Math.max(-r.net_saving[0], 0))} a tonne or save EUR\u00a0${n0(r.net_saving[1])}.`;
    const measured = f.emissions[0] > 0 ? `Get a measured figure. Below ${cents(f.emissions[0])}, prove. Above ${cents(Math.ceil(f.emissions[1] * 100) / 100)}, don't.` : "Get a measured figure.";
    out.sub = f.tonnes[0] ? `Sell from ${n0(f.tonnes[0])} tonnes a year, or get a measured figure${f.emissions[0] > 0 ? ` below ${cents(f.emissions[0])}` : ""}.` : measured;
  } else if (r.decision === "cut_then_prove") {
    out.title = "Cut, then prove.";
    out.brief = "The cut makes proving pay";
    const after = `After the cut it saves EUR\u00a0${span(positive(cut.gain))}.`, today = `Proving loses EUR\u00a0${span(loss)} a tonne today. ${after}`;
    out.lead = !narrow() && width(today, F(600, 22)) < $("lead").clientWidth - 4 ? today : `Proving loses EUR\u00a0${span(loss)} a tonne. ${after}`;
    out.sub = "The cut counts once a verifier has checked the new figure.";
  } else {
    out.title = "Stay on the default.";
    out.brief = f.tonnes[1] ? "The fee is more than proving saves" : "Proving would cost more than the default";
    if (f.tonnes[1]) {
      out.lead = `The fee adds EUR\u00a0${n0(c.fee / t)} to each tonne, more than ${c.kept < 1 ? "your share of the saving" : "proving saves"}.`;
      out.sub = f.tonnes[0] ? `Sell from ${n0(f.tonnes[0])} tonnes a year, or ask your buyer to share the fee.` : "Ask your buyer to share the fee, or get a measured figure at the low end of the range.";
    } else {
      out.lead = `Proving would cost EUR\u00a0${span(loss)} a tonne more than the default.`;
      out.sub = f.emissions[0] > 0 ? `This figure is too high to prove. That changes below ${cents(f.emissions[0])}.` : "At this fee, no emissions figure is low enough.";
    }
  }
  if (cut && r.decision !== "cut_then_prove") {
    const cost = cut.cost_a_tonne_sold * t, gain = positive(cut.gain.map(x => x * t)), proves = r.decision === "prove" ? ` Proving saves ${money(total)}.` : "", both = (a, b) => narrow() || width(a + b, F(400, 16)) < ($("sub").clientWidth - 4) * ($("sub").clientWidth < 836 ? 1.9 : 1) ? a + b : a;
    const does = `It costs EUR\u00a0${money([cost, cost])} a year and takes EUR\u00a0${money(gain)} off the charge.`;
    if (cut.drop_if_proved[1] < 0) { out.lead = "This cut would raise the EU charge."; out.sub = "The new steel route loses more free allowance than the cut takes off."; }
    else if (cut.kind === "pays_for_itself") {
      out.lead = "Do the cut now. It lowers your own costs.";
      out.sub = cut.eu_saving === "counts" ? both(`Once you have proved, it also takes EUR\u00a0${span(positive(cut.drop_if_proved))} a tonne off the EU charge.`, proves) : "It saves nothing on the EU charge while you pay on the default.";
    } else if (cut.eu_saving === "none") { out.lead = "This cut saves nothing on the EU charge."; out.sub = "Even after it, the default would be cheaper for you than proving."; }
    else if (cut.eu_saving === "depends_on_proving") { out.lead = "What this cut saves depends on proving."; out.sub = "And after the cut, proving is still too close to call."; }
    else if (cut.worth_it === "yes") { out.lead = "This cut pays on the EU charge alone."; out.sub = both(does, proves); }
    else if (cut.worth_it === "no") { out.lead = "Don't make this cut for the EU charge."; out.sub = both(does, proves); }
    else { out.lead = "This cut may or may not pay on the EU charge alone."; out.sub = both(does, proves); short = "This cut may or may not pay"; }
  }
  if (cut && r.decision !== "cut_then_prove") out.brief = short || out.lead;
  return out;
}

// ---------- the bars. Steel, pay and prove keep one scale. A fee or a cut too large for it is drawn short, with a break
const ruler = document.createElement("canvas").getContext("2d");
function width(text, font = F(600, 16)) { ruler.font = font; return ruler.measureText(text).width; }
// rows: {parts: [[class, value], ...], label, light, inside: index of the part that may hold the label}. For the two bars in "What is in the charge?"
function fit(rows, track, most) {
  let scale = track / most;
  for (let turn = 0; turn < 8; turn++) for (const row of rows) {
    const need = width(row.label) + 28, total = row.parts.reduce((a, [, v]) => a + v, 0), before = row.parts.slice(0, row.inside ?? 0).reduce((a, [, v]) => a + v, 0);
    const room = row.inside === undefined ? -1 : row.parts[row.inside][1] * scale;
    row.in = room >= need;
    row.at = row.in ? before * scale + 14 : total * scale + 14;
    if (!row.in && total * scale + need > track) scale = Math.max((track - need) / total, 1e-9);
  }
  return scale;
}
const draw = (row, scale) => `<div class="bar">${row.parts.map(([c, v]) => v * scale >= 0.5 ? `<i class="${c}" style="width:${(v * scale).toFixed(1)}px"></i>` : "").join("")}</div><span class="val${row.in && row.light ? " light" : ""}" style="left:${row.at.toFixed(1)}px">${row.label}</span>`;

const BREAK = 44, sum = xs => xs.reduce((a, b) => a + b, 0);
// Widths for one row at this scale, or null if its label has no room. need: the label's width, room: how far right the label may reach
function lay(row, scale, track, need = 0, room = track) {
  track = Math.min(track, room);
  const w = row.parts.map(([, v]) => v * scale), broken = w.map(() => false), total = sum(w), big = w.map((x, i) => "fc".includes(row.parts[i][0]) && x > 60 ? i : -1).filter(i => i >= 0), last = big.at(-1);
  const done = at => ({w, broken, at: at + 14, in: at < sum(w) - 1});
  if (total <= track + 0.5) {
    const hold = [row.inside, last].find(i => i !== undefined && w[i] >= need);
    if (hold !== undefined) return done(sum(w.slice(0, hold)));
    if (total + need <= room) return done(total);
    return null;   // the bar itself fits, so it is never cut short just to make room for a label
  }
  if (last === undefined) return null;
  const full = w[last]; let base = sum(w) - full;
  // The fee is cut short too, but only when the row needs its space
  if (track - base < Math.max(need, 1) + BREAK) for (const i of big.slice(0, -1)) if (w[i] > 64) { base -= w[i] - 64; w[i] = 64; broken[i] = true; }
  const space = track - base;
  if (space >= Math.max(need, 1) + BREAK && full >= need) { w[last] = Math.min(full, space); broken[last] = full > space; return done(base); }
  const left = room - base - need;
  if (left < BREAK + 4) return null;
  w[last] = Math.min(full, left); broken[last] = full > left;
  return done(sum(w));
}
const paint = (row, d) => `<div class="bar">${row.parts.map(([c], i) => d.w[i] >= 0.5 ? `<i class="${c}${d.broken[i] ? " broken" : ""}" style="width:${d.w[i].toFixed(1)}px"></i>` : "").join("")}</div>`;

function bars(c, r) {
  const border = RULES.border_price[s.product], fee = c.fee / c.tonnes, t = c.tonnes, cut = r.cuts[0], slim = narrow();
  const plus = fee > 0 ? `, plus ${amount(fee)} for the fee` : "", brief = fee > 0 ? `, fee ${amount(fee)}` : "";
  const rows = [];
  if (border) rows.push({name: "Steel", parts: [["s", border]], inside: 0, label: `${n0(border)}, average price at the EU border`, above: [n0(border), "average price at the EU border"], year: ""});
  rows.push({name: "Pay", parts: [["p", r.pay]], inside: 0, light: true, label: `${n0(r.pay)} on the EU default`, above: [n0(r.pay), "on the EU default"], year: money([r.pay * t, r.pay * t])});
  rows.push({name: "Prove", parts: [["v", r.prove[0]], ["v2", r.prove[1] - r.prove[0]], ["f", fee]], label: span(r.prove) + plus, short: span(r.prove) + brief, above: [span(r.prove) + (fee > 0 ? `, plus ${amount(fee)}` : ""), fee > 0 ? "fee" : ""], year: money(r.prove.map(x => x * t + c.fee))});
  if (cut) {
    const each = cut.cost_a_tonne_sold, tail = each > 0 ? `, plus ${amount(each)} for the cut itself` : each < 0 ? `, less ${amount(-each)} the cut saves you` : "";
    rows.push({name: "With the cut", parts: [["v", cut.charge_after[0]], ["v2", cut.charge_after[1] - cut.charge_after[0]], ["f", fee], ["c", Math.max(each, 0)]],
      label: span(cut.charge_after) + plus + tail, short: span(cut.charge_after) + brief + (each > 0 ? `, cut ${amount(each)}` : each < 0 ? `, cut minus ${amount(-each)}` : ""),
      two: span(cut.charge_after) + (fee > 0 ? `, plus ${amount(fee)} fee` : "") + (each > 0 ? `, plus ${amount(each)} for the cut` : each < 0 ? `, less ${amount(-each)} saved` : ""), year: money(cut.total_a_year)});
  }
  // Only the steel price and the charge itself set the scale, so a large fee or cut never shrinks the other bars
  const most = Math.max(560, ...rows.map(x => sum(x.parts.filter(([k]) => !"fc".includes(k)).map(([, v]) => v))));
  let html = "", broken = false;
  if (slim) {
    const track = $("answer").clientWidth;
    let scale = track / most;
    for (let turn = 0; turn < 40 && rows.some(x => !(x.d = lay(x, scale, track))); turn++) scale *= 0.96;
    if (!border) html += `<div class="row"><p class="line"><span class="name">Steel</span></p><p class="none">${fewImports()}</p></div>`;
    html += rows.map(x => { const room = track - width(x.year, F(400, 14)) - 12, head = x.two ? "" : `<b>${x.above[0]}</b>`, plain = x.above?.[1] ?? "", fits = !x.two && width(`${x.name} ${x.above[0]} ${plain}`) < room;
      return `<div class="row${x.two ? " two-up" : ""}"><p class="line"><span><span class="name">${x.name}</span> ${head}${fits ? ` <span class="soft">${plain}</span>` : ""}</span><span class="yr">${x.year}</span></p>${x.two ? `<p class="parts-line">${x.two}</p>` : ""}${paint(x, x.d)}</div>`; }).join("");
    if (!cut) html += `<button type="button" class="ask" id="ask-cut">Add a cut to compare its full cost</button>`;
  } else {
    const space = $("answer").clientWidth - 130, track = Math.min(560, space - Math.max(144, space * 150 / 710));
    for (const row of rows) { row.small = width(row.year, F(400, 16)) > 146; row.room = track - Math.max(width(row.year, F(400, row.small ? 14 : 16)) - 140, 0); }
    let scale = track / most;
    const place = row => [row.label, row.short].filter(Boolean).some(text => (row.d = lay(row, scale, track, width(text) + 28, row.room), row.text = text, row.d));
    // No room beside or inside the bar: the label goes above a slimmer bar in the same row, so the scale stays as it is
    const stack = row => { row.text = !row.short || width(row.label) <= row.room ? row.label : row.short; row.d = lay(row, scale, track, 0, row.room); if (row.d) row.d.stack = true; return row.d; };
    for (let turn = 0; turn < 90 && !rows.every(row => place(row) || stack(row)); turn++) scale *= 0.96;
    if (!border) html = `<div class="row"><span class="name">Steel</span><span class="none">${fewImports()}</span></div>`;
    html += rows.map(x => `<div class="row"><span class="name">${x.name}</span><div class="track${x.d.stack ? " stack" : ""}">${paint(x, x.d)}<span class="val${x.d.in && x.light && !x.d.stack ? " light" : ""}" style="left:${x.d.stack ? 0 : x.d.at.toFixed(1)}px">${x.text}</span></div><span class="yr${x.small ? " tight" : ""}">${x.year}</span></div>`).join("");
    if (!cut) html += `<div class="row"><span class="name">Cut</span><div class="track"><button type="button" class="ask" id="ask-cut">Add a cut to compare its full cost here</button></div><span></span></div>`;
  }
  broken = rows.some(x => x.d?.broken.some(Boolean));
  if (html !== bars.last) { const had = document.activeElement?.id === "ask-cut"; $("bars").innerHTML = bars.last = html; if (had) $("ask-cut")?.focus({preventScroll: true}); }
  return broken;
}

function foot(c, r, broken) {
  const own = s.price !== null, eur = cents(price()), lines = [];
  if (own) lines.push(`At the price you set, EUR\u00a0${eur}. The latest price published by December 2026 is EUR\u00a0${cents(LATEST)}.`);
  else if (!isQuarter()) lines.push(`Prices are weekly from 2027, so this uses the latest price known in December 2026, EUR\u00a0${eur}.`);
  else if (calc.priceFor(s.period)[1] === "not_published") lines.push(`The ${ORDINAL[s.period.slice(4)]}-quarter price was not published when this was made, in December 2026. This uses the ${ORDINAL[RULES.price.quarter.slice(0, 2)]}-quarter price, EUR\u00a0${eur}.`);
  else lines.push(`At the ${ORDINAL[s.period.slice(4)]}-quarter price of EUR\u00a0${eur}, if it all arrives in this quarter.`);
  if (!isQuarter()) lines.push(year() === 2027 ? "New EU benchmarks for 2027 were not out on 26 December 2026." : year() <= 2030 ? "In December 2026, new EU benchmarks and default values were still due." : "The EU has set benchmarks only up to 2030, so this uses the 2030 values.");
  else if (s.cut && s.cut.cost > 0) lines.push(`The plant makes ${tidy(+(s.output / s.tonnes).toFixed(s.output / s.tonnes < 10 ? 1 : 0)).replace(/\.(\d)0$/, ".$1")} tonnes for each one it sells to Europe, and the cut costs EUR\u00a0${tidy(+(s.cut.amount * s.cut.cost).toFixed(2))} on all of them.`);
  else if (s.period === "2026Q3" && !own) lines.push(`In the first two quarters, pay was EUR\u00a0${n0(r.pay / price() * RULES.quarter_prices["2026Q1"])}.`);
  if (broken) lines.push(narrow() ? "A bar with a gap is cut short." : "The bar with a gap is cut short.");
  if (narrow()) lines.push("An estimate, not a filing.");
  $("foot").textContent = lines.join(" ");
}

function quota() {
  const q = RULES.quotas[s.product], border = RULES.border_price[s.product], y = year(), out = [];
  if (!q) return "Semi-finished steel is not in the EU's steel quota list, so no quota duty applies to it.";
  if (s.period === "2026Q1" || s.period === "2026Q2") return "The quotas used here started on 1 July 2026. An earlier EU safeguard, with its own quotas, applied before that.";
  const duty = `Beyond ${q.length ? "both" : "it"}, a 50% duty${border ? `: about EUR\u00a0${n0(border * RULES.out_of_quota_duty)} a tonne at the average border price` : ""}.`;
  const carry = y <= 2027 ? " Unused tonnes move into the next quarter until 30 June 2027." : " These are the quotas of December 2026, and they can change.";
  if (!q.length) return `India has no quota of its own for ${SHORT[s.product]}. It shares a quota with other countries, first come, first served. ${duty}${carry}`;
  if (s.product === "7210") return `Each quarter India has tonnes of its own, then a shared quota opens, first come, first served. Metal-coated: ${n0(q[0].own)} then ${n0(q[0].shared)} t in one group, ${n0(q[1].own)} then ${n0(q[1].shared)} t in the other. Organic coated: ${n0(q[2].own)} then ${n0(q[2].shared)} t. Tin mill products: ${n0(q[3].own)} then ${n0(q[3].shared)} t. ${duty}${carry}`;
  const plate = s.product === "7208" && s.plant && PLANT[s.plant].plate_only, main = plate ? q[1] : q[0];
  const also = s.product === "7208" && !plate ? ` For plate it is ${n0(q[1].own)} t, then ${n0(q[1].shared)} t.` : "";
  return `India has ${n0(main.own)} t of its own each quarter for ${main.name}. When that runs out, a shared ${n0(main.shared)} t opens, first come, first served.${also} ${duty}${carry}`;
}

// ---------- sliders
const TONNE_STEPS = t => t < 1000 ? 10 : t < 10000 ? 100 : t < 100000 ? 1000 : 10000;
const roundTonnes = t => { const step = TONNE_STEPS(t); return Math.round(t / step) * step; };
const decades = () => s.tonnes > 100000 ? 4 : 3;
const tonnesAt = share => 100 * 10 ** (share * decades());
const shareOf = t => Math.min(Math.max(Math.log10(Math.max(t, 1) / 100) / decades(), 0), 1);
const topFigure = () => s.figure > 6 ? 10 : 6;
// [edge of prove, edge of stay] as shares of the slider; missing edges fall off the end where nobody proves
function zones(id, prove, stay, proveAbove) {
  const pct = x => (100 * Math.min(Math.max(x, 0), 1)).toFixed(2), a = +pct(prove), b = +pct(stay), piece = (c, from, to) => to - from > 0.01 ? `<i class="${c}" style="left:${from}%;width:calc(${to - from}% - ${to < 99.9 ? 2 : 0}px)"></i>` : "";
  $(id).innerHTML = proveAbove ? piece("p", 0, b) + piece("g", b, a) + piece("v", a, 100) : piece("v", 0, a) + piece("g", a, b) + piece("p", b, 100);
}

function setValue(id, text) { const field = $(id); if (field.parentElement.className === "typed") requestAnimationFrame(() => { field.style.width = `${Math.max(field.value.length, 2) + 1}ch`; }); if (document.activeElement !== field && !(id in errors) && field.value !== text) field.value = text; }
function note(id, field, text) { const bad = [].concat(field).map(f => errors[f]).find(Boolean); $(id).textContent = bad || text; $(id).classList.toggle("bad", !!bad); }

function sliders(c, r, f) {
  const top = topFigure();
  zones("tonnes-zones", f.tonnes[0] ? shareOf(f.tonnes[0]) : 1, f.tonnes[1] ? shareOf(f.tonnes[1]) : 1, true);
  $("tonnes-slide").value = Math.round(shareOf(s.tonnes) * 1000);
  $("tonnes-slide").setAttribute("aria-valuetext", `${n0(s.tonnes)} tonnes`);
  setValue("tonnes", n0(s.tonnes));
  $("tonnes-tag").textContent = s.tonnesSet ? "" : "(example)";
  note("tonnes-note", "tonnes", f.tonnes[0] ? `Prove first from ${n0(f.tonnes[0])} tonnes` : f.tonnes[1] ? `Too close to call from ${n0(f.tonnes[1])} tonnes` : "No tonnage makes proving pay at this figure");
  const hide = !s.plant && !!s.cut;   // as drawn: with your own figure typed above and a cut open, one emissions control is enough
  $("emissions-part").hidden = hide;
  if (!hide) {
    zones("emissions-zones", (f.emissions[0] ?? -1) / top, (f.emissions[1] ?? -1) / top, false);
    const slide = $("emissions-slide");
    slide.max = top * 100; slide.value = Math.round(s.figure * 100); slide.setAttribute("aria-valuetext", `${cents(s.figure)} tonnes of CO2 per tonne`);
    $("emissions-value").textContent = cents(s.figure);
    const at = c.emissions.map(e => 100 * Math.min(e / top, 1));
    $("likely").style.cssText = `left:${at[0]}%;width:${at[1] - at[0]}%`;
    const line = f.emissions[0] > 0 ? `Prove first below ${cents(f.emissions[0])}. ` : "No figure is low enough at this fee and tonnage. ";
    $("emissions-note").textContent = line + `The short bar marks ${indias() ? "its likely EU figure" : "the range we use"}, ${span(c.emissions, 2)}`;
    $("put-back").classList.toggle("on", !!s.plant && s.moved);
    $("put-back").textContent = s.plant ? `Put back India's ${cents(PLANT[s.plant].figure)}` : "";
  }
}

function settings(c, r, f) {
  $("settings").hidden = !s.settings;
  $("settings-toggle").setAttribute("aria-expanded", s.settings);
  $("settings-word").textContent = s.settings ? "Close" : "Open";
  const bad = ["price", "fee", "kept"].some(k => errors[k]);
  $("settings-line").textContent = bad ? "One of these needs fixing" : `Price EUR\u00a0${cents(price())}, fee EUR\u00a0${n0(s.fee)}, you keep ${tidy(+(s.kept * 100).toFixed(1))}%`;
  setValue("price", cents(price())); setValue("fee", n0(s.fee)); setValue("kept", String(+(s.kept * 100).toFixed(1)));
  $("price-slide").value = Math.min(price(), 200); $("fee-slide").value = Math.min(s.fee, 500000); $("kept-slide").value = s.kept * 100;
  $("price-slide").setAttribute("aria-valuetext", `EUR\u00a0${cents(price())}`); $("fee-slide").setAttribute("aria-valuetext", `EUR\u00a0${n0(s.fee)}`); $("kept-slide").setAttribute("aria-valuetext", `${n0(s.kept * 100)}%`);
  const base = calc.decide({...c, cuts: []}).decision, more = (pair, show) => base === "prove" ? `Flips below ${show(pair[0])}` : pair[0] ? `Prove first above ${show(pair[0])}` : "No value here makes it a clear prove";
  note("price-note", "price", s.fee === 0 ? "No fee, so the price does not change the answer" : more(f.price, x => `EUR\u00a0${cents(x)}`));
  const fee = f.fee[0] >= 5e5 ? `EUR\u00a0${(f.fee[0] / 1e6).toFixed(2)} million` : `EUR\u00a0${n0(f.fee[0])}`;
  note("fee-note", "fee", (s.fee === RULES.start.fee ? "A vendor estimate, at the cautious end. " : "") + (base === "prove" ? `Flips above ${fee}` : f.fee[0] > 1 ? `Prove first below ${fee}` : "No fee is low enough"));
  note("kept-note", "kept", "Nobody publishes this, so it is your assumption. " + (s.fee === 0 ? "Without a fee it changes nothing" : more(f.kept, x => `${tidy(+(x * 100).toFixed(1)).replace(/0$/, "")}%`)));
}

function cutForm(c, r) {
  $("add-cut").hidden = !!s.cut; $("cut-part").hidden = !s.cut; $("tab-cut").hidden = !s.cut;
  if (!s.cut) return;
  setValue("cut-amount", cents(s.cut.amount)); setValue("cut-cost", tidy(s.cut.cost).replace(/,/g, "")); setValue("output", n0(s.output));
  $("output-label").textContent = s.outputExample ? "Plant makes, t (example)" : "Plant makes, tonnes";
  note("cut-note", ["cut-amount", "cut-cost", "output"], s.cut.example ? "Example figures. A minus cost means it saves you money" : "A minus cost means the cut saves you money");
  const names = Object.entries(ROUTE_NAMES).slice(0, 3), now = {mix: "the same mix", not_sure: "the same"}[s.route] ?? ROUTE_NAMES[s.route].toLowerCase();
  const html = `<option value="same">No, still ${now}</option>` + names.filter(([k]) => k !== s.route).map(([k, v]) => `<option value="${k}">Yes, to ${v.toLowerCase()}</option>`).join("");
  if ($("cut-route").innerHTML !== html) $("cut-route").innerHTML = html;
  if (s.cut.route === s.route) s.cut.route = "same";
  $("cut-route").value = s.cut.route;
  const cut = r.cuts[0], below = cut.pays_below;
  $("cut-verdict").textContent = cut.kind === "pays_for_itself" ? "It pays for itself, so it needs no help from the EU charge."
    : cut.eu_saving === "none" ? "After this cut the default is still cheaper, so the EU charge pays for none of it."
    : cut.drop_if_proved[1] < 0 ? "The charge goes up with this change of route, so no share of exports is enough."
    : cut.drop_if_proved[1] < 0.005 ? "The charge is already at zero, so no share of exports is enough."
    : below <= 0 ? "At one end of the range this cut saves nothing on the EU charge."
    : s.cut.cost < below ? `It pays on the EU charge alone. It could cost up to EUR\u00a0${cents(below)} per tonne of CO2.`
    : `To pay off on the EU charge alone, this cut would have to cost less than EUR\u00a0${cents(below)} per tonne of CO2.`;
}

// ---------- the four views
const nice = top => { const step = [1, 2, 5].flatMap(m => [-1, 0, 1, 2, 3, 4].map(e => m * 10 ** e)).sort((a, b) => a - b).find(x => top / x <= 5.2); return {step, top: Math.ceil(top / step - 1e-9) * step}; };
const views = {
  charge(c, r) {
    const d = RULES.products[s.product].default, y = RULES.years[c.year], assumed = d * (1 + y.mark_up), given = assumed - r.pay / c.price, eur = cents(c.price);
    const allowed = calc.benchmarkRange(c.year, s.product, c.route).map(b => b * y.cbam_factor * y.correction_factor), charged = r.prove.map(x => x / c.price);
    const free = Math.min(Math.max(...allowed), c.emissions[0]), track = Math.min(710, $("view").clientWidth - 130);
    const pay = {parts: [["free", given], ["p", d - given], ["p markup", assumed - d]], inside: 1, light: true, label: `${cents(assumed - given)} charged x EUR\u00a0${eur} = EUR\u00a0${n0(r.pay)}`};
    const own = {parts: [["free", free], ["v", charged[0]], ["v2", charged[1] - charged[0]]], label: `${span(charged, 2)} charged = EUR\u00a0${span(r.prove)}`};
    const freeText = [`${cents(given)} free`, `${span(allowed, 2)} free`], most = Math.max(assumed, free + charged[1]);
    let scale = track / Math.max(most, 5.6);
    const fits = i => width(freeText[i], F(400, 14)) + 22 < [given, free][i] * scale;
    scale = Math.min(scale, fit([pay, own], track, Math.max(most, 5.6)));
    if (!fits(1) && allowed[1] > 0.005) own.label = `${freeText[1]}, then ${own.label}`;
    if (!fits(0) && given > 0.005) pay.label = `${freeText[0]}, then ${pay.label}`;
    scale = Math.min(scale, fit([pay, own], track, track / scale));
    fit([pay, own], track, track / scale);
    const inner = (i, on) => on ? `<span class="val" style="left:11px;font-weight:400;font-size:14px">${freeText[i]}</span>` : "";
    const parts = calc.savingParts(c), saving = positive(r.prove.map(x => r.pay - x)), pair = xs => positive([...xs]);
    const items = [[pair(parts.emissions), parts.emissions[0] >= 0 ? "Your steel emits less than the EU assumes" : parts.emissions[1] <= 0 ? "Your steel emits more than the EU assumes" : "Your steel's emissions against what the EU assumes"],
      [[parts.mark_up, parts.mark_up], `You avoid the ${n0(y.mark_up * 100)}% mark-up`]];
    if (allowed[1] > 0.0005) items.push([pair(parts.allowance), "Your own free allowance can be smaller"]);
    if (Math.min(...parts.floor) < -0.5) items.push([pair(parts.floor), "The charge can't go below zero"]);
    const slim = narrow(), title = saving[0] >= 0 ? `Where the saving of EUR\u00a0${span(saving)} a tonne comes from` : saving[1] <= 0 ? `Why proving costs EUR\u00a0${span([-saving[1], -saving[0]])} a tonne more` : `What proving changes, minus EUR\u00a0${n0(-saving[0])} to plus EUR\u00a0${n0(saving[1])} a tonne`;
    const fold = `<div class="parts"><button type="button" id="parts-toggle" aria-expanded="${s.parts}"><b>${title}</b><span class="link">${s.parts ? "Close" : "Open"}</span></button>
      ${s.parts ? `<dl${items.length > 3 ? ' class="four"' : ""}>${items.map(([v, t]) => `<div><dt>${span(v)}</dt><dd class="note">${t}</dd></div>`).join("")}</dl><p class="note" style="margin-top:8px">Before the verifier's fee.</p>` : ""}</div>`;
    if (slim) {
      const k = $("view").clientWidth / Math.max(most, 4.8), bar = (row, i) => `<div class="track"><div class="bar">${row.parts.map(([kind, v]) => v * k >= 0.5 ? `<i class="${kind}" style="width:${(v * k).toFixed(1)}px"></i>` : "").join("")}</div>${width("Free", F(400, 14)) + 22 < [given, free][i] * k ? `<span class="val free-word">Free</span>` : ""}</div>`;
      return `<p class="ct">Tonnes of CO2 for each tonne of steel. Europe charges only the part above the free allowance, at EUR\u00a0${eur} a tonne.</p><div class="co2">
        <p class="line"><b>Pay</b><b>EUR\u00a0${n0(r.pay)}</b></p><p class="note">${cents(given)} free, ${cents(assumed - given)} charged</p>${bar(pay, 0)}
        <p class="note under" style="width:${(assumed * k).toFixed(0)}px">${y.mark_up ? `The last ${cents(assumed - d)} is the EU's ${n0(y.mark_up * 100)}% mark-up` : ""}</p>
        <p class="line"><b>Prove</b><b>EUR\u00a0${span(r.prove)}</b></p><p class="note">${span(allowed, 2)} free, ${span(charged, 2)} charged</p>${bar(own, 1)}</div>${fold}`;
    }
    return `<p class="ct">Tonnes of CO2 for each tonne of steel. Europe charges only the part above the free allowance.</p>
      <div class="co2"><div class="row"><span class="name">Pay</span><div class="track">${draw(pay, scale)}${inner(0, fits(0) && given > 0.005)}</div></div>
      <p class="note under" style="width:${(assumed * scale).toFixed(0)}px">${y.mark_up ? `The last ${cents(assumed - d)} is the EU's ${n0(y.mark_up * 100)}% mark-up` : ""}</p>
      <div class="row"><span class="name">Prove</span><div class="track">${draw(own, scale)}${inner(1, fits(1) && allowed[1] > 0.005)}</div></div></div>
      ${fold}`;
  },

  years(c, r) {
    const slim = narrow(), W = Math.min($("view").clientWidth, 840), x0 = slim ? 36 : 50, x1 = W - (slim ? 8 : 170), y1 = 12, y0 = 252, list = Object.keys(RULES.years).map(Number);
    const runs = list.map(y => calc.decide(build({year: y, price: priceIn(y), cuts: []}))), {step, top} = nice(Math.max(...runs.flatMap(q => [q.pay, q.prove[1]])));
    const X = y => x0 + (x1 - x0) * (y - 2026) / 8, Y = v => y0 - (y0 - y1) * v / top, at = runs[c.year - 2026];
    const last = runs[8], mid = q => (Y(q.prove[0]) + Y(q.prove[1])) / 2, apart = (a, b, gap) => Math.abs(a - b) < gap ? (a <= b ? [(a + b) / 2 - gap / 2, (a + b) / 2 + gap / 2] : [(a + b) / 2 + gap / 2, (a + b) / 2 - gap / 2]) : [a, b];
    // A label sits clear of its line along its whole width, not only at its first letter
    const line = (of, from, to) => Array.from({length: 13}, (_, i) => { const p = Math.min(Math.max((from + (to - from) * i / 12 - x0) / (x1 - x0) * 8, 0), 8), a = Math.floor(p), b = Math.min(a + 1, 8); return Y(of(runs[a]) + (of(runs[b]) - of(runs[a])) * (p - a)); });
    const over = (of, from, to) => { const ys = line(of, from, to), up = Math.min(...ys) - 11; return up < y1 + 13 ? Math.max(...ys) + 24 : up; };
    const pays = q => q.pay, proves = q => q.prove[1], ends = [`Pay ${n0(last.pay)}`, `Prove ${span(last.prove)}`], now = [n0(at.pay), span(at.prove)], wide = Math.max(...now.map(t => width(t))) + 6, endWide = Math.max(...ends.map(t => width(t)));
    const [endPay, endProve] = slim ? apart(over(pays, x1 - width(ends[0]), x1), over(proves, x1 - endWide, x1), 22) : apart(Y(last.pay) + 5, mid(last) + 5, 22);
    const stop = slim ? x1 - endWide - 8 : x1, left = X(c.year) + 10 + wide > stop, tx = X(c.year) + (left ? -10 : 10), anchor = left ? "end" : "start", showNow = c.year < 2034 && (!left || X(c.year) - 10 < stop);
    const reach = w => left ? [tx - w, tx] : [tx, tx + w], [nowPay, nowProve] = apart(over(pays, ...reach(width(now[0]))), over(proves, ...reach(width(now[1]))), 22);
    const tick = y => !slim || y === c.year || y % 2 === 0 && Math.abs(y - c.year) > 1;
    const save = q => money(positive(q.prove.map(x => (q.pay - x) * c.tonnes - c.fee))), first = priceIn(2026) !== priceIn(2027);
    const svg = `<svg width="${W}" height="288" role="img" aria-label="Pay goes from EUR\u00a0${n0(runs[0].pay)} a tonne in 2026 to EUR\u00a0${n0(last.pay)} in 2034. Prove goes from EUR\u00a0${span(runs[0].prove)} to EUR\u00a0${span(last.prove)}.">
      <rect x="${X(2027)}" y="${y1}" width="${x1 - X(2027)}" height="${y0 - y1}" fill="var(--panel)"/><text x="${x1 - 10}" y="${y0 - (slim ? 24 : 10)}" text-anchor="end">From 2027: provisional</text>
      ${Array.from({length: Math.round(top / step) + 1}, (_, i) => i * step).map(v => `<path d="M${x0} ${Y(v)}H${x1}" stroke="var(--${v ? "line" : "edge"})"/><text x="${x0 - 10}" y="${Y(v) + 5}" text-anchor="end">${n0(v)}</text>`).join("")}
      <path d="M${list.map((y, i) => `${X(y)} ${Y(runs[i].prove[1])}`).join("L")}L${[...list].reverse().map(y => `${X(y)} ${Y(runs[y - 2026].prove[0])}`).join("L")}Z" fill="var(--prove-2)" stroke="var(--prove)" stroke-width="2.5"/>
      <path d="M${list.map((y, i) => `${X(y)} ${Y(runs[i].pay)}`).join("L")}" fill="none" stroke="var(--pay)" stroke-width="5"/>
      <path d="M${X(c.year)} ${y1}V${y0}" stroke="var(--ink)" stroke-width="2"/>
      ${showNow ? `<text class="k" x="${tx}" y="${nowPay}" text-anchor="${anchor}">${now[0]}</text><text class="k" x="${tx}" y="${nowProve}" text-anchor="${anchor}">${now[1]}</text>` : ""}
      ${[endPay, endProve].map((y, i) => `<text class="k" x="${slim ? x1 : x1 + 12}" y="${y}" text-anchor="${slim ? "end" : "start"}">${ends[i]}</text>`).join("")}
      ${list.filter(tick).map(y => `<text x="${X(y)}" y="${y0 + 32}" text-anchor="${slim && y === 2034 ? "end" : "middle"}"${y === c.year ? ' style="fill:var(--ink);font-weight:600"' : ""}>${y}</text>`).join("")}</svg>`;
    views.knob = {x: X(c.year), y: y0, label: "Year of import", text: String(c.year), move: (px) => setYear(2026 + Math.round(8 * (px - x0) / (x1 - x0))), key: (dx, dy) => setYear(c.year + (dx || dy)), low: 2026, high: 2034, now: c.year};
    return `<p class="ct">EUR for each tonne, with the certificate price held at EUR\u00a0${cents(priceIn(2027))}${first ? ` from 2027 and EUR\u00a0${cents(priceIn(2026))} in 2026` : ""}</p><div class="plot" style="height:288px">${svg}</div>
      <p class="note">The mark-up reaches 30% in 2028 and the free allowance ends in 2034. On ${n0(c.tonnes)} tonnes, the saving after the fee goes from EUR\u00a0${save(runs[0])} in 2026 to EUR\u00a0${save(last)} in 2034.</p>`;
  },

  map(c, r) {
    const slim = narrow(), W = Math.min($("view").clientWidth, 840), x0 = slim ? 22 : 40, x1 = W - (slim ? 8 : 64), y1 = 8, y0 = 254, span10 = decades(), top = topFigure();
    const X = t => x0 + (x1 - x0) * Math.min(Math.max(Math.log10(t / 100) / span10, 0), 1), Y = e => y0 - (y0 - y1) * Math.min(Math.max(e, 0), top) / top;
    const f = calc.flips(c, spread()), few = f.fewest_tonnes, edges = [], from = Math.max(few * 1.0005, 100), end = 100 * 10 ** span10;
    const bare = {...c, cuts: [], output: Infinity};
    for (let i = 0; i <= 90 && from < end; i++) { const t = from * (end / from) ** (i / 90), e = calc.flips({...bare, tonnes: t}, spread()).emissions; if (e[0] !== null) edges.push([X(t), Y(e[0]), Y(e[1])]); }
    const has = edges.length > 1, line = k => edges.map(p => `${p[0].toFixed(1)} ${p[k].toFixed(1)}`).join("L"), back = k => [...edges].reverse().map(p => `${p[0].toFixed(1)} ${p[k].toFixed(1)}`).join("L");
    const areas = has ? `<path d="M${line(1)}L${x1} ${y0}L${edges[0][0]} ${y0}Z" fill="var(--prove-soft)"/><path d="M${line(1)}L${back(2)}Z" fill="var(--close-soft)"/>
      <path d="M${line(1)}" fill="none" stroke="var(--prove)" stroke-width="2.5"/><path d="M${line(2)}" fill="none" stroke="var(--pay)" stroke-width="2.5"/><path d="M${edges[0][0]} ${edges[0][2]}V${y0}" stroke="var(--pay)" stroke-width="2.5"/>` : "";
    const mx = X(s.tonnes), my = Y(s.figure), base = calc.decide({...c, cuts: []}).decision, name = indias() ? plantName() : "Your mill", long = slim ? Math.max(width(name), width(`${cents(s.figure)} at ${n0(s.tonnes)} t`)) + 4 : 210, right = slim ? x1 - mx - 22 > long : x1 + 50 - mx > 225, above = slim && !right;
    const lx = above ? Math.min(Math.max(mx, x0 + long / 2 + 4), x1 - long / 2 - 4) : right ? mx + 22 : mx - 22, la = above ? "middle" : right ? "start" : "end", ly = above ? (my + 60 < y0 - 22 || my - 46 < y1 + 18 ? my + 34 : my - 46) : Math.min(Math.max(right ? my + 2 : my - 36, y1 + 22), y0 - 26);
    const start = above ? lx - long / 2 : right ? lx : lx - long, taken = [[start, ly - 16, start + long, ly + 26]], free = (l, t, r, b) => !taken.some(o => l < o[2] && r > o[0] && t < o[3] && b > o[1]);
    const label = (x, y, a, text) => { const w = width(text) + 6, l = a === "end" ? x - w : a === "middle" ? x - w / 2 : x; if (l < x0 || l + w > (slim ? x1 : W) || !free(l, y - 15, l + w, y + 5)) return ""; taken.push([l, y - 15, l + w, y + 5]); return `<text class="k" x="${x}" y="${y}" text-anchor="${a}">${text}</text>`; };
    let guides = "";
    if (base === "prove") {
      if (f.tonnes[0] && f.tonnes[0] > 100 && mx - X(f.tonnes[0]) > 130) guides += `<path d="M${X(f.tonnes[0])} ${my}H${mx - 14}" stroke="var(--ink)" stroke-width="1.5" stroke-dasharray="4 4"/>${label((X(f.tonnes[0]) + mx) / 2, my + (my > y0 - 28 ? -9 : 20), "middle", `Flips at ${n0(f.tonnes[0])} t`)}`;
      const side = (!right || mx - x0 < 115) && mx + 110 < W ? 1 : -1;
      if (f.emissions[0] > 0 && my - Y(f.emissions[0]) > (right ? 40 : 84)) guides += `<path d="M${mx} ${Y(f.emissions[0])}V${my - 14}" stroke="var(--ink)" stroke-width="1.5" stroke-dasharray="4 4"/>${label(mx + 9 * side, (Y(f.emissions[0]) + my) / 2 + (right ? 1 : -18), side > 0 ? "start" : "end", `Flips at ${cents(f.emissions[0])}`)}`;
    }
    const wide = has && Math.abs(edges.at(-1)[1] - edges.at(-1)[2]) > 24, areaName = (x, y, a, t) => `<text class="k on-area" x="${x}" y="${y}" text-anchor="${a}">${t}</text>`;
    const proveAt = has ? edges.at(-1)[1] : y0, half = slim ? 52 : 85, busy = (x, y) => !free(x - half, y - 18, x + half, y + 8) || Math.abs(x - mx) < 100 && Math.abs(y - my) < 24;
    const spot = (slim ? [[x1 - 60, y0 - 16], [x1 - 60, proveAt + 30], [x1 - 160, y0 - 16]] : [[x1 - 130, y0 - 18], [x1 - 130, proveAt + 34], [x1 - 330, y0 - 18]]).find(([x, y]) => !busy(x, y)) ;
    const staySpot = [y1 + 26, y1 + 96, y0 - 20, y1 + 130].find(y => !busy(x0 + 85, y)) ?? y1 + 26;
    const closeY = has ? (edges.at(-1)[1] + edges.at(-1)[2]) / 2 + 6 : 0;
    const ticks = Array.from({length: span10 + 1}, (_, i) => 100 * 10 ** i);
    const svg = `<svg width="${W}" height="284" role="img" aria-label="A map of the answer by tonnes sold and emissions"><rect x="${x0}" y="${y1}" width="${x1 - x0}" height="${y0 - y1}" fill="var(--pay-soft)"/>${areas}
      ${[0, 2, 4, 6, 8, 10].filter(v => v <= top).map(v => `<text x="${x0 - 10}" y="${Y(v) + 5}" text-anchor="end">${v}</text>`).join("")}<path d="M${x0} ${y0}H${x1}" stroke="var(--edge)"/>
      ${ticks.map((t, i, all) => `<text x="${X(t)}" y="${y0 + 24}" text-anchor="${slim && i === all.length - 1 ? "end" : "middle"}">${slim && all.length > 4 && i === all.length - 2 ? "" : n0(t)}</text>`).join("")}
      ${areaName(x0 + 16, staySpot, "start", "Stay on the default")}${wide && !busy(x1 - 90, closeY - 6) && (Math.abs(closeY - staySpot) > 24 || x1 - 14 - width("Too close to call") > x0 + 24 + width("Stay on the default")) ? areaName(x1 - 14, closeY, "end", "Too close to call") : ""}${has && spot && y0 - proveAt > 40 ? areaName(spot[0], spot[1], "middle", "Prove first") : ""}
      ${guides}<text class="k" x="${lx}" y="${ly}" text-anchor="${la}">${esc(name)}</text><text class="k" style="font-weight:400" x="${lx}" y="${ly + 20}" text-anchor="${la}">${cents(s.figure)} at ${n0(s.tonnes)} t</text></svg>`;
    views.knob = {x: mx, y: my, dot: true, label: "Your mill on the map: left and right for tonnes, up and down for emissions", text: `${cents(s.figure)} tonnes of CO2, ${n0(s.tonnes)} tonnes a year`, now: Math.round(s.figure * 100) / 100, low: 0, high: top,
      move: (px, py) => { setTonnes(roundTonnes(tonnesAt(Math.min(Math.max((px - x0) / (x1 - x0), 0), 1)))); const v = Math.round(Math.min(Math.max((y0 - py) / (y0 - y1), 0), 1) * top * 100) / 100; if (cents(v) !== cents(s.figure)) setFigure(v); },   // a sideways drag leaves the figure alone
      key: (dx, dy, big) => { if (dx) nudgeTonnes(dx, big); if (dy) setFigure(Math.min(Math.max(+(s.figure + dy * (big ? 0.5 : 0.05)).toFixed(2), 0), top)); }};
    const none = few && few >= 100 ? `Below about ${n0(roundTonnes(few))} tonnes a year, no mill can cover a EUR\u00a0${n0(c.fee)} fee at this price, however low its emissions.` : "";
    return `<p class="ct">The figure ${s.plant ? "on India's scale" : "you type"}, tonnes of CO2 per tonne of steel, against tonnes sold to Europe a year</p><div class="plot" style="height:284px">${svg}</div><p class="note">Drag your mill anywhere on the map. ${none}</p>`;
  },

  cut(c, r) {
    const cut = r.cuts[0], cost = s.cut.amount * s.cut.cost, slim = narrow(), W = slim ? Math.min($("view").clientWidth, 556) : Math.min(556, ($("view").clientWidth - 44) * 556 / 816), x0 = slim ? 30 : 40, x1 = W - (slim ? 14 : 16), y1 = 12, y0 = 252;
    const line = Array.from({length: 51}, (_, i) => { if (!i) return [0, 0, 0]; const share = i / 50, g = positive([...calc.decide({...c, tonnes: share * s.output}).cuts[0].gain]); return [share, g[0] * share, g[1] * share]; });
    const {step, top} = nice(Math.max(cost, line[50][2], 1) * 1.15), X = q => x0 + (x1 - x0) * Math.min(q, 1), Y = v => y0 - (y0 - y1) * Math.min(Math.max(v, 0), top) / top;
    const today = s.tonnes / s.output, [worst, best] = cut.share_needed ?? [null, null], flat = line.every(p => p[2] - p[1] < top / 150), path = k => line.map(p => `${X(p[0]).toFixed(1)} ${Y(p[k]).toFixed(1)}`).join("L");
    const over = line.filter(p => p[1] >= cost), wedge = worst !== null && cost > 0 ? `<path d="M${X(worst)} ${Y(cost)}L${over.map(p => `${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join("L")}L${x1} ${Y(cost)}Z" fill="var(--prove-2)"/>` : "";
    const band = flat ? `<path d="M${path(2)}" fill="none" stroke="var(--prove)" stroke-width="5"/>` : `<path d="M${path(2)}L${[...line].reverse().map(p => `${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join("L")}Z" fill="var(--prove-2)" stroke="var(--prove)" stroke-width="2.5" stroke-linejoin="round"/>`;
    const pc = q => `${q < 0.1 ? +(q * 100).toFixed(1) : Math.round(q * 100)}%`, from = best ?? worst, both = worst !== null && best !== null, lo = both ? Math.min(worst, best) : from, hi = both ? Math.max(worst, best) : null;
    const says = cost <= 0 ? "" : from === null ? "No share is enough" : both && pc(lo) === pc(hi) ? `Pays from ${pc(lo)}` : both ? `Pays from ${pc(lo)} to ${pc(hi)}` : `At best from ${pc(from)}`;
    const drop = q => q === null || cost <= 0 ? "" : `<path d="M${X(q)} ${Y(cost)}V${y0}" stroke="var(--ink)" stroke-width="1.6" stroke-dasharray="5 4"/>`, flip = from !== null && X(lo) + 12 + width(says) > x1 + 8;
    const late = X(today) + 12 + width(`You today: ${pc(today)}`) > x1;
    const costY = Y(cost), saveY = Math.min(Math.max(Y(line[37][2]) - 14, y1 + 40), y0 - 60), clash = Math.abs(saveY - (costY - 10)) < 20, low = y0 - costY < 66 && !(from > 0.5), costLabel = costY - 10 < y1 + 48 ? costY + 22 : costY - 10, costText = `The cut costs ${tidy(+cost.toFixed(2)).replace(/(\.\d)0$/, "$1")}`;
    // The three labels keep clear of each other: the cost and the saving come first, then the answer takes a free height
    const costBox = [low ? x1 - width(costText) : X(0.1), costLabel], saveBox = [X(0.72) - width("It saves this much"), clash ? costY - 32 : saveY], sayX = from === null ? X(0.5) - width(says) / 2 : flip ? X(lo) - 10 - width(says) : X(lo) + 10;
    const sayY = [y0 - 28, y0 - 46, costY - 34, y1 + 66, y1 + 96, y1 + 126, y1 + 42].find(y => y < y0 - 8 && y > y1 + 36 && [[...costBox, costText], [...saveBox, "It saves this much"]].every(([x, at, label]) => Math.abs(at - y) >= 21 || sayX > x + width(label) + 4 || sayX + width(says) + 4 < x)) ?? y0 - 28;
    const svg = `<svg width="${W}" height="310" role="img" aria-label="The cut costs EUR\u00a0${tidy(+cost.toFixed(2))} for each tonne the plant makes. ${says || "It pays for itself"}.">
      ${Array.from({length: Math.round(top / step) + 1}, (_, i) => i * step).map(v => `<path d="M${x0} ${Y(v)}H${x1}" stroke="var(--${v ? "line" : "edge"})"/><text x="${x0 - 10}" y="${Y(v) + 5}" text-anchor="end">${+v.toFixed(1)}</text>`).join("")}
      ${wedge}${cost > 0 ? `<path d="M${x0} ${costY}H${x1}" stroke="var(--cut)" stroke-width="4"/>` : ""}${band}${both && pc(lo) !== pc(hi) ? drop(hi) : ""}${drop(lo)}
      <path d="M${X(today)} ${y1}V${y0}" stroke="var(--ink)" stroke-width="2"/><text class="k" x="${X(today) + (late ? -12 : 12)}" y="${y1 + 18}" text-anchor="${late ? "end" : "start"}">You today: ${pc(today)}</text>
      ${cost > 0 ? `<text class="k" style="fill:var(--cut-ink)" x="${low ? x1 : X(0.1)}" y="${costLabel}" text-anchor="${low ? "end" : "start"}">${costText}</text>` : ""}
      ${line[50][2] > top / 50 ? `<text class="k" style="fill:var(--prove-ink)" x="${X(0.72)}" y="${clash ? costY - 32 : saveY}" text-anchor="end">It saves this much</text>` : ""}
      ${says ? `<text class="k" x="${from === null ? X(0.5) : X(lo) + (flip ? -10 : 10)}" y="${sayY}" text-anchor="${from === null ? "middle" : flip ? "end" : "start"}">${says}</text>` : ""}
      ${[0, 50, 100].map(q => `<text x="${X(q / 100)}" y="${y0 + 32}" text-anchor="middle">${q}%</text>`).join("")}<text x="${X(0.5)}" y="${y0 + 53}" text-anchor="middle">Share of output sold to Europe</text></svg>`;
    views.knob = {x: X(today), y: y0, label: "Share of output sold to Europe", text: pc(today), now: Math.round(today * 100), low: 0, high: 100, move: px => setTonnes(Math.max(roundTonnes(s.output * Math.min(Math.max((px - x0) / (x1 - x0), 0.001), 1)), 1)), key: (dx, dy, big) => nudgeTonnes(dx || dy, big)};
    const base = calc.decide({...c, cuts: []}).decision, small = text => text.length > 22 ? ' class="tiny"' : text.length > 13 ? ' class="small"' : "", all = Math.abs(cost) * s.output, adds = cut.gain[1] < -0.005, gain = positive(cut.gain.map(g => (adds ? -g : g) * s.tonnes));
    return `<p class="ct">EUR for each tonne the plant makes</p><div class="cut-view"><div class="plot" style="height:310px">${svg}</div><div>
      <div class="fact f1"><b${small(money([all, all]))}>EUR\u00a0${money([all, all])}</b><span>a year is what the cut ${cost > 0 ? "costs, on every tonne you make" : cost < 0 ? "saves you, on every tonne you make" : "costs you"}</span></div>
      <div class="fact f2"><b${small(money(gain))}>EUR\u00a0${money(gain)}</b><span>${adds ? "a year is what it adds to the EU charge, on the tonnes you sell there" : base === "prove" ? "a year is what it takes off the EU charge, on the tonnes you sell there" : "a year is what it brings you on the EU charge, after the verifier's fee"}</span></div></div></div>`;
  },
};

const TABS = document.querySelector(".tabs"), tabs = () => [...TABS.querySelectorAll(":scope > button:not([hidden])")];
function view(c, r) {
  const slim = narrow();
  if (s.view === "cut" && !s.cut) s.view = SINGLE.matches ? "" : "charge";
  if (!s.view && !slim) s.view = "charge";
  for (const tab of TABS.querySelectorAll(":scope > button")) { const on = tab.dataset.view === s.view;
    if (slim) { tab.setAttribute("aria-expanded", on); tab.removeAttribute("role"); tab.removeAttribute("aria-selected"); tab.tabIndex = 0; if (on && tab.nextElementSibling !== $("view")) tab.after($("view")); }
    else { tab.setAttribute("role", "tab"); tab.setAttribute("aria-selected", on); tab.removeAttribute("aria-expanded"); tab.tabIndex = on ? 0 : -1; } }
  if (slim) TABS.removeAttribute("role"); else { TABS.setAttribute("role", "tablist"); if (TABS.nextElementSibling !== $("view")) TABS.after($("view")); }
  $("view").setAttribute("role", slim ? "region" : "tabpanel"); $("view").hidden = !s.view;
  if (!s.view) { views.knob = null; $("view").innerHTML = ""; $("view").dataset.view = ""; return; }
  const panel = $("view"), knob = $("knob"), held = document.activeElement?.id;
  panel.setAttribute("aria-labelledby", `tab-${s.view}`);
  views.knob = null;
  const html = views[s.view](c, r);
  if (panel.dataset.view === s.view && knob && views.knob) panel.querySelector(".plot svg").outerHTML = html.match(/<svg[\s\S]*<\/svg>/)[0];   // keep the handle, so a drag or a key press is never cut short
  if (panel.dataset.view === s.view && knob && views.knob) {
    const fresh = document.createElement("div"); fresh.innerHTML = html.replace(/<svg[\s\S]*<\/svg>/, "");
    const swap = selector => fresh.querySelectorAll(selector).forEach((node, i) => { const old = panel.querySelectorAll(selector)[i]; if (old && old.innerHTML !== node.innerHTML) old.innerHTML = node.innerHTML; });
    swap(".ct"); swap(":scope > .note"); swap(".fact");
  } else {
    panel.innerHTML = html; panel.dataset.view = s.view;
    if (views.knob) panel.querySelector(".plot").insertAdjacentHTML("beforeend", `<button type="button" class="knob${views.knob.dot ? " dot" : ""}" id="knob" role="slider"></button>`);
    if (held === "knob") $("knob")?.focus({preventScroll: true}); if (held === "parts-toggle") $("parts-toggle")?.focus({preventScroll: true});
  }
  const k = views.knob, handle = $("knob");
  if (k && handle) { handle.style.left = `${k.x}px`; handle.style.top = `${k.y}px`; for (const [a, v] of [["label", k.label], ["valuetext", k.text], ["valuenow", k.now], ["valuemin", k.low], ["valuemax", k.high]]) handle.setAttribute(`aria-${a}`, v); }
}

// ---------- put it all on the page
let good = null;
function render() {
  arrange();
  if (page() === "home") return home();
  if (page() === "story") return drawStory();
  form();
  const bad = Object.keys(errors).length > 0;
  $("right").classList.toggle("stale", bad);
  $("quota").textContent = s.noData ? "Stainless and alloy steel have their own EU quotas, which this tool doesn't cover." : quota();
  $("form").classList.toggle("no-data", s.noData); $("answer").hidden = s.noData; $("no-data").hidden = !s.noData; $("copy").style.visibility = s.noData ? "hidden" : ""; $("copy").disabled = bad || s.noData;
  if (s.noData) { headline({title: "I can't tell you.", lead: "This tool covers ordinary carbon steel only.", sub: "Stainless and alloy steel have other defaults, and I have no plant figure I would stand behind."}); $("mini-title").textContent = "I can't tell you."; $("mini-line").textContent = "Ordinary carbon steel only"; $("who").textContent = "Stainless or alloy steel"; return; }
  const c = build(), r = calc.decide(c), f = calc.flips({...c, cuts: []}, spread());
  good = {c, r, f};
  const w = words(c, r);
  headline(bad ? {...w, sub: "Your last result, until you fix the box."} : w);
  $("mini-title").textContent = w.when === "For now" ? "Stay on the default, for now" : `${w.title}${w.when ? ` ${w.when}` : ""}`; $("mini-line").textContent = bad ? "Your last result, until you fix the box" : w.brief;
  $("who").textContent = `${indias() ? plantName() : "Your mill"}, ${n0(s.tonnes)} t${s.tonnesSet ? "" : " (example)"}`;
  sliders(c, r, f); settings(c, r, f); cutForm(c, r); const broken = bars(c, r); foot(c, r, broken); view(c, r);
}

function headline(w) {
  const h = $("decision"), set = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  set(h, w.title); set($("lead"), w.lead); set($("sub"), w.sub); set($("when"), w.when ?? "");
  // A large letter starts further from the edge than a small one. Move the headline so its ink starts where the text below does
  const ink = (text, font) => { ruler.font = font; return -ruler.measureText(text[0]).actualBoundingBoxLeft; };
  h.style.marginLeft = `${(1.2 - ink(w.title, F(600, parseFloat(getComputedStyle(h).fontSize)))).toFixed(2)}px`;
}

const periods = () => ["2026Q1", "2026Q2", "2026Q3", "2026Q4"].map(q => [q, narrow() ? `2026, ${q.slice(4)}` : `2026, ${ORDINAL[q.slice(4)]} quarter`]).concat(Object.keys(RULES.years).slice(1).map(y => [y, y]));
function options(id, list, value) { const html = list.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join(""); if ($(id).dataset.html !== html) { $(id).innerHTML = html; $(id).dataset.html = html; } $(id).value = value; }
function form() {
  $("plant-field").hidden = !s.plant; $("figure-field").hidden = !!s.plant;
  if (s.plant) options("plant", [...PLANTS].sort((a, b) => a.name.localeCompare(b.name)).map(p => [p.id, p.name]).concat([["own", "Type my own figure"]]), s.plant);
  setValue("figure", cents(s.figure));
  note("figure-note", "figure", "Direct emissions, plus the iron and steel you buy in");
  const sells = s.plant ? PLANT[s.plant].products : PRODUCT_ORDER;
  options("product", sells.map(p => [p, RULES.products[p].name]).concat(s.plant ? [] : [["other", "Stainless or alloy steel"]]), s.noData ? "other" : s.product);
  options("period", periods(), String(s.period));
  options("route", Object.entries(ROUTE_NAMES), s.route);
  $("mix-field").hidden = s.route !== "mix";
  ["mix-b", "mix-d", "mix-s"].forEach((id, i) => setValue(id, String(s.mix[i])));
  note("mix-note", "mix", "The EU does not spell out a mixed plant's allowance. We weight the routes by the metal used.");
  for (const id of ["figure", "tonnes", "price", "fee", "kept", "cut-amount", "cut-cost", "output"]) $(id).setAttribute("aria-invalid", id in errors);
  for (const id of ["mix-b", "mix-d", "mix-s"]) $(id).setAttribute("aria-invalid", "mix" in errors);
}

// ---------- reading what is typed
function read(text) {
  const t = text.trim().replace(/\s/g, "").replace(/^(EUR|€)/i, "").replace(/%$/, "").replace(/\u2212/, "-");
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) return +t.replace(/,/g, "");
  if (/^-?\d*,\d{1,2}$/.test(t)) return +t.replace(",", ".");
  return /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? +t : NaN;
}
const lowest = figure => calc.emissionRange(figure, kind())[0];
const CHECKS = {
  figure: v => Number.isNaN(v) ? "Type a number, such as 2.10" : v < 0 || v > 10 ? `It must be between 0 and 10.${v > 10 && v <= 100 ? ` Did you mean ${+(v / 10).toFixed(2)}?` : v > 100 && v <= 10000 ? ` Did you mean ${+(v / 1000).toFixed(2)}?` : ""}` : calc.emissionRange(v, "own")[1] > 10 ? "With 5% added this passes 10, the most the tool takes" : s.cut && s.cut.amount > lowest(v) ? "Your cut is larger than this. Lower the cut first" : "",
  tonnes: v => Number.isNaN(v) ? "Type a number, such as 10,000" : v <= 0 ? "Tonnes must be above zero" : v > Math.min(makes(), 1e8) ? makes() < 1e8 ? `More than the plant makes, ${n0(makes())} t a year` : "That is more steel than India makes" : "",
  price: v => Number.isNaN(v) ? "Type a number, such as 82.32" : v <= 0 ? "The price must be above zero" : v > 1000 ? "The price can be at most EUR\u00a01,000" : "",
  fee: v => Number.isNaN(v) ? "Type a number, such as 150,000" : v < 0 ? "The fee can't be below zero" : v > 1e8 ? "That is too large for a fee" : "",
  kept: v => Number.isNaN(v) ? "Type a number from 1 to 100" : v < 1 || v > 100 ? "The share must be between 1% and 100%" : "",
  "cut-amount": v => Number.isNaN(v) ? "Type the cut as a number, such as 0.30" : v <= 0 ? "The cut must be above zero" : v > lowest(s.figure) ? `More than the plant emits, ${cents(lowest(s.figure))} at the low end` : "",
  "cut-cost": v => Number.isNaN(v) ? "Type the cost as a number, such as 40" : Math.abs(v) > 5000 ? "The cost must be between minus 5,000 and 5,000" : "",
  output: v => Number.isNaN(v) ? "Type the plant's output, such as 1,000,000" : v < s.tonnes ? `Less than you sell to Europe, ${n0(s.tonnes)} t` : v > 1e9 ? "That is too much for one plant" : "",
};
const APPLY = {
  figure: v => { s.figure = v; }, tonnes: v => { s.tonnes = v; s.tonnesSet = true; }, price: v => { s.price = v; }, fee: v => { s.fee = v; }, kept: v => { s.kept = v / 100; },
  "cut-amount": v => { s.cut.amount = v; s.cut.example = false; }, "cut-cost": v => { s.cut.cost = v; s.cut.example = false; }, output: v => { s.output = v; s.outputExample = false; if (s.cut) s.cut.example = false; },
};
function take(id) {
  const v = read($(id).value), wrong = CHECKS[id](v);
  if (wrong) errors[id] = wrong; else { delete errors[id]; APPLY[id](v); }
  render();
}
function clear(...ids) { for (const id of ids) delete errors[id]; }

function setTonnes(t) { clear("tonnes"); s.tonnes = Math.min(Math.max(t, 1), makes(), 1e8); s.tonnesSet = true; }
function setFigure(v) { const least = s.cut ? s.cut.amount / spread()[0] : 0; clear("figure"); s.figure = Math.max(Math.min(v, 10 / spread()[1]), Math.ceil(least * 100) / 100); s.moved = !!s.plant; }
function setYear(y) { y = Math.min(Math.max(y, 2026), 2034); if (y !== year()) s.period = y === 2026 ? "2026Q3" : String(y); }
function nudgeTonnes(way, big) { const step = TONNE_STEPS(way < 0 ? s.tonnes - 1 : s.tonnes) * (big ? 10 : 1); setTonnes(Math.max((way > 0 ? Math.floor(s.tonnes / step + 1e-9) : Math.ceil(s.tonnes / step - 1e-9)) * step + way * step, 10)); }
function setRoute(r) { if (typeof r === "string") s.route = r; else { s.route = "mix"; s.mix = ["blast_furnace", "direct_reduced_iron", "scrap"].map(k => +((r[k] ?? 0) * 100).toFixed(1)); } clear("mix"); }
function pickPlant(id) {
  const p = PLANT[id];
  Object.assign(s, {plant: id, figure: p.figure, moved: false, output: p.output, outputExample: false, noData: false});
  if (!p.products.includes(s.product) || p.opens_on === "7207") s.product = p.opens_on;
  setRoute(p.route); clear("figure", "output", "cut-amount");
  if (s.tonnes > p.output) s.tonnes = p.output;
  if (s.cut) { s.cut.amount = Math.min(s.cut.amount, Math.floor(lowest(p.figure) * 100) / 100); }
}
function addCut() {
  s.output = Math.max(s.output, s.tonnes);
  s.cut = {amount: Math.min(0.3, Math.floor(lowest(s.figure) * 100) / 100 || 0.01), cost: 40, route: "same", example: true}; s.view = "cut";
}

for (const id of Object.keys(CHECKS)) {
  $(id).addEventListener("input", () => take(id));
  $(id).addEventListener("blur", () => setTimeout(render));
  $(id).addEventListener("focus", () => $(id).select());
}
for (const [i, id] of ["mix-b", "mix-d", "mix-s"].entries()) {
  $(id).addEventListener("input", () => {
    const v = ["mix-b", "mix-d", "mix-s"].map(x => read($(x).value || "0")), sum = v.reduce((a, b) => a + b, 0);
    if (v.some(x => !(x >= 0 && x <= 100))) errors.mix = "Each share must be a number from 0 to 100";
    else if (Math.abs(sum - 100) > 1e-6) errors.mix = `The shares of each route must add up to 100%. You are at ${+sum.toFixed(1)}%`;
    else { delete errors.mix; s.mix = v; }
    render();
  });
  $(id).addEventListener("blur", () => setTimeout(render));
}
$("form").addEventListener("submit", e => e.preventDefault());
$("plant").addEventListener("change", () => {
  if ($("plant").value === "own") {   // a new mill: nothing from the last plant is carried over, its output least of all
    clear("figure", "output", "cut-amount");
    Object.assign(s, {plant: null, figure: 2.1, moved: false, output: Math.max(RULES.start.output, s.tonnes), outputExample: true});
    if (s.cut) s.cut.amount = Math.min(s.cut.amount, Math.floor(lowest(2.1) * 100) / 100);
    render(); $("figure").focus();
  } else { pickPlant($("plant").value); render(); }
});
$("to-plants").addEventListener("click", () => { pickPlant(RULES.start.plant); render(); $("plant").focus(); });
$("product").addEventListener("change", () => { s.noData = $("product").value === "other"; if (!s.noData) s.product = $("product").value; render(); });
$("period").addEventListener("change", () => { s.period = $("period").value; render(); });
$("route").addEventListener("change", () => { s.route = $("route").value; clear("mix"); render(); });
$("cut-route").addEventListener("change", () => { s.cut.route = $("cut-route").value || "same"; s.cut.example = false; render(); });

const slideKeys = (id, act) => $(id).addEventListener("keydown", e => {
  const way = {ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 1, PageDown: -1}[e.key];
  if (way) { e.preventDefault(); act(way, e.key.startsWith("Page") || e.shiftKey); render(); }
});
slideKeys("tonnes-slide", nudgeTonnes);
slideKeys("emissions-slide", (way, big) => setFigure(Math.max(+(Math.round(s.figure * 100) / 100 + way * (big ? 0.25 : 0.01)).toFixed(2), 0)));
$("tonnes-slide").addEventListener("input", () => { setTonnes(roundTonnes(tonnesAt($("tonnes-slide").value / 1000))); render(); });
$("emissions-slide").addEventListener("input", () => { setFigure($("emissions-slide").value / 100); render(); });
$("price-slide").addEventListener("input", () => { clear("price"); s.price = +$("price-slide").value; render(); });
$("fee-slide").addEventListener("input", () => { clear("fee"); s.fee = +$("fee-slide").value; render(); });
$("kept-slide").addEventListener("input", () => { clear("kept"); s.kept = $("kept-slide").value / 100; render(); });
$("put-back").addEventListener("click", () => { s.figure = PLANT[s.plant].figure; s.moved = false; if (s.cut) s.cut.amount = Math.min(s.cut.amount, lowest(s.figure)); render(); $("emissions-slide").focus(); });
$("settings-toggle").addEventListener("click", () => { s.settings = !s.settings; render(); });
$("add-cut").addEventListener("click", () => { addCut(); render(); $("cut-amount").focus(); });
$("remove-cut").addEventListener("click", () => { s.cut = null; s.view = "charge"; clear("cut-amount", "cut-cost", "output"); if (s.plant) s.output = Math.max(PLANT[s.plant].output, s.tonnes); render(); $("add-cut").focus(); });
$("bars").addEventListener("click", e => { if (e.target.id === "ask-cut") { addCut(); render(); $("cut-amount").focus(); } });
// On a phone the page above a chart can grow or shrink as the answer changes. Keep what is under the finger where it is
function hold(node, act) { if (!narrow()) return act(); const y = node.getBoundingClientRect().top; act(); scrollBy(0, node.getBoundingClientRect().top - y); }
TABS.addEventListener("click", e => { const tab = e.target.closest(".tabs > button"); if (tab) hold(tab, () => { s.view = narrow() && s.view === tab.dataset.view ? "" : tab.dataset.view; render(); }); });
TABS.addEventListener("keydown", e => {
  const all = tabs(), at = all.indexOf(document.activeElement), to = {ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: all.length - 1}[e.key];
  if (to === undefined || at < 0 || narrow()) return;
  e.preventDefault(); const tab = all[(to + all.length) % all.length]; s.view = tab.dataset.view; render(); tab.focus();
});
$("view").addEventListener("click", e => { if (e.target.closest("#parts-toggle")) { s.parts = !s.parts; render(); $("parts-toggle").focus({preventScroll: true}); } });
// Drag anywhere on a chart, or use the arrow keys on its handle. Pressing the handle changes nothing until it moves.
// With a finger, only the handle drags, so the page still scrolls. A tap elsewhere on the chart moves the handle there
function draggable(area, plot, handle, spec) {
  let grip = null, finger = false;
  const at = e => { const box = plot().getBoundingClientRect(); return [e.clientX - box.left, e.clientY - box.top]; };
  const go = (x, y) => hold(plot(), () => { spec().move(x, y); render(); });
  area.addEventListener("pointerdown", e => {
    finger = e.pointerType === "touch";
    const on = e.target === handle(); if (!spec() || !e.target.closest(".plot") || e.button || finger && !on) return;
    const [x, y] = at(e); grip = {dx: on ? spec().x - x : 0, dy: on ? spec().y - y : 0, from: [e.clientX, e.clientY], moving: !on};
    area.setPointerCapture(e.pointerId); e.preventDefault(); handle().focus({preventScroll: true, focusVisible: false}); if (!on) go(x, y);
  });
  area.addEventListener("pointermove", e => {
    if (!grip) return;
    if (!grip.moving && Math.hypot(e.clientX - grip.from[0], e.clientY - grip.from[1]) < 3) return;
    grip.moving = true; const [x, y] = at(e); go(x + grip.dx, y + grip.dy);
  });
  for (const end of ["pointerup", "pointercancel", "lostpointercapture"]) area.addEventListener(end, () => { grip = null; });
  area.addEventListener("click", e => { if (finger && spec() && e.target.closest(".plot") && e.target !== handle()) go(...at(e)); });
  area.addEventListener("keydown", e => {
    if (e.target !== handle()) return;
    const move = {ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1]}[e.key];
    if (move) { e.preventDefault(); hold(plot(), () => { spec().key(...move, e.shiftKey); render(); }); }
  });
}
draggable($("view"), () => $("view").querySelector(".plot"), () => $("knob"), () => views.knob);
$("no-data").innerHTML = `<p>Pick one of these:</p><div>${PRODUCT_ORDER.map(p => `<button type="button" data-product="${p}">${RULES.products[p].name}</button>`).join("")}</div><p><a href="https://taxation-customs.ec.europa.eu/carbon-border-adjustment-mechanism/cbam-legislation-and-guidance_en" target="_blank" rel="noreferrer">See the EU's default values for stainless</a></p>`;
$("no-data").addEventListener("click", e => { const p = e.target.dataset.product; if (p) { s.noData = false; s.product = p; render(); $("product").focus(); } });

// ---------- the summary for an email
function summary() {
  const {c, r, f} = good, w = words(c, r), t = c.tonnes, cut = r.cuts[0], when = isQuarter() ? "if it all arrives in this quarter" : "at the latest price known in December 2026";
  const what = s.route === "mix" ? `Steel route: ${s.mix[0]}% blast furnace, ${s.mix[1]}% direct reduced iron, ${s.mix[2]}% scrap` : `Steel route: ${ROUTE_NAMES[s.route].toLowerCase()}`;
  const basis = indias() ? `${plantName()}, ${cents(s.figure)} t of CO2 per tonne from India's draft plant list of June 2026, used as a stand-in for its EU figure.` : `Our own figure, ${cents(s.figure)} t of CO2 per tonne.`;
  const out = [`Subject: EU carbon charge on our ${SHORT[s.product]}, ${periodName()}`, "", `${w.when === "For now" ? "Stay on the default, for now." : `${w.title}${w.when ? ` ${w.when}.` : ""}`} ${w.lead}`, "",
    `On ${n0(t)} t to Europe a year${s.tonnesSet ? "" : " (an example)"}, ${when}, paying on the EU default would cost about EUR\u00a0${money([r.pay * t, r.pay * t])}. With verified emissions it would cost about EUR\u00a0${money(r.prove.map(x => x * t + c.fee))}, including a EUR\u00a0${n0(c.fee)} fee.`];
  if (cut) out.push("", `A cut of ${cents(s.cut.amount)} t of CO2 per tonne, at EUR\u00a0${tidy(s.cut.cost)} per tonne of CO2, would bring the full cost to about EUR\u00a0${money(cut.total_a_year)} a year, if the plant makes ${n0(s.output)} t a year${s.outputExample ? " (an example)" : ""}. ${$("cut-verdict").textContent}`);
  out.push("", f.tonnes[0] ? `Proving is a clear choice from ${n0(f.tonnes[0])} tonnes a year.` : "No tonnage makes proving a clear choice at this figure.", "",
    `Based on: ${basis} ${what}. Certificate price EUR\u00a0${cents(c.price)}${s.price !== null ? ", our own assumption" : isQuarter() && calc.priceFor(s.period)[1] === "published" ? `, ${ORDINAL[s.period.slice(4)]} quarter of 2026` : ", the latest known in December 2026"}. The fee is ${s.fee === RULES.start.fee ? "a vendor estimate" : "our own figure"}.`);
  if (s.kept < 1) out.push(`We assume we keep ${tidy(+(s.kept * 100).toFixed(1))}% of the saving.`);
  if (fewImports()) out.push("", `${fewImports()}.`);
  out.push("", `Quota: ${quota()}`);
  if (r.provisional.length) out.push("", `Provisional: ${r.provisional.join(" ")}`);
  out.push("", "This is an estimate, not a filing. The first declaration, for 2026 imports, is due by 30 September 2027.");
  return out.join("\n").replace(/\u00a0/g, " ");
}
async function toClipboard(text, button) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const box = document.createElement("textarea"); box.value = text; box.className = "sr"; document.body.append(box); box.select(); const ok = document.execCommand("copy"); box.remove(); button.focus(); return ok;
  }
}
let copied;
$("copy").addEventListener("click", async () => {
  const text = summary();
  const ok = await toClipboard(text, $("copy"));
  $("copy").textContent = ok ? "Copied" : "Could not copy"; clearTimeout(copied); copied = setTimeout(() => { $("copy").textContent = "Copy summary"; }, 2000);
});
// ---------- which screen is showing. The address ends in a name such as #tool or #prove, so links and the back button work. It never holds a figure
const TITLES = {home: "Pay, prove or cut? Europe's carbon charge on Indian steel", tool: "The tool: pay, prove or cut", change: "Change your figures: pay, prove or cut"};
const screenId = () => { const id = location.hash.slice(1); return id === "story" ? STORY[0].id : id in TITLES || STORY.some(x => x.id === id) ? id : "home"; };
const page = () => { const id = screenId(); return id === "home" ? "home" : id === "tool" || id === "change" ? "tool" : "story"; };
function arrange() {
  const slim = narrow(), changing = SINGLE.matches && screenId() === "change", at = page(), screen = at !== "tool" ? at : changing ? "change" : "answer";
  if (document.body.dataset.screen !== screen) { document.body.dataset.screen = screen; for (const name of ["home", "tool", "story"]) $(`${name}-page`).hidden = name !== at; }
  document.title = TITLES[screenId()] ?? `${plain(STORY.find(x => x.id === screenId()).title)} | Pay, prove or cut`;
  for (const b of document.querySelectorAll("nav [data-go]")) { const on = b.dataset.go === at; b.classList.toggle("on", on); if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); }
  $("switch").textContent = changing ? "See the bars" : "Change your figures";
  if (slim && $("copy").parentElement !== $("answer")) $("answer").append($("foot"), $("copy"));
  if (!slim && $("copy").parentElement === $("answer")) { document.querySelector(".title").append($("copy")); TABS.before($("foot")); }
}
const go = to => { if (location.hash !== `#${to}`) location.hash = to; };
function menu(open) { $("nav").classList.toggle("open", open); $("menu").setAttribute("aria-expanded", open); $("menu").textContent = open ? "Close" : "Menu"; }
$("menu").addEventListener("click", () => menu($("menu").getAttribute("aria-expanded") !== "true"));
$("nav").addEventListener("click", e => { const to = e.target.dataset.go; if (to) { menu(false); go(to); } });
$("switch").addEventListener("click", () => go(location.hash === "#change" ? "tool" : "change"));
$("quota-toggle").addEventListener("click", () => { const open = document.querySelector(".quota").classList.toggle("open"); $("quota-toggle").setAttribute("aria-expanded", open); $("quota-word").textContent = open ? "Close" : "Open"; });
const redraw = () => { bars.last = ""; $("view").dataset.view = ""; render(); };
addEventListener("hashchange", () => { redraw(); scrollTo(0, 0); $({story: "story-title", change: "mini-title", home: "home-title"}[document.body.dataset.screen] ?? "decision").focus({preventScroll: true}); });
addEventListener("resize", redraw);
Promise.all([document.fonts.load(F(400, 16)), document.fonts.load(F(600, 16))]).then(redraw);
