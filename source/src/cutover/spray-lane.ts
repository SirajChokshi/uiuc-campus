
import { DataUtils } from 'three/webgpu';
import type { Ctx, Quality } from '../core/types.ts';
import { overWater } from '../modules/fx/spray-over.ts';
import { baked, cut, type Any, type Lane } from './api.ts';
import { unzip } from './ground-zip.ts';
import { carried } from './spray-carried.ts';
import { VERSION, type Site, type SprayData } from './spray-data.ts';
import { JET, JETS, RAIN_REACH, SprayDraw, type Air, type Later } from './spray-draw.ts';
import { BASIN_TIERS, Basins } from './spray-models.ts';
import { afterHdr, beforeMovers, coverOf, frozenIn } from './spray-hooks.ts';
import { Fountains, Plumes, TIERS } from './spray-pieces.ts';
import type { Texels } from './spray-texels.ts';
import { Wake, Water } from './spray-water.ts';

const AHEAD = 250;
const CHURN = 150;

function tierOf(ctx: Ctx, app: Any): Quality {
  const asked = new URLSearchParams(ctx.config.params.get('eng') ?? '').get('preset') ?? app.preset?.name;
  return Object.hasOwn(TIERS, asked ?? '') ? (asked as Quality) : Object.hasOwn(TIERS, ctx.config.quality) ? ctx.config.quality : 'high';
}

