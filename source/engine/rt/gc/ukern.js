






const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`ukern: missing ${a.slice(0, 50)}`); return s.replace(a, () => b); };

export const UKERN = {
  uk: 1.0, ukK: 5.0, ukAcross: 1.2, ukLawn: 0.9,
  ukConf: 0.75, ukDamp: 0.3, ukLen: 14, ukSwayLen: 5,
  ukBox: 1.8, ukHold: 0.25, ukPad: 0.3, ukFix: 0.01,
  ukSway: 0.25, ukFollow: 0.5, ukSwayK: 1.4, ukSwayLobe: 0.35,
};
const FLOOR = 0.05;
const AT = 17;
export const UK_ROWS = AT + 5;

const ROWS = `  uk0: vec4f,   // turf at rest: x strength, y kernel falloff, z its factor across, w on lawn
  uk1: vec4f,   // x confidence weighting, y damping of outliers, z history length, w under sway
  uk2: vec4f,   // x width of the box, y lean to the box, z margin, w fixed margin
  uk3: vec4f,   // x sway (px) at full effect, y share of sway followed, z kernel factor and w lobe under sway
  uk4: vec4f,   // xy mean sample weight on blades and lawn
`;

const halton = (i, b) => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r; };

export function fillUkern(U, t, rx, ry, on = true) {
  const o = AT * 4, v = (k) => t[k] ?? UKERN[k];
  Object.keys(UKERN).forEach((k, i) => { U[o + i] = v(k); });
  U[o] = on ? Math.min(1, Math.max(0, v('uk'))) : 0;
  U[o + 12] = Math.max(0.02, v('ukSway'));
  const mean = (k) => {
    let s = 0;
    for (let i = 1; i <= 256; i++) {
      const x = (halton(i, 2) - 0.5) * rx, y = (halton(i, 3) - 0.5) * ry;
      s += Math.max(FLOOR, 2 ** (-k * (v('ukAcross') * x * x + y * y)));
    }
    return Math.max(s / 256, 1e-3);
  };
  U[o + 16] = mean(v('ukK')); U[o + 17] = mean(v('ukK') * v('ukLawn'));
  return U;
}

function over(s, name, f) {
  const m = new RegExp(`\\b(let|var) ${name} = `).exec(s.slice(s.indexOf('@fragment')));
  if (!m) throw new Error(`ukern: missing ${name}`);
  const i = s.indexOf('@fragment') + m.index, j = s.indexOf(';', i);
  return s.slice(0, i) + `${m[0]}${f(s.slice(i + m[0].length, j))}` + s.slice(j);
}

