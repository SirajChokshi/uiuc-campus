import type { Any } from './api.ts';
import { Hooks } from './doorlight-hooks.ts';
import { tap } from './envlink-tap.ts';



const RIG = ['q', 'atmo', 'sky', 'sun', 'fx', 'post'] as const;
const OWN = ['inside', 'shell', 'open', 'eased', 'building', 'adapt', 'within', 'glare', 'ambL', 'wantAmb', 'lampLevel', 'key', 'flash', 'nightV'] as const;
const EVERY = 0.25;
const STILL = { value: 0, step: () => false, blend: () => {} };

const c3 = (o: number[], v: ArrayLike<number>) => { o[0] = v[0]; o[1] = v[1]; o[2] = v[2]; };
const v3 = (o: number[], v: { x: number; y: number; z: number }) => { o[0] = v.x; o[1] = v.y; o[2] = v.z; };
const copy = (to: Any, from: Any) => { for (const k in from) if (Array.isArray(from[k])) c3((to[k] ??= [0, 0, 0]), from[k]); else to[k] = from[k]; };

function keep(...sets: Any[]) {
  const saved: [Any, Any][] = [];
  for (const s of sets) for (const k in s ?? {}) {
    const u = s[k];
    if (!u || !('value' in u)) continue;
    saved.push([u, typeof u.value === 'object' && u.value?.clone ? u.value.clone() : u.value]);
  }
  return () => { for (const [u, v] of saved) if (typeof v === 'object' && v) u.value.copy(v); else u.value = v; };
}

export class OutdoorLink {
  readonly stats = { frames: 0, solves: 0 };
  private env: Any;
  private link: Any;
  private solve: () => void;
  private hooks = new Hooks();
  private G: Any = {};
  private age = 0;
  private hour = NaN;
  private glare = 0;
  private hide: (l: Any) => boolean;

  constructor(env: Any, link: Any, solve: () => void, hide: (l: Any) => boolean) { this.env = env; this.link = link; this.solve = solve; this.hide = hide; }

  start() {
    const L = this.link, env = this.env;
    if (this.hooks.on || typeof L?.feed !== 'function') return;
    this.hour = NaN; this.age = 0;
    this.glare = env.inside ? 0 : env.glare ?? 0;
    copy(this.G, L.game);
    this.hooks.wrap(L, 'feed', (was: Any) => (l: Any, dt: number) => {
      if (!env.within) return was(l, dt);
      const on = this.unseen(() => was(l, dt));
      if (!on) { this.fed = false; return on; }
      this.age -= dt;
      if (l.snap || !this.fed || !(Math.abs(env.time - this.hour) < 0.05) || this.age <= 0 || env.fast || env.bolt?.flash > 0) this.refresh();
      l.indoors = false;
      copy(l.game, this.G);
      this.stats.frames++;
      this.fed = true;
      return on;
    });
    const O = env.movers?.outside;
    this.hooks.wrap(O, 'solve', (was: Any) => (st: Any) => {
      was(st);
      if (this.fed && env.within && L.active) copy(L.game, this.G);
    });
  }
  private fed = false;
  stop() { this.hooks.off(); this.fed = false; }

  private unseen<T>(run: () => T): T {
    const P = (tap.to as Any)?.placed;
    if (!P) return run();
    const around = P.around;
    P.around = (x: number, z: number, r: number, each: (l: Any) => void) => around(x, z, r, (l: Any) => { if (!this.hide(l)) each(l); });
    try { return run(); } finally { P.around = around; }
  }

  refresh() {
    const env = this.env, o = env.aside, O = env.movers?.outside;
    if (!env.within || !o) return;
    this.age = EVERY; this.hour = env.time; this.stats.solves++;
    const h = env.host, st = h.state, R = env.room, G = this.G, U = env.uniforms;
    const mine = [...RIG, ...OWN].map((k) => env[k]), host = [h.preset, h.atmo, h.sky, h.sun, h.post];
    const state = { ...st }, key = st.keyDir.clone();
    const back = keep(U, env.surf, { a: R.ambient, d: R.day, dd: R.dayDir, on: R.on, leak: R.sunLeak }, env.precip?.u);
    const was = O.solve;
    let got = false;
    const take = (s: Any) => {
      got = true;
      v3((G.keyDir ??= [0, 0, 0]), s.keyDir);
      c3((G.light ??= [0, 0, 0]), s.direct); c3((G.sky ??= [0, 0, 0]), s.skyLight); c3((G.fog ??= [0, 0, 0]), s.fog); c3((G.ground ??= [0, 0, 0]), s.ground);
      G.ambient = s.ambient; v3((G.fill ??= [0, 0, 0]), U.ambientColor.value);
      const D = env.daylight;
      G.daylight = D.level; (G.daylightColor ??= [0, 0, 0]); G.daylightColor[0] = D.color.r; G.daylightColor[1] = D.color.g; G.daylightColor[2] = D.color.b;
      G.exposure = env.movers.u.exposure.value;
    };
    try {
      for (const k of RIG) env[k] = o[k];
      Object.assign(h, { preset: o.q, atmo: o.atmo, sky: o.sky, sun: o.sun, post: o.post });
      Object.assign(env, { inside: false, shell: false, open: false, eased: false, building: null, adapt: STILL, within: false, glare: this.glare });
      O.solve = (s: Any) => { take(s); was?.(s); };
      this.solve();
      if (!got) take(st);
    } finally {
      O.solve = was;
      [...RIG, ...OWN].forEach((k, i) => { env[k] = mine[i]; });
      [h.preset, h.atmo, h.sky, h.sun, h.post] = host;
      Object.assign(st, state); st.keyDir.copy(key);
      back();
    }
  }
}
