import { evolve, rng } from './ga.js';

export const APPS = ['Swiggy', 'Zomato', 'Toing', 'Ownly'];
export const MIN_APP = 5;
export const MIN_LEARN = 20;
const MAX_N = 400, DAY = 864e5;

export const median = a => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;

export function prepare(records) {
  const ref = {};
  for (const r of records) if (r.groupId) ref[r.groupId] = Math.min(ref[r.groupId] ?? Infinity, r.itemTotal);
  return records.filter(r => APPS.includes(r.app) && r.itemTotal > 0 && r.total > 0 && Number.isFinite(r.ts))
    .map(r => feature(r, r.groupId ? ref[r.groupId] : r.itemTotal)).sort((a, b) => a.ts - b.ts).slice(-MAX_N);
}
export function feature(r, ref) {
  const d = new Date(r.ts);
  return { ...r, ref, rest: norm(r.restaurant), hour: d.getHours() + d.getMinutes() / 60, dow: d.getDay(),
    weekend: d.getDay() % 6 === 0, pay: norm(r.payment), member: !!r.member, rain: !!r.rain };
}

export const GENES = ['restaurant', 'basket size', 'time of day', 'weekday', 'recency', 'membership', 'payment', 'rain'];
const weight = g => g < 0.08 ? 0 : (Math.exp(4 * g) - 1) / 8;
const decode = g => ({ w: g.slice(0, 8).map(weight), prior: 0.05 + 3 * g[8], mix: g[9] });
function diffs(a, b) {
  const h = Math.abs(a.hour - b.hour), dh = Math.min(h, 24 - h) / 4;
  return [+(a.rest !== b.rest), Math.abs(Math.log(a.ref / b.ref)), dh, (a.weekend !== b.weekend) * 0.6 + (a.dow !== b.dow) * 0.4,
    Math.max(0, a.ts - b.ts) / (30 * DAY), +(a.member !== b.member), +(a.pay !== b.pay), +(a.rain !== b.rain)];
}
const kernel = (w, d) => Math.exp(-(w[0] * d[0] + w[1] * d[1] + w[2] * d[2] + w[3] * d[3] + w[4] * d[4] + w[5] * d[5] + w[6] * d[6] + w[7] * d[7]));
const MAX_PAIRS = 120, MAX_PAST = 80;
function measure(hist, q) {
  const H = hist.slice(-MAX_PAST);
  return { q, rows: H.map(x => ({ d: diffs(q, x), r: x.total / x.ref, s: x.total - x.ref })), mr: median(H.map(x => x.total / x.ref)), ms: median(H.map(x => x.total - x.ref)) };
}
const similar = (p, hist, q) => hist.length ? similarAt(p, measure(hist, q)) : NaN;
function similarAt(p, { q, rows, mr, ms }) {
  let W = p.prior, R = p.prior * mr, D = p.prior * ms;
  for (const x of rows) { const k = kernel(p.w, x.d); W += k; R += k * x.r; D += k * x.s; }
  return p.mix * (R / W) * q.ref + (1 - p.mix) * (q.ref + D / W);
}

export function decodeRule(g) {
  const start = Math.floor(g[3] * 24), len = 2 + Math.floor(g[4] * 23);
  const days = Array.from({ length: 7 }, (_, i) => g[5 + i] > 0.35);
  return { pct: Math.round(g[0] * 16) * 5, cap: Math.round(20 + g[1] * 280), min: Math.round(g[2] * 60) * 10,
    start, len: Math.min(24, len), days };
}
export function ruleDiscount(u, x) {
  if (x.itemTotal < u.min || !u.days[x.dow]) return 0;
  if (u.len < 24 && (Math.floor(x.hour) - u.start + 24) % 24 >= u.len) return 0;
  return Math.min(u.cap, x.itemTotal * u.pct / 100);
}
function fitRule(hist, seed) {
  const H = hist.filter(x => Number.isFinite(x.discount));
  if (H.length < 12) return null;
  const cost = g => {
    const u = decodeRule(g);
    const complexity = u.days.filter(d => !d).length * 0.12 + (u.len < 24 ? 0.5 : 0);
    return mean(H.map(x => Math.abs(x.discount - ruleDiscount(u, x)))) + complexity;
  };
  const any = [0.6, 0.3, 0.2, 0, 1, 1, 1, 1, 1, 1, 1, 1];
  const out = evolve({ size: 12, cost, seeds: [any, any.map((x, i) => i ? x : 0)], pop: 60, gens: 70, patience: 25, seed });
  const u = decodeRule(out.genes);
  const markup = median(H.map(x => x.itemTotal / x.ref));
  const fees = median(H.map(x => x.total - x.itemTotal + x.discount));
  return { ...u, markup, fees };
}
const rulePredict = (u, q) => {
  if (!u) return NaN;
  const itemTotal = q.ref * u.markup;
  return itemTotal + u.fees - ruleDiscount(u, { ...q, itemTotal });
};

