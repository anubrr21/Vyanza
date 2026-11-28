import { APPS, GENES, EXPERTS, MIN_APP, MIN_LEARN, train, decide, learnPreference } from './engine/model.js';
import { bestTime, unlock } from './engine/plan.js';
import * as store from './store.js';
import { TONE, hero, tint } from './silk.js';
import { spread, moveBudget, line } from './chart.js';
import { playIntro } from './opening.js';

const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const inr = n => '₹' + Math.round(n).toLocaleString('en-IN'), pct = x => Math.round(x * 100) + '%';
const odds = x => x > 0.95 ? 'Over 95%' : x < 0.05 ? 'Under 5%' : pct(x), shortOdds = x => x > 0.95 ? '>95%' : x < 0.05 ? '<5%' : pct(x);
const num = v => v === '' || v == null ? null : Number(v), plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const local = t => new Date(t - new Date(t).getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
const when = t => new Date(t).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], PAY = ['UPI', 'Credit card', 'Debit card', 'Wallet', 'Cash', 'Other'];
const DRAFT = 'bhojvolve.draft', SEEN = 'vyanza.intro';
const TABS = { decide: 'Decide', add: 'Add', insights: 'Insights', history: 'Bills', settings: 'Settings' };

let { db, note } = store.load();
let model = null, pref = { learned: false, n: 0 }, tab = 'decide', last = null, editing = null, dupOK = false, find = '', failed = '';
const perMin = () => db.settings.auto && pref.learned ? pref.perMin : db.settings.perMin;
const active = () => APPS.filter(a => !db.settings.off.includes(a));
const buzz = () => { try { window.Phone?.haptic?.(); } catch { } };
function commit(next) {
  const before = db; db = { ...db, ...next };
  if (store.save(db)) return true;
  db = before; toast('Could not save. Your device storage may be full.'); return false;
}
let undo = null;
function toast(text, back) {
  const e = $('#toast'); undo = back || null;
  e.innerHTML = `<span>${esc(text)}</span>${back ? '<button data-act="undo">Undo</button>' : ''}`; e.classList.add('on');
  clearTimeout(toast.t); toast.t = setTimeout(() => { e.classList.remove('on'); undo = null; }, back ? 7000 : 3500);
}

let worker = null, job = 0, dog;
function startWorker() {
  try {
    worker = new Worker('worker.js', { type: 'module' });
    worker.onmessage = e => { if (e.data.id !== job) return; e.data.error ? inline(job) : done(e.data); };
    worker.onerror = () => { stopWorker(); inline(job); };
  } catch { worker = null; }
}
function stopWorker() { worker?.terminate(); worker = null; }
function inline(id) {
  clearTimeout(dog);
  setTimeout(() => {
    if (id !== job) return;
    try { done({ model: train(db.records), pref: learnPreference(db.records) }); } catch (e) { failed = e.message; status('Learning failed'); render(); }
  }, 40);
}
function learn() {
  job++; failed = ''; clearTimeout(dog); status('Evolving'); document.body.classList.add('busy');
  if (!worker) return inline(job);
  const id = job; dog = setTimeout(() => { if (id === job) { stopWorker(); startWorker(); failed = 'Learning took too long on this device.'; status('Learning paused'); render(); } }, 60000);
  worker.postMessage({ id, records: db.records });
}
function status(s) { $('#status').textContent = s; if (s !== 'Evolving') document.body.classList.remove('busy'); }
function done(d) {
  clearTimeout(dog); model = d.model; pref = d.pref;
  const n = model.data.length;
  status(n < MIN_LEARN ? `${n} of ${MIN_LEARN} bills` : model.learned ? `Evolved on ${n} bills` : `${n} bills, simple model`);
  if (tab === 'decide') { last ? showResult(false) : showIdle(); } else if (tab === 'insights') render();
}

