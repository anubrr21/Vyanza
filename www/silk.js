const VS = `precision highp float;attribute vec2 p;uniform mat4 V;uniform float t,k,wide,m1,m2,grow,amp;varying vec3 N,W;varying vec2 U;
vec3 silk(float u){float x=(u-.5)*10.;return vec3(x,(k-1.5)*.34*amp+amp*(sin(x*.62+t*.55+k*.9)*.62+sin(x*1.35-t*.42+k*1.7)*.2),cos(x*.5+t*.4+k*1.4)*.9);}
vec3 braid(float u){float x=(u-.5)*8.,a=x*1.55-t*1.7+k*1.5708,r=.62*(1.-pow(abs(u-.5)*2.,3.)*.75);return vec3(x,cos(a)*r,sin(a)*r);}
vec3 mark(float u){float o=k<.5?-1.16:k<1.5?-.44:k<2.5?.44:1.16,s=sign(o),e=1.-u;return vec3(o*pow(e,1.08)+s*.03*e,1.15-2.35*u,abs(o)>1.?-.05:.05);}
vec3 at(float u){return mix(mix(silk(u),braid(u),m1),mark(clamp(u,0.,1.)),m2);}
void main(){float u=p.x*grow+.5*(1.-grow);vec3 c=at(u),T=normalize(at(min(u+.004,1.))-at(max(u-.004,0.))+vec3(1e-5));
float tw=mix(mix(sin(u*5.+t*.5+k)*.75+.5,u*9.-t*1.2+k*1.57,m1),0.,m2);
vec3 B=normalize(cross(T,vec3(0.,0.,1.))+vec3(0.,1e-4,0.)),Z=normalize(cross(B,T)),A=B*cos(tw)+Z*sin(tw);
float taper=mix(pow(max(0.,sin(p.x*3.14159)),.55),mix(1.,.2,p.x),m2);
W=c+A*p.y*wide*taper;N=normalize(cross(T,A));U=p;gl_Position=V*vec4(W,1.);}`;
const FS = `precision highp float;varying vec3 N,W;varying vec2 U;uniform vec3 eye,col;uniform float alpha,soft,hue;
void main(){vec3 v=normalize(eye-W),n=normalize(N);float f=abs(dot(n,v)),r=pow(1.-f,2.2),y=abs(U.y);
float edge=1.-smoothstep(mix(.82,0.,soft),1.,y),thread=.88+.12*sin(U.y*34.+U.x*9.);
vec3 film=.5+.5*cos(6.2832*(vec3(0.,.18,.42)+f*.85+U.x*.35+hue));
vec3 c=col*(.30+.62*f)*mix(thread,1.,soft)+mix(col,film,.55)*r*.75+vec3(1.,.95,.88)*pow(max(0.,dot(reflect(-v,n),normalize(vec3(-.35,.75,.55)))),26.)*.5;
float a=edge*alpha*mix(1.,smoothstep(0.,.3,U.x)*smoothstep(1.,.7,U.x),soft);gl_FragColor=vec4(c*a,a*mix(.82,0.,soft));}`;
const PVS = `precision highp float;attribute vec2 p;uniform mat4 V;uniform float t,px,pull;varying float A;
void main(){float i=p.x,h=p.y;vec3 d=vec3(sin(i*12.9898)*5.5,cos(i*78.233)*4.5,sin(i*37.719)*3.);d.xy+=vec2(sin(t*.3+i),cos(t*.25+i*1.7))*.3;
gl_Position=V*vec4(mix(d,d*.12,pull*(.4+.6*h)),1.);gl_PointSize=(.012+.03*h)*px/gl_Position.w;A=(.25+.75*abs(sin(t*.8+i*3.)))*(1.-pull*.85);}`;
const PFS = `precision mediump float;varying float A;uniform float alpha;void main(){float d=length(gl_PointCoord-.5)*2.;float a=smoothstep(1.,0.,d)*A*alpha;gl_FragColor=vec4(vec3(1.,.86,.72)*a,0.);}`;

export const TONE = { Swiggy: '#FF9A52', Zomato: '#FF5577', Toing: '#F3CE66', Ownly: '#62DDB2' };
const DARK = { ...TONE }, LIGHT = { Swiggy: '#E8681A', Zomato: '#D42A55', Toing: '#B98A10', Ownly: '#138A66' };
const SEG = 220, ROWS = 8, parse = () => Object.values(TONE).map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255));
let COLORS = parse(), light = false;
export function tint(isLight) { light = isLight; Object.assign(TONE, isLight ? LIGHT : DARK); COLORS = parse(); }
const unit = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function camera(eye, at, fov, asp) {
  const f = 1 / Math.tan(fov / 2), z = unit(eye.map((x, i) => x - at[i])), x = unit(cross([0, 1, 0], z)), y = cross(z, x);
  const P = [f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, -1.00401, -1, 0, 0, -0.2004, 0];
  const M = [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1];
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += P[k * 4 + r] * M[c * 4 + k];
  return o;
}

