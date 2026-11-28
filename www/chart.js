import { TONE } from './silk.js';

export const outcomes = p => p.errors.map(e => Math.max(0, p.value * (1 + e))).sort((a, b) => a - b);
export const under = (list, x) => list.filter(v => v <= x).length / list.length;
const W = 340, H = 168, N = 110;

export function spread(known) {
  const all = known.map(p => ({ app: p.app, v: outcomes(p) }));
  let lo = Math.min(...all.map(a => a.v[0])), hi = Math.max(...all.map(a => a.v.at(-1)));
  const pad = Math.max(8, (hi - lo) * 0.15); lo = Math.max(0, lo - pad); hi += pad;
  const paths = all.map(a => {
    const n = a.v.length, m = a.v.reduce((s, x) => s + x, 0) / n, sd = Math.sqrt(a.v.reduce((s, x) => s + (x - m) ** 2, 0) / n);
    const h = Math.max((hi - lo) / 60, 1.06 * sd * n ** -0.2, 1);
    const d = Array.from({ length: N + 1 }, (_, i) => a.v.reduce((s, v) => s + Math.exp(-0.5 * ((lo + (hi - lo) * i / N - v) / h) ** 2), 0));
    const top = Math.max(...d), P = d.map((y, i) => `${(i / N * W).toFixed(1)},${(H - y / top * (H - 30)).toFixed(1)}`);
    return { app: a.app, line: 'M' + P.join('L'), fill: `M0,${H}L${P.join('L')}L${W},${H}Z` };
  });
  const start = Math.round(Math.min(hi, all[0].v[Math.floor(all[0].v.length * 0.8)]));
  const html = `<div class="spread"><svg viewBox="0 0 ${W} ${H + 24}" role="img" aria-label="How likely each price is, per app"><defs><clipPath id="upto"><rect id="uptoR" x="0" y="0" width="0" height="${H}"/></clipPath>${paths.map(c => `<linearGradient id="g${c.app}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${TONE[c.app]}" stop-opacity=".42"/><stop offset="1" stop-color="${TONE[c.app]}" stop-opacity="0"/></linearGradient>`).join('')}</defs>
<path d="M0,${H}H${W}" class="axis"/>${[...paths].reverse().map(c => `<path d="${c.fill}" fill="url(#g${c.app})" class="area"/><path d="${c.fill}" fill="${TONE[c.app]}" class="hit" clip-path="url(#upto)"/><path d="${c.line}" stroke="${TONE[c.app]}" class="curve" pathLength="1"/>`).join('')}
<g class="cursor"><path d="M0,10V${H}"/><circle cx="0" cy="${H}" r="5"/></g><text x="0" y="${H + 19}">₹${Math.round(lo)}</text><text x="${W}" y="${H + 19}" text-anchor="end">₹${Math.round(hi)}</text></svg>
<input type="range" id="budget" aria-label="Budget in rupees" min="${Math.ceil(lo)}" max="${Math.floor(hi)}" step="1" value="${start}"></div>
<p class="budget">Chance the bill stays under <b id="cap"></b></p><div id="chances"></div>`;
  return { lo, hi, all, html };
}
export function moveBudget(s) {
  const r = document.getElementById('budget');
  if (!r || !s) return;
  const x = +r.value;
  document.querySelector('.cursor').setAttribute('transform', `translate(${((x - s.lo) / (s.hi - s.lo) * W).toFixed(1)} 0)`);
  document.getElementById('uptoR').setAttribute('width', ((x - s.lo) / (s.hi - s.lo) * W).toFixed(1));
  document.getElementById('cap').textContent = '₹' + x.toLocaleString('en-IN');
  document.getElementById('chances').innerHTML = s.all.map(a => {
    const c = under(a.v, x), t = c > 0.95 ? 'Over 95%' : c < 0.05 ? 'Under 5%' : Math.round(c * 100) + '%';
    return `<div class="chance"><span>${a.app}</span><i><b style="transform:scaleX(${c.toFixed(3)});background:${TONE[a.app]}"></b></i><em>${t}</em></div>`;
  }).join('');
}
export function line(values, color, label, h = 88) {
  if (values.length < 2) return '';
  const lo = Math.min(...values), k = Math.max(...values) - lo || 1, id = 'l' + label.replace(/\W/g, '');
  const P = values.map((v, i) => [4 + i / (values.length - 1) * 332, h - 8 - (v - lo) / k * (h - 18)].map(n => n.toFixed(1)).join(',')), e = P.at(-1).split(',');
  return `<svg class="line" viewBox="0 0 340 ${h}" role="img" aria-label="${label}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${color}" stop-opacity=".26"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs><path d="M4,${h}L${P.join('L')}L336,${h}Z" fill="url(#${id})"/><polyline points="${P.join(' ')}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${e[0]}" cy="${e[1]}" r="3.5" fill="${color}"/></svg>`;
}