export function ukern(src) {
  let s = src;
  const i = s.indexOf('struct Up2U {'), j = i < 0 ? -1 : s.indexOf('};', i);
  if (j < 0) throw new Error('ukern: unknown resolve');
  const rows = (s.slice(i, j).match(/: vec4f,/g) ?? []).length;
  if (rows !== AT - 1 && rows !== AT) throw new Error('ukern: uniform block has another size');
  s = `${s.slice(0, j)}${rows < AT ? '  ukSpare: vec4f,\n' : ''}${ROWS}${s.slice(j)}`;
  const dry = /var<private> rtaaWet: bool;/.test(s) ? ' && !rtaaWet' : '';

  s = swap(s, '  let uv = i.uv + vel;', `  var uk = 0.0; var ukGo = vec2f(0.0); var ukSway = 0.0; var ukK = 0.0; var ukMean = 1.0;
  if (up2.uk0.x > 0.0 && cls == RTAA_WORLD${dry} && select(fam == 2u && up2.t.w > 0.0, up2.t.z > 0.0, fam == 3u)) {
    let was = (rtaaU.toPrev * vp).xyw;
    let cam = was.xy / max(was.z, 1e-5) * vec2f(0.5, -0.5) + 0.5 - at;
    let camS = length(cam * rtaaU.size.xy);
    if (was.z > 0.0 && camS < up2.t.y && up2Turf(zp)) {
      uk = up2.uk0.x * (1.0 - saturate((camS - up2.r.z) / max(up2.t.y - up2.r.z, 1e-3)));
      let sway = (vel - cam) * rtaaU.size.xy; let sp = length(sway);
      ukSway = smoothstep(0.0, up2.uk3.x, sp);
      let blade = fam == 3u;
      let sk = mix(1.0, up2.uk3.z, ukSway);
      ukK = up2.uk0.y * select(up2.uk0.w, 1.0, blade) * sk; ukMean = max(select(up2.uk4.y, up2.uk4.x, blade) / sk, ${FLOOR});
      // Very fast sway is more likely a stray vector than wind.
      ukGo = select(vec2f(0.0), sway * up2.uk3.y * (1.0 - smoothstep(1.0, 3.0, sp)), sp > 0.02);
      ukGo = mix(vel * rtaaU.size.xy, ukGo, uk) * rtaaU.size.zw;
    }
  }
  let uv = i.uv + select(vel, ukGo, uk > 0.0);`);

  s = over(s, 'rx', (e) => `select(${e}, up2.ratio.xy * up2.ratio.xy * vec2f(up2.uk0.z, 1.0) * ukK * mix(up2.r.w, 1.0, saturate(age / 6.0)), uk > 0.0)`);
  s = over(s, 'moving', (e) => `select(${e}, select(0.0, 1.0, any(ukGo != vec2f(0.0))), uk > 0.0)`);
  s = over(s, 'go', (e) => `(${e}) * (1.0 - uk)`);
  s = over(s, 'c', (e) => `mix(${e}, clamp(narrowC + (narrowC - mean) * up2.uk3.w * ukSway, lo, hi), uk)`);
  s = over(s, 'trust', (e) => {
    return `ukTrust(${e}, uk, conf, ukMean, c.x - hc.x, dev.x, age)`;
  });
  const ti = s.search(/(let|var) trust = /), tj = s.indexOf(';', ti) + 1;
  const trust = s.slice(ti, tj);
  s = s.slice(0, ti) + s.slice(tj);
  const si = s.search(/(let|var) stray = /);
  if (si < ti || /\btrust\b/.test(s.slice(ti, si))) throw new Error('ukern: trust is read early');
  s = `${s.slice(0, si)}${trust}\n  ${s.slice(si)}`;

  s = swap(s, '  var hc = clamp(h, blo, bhi);', `  var hc = clamp(h, blo, bhi);
  if (uk > 0.0) {
    let room2 = ((hi - lo) * up2.uk2.z + up2.uk2.w) * mix(1.0, up2.x.z, passing);
    let reach = dev * up2.uk2.x;
    hc = clamp(h, mix(blo, mix(lo - room2, max(lo, mean - reach), up2.uk2.y), uk), mix(bhi, mix(hi + room2, min(hi, mean + reach), up2.uk2.y), uk));
  }`);
  s = over(s, 'still', (e) => `mix(${e}, mix(up2.uk1.z, up2.uk1.w, ukSway), uk)`);
  if (s.includes('    q = clamp(round(clamp(detail,')) s = swap(s, '    q = clamp(round(clamp(detail,', '    detail *= 1.0 - uk;\n    q = clamp(round(clamp(detail,');

  return swap(s, '@fragment fn fs(', `fn ukTrust(was: f32, uk: f32, conf: f32, mean: f32, off: f32, dev: f32, age: f32) -> f32 {
  if (uk <= 0.0) { return was; }
  let w = mix(1.0, max(conf, ${FLOOR}) / mean, up2.uk1.x);
  return mix(was, w / (1.0 + up2.uk1.y * abs(off) / (dev + 0.01) * saturate(age * 0.25)), uk);
}
@fragment fn fs(`);
}

export function ukernLane(app, live, owner) {
  const state = (owner.turf = { on: false, why: '' });
  let changed = () => {};
  const sw = app.switch('gc-up2-turf', () => { if (L.ready) { sync(); changed(); } });
  const sync = () => { state.on = sw.on; state.why = sw.on ? '' : 'off'; };
  const L = {
    ready: false,
    get on() { return L.ready && sw.on; },
    build(full, lean) {
      try { const r = [ukern(full), ukern(lean)]; L.ready = true; sync(); return r; } catch (e) { state.why = String(e?.message ?? e).slice(0, 200); return [full, lean]; }
    },
    watch(fn) { changed = fn; },
  };
  if (!sw.on && !live) { state.why = 'off'; return null; }
  state.why = 'needs gc-up2';
  return L;
}