const sec = (title, body, cls = '') => `<section class="sec ${cls}">${title ? `<h2>${title}</h2>` : ''}${body}</section>`;
const row = (a, b) => `<div class="row"><span>${a}</span><b>${b}</b></div>`;
const dot = a => `<i class="dot" style="background:${TONE[a]}"></i>`;
const toggle = (attrs, label) => `<label class="sw"><span>${label}</span><input type="checkbox" role="switch" ${attrs}></label>`;
const views = { decide: vDecide, add: vAdd, insights: vInsights, history: vHistory, settings: vSettings };
const more = (r, extra = '') => `<label class="f"><span>When</span><input name="when" type="datetime-local" value="${local(r?.ts || Date.now())}"></label>
<label class="f"><span>Payment</span><select name="payment">${PAY.map(x => `<option ${x === r?.payment ? 'selected' : ''}>${x}</option>`).join('')}</select></label>${toggle(`name="rain" ${r?.rain ? 'checked' : ''}`, 'Raining')}${extra}`;
const place = r => `<label class="f"><span>Restaurant</span><input name="restaurant" list="rests" maxlength="120" autocomplete="off" required value="${esc(r?.restaurant)}"></label>`;
const money = (name, label, v, extra = '') => `<label class="f money"><span>${label}</span><input name="${name}" type="number" inputmode="decimal" step="0.01" value="${v ?? ''}" ${extra}></label>`;

