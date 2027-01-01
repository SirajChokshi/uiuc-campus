import * as THREE from 'three/webgpu';
import type { Ctx } from '../core/types.ts';
import type { Any } from './api.ts';
import { placeOf, type Occupy } from './doorlight-place.ts';



const NEAR = 16, FAR = 26;
const EVERY = 0.3;

type Clear = (ax: number, y: number, az: number, bx: number, bz: number) => boolean;

export function walled(ctx: Ctx, clear: Clear | undefined, run: () => void) {
  const ph: Any = ctx.physics;
  if (!clear || typeof ph?.raycast !== 'function') { run(); return; }
  const own = Object.hasOwn(ph, 'raycast'), cast = ph.raycast;
  ph.raycast = (o: Any, dir: Any, len: number, ...rest: Any[]) => (dir.y === 0 ? (clear(o.x, o.y, o.z, o.x + dir.x * len, o.z + dir.z * len) ? null : { distance: len / 2 }) : cast.call(ph, o, dir, len, ...rest));
  try { run(); } finally { if (own) ph.raycast = cast; else delete ph.raycast; }
}

export interface Keeper {
  hold(fx: { names: string[]; features: Any[] }): void;
  release(): void;
}

interface Ahead { door: Any; hero: Any; load: Any; place: Occupy; at: THREE.Vector3; done: boolean; idle: number }

const far = (d: Any, p: { x: number; z: number }) => Math.hypot(d.at.x - p.x, d.at.z - p.z);

export function choose(list: readonly Any[], p: { x: number; y: number; z: number }, had: Any | null): Any | null {
  const ok = (d: Any) => {
    const load = d?.hero?.got;
    if (!load || d.hero.here || Math.abs(d.at.y - p.y) >= 6) return false;
    return !load.parts || typeof load.parts.holds !== 'function' || !!load.parts.holds(d.exit?.inside?.level);
  };
  let best: Any = null, bd = NEAR;
  for (const d of list) { if (!ok(d)) continue; const r = far(d, p); if (r < bd) { bd = r; best = d; } }
  if (had && ok(had) && far(had, p) < FAR && (!best || (best.hero === had.hero && best.exit?.inside?.level === had.exit?.inside?.level) || far(had, p) < bd + 3)) return had;
  return best;
}

export class BounceAhead {
  readonly stats = { built: 0, adopted: 0, ms: 0, worst: 0, now: '' };
  private ctx: Ctx;
  private env: Any;
  private keep: Keeper;
  private now: Ahead | null = null;
  private wait = 0;
  private key = new THREE.Vector3();
  private f: Any = { dt: 0, index: 0, width: 1, height: 1, snap: false, groundY: 0, prevViewProj: new THREE.Matrix4() };

  constructor(ctx: Ctx, env: Any, keep: Keeper) { this.ctx = ctx; this.env = env; this.keep = keep; }

  private get fx(): { names: string[]; features: Any[] } | null { return this.env.indoor?.rig.fx ?? null; }
  private feature(): Any { const fx = this.fx; return fx?.features[fx.names.indexOf('roomsbounce')] ?? null; }

  tick(dt: number) {
    const env = this.env, I: Any = this.ctx.services.interiors, pl: Any = this.ctx.services.player;
    if (env.within || I?.inside || !pl || pl.mode !== 'foot' || pl.vehicle) { if (this.now) this.end(); return; }
    const W = I?.walkIn;
    if (!W || typeof W.near !== 'function' || !env.host.shared.roomsbounce || !this.feature()) return;
    if ((this.wait -= dt) <= 0) { this.wait = EVERY; this.look(W.now?.door ? [W.now.door] : W.near() ?? [], pl.position); }
    const A = this.now;
    if (!A) return;
    if (A.hero.got !== A.load) { this.end(); return; }
    if (A.done) return;
    const t0 = performance.now(), api = env.host.shared.roomsbounce;
    this.f.dt = Math.max(dt, 1 / 120);
    this.run(A);
    const took = performance.now() - t0;
    this.stats.ms += took; this.stats.worst = Math.max(this.stats.worst, took);
    if (api.active?.()) { A.done = true; this.stats.built++; }
    else if (!api.volume?.() && ++A.idle > 2) A.done = true;
  }

  private look(list: readonly Any[], p: THREE.Vector3) {
    const d = choose(list, p, this.now?.door ?? null);
    if (d === (this.now?.door ?? null) && (!d || d.hero.got === this.now!.load)) return;
    if (this.now) this.end();
    if (!d) return;
    const at = new THREE.Vector3(d.at.x - d.nx * 0.6, d.in?.y ?? d.at.y, d.at.z - d.nz * 0.6);
    const place = placeOf(this.ctx, d.hero, at, d.exit?.inside?.level);
    if (!place) return;
    this.now = { door: d, hero: d.hero, load: d.hero.got, place, at, done: false, idle: 0 };
    this.stats.now = d.hero.spec.id;
    this.keep.hold(this.fx!);
  }

  private run(A: Ahead) {
    const env = this.env, h = env.host, st = h.state, I: Any = this.ctx.services.interiors, P = A.place, f = this.feature();
    const cam = this.ctx.camera.position, c0 = cam.clone(), k0 = st.keyDir.clone(), l0 = h.shared.doorLight;
    const s0 = [st.indoors, st.shell, st.building], was = [I.inside, I.floor];
    const given: [string, PropertyDescriptor | undefined][] = [];
    for (const [k, v] of [['heroGrade', P.heroGrade], ['authoredSurvey', P.authoredSurvey]] as const) {
      const d = Object.getOwnPropertyDescriptor(I, k);
      if (d && !d.configurable) continue;
      given.push([k, d]);
      Object.defineProperty(I, k, { configurable: true, get: () => v ?? null });
    }
    const sd: THREE.Vector3 = env.sunDirection, src: THREE.Vector3 = sd.y > -0.1 ? sd : env.moon ?? sd;
    this.key.set(src.x, Math.max(src.y, 0.12), src.z).normalize();
    I.inside = P.inside; I.floor = P.floor;
    st.indoors = true; st.shell = !!env.indoor.rig.sun.light.castShadow; st.building = P.inside.building;
    st.keyDir.copy(this.key); h.shared.doorLight = null;
    cam.set(A.at.x, A.at.y + 1.6, A.at.z);
    try {
      const go = () => walled(this.ctx, P.clear, () => f.preRender(this.f));
      if (P.within) P.within(go); else go();
    } finally {
      cam.copy(c0);
      [I.inside, I.floor] = was;
      [st.indoors, st.shell, st.building] = s0;
      st.keyDir.copy(k0); h.shared.doorLight = l0;
      for (const [k, d] of given) { if (d) Object.defineProperty(I, k, d); else delete I[k]; }
    }
  }

  adopt(p: Occupy) {
    const A = this.now;
    if (!A) return false;
    this.now = null; this.stats.now = '';
    const mine = A.place.inside.building.id === p.inside?.building?.id && A.place.floor.level === p.floor?.level;
    if (mine) this.stats.adopted++;
    return mine;
  }

  end() {
    if (!this.now) return;
    this.now = null; this.stats.now = '';
    this.keep.release();
  }
}
