import { APPS, predict, ruleDiscount } from './model.js';

const cheapest = (m, q, off, members) => APPS.filter(a => !off.includes(a))
  .map(a => predict(m, { ...q, member: !!members[a] }, a)).filter(p => p.known).sort((a, b) => a.value - b.value)[0];

export function bestTime(m, q, off = [], members = {}) {
  if (!m.learned) return null;
  const now = cheapest(m, q, off, members);
  if (!now?.calibrated) return null;
  let best = null;
  for (let d = 0; d < 7; d++) for (const h of [9, 13, 17, 20, 22]) {
    const t = new Date(q.ts); t.setDate(t.getDate() + d); t.setHours(h, 0, 0, 0);
    if (+t <= q.ts) continue;
    const p = cheapest(m, { ...q, ts: +t, rain: false }, off, members);
    const seen = p && m.data.filter(x => x.app === p.app && x.weekend === (t.getDay() % 6 === 0) && Math.abs(x.hour - h) <= 2).length >= 2;
    if (seen && p.calibrated && (!best || p.value < best.value - 1)) best = { ts: +t, app: p.app, value: p.value };
  }
  const saving = best ? now.value - best.value : 0;
  return saving > Math.max(15, now.hi - now.value) ? { ...best, saving } : null;
}

export function unlock(m, q, off = [], members = {}) {
  const now = cheapest(m, q, off, members);
  if (!now || !m.learned) return null;
  const d = new Date(q.ts), at = { hour: d.getHours(), dow: d.getDay() };
  let best = null;
  for (const [app, { rule }] of Object.entries(m.shown || {})) {
    if (off.includes(app)) continue;
    const basket = Math.ceil((rule.min + 1) / rule.markup), extra = basket - q.basket;
    if (extra <= 0 || extra > 150 || !ruleDiscount(rule, { ...at, itemTotal: rule.min + 1 })) continue;
    const p = predict(m, { ...q, basket, member: !!members[app] }, app);
    if (!p.known || !p.calibrated) continue;
    const saving = now.value - p.value;
    if (saving > Math.max(5, p.hi - p.value) && (!best || saving > best.saving)) best = { app, extra, saving, value: p.value };
  }
  return best;
}
