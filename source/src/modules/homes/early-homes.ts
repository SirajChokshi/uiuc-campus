

import * as THREE from 'three/webgpu';
import { describe, ownStandIn, standIn } from '../../core/early-standin.ts';
import { meshesOf } from '../../core/early-trickle.ts';
import { pacingOf } from '../../core/pipelines.ts';
import { aheadOf, rankOf, type PassName, type Preparer } from '../../core/prepare-ahead.ts';
import { preloadOf } from '../../core/preload-ready.ts';
import { uberOf } from '../../core/seamless/uber.ts';
import type { Ctx } from '../../core/types.ts';
import { covered } from '../../core/warmup.ts';
import { oneNormalShader } from './blocks.ts';
import { DryRun } from './early-dry.ts';
import type { Estate } from './estate.ts';
import { PASS } from './hifi-reflect.ts';
import { HifiHome, reflections } from './hifi.ts';
import { aheadFor, arrivingAt, awayFrom, bindHooks, bindsOf, knowHomes, loadingFor, mover, targetOf } from './homes-entry/bind-ahead.ts';
import { DrivePace } from './homes-entry/drive-pace.ts';
import { steadyAttributes } from './homes-entry/steady-attributes.ts';
import { judge, pickNext, type Candidate } from './seamless/early-pick.ts';

export const AFTER = 3;
export const MENU = 1;
export const FAST = 5, RESUME = 2;

export function kindsFirst(meshes: THREE.Mesh[]) {
  const seen = new Set<string>(), first: THREE.Mesh[] = [], rest: THREE.Mesh[] = [];
  for (const m of meshes) { const kind = kindOf(m); (seen.has(kind) ? rest : first).push(m); seen.add(kind); }
  return [...first, ...rest];
}
function kindOf(m: THREE.Mesh) {
  const mat = [m.material].flat()[0], k = uberOf(mat)?.s?.id;
  return k === undefined ? mat.uuid : `${k}|${mat.side}|${+m.receiveShadow}|${+(m.matrixWorld.determinant() < 0)}`;
}

const breathe = () => new Promise<void>((ok) => setTimeout(ok, 50));

interface Done { id: string; meshes: number; built: number; compiled: number; failed: number; ms: number; worst: number; seconds: number; whole: boolean }

export class EarlyHomes {
  readonly done: Done[] = [];
  readonly binds;
  private ctx: Ctx; private ahead: Preparer; private left: Estate[];
  private t = AFTER; private busy = false; private off = false; private rest = 0;
  private now: { home: Estate; work: DrivePace } | null = null;
  private home: Estate | null = null; private menu = 0; private last = 0;
  private all: Estate[]; private verdict: 'go' | 'hold' | 'switch' = 'go'; private look = 0;

  static of(ctx: Ctx, homes: Estate[]) {
    const a = ctx.config.capture ? null : aheadOf(ctx.renderer), mine = homes.filter((h) => h.hifiModel);
    return a && mine.length ? new EarlyHomes(ctx, a, mine, homes) : null;
  }
  private constructor(ctx: Ctx, ahead: Preparer, homes: Estate[], all: Estate[]) {
    this.ctx = ctx; this.ahead = ahead; this.all = all; this.left = [...homes]; this.binds = bindsOf(ctx)?.stats; steadyAttributes(); knowHomes(ctx, all);
    pacingOf(ctx.renderer)?.follow(() => this.behindMenu());
  }

  private behindMenu() {
    if (!this.ctx.state.paused) { this.menu = 0; this.last = 0; return; }
    if (this.idle) return;
    const now = performance.now(), dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    if ((this.menu += dt) < MENU) return;
    this.t = Math.min(this.t, 0.5);
    this.update(dt);
  }

  get idle() { return !this.busy && (this.off || !this.left.length); }

  update(dt: number) {
    if (this.idle) return;
    const { riding, speed } = mover(this.ctx);
    const menu = !!this.ctx.state.paused;
    this.rest = menu ? 0 : riding && speed > FAST ? RESUME : Math.max(0, this.rest - dt);
    const due = menu || riding ? null : loadingFor(this.ctx);
    if (this.now) {
      const { home, work } = this.now;
      if (due) { this.look = 0; this.verdict = due === home ? 'go' : this.left.includes(due) ? 'switch' : this.judge(home, riding); }
      else if ((this.look -= dt) <= 0) { this.look = 0.5; this.verdict = this.judge(home, riding); }
      if (home.model) work.stop();
      else if (this.verdict === 'switch') { this.left.push(home); work.stop(); }
      else if (due === home) work.update(performance.now(), this.blocked(), 'load');
      else work.update(performance.now(), this.verdict === 'hold' || this.held(), menu ? 'menu' : this.rest > 0 ? 'drive' : 'walk');
      return;
    }
    if (this.busy || this.off || !this.left.length) return;
    const soon = due && this.left.includes(due) ? due : null;
    if ((this.t -= dt) > 0 && !soon) return;
    this.t = 0.5;
    if (this.blocked()) return;
    this.left = this.left.filter((h) => !h.model);
    const at = soon ?? (menu ? null : arrivingAt(this.ctx));
    if (at && !soon && (!this.left.includes(at) || this.rest > 0)) return;
    const next = at ?? (this.rest > 0 ? this.toward() : this.nearest(riding));
    if (!next) return;
    this.left = this.left.filter((h) => h !== next);
    this.verdict = 'go'; this.look = 0.5;
    this.busy = true; this.home = next;
    this.run(next).catch((e) => { console.warn('[homes] early shaders off', e); this.off = true; }).finally(() => { this.busy = false; this.now = null; this.home = null; });
  }