const middle = (hist, q) => median(hist.map(x => x.total / x.ref)) * q.ref;
const lastHere = (hist, q) => { const h = hist.filter(x => x.rest === q.rest).at(-1) || hist.at(-1); return h ? h.total / h.ref * q.ref : NaN; };

export const EXPERTS = ['Evolved similarity', 'Evolved discount rule', 'Typical price', 'Last price'];
function experts(m, hist, q) {
  return [m.sim ? similar(m.sim, hist, q) : NaN, rulePredict(m.rules?.[q.app], q), middle(hist, q), lastHere(hist, q)];
}
function blend(values, weights) {
  let s = 0, w = 0;
  values.forEach((v, i) => { if (Number.isFinite(v)) { s += v * weights[i]; w += weights[i]; } });
  return w ? s / w : NaN;
}
const of = (data, app) => data.filter(x => x.app === app);

const past = (data, x) => data.filter(h => h.app === x.app && h.ts < x.ts && (!x.groupId || h.groupId !== x.groupId));

function fit(data, seed) {
  const pairs = data.slice(Math.floor(data.length * 0.3)).map(x => [x, past(data, x)]).filter(([, h]) => h.length >= 2)
    .slice(-MAX_PAIRS).map(([x, h]) => [x, measure(h, x)]);
  let sim = null, trace = [];
  if (pairs.length >= 6) {
    const cost = g => {
      const p = decode(g);
      return mean(pairs.map(([x, h]) => Math.abs(similarAt(p, h) - x.total) / x.total)) + 0.0015 * p.w.filter(w => w > 0).length;
    };
    const o = evolve({ size: 10, cost, seeds: [Array(10).fill(0.3), [...Array(8).fill(0), 0.3, 0.5]], seed });
    sim = decode(o.genes); trace = o.trace;
  }
  const rules = {};
  APPS.forEach((a, i) => { rules[a] = fitRule(of(data, a), seed + 11 * (i + 1)); });
  return { sim, rules, trace };
}

function weigh(m, all, slice) {
  const err = EXPERTS.map(() => []);
  for (const x of slice) {
    const h = past(all, x); if (h.length < 2) continue;
    experts(m, h, x).forEach((v, i) => { if (Number.isFinite(v)) err[i].push(Math.abs(v - x.total) / x.total); });
  }
  const avg = err.map(e => e.length >= 3 ? mean(e) : Infinity), best = Math.min(...avg);
  if (!Number.isFinite(best)) return [0, 0, 1, 0];
  return avg.map(a => Number.isFinite(a) ? Math.exp(-12 * (a - best) / (best + 0.01)) : 0);
}

export function train(records, seed = 42) {
  const data = prepare(records);
  const counts = Object.fromEntries(APPS.map(a => [a, of(data, a).length]));
  const base = { data, counts, weights: [0, 0, 1, 0], residuals: {}, learned: false, sim: null, rules: {}, trace: [], report: null, drift: [] };
  if (data.length < MIN_LEARN) return base;

  const cut = f => { let i = Math.floor(data.length * f); while (i < data.length && (data[i].ts === data[i - 1].ts || (data[i].groupId && data[i].groupId === data[i - 1].groupId))) i++; return i; };
  const a = cut(0.6), b = Math.max(a, cut(0.8));
  const tr = data.slice(0, a), va = data.slice(a, b), te = data.slice(b);
  const dev = fit(tr, seed);
  const weights = weigh(dev, data, va);
  const plain = weights.map((w, i) => i < 2 ? 0 : w); if (!plain.some(Boolean)) plain[2] = 1;
  const run = (slice, w) => slice.map(x => { const h = past(data, x); return h.length < 2 ? null : { app: x.app, ts: x.ts, e: (x.total - blend(experts(dev, h, x), w)) / x.total }; }).filter(x => x && Number.isFinite(x.e));
  const mae = r => r.length ? mean(r.map(x => Math.abs(x.e))) : NaN;
  const test = run(te, weights), testPlain = run(te, plain);
  const learned = mae(run(va, weights)) < mae(run(va, plain)) * 0.98;
  const used = learned ? weights : plain;
  const resid = [...run(va, used), ...run(te, used)];
  const residuals = Object.fromEntries(APPS.map(x => [x, resid.filter(r => r.app === x).map(r => r.e)]));
  residuals.all = resid.map(r => r.e);

  const finalFit = fit(data, seed);
  const shown = {};
  for (const app of APPS) {
    const u = dev.rules[app], t = of(te, app).filter(x => Number.isFinite(x.discount));
    if (!u || t.length < 3) continue;
    const md = median(of(tr, app).filter(x => Number.isFinite(x.discount)).map(x => x.discount));
    const er = mean(t.map(x => Math.abs(x.discount - ruleDiscount(u, x)))), eb = mean(t.map(x => Math.abs(x.discount - md)));
    if (er < eb * 0.9) shown[app] = { rule: finalFit.rules[app], error: er, baseline: eb, n: t.length };
  }
  const drift = APPS.filter(x => { const e = residuals[x].slice(-5); return e.length === 5 && Math.abs(mean(e)) > 0.1 && Math.abs(e.reduce((s, v) => s + Math.sign(v), 0)) === 5; });
  return { ...base, ...finalFit, weights: used, residuals, learned, shown, drift,
    report: { test: mae(test), plain: mae(testPlain), n: test.length, trained: tr.length } };
}

