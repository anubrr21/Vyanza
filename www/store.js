import { APPS } from './engine/model.js';

export const KEY = 'bhojvolve.v1', BAK = KEY + '.bak', BROKEN = KEY + '.damaged';
export const blank = () => ({ records: [], settings: { perMin: 0, auto: true, off: [], motion: true, theme: 'auto' } });

export function clean(x) {
  if (!x || typeof x !== 'object' || !Array.isArray(x.records)) throw Error('this is not a Vyanza backup');
  const n = v => v == null || v === '' || !Number.isFinite(+v) || +v < 0 || +v > 1e6 ? null : +v;
  const str = (v, k) => String(v ?? '').slice(0, k);
  const seen = new Set();
  const records = x.records.filter(r => r && typeof r === 'object').map(r => ({
    id: str(r.id, 60), groupId: str(r.groupId || r.id, 60), ts: +r.ts, app: r.app, restaurant: str(r.restaurant, 120), payment: str(r.payment, 30),
    itemTotal: n(r.itemTotal), total: n(r.total), discount: n(r.discount), eta: n(r.eta), member: !!r.member, rain: !!r.rain, chosen: !!r.chosen,
  })).filter(r => r.id && !seen.has(r.id) && seen.add(r.id) && APPS.includes(r.app) && r.ts > 0 && r.ts < 4e12 && r.itemTotal > 0 && r.total > 0);
  const s = x.settings && typeof x.settings === 'object' ? x.settings : {};
  const off = Array.isArray(s.off) ? s.off : [];
  return { records, settings: { perMin: Math.min(20, n(s.perMin) ?? 0), auto: s.auto !== false, off: APPS.filter(a => off.includes(a)), motion: s.motion !== false, theme: ['light', 'dark'].includes(s.theme) ? s.theme : 'auto' } };
}

export function load(ls = localStorage) {
  let main = null;
  try { main = ls.getItem(KEY); } catch { return { db: blank(), note: 'This device is blocking storage, so nothing will be saved.' }; }
  if (!main && !ls.getItem(BAK)) return { db: blank(), note: '' };
  try { if (main) return { db: clean(JSON.parse(main)), note: '' }; } catch { }
  if (main) try { ls.setItem(BROKEN, main); } catch { }
  try {
    const db = clean(JSON.parse(ls.getItem(BAK)));
    return { db, note: 'Your main data was damaged, so the previous copy was restored. The last change may be missing.' };
  } catch { return { db: blank(), note: 'Saved data could not be read. Import a backup if you have one.' }; }
}

export function save(db, ls = localStorage) {
  try {
    const s = JSON.stringify(db);
    const old = ls.getItem(KEY);
    if (old) try { clean(JSON.parse(old)); ls.setItem(BAK, old); } catch { }
    ls.setItem(KEY, s);
    return ls.getItem(KEY) === s;
  } catch { return false; }
}

export const duplicates = (records, fresh) => fresh.filter(f => records.some(r => r.id !== f.id && r.app === f.app && r.total === f.total
  && r.itemTotal === f.itemTotal && r.restaurant.toLowerCase() === f.restaurant.toLowerCase() && Math.abs(r.ts - f.ts) < 18e5));