  private judge(home: Estate, riding: boolean) {
    const at = this.ctx.state.paused ? null : arrivingAt(this.ctx);
    if (at && at !== home) return this.left.includes(at) && !at.model ? 'switch' : 'hold';
    if (this.rest <= 0) return judge(this.seen(home), home, riding);
    const other = this.toward();
    return other && other !== home ? 'switch' : 'go';
  }
  private nearest(riding: boolean) {
    const seen = this.seen(), next = pickNext(seen, riding);
    return next && riding && !seen.some((c) => c.busy) ? aheadFor(this.ctx, this.left) ?? next : next;
  }
  private toward() { const h = targetOf(this.ctx); return h && this.left.includes(h) && !h.model ? h : null; }
  private away(h: Estate) { return awayFrom(this.ctx, h); }
  private blocked() { return covered() || (!!this.ctx.state.paused && this.menu < MENU); }
  private held() { return this.blocked() || (this.rest > 0 && !(this.home && targetOf(this.ctx) === this.home)); }
  private seen(current?: Estate): Candidate<Estate>[] {
    return this.all.map((home) => ({ home, d: this.away(home), busy: !!home.here || !!preloadOf(this.ctx, home.entry.id)?.coming, open: !home.model && (home === current || this.left.includes(home)) }));
  }
  private async breathe() { do await breathe(); while (this.held() && (this.blocked() || loadingFor(this.ctx) !== this.home)); }

  private async run(h: Estate) {
    const { ctx } = this, t0 = performance.now();
    const json = await describe(ctx.assets, h.entry, h.entry.lods?.find((l) => l.path)?.level ?? 0);
    if (!json || h.model) return;
    const g = await standIn(json, h.entry);
    if (!g) return;
    const root = new THREE.Group(), free = ownStandIn(g.scene), dress = new HifiHome(ctx, h.entry, h.spec, h.group, false);
    root.name = `early:${h.entry.id}`;
    root.position.set(...h.spec.origin); root.rotation.y = h.spec.yaw;
    try {
      await this.breathe();
      const B = dress.spec.bake;
      await dress.dress(g.scene, new DryRun(B.encoding, h.spec.floors.length, B.normalize));
      await this.breathe();
      if (h.model) return;
      oneNormalShader(ctx, g.scene);
      root.add(g.scene);
      const at = h.at(h.spec.inside), eye = new THREE.Vector3(at.at[0], at.y + 1.6, at.at[1]);
      const meshes = kindsFirst(meshesOf(root).map((m) => [rankOf(m, eye), m] as const).sort((a, b) => a[0] - b[0]).map(([, m]) => m));
      const order = new Map<THREE.Object3D, number>(meshes.map((m, i) => [m, i]));
      const R = reflections(ctx), pass = R.pass(), dome = pass ? R.backdrop : null, late = dress.lateCasters;
      const passes: PassName[] = pass ? ['view', 'shadow', pass] : ['view', 'shadow'];
      const work = new DrivePace(this.ahead, {
        roots: dome ? [...meshes, dome] : meshes, passes, rehearse: pass ? R.rehearsal() : [], ...bindHooks(ctx, h),
        skip: (m, p) => (p === 'view' && m === dome) || (p === PASS && R.shared && m !== dome), casts: (m) => m !== dome && (m.castShadow || late.has(m)),
        rank: (m, p) => (order.get(m) ?? 0) + (p === PASS ? 1e4 : p === 'shadow' ? 2e4 : 0),
      }, new Set(meshes.map(kindOf)).size);
      this.now = { home: h, work };
      await work.job.finished;
      const { built, compiled, failed, ms, worst } = work.job.stats;
      this.done.push({ id: h.entry.id, meshes: meshes.length, built, compiled, failed, ms, worst, seconds: (performance.now() - t0) / 1000, whole: !h.model && this.verdict !== 'switch' });
    } finally { dress.dispose(); free(); }
  }
}