const quantile = (a, q) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil((s.length + 1) * q) - 1)]; };

export function predict(m, q, app) {
  const h = of(m.data, app).filter(x => x.ts < q.ts);
  if (h.length < MIN_APP) return { app, known: false, have: h.length, need: MIN_APP - h.length };
  const f = feature({ ...q, app }, q.basket);
  let value = blend(experts(m, h, f), m.weights);
  if (!Number.isFinite(value)) value = middle(h, f);
  value = Math.max(0, value);
  const own = m.residuals[app] || [], pool = own.length >= 8 ? own : (m.residuals.all || []);
  const etas = h.filter(x => x.eta > 0).map(x => x.eta);
  const here = h.filter(x => x.rest === f.rest).length;
  const ratios = h.map(x => x.total / x.ref), mid = median(ratios);
  const errors = pool.length >= 8 ? pool : ratios.map(x => (x - mid) / mid);
  const r80 = quantile(errors.map(Math.abs), 0.8);
  return { app, known: true, value, lo: Math.max(0, value * (1 - r80)), hi: value * (1 + r80), errors, calibrated: pool.length >= 8,
    eta: etas.length >= 3 ? median(etas.slice(-12)) : null, have: h.length, here,
    stale: (q.ts - h.at(-1).ts) / DAY > 21, paired: h.filter(x => x.groupId).length };
}

export function learnPreference(records, seed = 5) {
  const by = {};
  for (const r of records) if (r.groupId) (by[r.groupId] ||= []).push(r);
  const sets = Object.values(by).filter(g => g.length > 1 && g.filter(x => x.chosen).length === 1 && g.every(x => x.eta > 0 && x.total > 0));
  let paidForSpeed = 0, waited = 0; const picked = {};
  for (const g of sets) {
    const c = g.find(x => x.chosen), cheap = g.reduce((a, b) => b.total < a.total ? b : a), fast = g.reduce((a, b) => b.eta < a.eta ? b : a);
    if (cheap === fast) continue;
    if (c === fast && c.total > cheap.total) paidForSpeed++;
    if (c === cheap && c.eta > fast.eta) waited++;
    picked[c.app] = (picked[c.app] || 0) + 1;
  }
  const trades = paidForSpeed + waited, loyal = Math.max(0, ...Object.values(picked)) / Math.max(1, Object.values(picked).reduce((a, b) => a + b, 0));
  if (trades < 8 || paidForSpeed < 3 || waited < 3 || loyal > 0.85) return { learned: false, n: trades };
  const cost = ([v, t]) => {
    const perMin = 15 * v * v, temp = 2 + 60 * t;
    return mean(sets.map(g => {
      const u = g.map(x => -(x.total + perMin * x.eta) / temp), M = Math.max(...u);
      const z = u.reduce((s, x) => s + Math.exp(x - M), 0);
      return -(u[g.findIndex(x => x.chosen)] - M - Math.log(z));
    })) + 0.01 * v;
  };
  const { genes } = evolve({ size: 2, cost, gens: 50, seed });
  if (genes[0] > 0.97) return { learned: false, n: trades };
  return { learned: true, n: trades, perMin: 15 * genes[0] ** 2 };
}

export function decide(m, q, perMin = 0, excluded = [], members = {}) {
  const all = APPS.filter(a => !excluded.includes(a)).map(a => predict(m, { ...q, member: !!members[a] }, a));
  const known = all.filter(p => p.known);
  const timed = perMin > 0 && known.every(p => p.eta != null);
  const r = rng(99), N = 4000, wins = {};
  known.forEach(p => { p.score = p.value + (timed ? perMin * p.eta : 0); wins[p.app] = 0; });
  for (let i = 0; i < N && known.length > 1; i++) {
    let best = null, bv = Infinity;
    for (const p of known) {
      const s = p.value * (1 + p.errors[Math.floor(r() * p.errors.length)]) + (timed ? perMin * p.eta : 0) + r() * 1e-6;
      if (s < bv) { bv = s; best = p.app; }
    }
    wins[best]++;
  }
  known.forEach(p => { p.win = known.length > 1 ? wins[p.app] / N : null; });
  known.sort((a, b) => a.score - b.score);
  const unknown = all.filter(p => !p.known);
  let verdict = 'none';
  if (known.length > 1) verdict = known[0].win >= 0.7 && known[0].calibrated ? 'clear' : known[0].win >= 0.5 ? 'lean' : 'tossup';
  const check = unknown[0]?.app || (known.length > 1 && verdict !== 'clear' ? [...known].sort((a, b) => Math.abs(a.win - 0.5) - Math.abs(b.win - 0.5))[0].app : null);
  return { known, unknown, verdict, timed, check };
}
