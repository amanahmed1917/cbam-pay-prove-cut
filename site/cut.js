// ---------- the story screen where a cut can be tried. It opens on the example mill, and uses your own once you set one in the tool
const storyCut = () => Math.min(s.storyCut ?? s.cut?.amount ?? 0.2, lowest(s.figure));
const cutTop = () => Math.max(0.5, Math.ceil(storyCut() * 10) / 10);
const setStoryCut = v => { s.storyCut = Math.round(Math.min(Math.max(v, 0), cutTop(), lowest(s.figure)) * 100) / 100; };
let storyKnob = null;
function story() {
  const slim = SINGLE.matches, cut = storyCut(), c = build({cuts: []}), pay = calc.defaultCharge(c.year, c.product, c.price), charge = e => calc.provedCharge(c.year, c.product, c.route, e, c.price);
  const y = RULES.years[c.year], [small, large] = calc.benchmarkRange(c.year, c.product, c.route).map(b => b * y.cbam_factor * y.correction_factor);
  const [lo, hi] = c.emissions, was = charge([lo, hi]), now = charge([lo - cut, hi - cut]), off = positive(was.map((x, i) => x - now[i])), costly = pay / c.price + large;
  $("mill").textContent = slim ? `${indias() ? `${s.plant === RULES.start.plant ? "the example mill" : plantName()}, ${cents(s.figure)} (a stand-in)` : `your own figure, ${cents(s.figure)}`}, ${isQuarter() ? `2026\u00a0${s.period.slice(4)}` : year()}` : `${indias() ? `${s.plant === RULES.start.plant ? "the example mill" : plantName()}, ${cents(s.figure)}, a stand-in figure` : `your own figure, ${cents(s.figure)}`}. ${SHORT[s.product][0].toUpperCase()}${SHORT[s.product].slice(1)}, ${n0(s.tonnes)} t, imported in ${periodName()}.${s.route === "mix" ? ` ${mixText()}.` : ""}`;
  options("story-period", periods(), String(s.period)); options("story-route", Object.entries(ROUTE_NAMES), s.route);
  $("story-cut").textContent = cents(cut); $("story-slide").max = cutTop() * 100; $("story-slide").value = Math.round(cut * 100); $("story-slide").setAttribute("aria-valuetext", `${cents(cut)} tonnes of CO2 per tonne`);
  $("story-fill").style.width = `${100 * cut / cutTop()}%`;
  $("story-key").textContent = `Outline: today, ${span(was)}. Solid: after the cut, ${span(now)}`;
  $("fact-pay").textContent = `EUR\u00a0${n0(pay)}, still ${n0(pay)}`;
  $("fact-prove").textContent = `EUR\u00a0${span(now)}`;
  $("fact-off").textContent = cut === 0 ? "No cut yet" : off[1] < 0.5 ? `It was ${span(was)}. There is no charge left to save` : `It was ${span(was)}. The cut takes off ${n0(off[0]) === n0(off[1]) ? `about ${n0(off[0])}` : span(off)}`;
  // The same two amounts as bars, on one scale. The dashed end is what the cut takes off
  const longest = Math.max(pay, was[1], 1), piece = (kind, v) => `<i class="${kind}" style="width:${(100 * v / longest).toFixed(2)}%"></i>`;
  $("bar-pay").innerHTML = piece("p", pay); $("bar-prove").innerHTML = piece("v", now[0]) + piece("v2", now[1] - now[0]) + piece("gone", was[1] - now[1]);
  $("story-end").textContent = `${was[0] > pay ? "At this figure, proving costs more than the default. " : ""}Before the verifier's fee, and without what the cut itself costs.${c.year >= 2027 ? " Provisional: the EU's benchmarks for this year can still change." : ""}`;

  // The chart: the charge against the mill's real emissions. One line is flat, the other falls
  const box = $("story-plot"), W = box.clientWidth, H = slim ? 300 : 470, right = hi > 6 ? 11 : 6, {step, top} = nice(Math.max(pay * 1.12, (right - small) * c.price)), x0 = width(n0(top), F(400, 14)) + (slim ? 9 : 20), x1 = W - (slim ? 6 : 10), y1 = 12, y0 = H - (slim ? 50 : 58);
  const X = e => x0 + (x1 - x0) * e / right, Y = v => y0 - (y0 - y1) * v / top, P = (e, v) => `${X(e).toFixed(1)} ${Y(v).toFixed(1)}`;
  const upper = e => Math.max(e - small, 0) * c.price, lower = e => Math.max(e - large, 0) * c.price;
  // What a mill in this range pays: from the lowest figure with the larger allowance to the highest with the smaller one
  const shape = ([a, b]) => { const bend = [small, large].filter(q => q > a && q < b).sort((p, q) => p - q); return `M${P(a, 0)}L${P(a, lower(a))}${bend.map(q => `L${P(q, lower(q) + (upper(q) - lower(q)) * (q - a) / (b - a || 1))}`).join("")}L${P(b, upper(b))}L${P(b, 0)}Z`; };
  const after = [lo - cut, hi - cut], thick = slim ? 9 : 13, mid = (after[0] + after[1]) / 2, midY = (now[0] + now[1]) / 2, flat = Y(pay), t = (x, yy, text, a = "start", k = "k", more = "") => `<text class="${k}" x="${x.toFixed(1)}" y="${yy.toFixed(1)}" text-anchor="${a}"${more}>${text}</text>`;
  const mark = ([a, b], style) => `<rect x="${X(a).toFixed(1)}" y="${(flat - thick).toFixed(1)}" width="${Math.max(X(b) - X(a), 3).toFixed(1)}" height="${thick * 2}" ${style}/>`;
  const tip = X(Math.min(costly, right));
  // "Not sure" covers every steel route, so the line becomes a wide band: pale, with its two edges named and square columns
  const wide = Y(0) - Y((large - small) * c.price) > 16, ends = ["blast_furnace", "direct_reduced_iron", "scrap"].map(q => [ROUTE_NAMES[q], calc.routeBenchmark(c.year, c.product, q)[0]]).sort((a, b) => a[1] - b[1]);
  const block = ([a, b], from, to, style) => `<rect x="${X(a).toFixed(1)}" y="${Y(to).toFixed(1)}" width="${Math.max(X(b) - X(a), 3).toFixed(1)}" height="${Math.max(Y(from) - Y(to), 0).toFixed(1)}" ${style}/>`;
  const columns = wide ? block([lo, hi], 0, was[1], `fill="var(--white)" stroke="var(--ink)" stroke-width="2"`) + block(after, now[0], now[1], `fill="var(--prove-2)" stroke="var(--prove)" stroke-width="2"`) + block(after, 0, now[0], `fill="var(--prove)" stroke="var(--prove)" stroke-width="2"`)
    : `<path d="${shape([lo, hi])}" fill="var(--white)" stroke="var(--ink)" stroke-width="2"/><path d="${shape(after)}" fill="var(--prove)" stroke="var(--prove)" stroke-width="2"/>`;
  // Each label takes the first free spot from its list, then the nearest free spot on the chart. If none is free, it goes in the note below
  const used = [[X(Math.min(after[0], lo)) - 6, Y(Math.max(upper(hi), was[1])) - 8, X(hi) + 6, y0], [X(after[0]) - 4, flat - thick - 2, X(hi) + 4, flat + thick + 2]], missed = [];
  const scan = Array.from({length: Math.floor((y0 - y1) / 10)}, (_, r) => Array.from({length: Math.floor((x1 - x0) / 20)}, (_, q) => [x0 + 6 + q * 20, y1 + 18 + r * 10])).flat();
  const put = (forms, spots, k = "k", tint = "") => {
    const free = ([x, yy], lines) => { const w = Math.max(...lines.map(l => width(l, F(k ? 600 : 400, k ? 16 : 14)))) + 4, l = x === x1 || x === X(after[0]) - 14 ? x - w : x, at = [l, yy - 15, l + w, yy + 20 * (lines.length - 1) + 6];
      const line = Array.from({length: 21}, (_, i) => (l - 5 + (w + 10) * i / 20 - x0) / (x1 - x0) * right).some(e => e > small && e <= right && Y(upper(e)) - 6 < at[3] && Y(lower(e)) + 6 > at[1]);
      return l < x0 || l + w > x1 + 1 || at[3] > y0 || at[1] < y1 - 8 || line || at[1] < flat + 4 && at[3] > flat - 4 || used.some(o => l < o[2] && l + w > o[0] && at[1] < o[3] && at[3] > o[1]) ? null : at; };
    const draw = (spot, lines) => { const at = free(spot, lines); if (!at) return ""; used.push(at); return lines.map((text, i) => t(at[0], spot[1] + 20 * i, text, "start", k, tint ? ` style="fill:var(--${tint})"` : "")).join(""); };
    for (const lines of forms) for (const spot of spots) { const done = draw(spot, lines); if (done) return done; }
    for (const lines of forms) for (const spot of [...scan].sort((a, b) => Math.hypot(a[0] - spots[0][0], a[1] - spots[0][1]) - Math.hypot(b[0] - spots[0][0], b[1] - spots[0][1]))) { const done = draw(spot, lines); if (done) return done; }
    missed.push(forms[0].join(" ")); return ""; };
  box.querySelector(".draw").innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="On the default the charge is EUR ${n0(pay)} a tonne at any emissions figure. Once proved it falls from EUR ${span(was)} to EUR ${span(now)} with a cut of ${cents(cut)}.">
    <clipPath id="frame"><rect x="${x0}" y="${y1}" width="${x1 - x0}" height="${y0 - y1}"/></clipPath>
    ${Array.from({length: Math.round(top / step) + 1}, (_, i) => i * step).map(v => `<path d="M${x0} ${Y(v)}H${x1}" stroke="var(--${v ? "line" : "edge"})"/>${t(x0 - 10, Y(v) + 5, n0(v), "end", "")}`).join("")}
    ${Array.from({length: Math.floor(right / (right > 6 ? 2 : 1)) + 1}, (_, i) => i * (right > 6 ? 2 : 1)).filter(v => !slim || v % 2 === 0).map(v => t(X(v), y0 + 24, v, v === right ? "end" : "middle", "")).join("")}
    <path d="M${P(large, 0)}L${P(right, lower(right))}L${P(right, upper(right))}L${P(small, 0)}Z" fill="var(--${wide ? "prove-soft" : "prove-2"})" stroke="var(--prove-2)" stroke-width="${wide ? 0 : 3}" clip-path="url(#frame)"/>${wide ? [[small, upper], [large, lower]].map(([q, of]) => `<path d="M${P(q, 0)}L${P(right, of(right))}" fill="none" stroke="var(--prove)" stroke-width="2"/>`).join("") : ""}
    <path d="M${x0} ${flat}H${x1}" stroke="var(--pay)" stroke-width="5"/>
    ${after.map((e, i) => `<path d="M${X(e).toFixed(1)} ${flat + thick}V${Y(now[i]).toFixed(1)}" stroke="var(--soft)" stroke-width="1.3" stroke-dasharray="4 4"/>`).join("")}
    ${columns}
    ${mark([lo, hi], `fill="var(--white)" stroke="var(--ink)" stroke-width="2"`)}${mark(after, `fill="var(--pay)" stroke="var(--pay)" stroke-width="2"`)}
    ${put(slim ? [["Default: no change"], ["Default:", "no change"]] : [[`On the default: EUR\u00a0${n0(pay)}, whatever your mill emits`], [`On the default: EUR\u00a0${n0(pay)},`, "whatever your mill emits"]], [[x0 + 6, flat - thick - (slim ? 9 : 13)], [x0 + 6, flat - thick - 29], [x0 + 6, flat + thick + 22], [x1, flat - thick - 9], [x1, flat + thick + 22]], "k", "pay")}
    ${put(slim ? [["Proved: falls"], ["Proved:", "falls"]] : [[`Once proved: about EUR\u00a0${n0(c.price / 10)} less`, "for every 0.1 tonne you cut"], ["Once proved: about", `EUR\u00a0${n0(c.price / 10)} less for every`, "0.1 tonne you cut"]], [[X(hi) + 16, y0 - 88], [X(hi) + 16, y0 - 34], [x1, y0 - 58], [x1, y0 - 34], [X(after[0]) - 14, y0 - 34]], "k", "prove-ink")}
    ${!slim && costly < right - 0.2 ? put([[`Above ${cents(Math.ceil(costly * 100) / 100)},`, "proving costs more"]], [[tip + 8, flat + 44], [x1, flat + 44], [x1, flat + 74], [x1, flat + 104]], "") : ""}
    ${!slim && X(small) - x0 > 125 ? put([["No charge", "left to save"]], [[x0 + 8, y0 - 32]], "") : ""}
    ${t((x0 + x1) / 2, H - 6, slim ? "Real emissions, t of CO2 per tonne" : "Your mill's real emissions, tonnes of CO2 for each tonne of steel", "middle", "")}</svg>`;
  box.dataset.wide = wide;
  $("story-more").textContent = [wide ? `The band covers every steel route: ${ends[2][0].toLowerCase()} at its lower edge, ${ends[0][0].toLowerCase()} at its upper edge.` : "", ...missed.map(m => `${m}.`)].filter(Boolean).join(" ");
  storyKnob = {x: X(mid), y: Y(midY), move: px => setStoryCut((lo + hi) / 2 - (px - x0) / (x1 - x0) * right), key: (dx, dy, big) => setStoryCut(cut - (dx || dy) * (big ? 0.1 : 0.01))};
  const knob = $("story-knob"); knob.style.left = `${storyKnob.x}px`; knob.style.top = `${storyKnob.y}px`;
  for (const [a, v] of [["valuetext", `A cut of ${cents(cut)} tonnes of CO2 per tonne`], ["valuenow", Math.round(cut * 100) / 100], ["valuemin", 0], ["valuemax", cutTop()]]) knob.setAttribute(`aria-${a}`, v);
}
draggable($("story-plot"), () => $("story-plot"), () => $("story-knob"), () => storyKnob);
$("story-slide").addEventListener("input", () => { setStoryCut($("story-slide").value / 100); render(); });
$("story-period").addEventListener("change", () => { s.period = $("story-period").value; render(); });
$("story-route").addEventListener("change", () => { s.route = $("story-route").value; clear("mix"); render(); });
$("change-mill").addEventListener("click", () => go(SINGLE.matches ? "change" : "tool"));
