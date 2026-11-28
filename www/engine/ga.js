export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = x => Math.max(0, Math.min(1, x));
const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

export function evolve({ size, cost, seeds = [], pop = 36, gens = 40, patience = 12, seed = 7 }) {
  const r = rng(seed);
  const fresh = () => Array.from({ length: size }, r);
  const score = g => ({ g, c: cost(g) });
  let P = [...seeds.map(s => s.slice()), ...Array.from({ length: pop }, fresh)].slice(0, pop).map(score);
  P.sort((a, b) => a.c - b.c);
  const trace = [P[0].c];
  let sigma = 0.15, stale = 0;
  const pick = () => {
    let best = P[Math.floor(r() * P.length)];
    for (let i = 0; i < 2; i++) { const x = P[Math.floor(r() * P.length)]; if (x.c < best.c) best = x; }
    return best.g;
  };
  for (let k = 0; k < gens && stale < patience; k++) {
    const next = P.slice(0, 2);
    const immigrants = stale > 5 ? Math.ceil(pop * 0.2) : 1;
    for (let i = 0; i < immigrants; i++) next.push(score(fresh()));
    while (next.length < pop) {
      const a = pick(), b = pick();
      next.push(score(a.map((x, i) => {
        const lo = Math.min(x, b[i]), d = Math.abs(x - b[i]);
        let v = lo - 0.3 * d + r() * 1.6 * d;
        if (r() < 0.25) v += gauss(r) * sigma;
        return clamp(v);
      })));
    }
    next.sort((a, b) => a.c - b.c);
    const improved = P[0].c - next[0].c > 1e-9;
    stale = improved ? 0 : stale + 1;
    sigma = Math.max(0.03, Math.min(0.35, sigma * (improved ? 0.94 : 1.15)));
    P = next;
    trace.push(P[0].c);
  }
  return { genes: P[0].g, cost: P[0].c, trace };
}