export function silk(cv) {
  const gl = cv.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true });
  if (!gl) return null;
  const prog = (a, b) => {
    const p = gl.createProgram();
    for (const [k, s] of [[gl.VERTEX_SHADER, a], [gl.FRAGMENT_SHADER, b]]) {
      const x = gl.createShader(k); gl.shaderSource(x, s); gl.compileShader(x);
      if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x) || 'shader');
      gl.attachShader(p, x);
    }
    gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error('link');
    const u = {};
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  };
  let R, D;
  try { R = prog(VS, FS); D = prog(PVS, PFS); } catch (e) { console.warn(e.message); return null; }
  const v = [], ix = [], dust = [];
  for (let i = 0; i <= SEG; i++) for (let j = 0; j <= ROWS; j++) v.push(i / SEG, j / ROWS * 2 - 1);
  for (let i = 0; i < SEG; i++) for (let j = 0; j < ROWS; j++) { const a = i * (ROWS + 1) + j, b = a + ROWS + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); }
  for (let i = 0; i < 160; i++) dust.push(i, (i * 0.618) % 1);
  const fill = (type, data) => { const b = gl.createBuffer(); gl.bindBuffer(type, b); gl.bufferData(type, data, gl.STATIC_DRAW); return b; };
  const vb = fill(gl.ARRAY_BUFFER, new Float32Array(v)), pb = fill(gl.ARRAY_BUFFER, new Float32Array(dust)), ib = fill(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix));
  gl.enableVertexAttribArray(0); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
  let dpr = Math.min(2, window.devicePixelRatio || 1), prev = 0, lag = 0;
  return {
    gl,
    draw(o, now) {
      if (now) { if (prev && now - prev > 24 && now - prev < 200) lag++; else lag = Math.max(0, lag - 0.25); if (lag > 12 && dpr > 0.8) { dpr *= 0.75; lag = 0; } }
      prev = now;
      const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
      const pw = Math.round(w * dpr), ph = Math.round(h * dpr); if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
      gl.viewport(0, 0, pw, ph); gl.clear(gl.COLOR_BUFFER_BIT);
      const V = camera(o.eye, o.at || [0, 0, 0], o.fov || 0.8, w / h);
      if (o.dust) {
        gl.useProgram(D.p); gl.bindBuffer(gl.ARRAY_BUFFER, pb); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.uniformMatrix4fv(D.u.V, false, V); gl.uniform1f(D.u.t, o.t); gl.uniform1f(D.u.px, ph); gl.uniform1f(D.u.pull, o.pull || 0); gl.uniform1f(D.u.alpha, o.dust);
        gl.drawArrays(gl.POINTS, 0, 160);
      }
      gl.useProgram(R.p); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.uniformMatrix4fv(R.u.V, false, V); gl.uniform3fv(R.u.eye, o.eye); gl.uniform1f(R.u.hue, o.t * 0.02);
      for (const k of ['t', 'm1', 'm2', 'grow', 'amp']) gl.uniform1f(R.u[k], o[k]);
      for (const glow of [1, 0]) for (const i of [0, 3, 1, 2]) {
        const p = o.power[i]; if (p < 0.005) continue;
        gl.uniform1f(R.u.k, i); gl.uniform3fv(R.u.col, COLORS[i]); gl.uniform1f(R.u.soft, glow);
        gl.uniform1f(R.u.wide, o.wide * (glow ? 3.4 : 1) * (0.3 + 0.7 * Math.min(1, p))); gl.uniform1f(R.u.alpha, glow ? (light ? 0 : 0.13) * o.glow * p : Math.min(1, 0.2 + p * 0.8));
        gl.drawElements(gl.TRIANGLES, ix.length, gl.UNSIGNED_SHORT, 0);
      }
    },
  };
}

export function hero() {
  const cv = document.createElement('canvas'), s = silk(cv);
  if (!s) return null;
  let px = 0, py = 0, ex = 0, ey = 0, power = [0, 0, 0, 0], cur = [0, 0, 0, 0], raf = 0, still = false, seen = true, lost = false, frames = 0, last = 0, skip = false;
  const frame = now => {
    raf = 0; skip = !skip && frames > 240;
    if (!skip || still) {
      const dt = Math.min(0.06, last ? (now - last) / 1000 : 0.016); last = now;
      cur = cur.map((c, i) => c + (power[i] - c) * (still ? 1 : 1 - Math.exp(-dt * 3)));
      ex += (px - ex) * Math.min(1, dt * 4); ey += (py - ey) * Math.min(1, dt * 4);
      s.draw({ t: still ? 4 : now / 1000, m1: 0, m2: 0, grow: 1, amp: 0.8, wide: 0.42, at: [0, -0.55, 0], power: cur, eye: [ex * 2.6, ey * 1.5, 5.6 - Math.hypot(ex, ey) * 0.7], fov: 0.72, glow: 0.8 }, frames < 240 ? now : 0);
    }
    frames++; go();
  };
  const go = () => { if (!raf && !lost && seen && !document.hidden && cv.isConnected && !(still && frames > 3)) raf = requestAnimationFrame(frame); };
  addEventListener('pointermove', e => { if (still || !seen || !cv.isConnected) return; const r = cv.getBoundingClientRect(); if (e.clientY > r.bottom) return; px = e.clientX / innerWidth * 2 - 1; py = 1 - (e.clientY - r.top) / r.height * 2; frames = 0; go(); }, { passive: true });
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { px = py = 0; }, { passive: true });
  const wake = () => { frames = 0; last = 0; go(); };
  document.addEventListener('visibilitychange', wake); addEventListener('resize', wake);
  if (window.IntersectionObserver) new IntersectionObserver(e => { seen = e.at(-1).isIntersecting; if (seen) wake(); }).observe(cv);
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; cv.hidden = true; });
  return { set(host, p, quiet) { power = p; still = quiet; if (cv.parentNode !== host) host.prepend(cv); wake(); } };
}
