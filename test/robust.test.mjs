import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../www/engine/ga.js';
import { train, decide, learnPreference, APPS } from '../www/engine/model.js';
import { bestTime, unlock } from '../www/engine/plan.js';
import { clean, load, save, duplicates, blank, KEY, BAK } from '../www/store.js';

const T0 = new Date(2026, 0, 1, 12).getTime(), H = 36e5;
const fake = (o = {}, full = false) => ({ o, getItem: k => o[k] ?? null, setItem(k, v) { if (full) throw Error('quota'); o[k] = String(v); } });
const bill = (i = 0, x = {}) => ({ id: 'b' + i, groupId: 'b' + i, ts: T0, app: 'Swiggy', restaurant: 'A', itemTotal: 100, total: 120, ...x });
function world(n, seed = 3, range = 400) {
  const r = rng(seed), out = [];
  for (let i = 0; i < n; i++) {
    const ts = T0 + i * 31 * H, itemTotal = Math.round(120 + r() * range), we = new Date(ts).getDay() % 6 === 0;
    for (const app of ['Swiggy', 'Zomato']) {
      const discount = app === 'Swiggy' ? (itemTotal >= 200 ? 100 : 0) : we ? Math.min(150, itemTotal * 0.6) : 0;
      out.push(bill(0, { id: i + app, groupId: 'g' + i, ts, app, itemTotal, discount, total: itemTotal + 60 - discount + (r() - 0.5) * 4, eta: 30 }));
    }
  }
  return out;
}

test('300 random messy histories never crash or yield bad numbers', () => {
  const r = rng(77), any = [0, -1, 1e9, NaN, Infinity, null, undefined, '', 'x', '250', {}, 12.5];
  const pick = () => any[Math.floor(r() * any.length)];
  for (let k = 0; k < 300; k++) {
    const raw = Array.from({ length: Math.floor(r() * 16) }, (_, i) => r() < 0.1 ? pick() : { ...bill(i), id: r() < 0.1 ? pick() : 'i' + i, app: r() < 0.1 ? pick() : APPS[i % 2],
      ts: r() < 0.1 ? pick() : T0 + (i % 3) * H, itemTotal: r() < 0.2 ? pick() : 100 + r() * 300, total: r() < 0.2 ? pick() : 100 + r() * 300, discount: pick(), eta: pick(), chosen: r() < 0.5 });
    const rec = clean({ records: raw, settings: pick() }).records, m = train(rec);
    learnPreference(rec);
    const q = { ts: T0 + 1e9, basket: 250, restaurant: 'A' }, d = decide(m, q, 2);
    for (const p of d.known) assert.ok([p.value, p.lo, p.hi].every(Number.isFinite) && p.lo <= p.value && p.value <= p.hi && p.lo >= 0);
    bestTime(m, q); unlock(m, q);
  }
});

test('large and identical histories train', () => {
  assert.ok(train(Array.from({ length: 60 }, (_, i) => bill(i))));
  const t = Date.now(), m = train(world(500));
  console.log('1000 bills trained in', Date.now() - t, 'ms');
  assert.equal(m.data.length, 400);
});

test('damaged main copy restores the previous one and keeps the damage', () => {
  const ls = fake(), a = { ...blank(), records: [bill(1)] }, b = { ...blank(), records: [bill(1), bill(2)] };
  assert.ok(save(a, ls)); assert.ok(save(b, ls)); assert.equal(load(ls).db.records.length, 2);
  ls.o[KEY] = '{"rec';
  const x = load(ls);
  assert.equal(x.db.records.length, 1); assert.match(x.note, /restored/); assert.equal(ls.o[KEY + '.damaged'], '{"rec');
  assert.ok(save(x.db, ls)); assert.equal(JSON.parse(ls.o[BAK]).records.length, 1);
  delete ls.o[KEY]; assert.equal(load(ls).db.records.length, 1);
});

test('full device reports failure; bad backups are rejected', () => {
  assert.equal(save(blank(), fake({}, true)), false);
  for (const x of [null, 1, [], {}, { records: 'x' }]) assert.throws(() => clean(x));
  assert.equal(clean({ records: [bill(1), bill(1)] }).records.length, 1);
});

test('duplicate bills are noticed, different ones are not', () => {
  assert.equal(duplicates([bill(1)], [bill(2, { restaurant: 'a' })]).length, 1);
  assert.equal(duplicates([bill(1)], [bill(2, { total: 121 })]).length, 0);
});

test('planner finds the planted threshold and weekend, silent otherwise', () => {
  const m = train(world(80, 3, 180)), tue = new Date(2026, 3, 21, 14).getTime();
  const u = unlock(m, { ts: tue, basket: 180, restaurant: 'A' }); console.log('unlock', u);
  const t = bestTime(m, { ts: tue, basket: 190, restaurant: 'A' }); console.log('best time', t);
  assert.equal(u?.app, 'Swiggy'); assert.ok(u.extra >= 15 && u.extra <= 35 && u.saving > 50);
  assert.equal(new Date(t.ts).getDay() % 6, 0); assert.equal(t.app, 'Zomato');
  assert.equal(unlock(m, { ts: tue, basket: 400, restaurant: 'A' }), null);
  const few = train(world(3));
  assert.equal(bestTime(few, { ts: tue, basket: 190 }), null); assert.equal(unlock(few, { ts: tue, basket: 190 }), null);
});

test('a threshold the held-back bills cannot confirm is never claimed', () => {
  const w = world(80), late = w.slice(-32).filter(x => x.app === 'Swiggy');
  if (late.every(x => x.itemTotal >= 200)) assert.equal(train(w).shown.Swiggy, undefined);
});

test('best time never suggests hours the user has no bills from', () => {
  const noon = world(80).map(x => { const d = new Date(x.ts); d.setHours(13); return { ...x, ts: +d }; });
  const t = bestTime(train(noon), { ts: new Date(2026, 3, 21, 14).getTime(), basket: 190, restaurant: 'A' });
  assert.ok(t); assert.equal(new Date(t.ts).getHours(), 13);
});