function prepare(n: number): Promise<Texels> {
  return new Promise((ok, no) => {
    const w = new Worker(new URL('./spray-worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e) => { w.terminate(); ok(e.data); };
    w.onerror = (e) => { w.terminate(); no(new Error(e.message || 'spray textures failed')); };
    w.postMessage(n);
  });
}

class Spray {
  on = true;
  readonly wake: Wake;
  readonly fountains: Fountains;
  readonly plumes: Plumes;
  readonly water: Water;
  draw: SprayDraw | null = null;
  readonly stats: Any;
  private ctx: Ctx; private app: Any; private tier: (typeof TIERS)[Quality];
  private ponds: Site[];
  private later: Later;
  private look = 0;
  private under = false;
  private job: Promise<void> | null = null;
  private air: Air;
  private wait = 0;

  constructor(ctx: Ctx, E: Any, d: SprayData, force: boolean) {
    const app = (this.app = E.app), q = tierOf(ctx, app), T = (this.tier = TIERS[q]), inside = coverOf(app);
    this.ctx = ctx;
    const frozen = !force && frozenIn(app);
    const sites = frozen ? [] : d.sites.filter((s) => inside(s.x, s.z));
    const jets = carried.jets?.jets, rich = q === 'ultra' || q === 'high';
    const trail = rich ? carried.trail?.trail ?? null : null;
    this.fountains = new Fountains(sites, d.patterns, T, jets, d.meshes);
    const flows = this.fountains.flows;
    const BT = BASIN_TIERS[q], basins = carried.basins && d.sheets ? new Basins(d.sheets, (d.basins ?? []).filter((b) => inside(b.x, b.z)), BT.reach, DataUtils.toHalfFloat) : null;
    this.later = { jets: !!jets, trail: !!trail, flows, basins, steps: BT.steps, rich: q !== 'low', arcs: this.fountains.arcs };
    this.plumes = new Plumes(d.plumes.filter((p) => inside(p[0], p[2])), T.puffs);
    this.water = new Water(d.water, d.cleared);
    this.wake = new Wake(this.water, T.rings, trail);
    this.ponds = T.rings ? sites.filter((s) => s.pond !== undefined) : [];
    this.air = { time: 0, windX: 1.5, windZ: -1, reach: T.reach, rings: this.wake.rings, jets: new Array(JETS * JET).fill(0), nJets: 0, rain: 0, pond: NaN, runs: false, kind: 0, sunY: 0.5 };
    this.stats = cut.notes.spray = { tier: q, frozen, fountains: this.fountains.total, plumes: this.plumes.total, water: this.water.count, ready: false, shown: 0, pieces: 0, puffs: 0, rings: 0, made: 0, frames: 0, wake: this.wake.rings,
      later: { jets: !!jets, trail: !!trail, basins: basins?.total ?? 0, flows: flows.length }, basins: 0, hidden: 0 };
    if (T.rings) overWater.takes = (x, y, z) => {
      if (!this.on || !(Math.abs(this.water.level(x, z) - y) < 0.6)) return false;
      this.stats.hidden++;
      return true;
    };
    this.stats.under = beforeMovers((globalThis as Any).__compose, (h) => { this.under = true; this.frame(h); });
    afterHdr(E, (h) => this.finish(h));
    (globalThis as Any).__spray = this;
  }

  ready() {
    return (this.job ??= (async () => {
      try {
        const t0 = performance.now(), D = new SprayDraw(this.app, this.later);
        await D.open(await prepare(this.tier.tex));
        this.draw = D; this.stats.ready = true; this.stats.surface = D.surface; this.stats.prepMs = Math.round(performance.now() - t0);
      } catch (e) { (cut.notes.errors ??= []).push(`spray: ${(e as Error)?.message ?? e}`); console.error('[spray]', e); }
    })());
  }

  wanted(x: number, z: number) {
    if (this.fountains.near(x, z, AHEAD) || this.plumes.near(x, z, AHEAD) || this.later.basins?.near(x, z, AHEAD)) return true;
    if (!this.tier.rings) return false;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (this.water.near(x + i * 64, z + j * 64)) return true;
    return false;
  }

  update(dt: number) {
    const S: Any = this.ctx.services, p = S.player?.position;
    if (!p) return;
    this.wake.update(dt, S.interiors?.inside ? undefined : p);
    this.stats.rings = this.wake.live; this.stats.made = this.wake.made;
    const env: Any = S.env, A = this.air;
    A.rain = env?.uniforms?.rain?.value ?? 0;
    A.sunY = this.app.envlink?.active ? this.app.envlink.sun[1] : 0.5;
    if (this.draw && (this.look -= dt) <= 0) {
      this.look = 0.5;
      const e = this.ctx.camera.position, W = this.water, rains = this.later.trail && A.rain > 0.01;
      let y = W.find(p.x, p.z);
      if (Number.isNaN(y) && A.nJets) y = W.find(A.jets[0], A.jets[2]);
      if (Number.isNaN(y) && rains) y = W.find(e.x, e.z, RAIN_REACH * 0.8);
      A.pond = rains ? y : NaN;
      if (!Number.isNaN(y)) { A.runs = W.runs; A.kind = W.kind; }
    }
    if (!this.job && (this.wait -= dt) <= 0) { this.wait = 0.5; if (this.wanted(p.x, p.z)) void this.ready(); }
  }

  private finish(h: Any) {
    if (!this.under) this.frame(h);
    this.under = false;
    if (this.draw && this.on) { this.draw.above(h, this.fountains, this.plumes); this.stats.frames = this.draw.stats.frames; }
  }

  frame(h: Any) {
    const D = this.draw, st = this.stats;
    if (!D || !this.on) return;
    D.aim(h);
    const { x, y, z } = D.eye, A = this.air;
    const moved = this.fountains.view(x, z, D.sees), drifted = this.plumes.view(x, y, z, D.sees);
    let n = 0;
    for (const s of this.ponds) {
      if (n >= JETS || Math.abs(s.x - x) > CHURN || Math.abs(s.z - z) > CHURN) continue;
      const d = Math.hypot(s.x - x, s.z - z);
      if (d > CHURN || !D.sees(s.x, s.pond!, s.z, 16)) continue;
      const j = n++ * JET, J = A.jets;
      J[j] = s.x; J[j + 1] = s.pond!; J[j + 2] = s.z; J[j + 3] = Math.min(1, (CHURN - d) / 40);
      J[j + 4] = carried.jets ? (carried.jets.jets.jetReach(s.x, s.z) * 2.7) / 1.7 : 2.7;
    }
    A.nJets = n;
    st.shown = this.fountains.shown; st.pieces = this.fountains.count; st.puffs = this.plumes.count;
    const models = D.models(this.tier.reach);
    st.basins = this.later.basins?.shown ?? 0;
    const alone = D.alone;
    st.shown += alone; st.pieces += alone;
    if (!moved && !drifted && !models && !this.fountains.count && !this.plumes.count && !n && !this.wake.live && Number.isNaN(A.pond)) { D.rest(); return; }
    A.time = this.ctx.time;
    const w = (this.ctx.services.env as Any)?.uniforms?.wind?.value;
    if (w) { const l = Math.hypot(w.x, w.y, w.z), k = l > 6 ? 6 / l : 1; A.windX = w.x * k; A.windZ = w.z * k; }
    D.below(h, A, this.fountains, moved, this.plumes, drifted);
  }
}

let loading: Promise<SprayData | null> | null = null, live: Spray | null = null;

export const lane: Lane = {
  open(ctx) {
    if (ctx.config.params.get('spray') === '0') return;
    loading = baked(ctx, 'spray/spray.bin').then(async (r) => JSON.parse(new TextDecoder().decode(await unzip(await r.arrayBuffer()))) as SprayData)
      .then((d) => (d.v === VERSION ? d : (console.warn(`[spray] data version ${d.v}`), null)))
      .catch(() => null);
  },
  async start(ctx) {
    const E: Any = cut.engine, d = await loading;
    if (!d || typeof E?.hook !== 'function' || !E.app?.shade?.ultra?.U) return;
    live = new Spray(ctx, E, d, ctx.config.params.get('spray') === 'force');
    const p = ctx.services.player?.position;
    if (p && live.wanted(p.x, p.z)) void live.ready();
  },
  lateUpdate(dt) { live?.update(dt); },
  async settle(x, z) { if (live?.wanted(x, z)) await live.ready(); },
};
