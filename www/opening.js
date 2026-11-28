import { silk } from './silk.js';

const TOTAL = 4800;
const ease = t => { t = Math.max(0, Math.min(1, t)); return t * t * t * (t * (t * 6 - 15) + 10); };
const span = (t, a, b) => ease((t - a) / (b - a)), lerp = (a, b, k) => a + (b - a) * k;
let playing = null;

export function playIntro() {
  return playing ||= new Promise(resolve => {
    const box = document.createElement('div');
    box.id = 'film'; box.tabIndex = 0; box.setAttribute('role', 'button'); box.setAttribute('aria-label', 'Skip opening animation');
    box.innerHTML = `<canvas></canvas><i class="flare"></i><div class="word" aria-hidden="true">${[...'Vyanza'].map((c, i) => `<span><b style="--i:${i}">${c}</b></span>`).join('')}</div><p aria-hidden="true">Four apps. One answer.</p>`;
    document.body.append(box); document.body.classList.add('filming');
    let s = null, start = 0, ended = false;
    const finish = () => {
      if (ended) return;
      ended = true; clearTimeout(guard); document.body.classList.remove('filming', 'reveal'); box.remove();
      try { s?.gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch { }
      playing = null; resolve();
    };
    const guard = setTimeout(finish, TOTAL + 1500);
    box.onclick = finish; box.onkeydown = finish; box.focus({ preventScroll: true });
    try { s = silk(box.firstChild); } catch { s = null; }
    if (!s) box.classList.add('plain');
    const frame = now => {
      if (ended) return;
      start ||= now; const ms = now - start;
      if (ms >= TOTAL) return finish();
      box.classList.toggle('lit', ms > 2950); box.classList.toggle('named', ms > 3050); document.body.classList.toggle('reveal', ms > 4250);
      const m1 = span(ms, 900, 2200), m2 = span(ms, 2050, 3250), back = Math.max(1, 0.62 * innerHeight / innerWidth), a = (1 - m2) * Math.sin(ms / 1700) * 0.7;
      const d = lerp(lerp(3.6, 6.4, span(ms, 0, 1900)), 6.2 * back, m2);
      if (s) try {
        s.draw({
          t: 1 + ms / 1000 * 1.35, m1, m2, amp: 1, grow: lerp(0.02, 1, span(ms, 60, 1250)), wide: lerp(lerp(0.5, 0.3, m1), 0.25, m2),
          power: [0, 1, 2, 3].map(i => span(ms, 60 + i * 130, 800 + i * 130)), eye: [Math.sin(a) * d, lerp(0.9, 0, m2) * Math.cos(ms / 2100), Math.cos(a) * d], at: [0, lerp(0, -0.45, m2), 0], fov: 0.8,
          glow: lerp(1.5, 1, m1) + 1.6 * Math.exp(-(((ms - 3150) / 230) ** 2)), dust: 0.7 * span(ms, 100, 900) * (1 - span(ms, 4000, 4500)), pull: span(ms, 1900, 3200),
        }, ms > 300 ? now : 0);
      } catch { s = null; }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}