function vDecide() {
  return `<div class="hero" id="hero"><div id="answer"></div></div><div id="out" aria-live="polite"></div>
<form id="ask" class="sheet"><h2>${last ? 'Change the order' : 'What are you ordering?'}</h2>${place(last?.q)}${money('basket', 'Food total before fees and discounts', last?.q.basket, 'min="1" max="100000" required')}
<details><summary>Time, payment and memberships</summary><div>${more(last?.q, active().map(a => toggle(`name="m-${a}" ${last?.mem[a] ? 'checked' : ''}`, `${a} member`)).join(''))}</div></details>
<button class="pri">Compare apps</button></form>`;
}
let ribbon;
function strands(power) {
  const host = $('#hero'); if (!host) return;
  if (ribbon === undefined) try { ribbon = hero(); } catch { ribbon = null; }
  host.classList.toggle('plain', !ribbon);
  ribbon?.set(host, power, calm());
}
function countTo(el, n) {
  if (!el) return;
  if (calm() || document.body.classList.contains('filming')) { el.textContent = inr(n); return; }
  const t0 = performance.now(), step = now => { const k = Math.min(1, (now - t0) / 900), e = 1 - (1 - k) ** 4; el.textContent = inr(n * e); if (k < 1 && el.isConnected) requestAnimationFrame(step); };
  requestAnimationFrame(step); setTimeout(() => { el.textContent = inr(n); }, 1100);
}
function showIdle() {
  if (!$('#answer')) return;
  const counts = model?.counts || {}, n = model?.data.length ?? db.records.length;
  strands(APPS.map(a => db.settings.off.includes(a) ? 0 : 0.3 + 0.7 * Math.min(1, (counts[a] || 0) / MIN_APP)));
  $('#answer').innerHTML = `<h1 class="ask">Where should you order?</h1><p>${n ? `Reading ${plural(n, 'bill')} you've recorded.` : 'Add five bills from an app and it can start predicting.'}</p>`;
  $('#out').innerHTML = `<div class="ready">${APPS.map(a => { const c = counts[a] || 0, off = db.settings.off.includes(a); return `<div class="${off ? 'off' : ''}"><span>${a}</span><i><b style="transform:scaleX(${Math.min(1, c / MIN_APP)});background:${TONE[a]}"></b></i><small>${off ? 'Off' : c >= MIN_APP ? 'Ready' : `${c} of ${MIN_APP}`}</small></div>`; }).join('')}</div>`;
}
let curves = null;
function showResult(scroll = true) {
  if (!last || !$('#out')) return;
  if (!model) { $('#answer').innerHTML = '<h1 class="ask">Learning from your bills</h1><p>Your answer will appear here.</p>'; return; }
  const { q, mem } = last, off = db.settings.off, d = decide(model, q, perMin(), off, mem), b = d.known[0], many = d.known.length > 1;
  const cheap = d.known.reduce((a, p) => !a || p.value < a.value ? p : a, null), win = Object.fromEntries(d.known.map(p => [p.app, p.win ?? 1]));
  strands(APPS.map(a => a in win ? 0.18 + 0.82 * win[a] : 0));
  const head = !b ? 'Not enough bills yet' : !many ? `Only ${b.app} can be predicted` : d.verdict === 'clear' ? `Order on ${b.app}` : d.verdict === 'lean' ? `Leaning ${b.app}` : 'Too close to call';
  const gap = many ? d.known[1].value - b.value : 0;
  $('#answer').innerHTML = `<h1>${head}</h1>${b ? `<div class="price" id="price">${inr(b.value)}</div><p>${many ? `${gap >= 0 ? `${inr(gap)} below` : `${inr(-gap)} above`} ${d.known[1].app}. First in ${odds(b.win).toLowerCase()} of simulations${d.timed ? ', counting your time' : ''}.` : `Likely ${inr(b.lo)} to ${inr(b.hi)}`}</p>` : `<p>${d.check ? `Start with ${d.check}.` : ''}</p>`}`;
  const t = many && bestTime(model, q, off, mem), u = many && unlock(model, q, off, mem);
  curves = d.known.length ? spread(d.known) : null;
  $('#out').innerHTML = `${many && cheap !== b ? `<p class="note warn"><b>${cheap.app} is estimated ${inr(b.value - cheap.value)} cheaper.</b> ${b.app} leads only because you value waiting at ₹${perMin().toFixed(1)} a minute.</p>` : ''}
${u ? `<p class="note"><b>Add about ${inr(u.extra)} of food on ${u.app}</b> and the estimate drops by ${inr(u.saving)}, to ${inr(u.value)}.</p>` : ''}
${t ? `<p class="note"><b>If it can wait:</b> ${when(t.ts)} on ${t.app} is estimated ${inr(t.saving)} cheaper, if past patterns hold.</p>` : ''}
${d.known.length ? sec('', `<div class="rank">${d.known.map((p, i) => `<details class="app" style="--i:${i}"><summary>${dot(p.app)}<span><b>${p.app}</b><small>${inr(p.lo)} to ${inr(p.hi)}</small></span><span class="end"><b>${inr(p.value)}</b>${p.win == null ? '' : `<small>${shortOdds(p.win)}</small>`}</span></summary><p>${plural(p.have, 'bill')}, ${p.here} from this restaurant${p.eta ? `. Usually about ${Math.round(p.eta)} min` : ''}.${p.calibrated ? '' : ' This range has not been tested yet.'}${p.stale ? ' The newest bill is over 3 weeks old.' : ''}${p.paired ? '' : ' No comparisons yet, so menu markup is unknown.'}</p></details>`).join('')}</div>`) : ''}
${curves ? sec('Set your budget', curves.html) : ''}
${d.unknown.length ? sec('', d.unknown.map(p => row(p.app, `${plural(p.need, 'bill')} to go`)).join(''), 'quiet') : ''}
<div class="acts"><button data-act="record">Record real prices</button></div><p class="fine">${d.check ? `Most useful price to add next: ${d.check}. ` : ''}These are estimates from your bills, not live prices. Confirm at checkout.${perMin() > 0 && !d.timed && b ? ' Waiting time is ignored: an app has fewer than 3 recorded delivery times.' : ''}</p>`;
  moveBudget(curves);
  if (scroll) { buzz(); if (b) countTo($('#price'), b.value); scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' }); }
}
function vAdd() {
  const r = editing, apps = r ? [r.app] : active();
  return `<form id="add" novalidate><header class="title"><h1>${r ? `Edit ${r.app} bill` : 'Add a bill'}</h1><p>${r ? 'Correct anything that was wrong.' : 'Copy totals from your own checkout. Two apps for the same food teach the most.'}</p></header>
<div class="sheet">${place(r)}<details ${r ? 'open' : ''}><summary>Time and payment</summary><div>${more(r)}</div></details></div>
${r ? '' : `<div class="pick" role="group" aria-label="Apps on this bill">${apps.map(a => `<button type="button" data-pick="${a}" aria-pressed="false">${dot(a)}${a}</button>`).join('')}</div>`}
${apps.map(a => `<fieldset class="sheet bill" data-app="${a}" ${r ? '' : 'hidden'} style="--c:${TONE[a]}"><legend>${dot(a)}${a}</legend><div class="g2">${money('itemTotal', 'Food total', r?.itemTotal)}${money('total', 'Final to pay', r?.total)}${money('discount', 'Discount', r?.discount, 'placeholder="0 if none"')}<label class="f"><span>Minutes</span><input name="eta" type="number" inputmode="numeric" value="${r?.eta ?? ''}" placeholder="optional"></label></div>
<p class="sum" aria-live="polite"></p>${toggle(`name="member" ${r?.member ? 'checked' : ''}`, 'Member')}<label class="sw"><span>I ordered here</span><input type="${r ? 'checkbox' : 'radio'}" name="chosen" value="${a}" ${r?.chosen ? 'checked' : ''}></label></fieldset>`).join('')}
<p id="err" role="alert"></p><button class="pri" id="saveBtn">${r ? 'Save changes' : 'Save bill'}</button>${r ? '<div class="acts"><button type="button" data-act="cancel">Cancel</button></div>' : ''}</form>`;
}
function vInsights() {
  if (failed) return `<header class="title"><h1>Learning stopped</h1><p>${esc(failed)} Your bills are safe.</p></header><div class="acts"><button data-act="retry">Try again</button></div>`;
  if (!model) return '<header class="title"><h1>Learning</h1><p>Reading your bills.</p></header>';
  const n = model.data.length, r = model.report, by = {}, sum = model.weights.reduce((a, b) => a + b, 0) || 1, ok = r && Number.isFinite(r.test);
  for (const x of db.records) (by[x.groupId] ||= []).push(x);
  const real = Object.values(by).filter(g => g.length > 1 && g.some(x => x.chosen));
  let saved = 0, over = 0;
  for (const g of real) { const c = g.find(x => x.chosen).total, t = g.map(x => x.total); saved += Math.max(...t) - c; over += c - Math.min(...t); }
  const meter = (a, v) => `<div class="meter">${row(a, pct(v))}<i><b style="transform:scaleX(${v})"></b></i></div>`;
  const rules = Object.entries(model.shown || {}).map(([a, x]) => {
    const u = x.rule, days = u.days.every(Boolean) ? 'every day' : DAYS.filter((_, i) => u.days[i]).join(', ');
    return `<div class="rule">${dot(a)}<div><b>${u.min * u.pct / 100 >= u.cap ? `About ${inr(u.cap)} off` : `About ${u.pct}% off up to ${inr(u.cap)}`}${u.min ? ` above ${inr(u.min)}` : ''}</b><p>${a}, ${days}${u.len < 24 ? `, ${u.start}:00 to ${(u.start + u.len) % 24}:00` : ''}</p><small>Off by ${inr(x.error)} on ${x.n} unseen bills, versus ${inr(x.baseline)} for guessing the usual discount.</small></div></div>`;
  }).join('');
  return `<header class="title"><h1>${!ok ? 'Still learning' : model.learned ? 'The model is earning its place' : 'Simple guessing is ahead'}</h1><p>${!ok ? `${n} of ${MIN_LEARN} bills recorded. Evolution starts at ${MIN_LEARN}.` : model.learned ? 'The evolved blend won its validation round and is making your predictions.' : 'The evolved blend did not clearly win validation, so the simple model is making your predictions.'}</p></header>
${ok ? `<div class="kpi"><div><b>${(r.test * 100).toFixed(1)}%</b><span>Evolved error</span></div><div><b>${(r.plain * 100).toFixed(1)}%</b><span>Simple error</span></div></div><p class="fine">On the ${plural(r.n, 'newest bill')}, held back while testing.</p>` : `<div class="meter big"><i><b style="transform:scaleX(${Math.min(1, n / MIN_LEARN)})"></b></i></div>`}
${model.trace?.length > 1 ? sec('Evolution', line(model.trace, '#5F7CF2', 'Training error by generation', 120) + `<p>Training error fell from ${(model.trace[0] * 100).toFixed(1)}% to ${(model.trace.at(-1) * 100).toFixed(1)}% over ${model.trace.length - 1} generations.</p>`) : ''}
${n >= MIN_LEARN ? sec('Who makes the call', EXPERTS.map((e, i) => meter(e, model.weights[i] / sum)).join('')) : ''}
${model.learned && model.sim && model.weights[0] / sum > 0.05 ? sec('Factors it evolved to use', GENES.map((g, i) => meter(g[0].toUpperCase() + g.slice(1), model.sim.w[i] / Math.max(...model.sim.w, 1e-9)).replace(/<b>[^<]*<\/b><\/div>/, `<b>${model.sim.w[i] ? model.sim.w[i].toFixed(1) : 'Off'}</b></div>`)).join('')) : ''}
${sec('Discount patterns', rules || '<p>None has beaten simple guessing on unseen bills yet, so none is shown.</p>')}
${model.drift.length ? `<p class="note warn"><b>Prices may have changed on ${model.drift.join(', ')}.</b> Add fresh bills.</p>` : ''}
${n ? sec('Final price as a share of food total', APPS.map(a => { const x = model.data.filter(y => y.app === a); return x.length ? `<div class="trend">${row(dot(a) + a, plural(x.length, 'bill'))}${line(x.slice(-30).map(y => y.total / y.ref), TONE[a], `${a}, last ${Math.min(30, x.length)} bills`, 64)}</div>` : ''; }).join('')) : ''}
${sec('How you choose', `<p>${pref.learned ? `From ${pref.n} trade-offs, you act as if a minute is worth ₹${pref.perMin.toFixed(1)}.` : `Not enough evidence yet. It needs 8 comparisons where the cheaper app was slower (you have ${pref.n}), with a mix of choices across apps.`}</p>${real.length ? row('Saved against the priciest', inr(saved)) + row('Paid above the cheapest', inr(over)) : ''}`)}`;
}
const matching = () => [...db.records].sort((a, b) => b.ts - a.ts).filter(r => !find || `${r.restaurant} ${r.app}`.toLowerCase().includes(find.toLowerCase()));
function billList() {
  const rs = matching(); let day = '';
  return (rs.slice(0, 200).map(r => {
    const d = new Date(r.ts).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }), h = d !== day ? `<h2 class="day">${d}</h2>` : ''; day = d;
    return `${h}<details class="app"><summary>${dot(r.app)}<span><b>${esc(r.restaurant)}</b><small>${r.app}${r.chosen ? ', ordered' : ''}</small></span><span class="end"><b>${inr(r.total)}</b>${r.discount > 0 ? `<small>${inr(r.discount)} off</small>` : ''}</span></summary><div>${row('Food', inr(r.itemTotal))}${r.discount == null ? '' : row('Discount', '−' + inr(r.discount)) + row('Fees and taxes', inr(r.total - r.itemTotal + r.discount))}${row('Time', new Date(r.ts).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }))}${r.payment ? row('Payment', esc(r.payment)) : ''}<div class="acts two"><button data-edit="${esc(r.id)}">Edit</button><button class="bad" data-del="${esc(r.id)}">Delete</button></div></div></details>`;
  }).join('') || `<p class="empty">${find ? 'No bills match that search.' : 'Bills you add will appear here.'}</p>`) + (rs.length > 200 ? '<p class="fine">Showing the newest 200. Search to find older ones.</p>' : '');
}
function vHistory() { return `<header class="title"><h1>${plural(db.records.length, 'bill')}</h1></header><label class="f"><span>Search</span><input id="find" type="search" value="${esc(find)}" placeholder="Restaurant or app"></label><div id="bills">${billList()}</div>`; }
function vSettings() {
  return `<header class="title"><h1>Settings</h1></header>`
    + sec('Money and time', `<label class="f money"><span>One minute of waiting is worth</span><input id="pm" type="number" inputmode="decimal" min="0" max="20" step="0.5" value="${db.settings.perMin}"></label>${toggle(`id="auto" ${db.settings.auto ? 'checked' : ''}`, 'Use my learned value once available')}`)
    + sec('Apps near you', APPS.map(a => toggle(`data-on="${a}" ${db.settings.off.includes(a) ? '' : 'checked'}`, dot(a) + a)).join(''))
    + sec('Appearance', `<div class="seg" role="group" aria-label="Theme" style="--k:${['auto', 'light', 'dark'].indexOf(db.settings.theme)}">${[['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']].map(([k, v]) => `<button data-theme-set="${k}" aria-pressed="${db.settings.theme === k}">${v}</button>`).join('')}</div>`)
    + sec('Motion', toggle(`id="motion" ${db.settings.motion ? 'checked' : ''}`, 'Animations') + '<div class="acts"><button data-act="intro">Replay opening</button></div>')
    + sec('Your data', `<p>Stays on this device. Vyanza does not contact any food app. Uninstalling deletes it, so export backups.</p><div class="acts two"><button data-act="export">Export</button><button data-act="import">Import</button></div><input type="file" id="file" hidden><div class="acts"><button class="bad" data-act="wipe">Delete all bills</button></div>`);
}
const calm = () => !db.settings.motion || matchMedia('(prefers-reduced-motion: reduce)').matches;
const sysDark = matchMedia('(prefers-color-scheme: dark)');
function isDark() {
  const t = db.settings.theme;
  if (t !== 'auto') return t === 'dark';
  try { if (window.Phone?.dark) return Phone.dark(); } catch { }
  return sysDark.matches;
}
function paint() {
  const d = isDark(); document.documentElement.dataset.theme = d ? 'dark' : 'light'; tint(!d);
  $('meta[name=theme-color]').content = d ? '#0A0D16' : '#F4F1EB';
  try { window.Phone?.paint?.(d); } catch { }
}
function setTheme(theme, x, y) {
  if (!commit({ settings: { ...db.settings, theme } })) return;
  const y0 = scrollY, apply = () => { paint(); render(); scrollTo(0, y0); }, r = document.documentElement;
  if (!document.startViewTransition || calm()) return apply();
  r.style.setProperty('--x', x + 'px'); r.style.setProperty('--y', y + 'px'); r.classList.add('reveil');
  const v = document.startViewTransition(apply); v.ready?.catch(() => {}); v.finished?.catch(() => {}).finally(() => r.classList.remove('reveil'));
}
window.systemTheme = () => { if (db.settings.theme === 'auto') { paint(); render(); } };
sysDark.addEventListener?.('change', () => window.systemTheme());
function render() {
  document.body.classList.toggle('still', calm()); document.body.dataset.tab = tab;
  $('nav').style.setProperty('--n', Object.keys(TABS).indexOf(tab));
  $$('nav button').forEach(b => b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false'));
  let html; try { html = views[tab](); } catch (e) { html = `<header class="title"><h1>This screen hit a problem</h1><p>${esc(e.message)}. Your bills are safe. Try another tab.</p></header>`; }
  $('#view').innerHTML = (note ? `<div class="note warn">${esc(note)}<div class="acts"><button data-act="note">OK</button></div></div>` : '') + html;
  $('#rests').innerHTML = [...new Set(db.records.map(r => r.restaurant))].slice(-200).map(r => `<option value="${esc(r)}">`).join('');
  if (tab === 'decide') { last ? showResult(false) : showIdle(); }
  if (tab === 'add') { dupOK = false; if (!editing) restoreDraft(); $$('.bill', $('#add')).forEach(sumUp); }
}
function slide(to) {
  const k = Object.keys(TABS); document.documentElement.style.setProperty('--dir', k.indexOf(to) < k.indexOf(tab) ? -1 : 1);
  if (document.startViewTransition && !calm()) { const v = document.startViewTransition(() => go(to)); v.ready?.catch(() => {}); v.finished?.catch(() => {}); } else go(to);
}
function go(t, push = true) {
  if (t !== 'add') editing = null;
  tab = t; if (push) history.pushState({ t }, ''); render(); scrollTo(0, 0);
}

function setPick(app, on) { const b = $(`[data-pick="${app}"]`), f = $(`#add [data-app="${app}"]`); if (b && f) { b.setAttribute('aria-pressed', on); f.hidden = !on; } }
function sumUp(f) {
  const v = k => num($(`[name=${k}]`, f).value), a = v('itemTotal'), t = v('total'), d = v('discount'), e = $('.sum', f);
  if (!(a > 0 && t > 0)) { e.textContent = ''; return; }
  const fees = t - a + (d || 0);
  e.textContent = d == null ? `Fees minus discount: ${inr(t - a)}. Add the discount so it can learn the rule.` : fees < -1 ? 'These don\'t add up: the final amount is lower than food minus discount.' : `Fees and taxes: ${inr(fees)}`;
}
function keepDraft() {
  const f = $('#add'); if (!f || editing) return;
  const bills = {}; for (const s of $$('[data-app]', f)) bills[s.dataset.app] = { on: !s.hidden, v: $$('input', s).map(i => i.type === 'number' ? i.value : i.checked) };
  try { localStorage.setItem(DRAFT, JSON.stringify({ restaurant: f.restaurant.value, when: f.when.value, payment: f.payment.value, rain: f.rain.checked, bills })); } catch { }
}
function restoreDraft() {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT)), f = $('#add'); if (!d || !f) return;
    f.restaurant.value = d.restaurant || ''; if (d.when) f.when.value = d.when; if (PAY.includes(d.payment)) f.payment.value = d.payment; f.rain.checked = !!d.rain;
    for (const s of $$('[data-app]', f)) { const b = d.bills?.[s.dataset.app]; if (!b) continue; setPick(s.dataset.app, !!b.on); $$('input', s).forEach((i, k) => { if (i.type === 'number') i.value = b.v?.[k] ?? ''; else i.checked = !!b.v?.[k]; }); }
  } catch { dropDraft(); }
}
const dropDraft = () => { try { localStorage.removeItem(DRAFT); } catch { } };
function addBills(f) {
  const bad = t => { $('#err').textContent = t; $('#err').scrollIntoView({ block: 'center' }); };
  const ts = +new Date(f.when.value), gid = editing?.groupId || 'g' + Date.now() + Math.random().toString(36).slice(2, 8), out = [], restaurant = f.restaurant.value.trim();
  if (!restaurant) return bad('Enter the restaurant.');
  if (!(ts > 0 && ts <= Date.now() + 6e5)) return bad('Check the time. It cannot be in the future.');
  for (const s of $$('[data-app]', f)) {
    if (s.hidden) continue;
    const v = k => num($(`[name=${k}]`, s).value), app = s.dataset.app, itemTotal = v('itemTotal'), total = v('total'), discount = v('discount'), eta = v('eta');
    if (!(itemTotal > 0 && total > 0)) return bad(`${app}: enter the food total and the final amount.`);
    if (itemTotal > 1e5 || total > 1e5) return bad(`${app}: that amount is too large.`);
    if (discount != null && !(discount >= 0)) return bad(`${app}: the discount cannot be negative.`);
    if (discount != null && total - itemTotal + discount < -1) return bad(`${app}: the final amount is lower than food minus discount. Please check.`);
    if (discount > itemTotal + 500 || total > itemTotal * 3 + 500) return bad(`${app}: those amounts look wrong. Please check.`);
    if (eta != null && !(eta >= 1 && eta <= 240)) return bad(`${app}: delivery minutes should be 1 to 240.`);
    out.push({ id: editing?.id || gid + app, groupId: gid, ts, app, restaurant, payment: f.payment.value, rain: f.rain.checked, itemTotal, total, discount, eta, member: $('[name=member]', s).checked, chosen: $('[name=chosen]', s).checked });
  }
  if (!out.length) return bad('Choose at least one app above.');
  if (!dupOK && store.duplicates(db.records, out).length) { dupOK = true; $('#saveBtn').textContent = 'Save anyway'; return bad('This looks like a bill you already saved. Tap Save anyway if it is different.'); }
  const ids = new Set(out.map(r => r.id)), before = db.records;
  const rest = before.filter(r => !ids.has(r.id)).map(r => editing && r.groupId === gid ? { ...r, ts, restaurant, rain: f.rain.checked, chosen: out[0].chosen ? false : r.chosen } : r);
  if (!commit({ records: [...rest, ...out] })) return;
  const was = editing; editing = null; if (!was) dropDraft();
  buzz(); learn(); go(was ? 'history' : 'add', false);
  toast(was ? 'Changes saved' : `Saved ${plural(out.length, 'bill')}`, () => { if (commit({ records: before })) { learn(); render(); } });
}
function removeBills(keep, text) { const before = db.records; if (commit({ records: keep })) { learn(); render(); toast(text, () => { if (commit({ records: before })) { learn(); render(); } }); } }
function exportBackup() {
  const s = JSON.stringify(db, null, 1);
  if (window.Phone) return Phone.save(s);
  const a = document.createElement('a'), u = URL.createObjectURL(new Blob([s], { type: 'application/json' }));
  a.href = u; a.download = 'vyanza-backup.json'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
}
async function importBackup(file) {
  try {
    if (file.size > 2e7) throw Error('that file is too large');
    const x = store.clean(JSON.parse(await file.text())), ids = new Set(db.records.map(r => r.id)), add = x.records.filter(r => !ids.has(r.id)), before = db.records;
    if (!commit({ records: [...before, ...add] })) return;
    learn(); render(); toast(`Imported ${plural(add.length, 'bill')}`, () => { if (commit({ records: before })) { learn(); render(); } });
  } catch (e) { toast('Import failed: ' + (e instanceof SyntaxError ? 'that file is not a backup' : e.message)); }
}

