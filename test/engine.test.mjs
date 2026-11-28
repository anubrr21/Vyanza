import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evolve, rng } from '../www/engine/ga.js';
import { train, predict, decide, learnPreference, prepare } from '../www/engine/model.js';

const T0 = new Date(2026, 0, 1, 12).getTime(), H = 36e5;
function world(n, seed = 3, noise = 4) {
  const r = rng(seed), out = [];
  for (let i = 0; i < n; i++) {
    const ts = T0 + i * 31 * H, itemTotal = Math.round(120 + r() * 500);
    const weekend = new Date(ts).getDay() % 6 === 0;
    for (const app of ['Swiggy', 'Zomato']) {
      const discount = app === 'Swiggy' ? (itemTotal >= 200 ? Math.min(100, itemTotal * 0.5) : 0) : (weekend ? Math.min(150, itemTotal * 0.6) : 0);
      out.push({ id: i + app, groupId: 'g' + i, ts, app, restaurant: 'R' + i % 3, itemTotal, discount, total: itemTotal + 60 - discount + (r() - 0.5) * noise, eta: 30 });
    }
  }
  return out;
}
const pure = n => world(n).map(r => ({ ...r }));

test('GA finds a planted optimum', () => {
  const target = [0.2, 0.8, 0.5, 0.9];
  const o = evolve({ size: 4, cost: g => g.reduce((s, x, i) => s + (x - target[i]) ** 2, 0), gens: 80, patience: 30 });
  assert.ok(o.cost < 0.005, String(o.cost));
});

test('recovers planted patterns and beats baselines on unseen bills', () => {
  const m = train(pure(60));
  console.log('unseen error', m.report, 'weights', m.weights.map(x => x.toFixed(2)), 'rules', JSON.stringify(m.shown));
  assert.ok(m.learned);
  assert.ok(m.report.test < m.report.plain * 0.8);
  assert.equal(m.shown.Swiggy?.rule.pct >= 40, true);
});

test('picks the truly cheaper app when the gap is large', () => {
  const m = train(pure(80)); let ok = 0, n = 0;
  for (let i = 0; i < 24; i++) {
    const ts = T0 + (80 * 31 + i * 13) * H, b = 250 + i * 10, we = new Date(ts).getDay() % 6 === 0;
    const gap = we ? Math.min(150, b * .6) - 100 : 100;
    if (Math.abs(gap) < 30) continue;
    n++; const d = decide(m, { ts, basket: b, restaurant: 'R1' });
    ok += d.known[0].app === (we ? 'Zomato' : 'Swiggy');
  }
  console.log(`right app ${ok}/${n}`);
  assert.ok(ok / n >= 0.85);
});

test('finds no pattern in pure noise discounts', () => {
  const r = rng(8);
  const m = train(world(60).map(x => ({ ...x, discount: r() * 100 })).map(x => ({ ...x, total: x.itemTotal + 60 - x.discount })));
  console.log('noise rules shown', Object.keys(m.shown), m.report);
  assert.equal(Object.keys(m.shown).length, 0);
});

test('80% ranges cover roughly 80% of future bills', () => {
  let hit = 0, n = 0;
  for (const s of [1, 2, 3, 4]) {
    const w = world(70, s, 60), m = train(w.slice(0, 100));
    for (const x of w.slice(100)) { const p = predict(m, { ...x, basket: x.itemTotal }, x.app); n++; hit += x.total >= p.lo && x.total <= p.hi; }
  }
  console.log(`coverage ${(hit / n * 100).toFixed(0)}% of ${n}`);
  assert.ok(hit / n >= 0.7 && hit / n <= 0.95);
});

test('refuses to guess with no or little data', () => {
  const m = train(pure(2)), d = decide(m, { ts: T0 + 1e10, basket: 300, restaurant: 'R1' });
  assert.equal(d.known.length, 0); assert.equal(d.unknown.length, 4); assert.equal(d.verdict, 'none');
  assert.equal(decide(train(pure(30)), { ts: T0 + 1e11, basket: 300 }).unknown.length, 2);
  assert.equal(train([]).learned, false);
});

test('markup is learned from paired bills', () => {
  const p = prepare([{ app: 'Swiggy', groupId: 'a', itemTotal: 200, total: 250, ts: 1 }, { app: 'Zomato', groupId: 'a', itemTotal: 240, total: 290, ts: 1 }]);
  assert.deepEqual(p.map(x => x.ref), [200, 200]);
});

test('learns value of time from choices', () => {
  const r = rng(4), rec = [];
  for (let i = 0; i < 60; i++) {
    const g = ['Swiggy', 'Zomato'].map(app => ({ app, groupId: 'p' + i, total: 200 + r() * 100, eta: 20 + r() * 30 }));
    const u = g.map(x => x.total + 4 * x.eta); g[u[0] < u[1] ? 0 : 1].chosen = true; rec.push(...g);
  }
  const p = learnPreference(rec); console.log('value of time (planted 4)', p.perMin);
  assert.ok(p.perMin > 3 && p.perMin < 5);
  assert.equal(learnPreference(rec.slice(0, 8)).learned, false);
});

test('app loyalty is never mistaken for valuing time', () => {
  const r = rng(6), rec = [];
  for (let i = 0; i < 60; i++) for (const app of ['Swiggy', 'Zomato'])
    rec.push({ app, groupId: 'l' + i, total: 200 + r() * 100, eta: app === 'Swiggy' ? 30 : 38, chosen: app === 'Swiggy' });
  assert.equal(learnPreference(rec).learned, false);
});