const acts = {
  undo() { const u = undo; undo = null; $('#toast').classList.remove('on'); u?.(); },
  cancel() { go('history'); }, retry() { learn(); render(); }, note() { note = ''; render(); }, export: exportBackup,
  import() { $('#file').click(); }, intro() { playIntro(); },
  record() { const q = last.q; go('add'); const f = $('#add'); f.restaurant.value = q.restaurant; f.when.value = local(Math.min(q.ts, Date.now())); f.payment.value = q.payment; f.rain.checked = q.rain; keepDraft(); },
  wipe() { if (db.records.length) removeBills([], 'All bills deleted'); },
};
document.addEventListener('submit', e => {
  e.preventDefault(); const f = e.target;
  if (f.id === 'add') return addBills(f);
  last = { q: { restaurant: f.restaurant.value.trim(), ts: +new Date(f.when.value), payment: f.payment.value, rain: f.rain.checked, basket: +f.basket.value }, mem: Object.fromEntries(active().map(a => [a, f['m-' + a].checked])) };
  document.activeElement?.blur(); showResult();
});
document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.tab) { buzz(); if (t.dataset.tab === tab && tab !== 'decide') return; if (t.dataset.tab === tab) last = null; slide(t.dataset.tab); }
  else if (t.dataset.pick) { setPick(t.dataset.pick, t.getAttribute('aria-pressed') !== 'true'); dupOK = false; buzz(); keepDraft(); }
  else if (t.dataset.del) removeBills(db.records.filter(r => r.id !== t.dataset.del), 'Bill deleted');
  else if (t.dataset.edit) { editing = db.records.find(r => r.id === t.dataset.edit) || null; if (editing) go('add'); }
  else if (t.dataset.themeSet) { buzz(); const b = t.getBoundingClientRect(); setTheme(t.dataset.themeSet, b.left + b.width / 2, b.top + b.height / 2); }
  else if (t.id === 'flip') { buzz(); const b = t.getBoundingClientRect(); setTheme(isDark() ? 'light' : 'dark', b.left + b.width / 2, b.top + b.height / 2); }
  else acts[t.dataset.act]?.();
});
document.addEventListener('input', e => {
  if (e.target.id === 'budget') return moveBudget(curves);
  if (e.target.id === 'find') { find = e.target.value; $('#bills').innerHTML = billList(); return; }
  const f = e.target.closest('#add'); if (!f) return;
  dupOK = false; $('#saveBtn').textContent = editing ? 'Save changes' : 'Save bill'; $('#err').textContent = '';
  const b = e.target.closest('.bill'); if (b) sumUp(b); keepDraft();
});
document.addEventListener('change', e => {
  const t = e.target, set = s => commit({ settings: { ...db.settings, ...s } });
  if (t.id === 'pm') { set({ perMin: Math.max(0, Math.min(20, +t.value || 0)) }); t.value = db.settings.perMin; }
  if (t.id === 'auto') set({ auto: t.checked });
  if (t.id === 'motion') { set({ motion: t.checked }); document.body.classList.toggle('still', calm()); }
  if (t.dataset.on) set({ off: APPS.filter(a => !$(`[data-on="${a}"]`).checked) });
  if (t.id === 'file' && t.files[0]) importBackup(t.files[0]);
});
addEventListener('popstate', e => go(e.state?.t || 'decide', false));
addEventListener('error', () => toast('Something went wrong. Your saved bills are safe.'));
addEventListener('unhandledrejection', () => toast('Something went wrong. Your saved bills are safe.'));
window.toast = t => toast(t);

$('nav').innerHTML = Object.entries(TABS).map(([k, v]) => `<button data-tab="${k}"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-${k}"/></svg><span>${v}</span></button>`).join('');
history.replaceState({ t: 'decide' }, '');
paint(); startWorker(); render();
let seen = true; try { seen = !!localStorage.getItem(SEEN); localStorage.setItem(SEEN, '1'); } catch { }
document.documentElement.classList.remove('boot');
if (!seen && !calm()) playIntro().then(learn); else learn();
