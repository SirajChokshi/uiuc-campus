
import * as THREE from 'three/webgpu';
import { GROUP } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Stance, StanceWatch } from '../../../characters/api.ts';
import { Outline, SIDES } from '../../../homes/rendering/contact/outline.ts';
import { isSeated } from '../../../characters/climb/indoor/names.ts';
import { inRect } from '../../geom.ts';
import type { FloorLight } from '../../hero-daylight.ts';
import type { HeroLevel } from '../../hero-spec.ts';
import { Hall, RUN, fixturesOf, newKey, type Fixture, type Key } from './light.ts';
import { CrowdPass, type ContactLayer, type SceneGraph } from './pass.ts';
import { BUDGETS, LOOK, RAYS, REACH, ROWS, choose, footed, footedHero, footprint, midX, midZ, pack, upright, type Budget, type Cast, type Ranked } from './shape.ts';
import { bookOf, fieldOf, occupied, type Field, type Visit } from './visit.ts';

interface Given { x: number; z: number; rise: number; contrast: number }
interface Renderer { shared?: { roomspeople?: { key?(): Given | null }; homecontact?: { home?: unknown } } }

interface Held extends Ranked {
  s: Stance; key: Key; goal: Key; hall: Hall; x: number; z: number; at: number; asked: number; sky: number;
  fan: Float32Array; fx: number; fz: number; ground: number; uneven: boolean; seen: number;
}
const vp = new THREE.Matrix4(), from = { x: 0, y: 0, z: 0 }, dir = { x: 0, y: -1, z: 0 }, DOWN = { x: 0, y: -1, z: 0 };
const COS = Float64Array.from({ length: RAYS }, (_, i) => Math.cos((i / RAYS) * Math.PI * 2)), SIN = Float64Array.from({ length: RAYS }, (_, i) => Math.sin((i / RAYS) * Math.PI * 2));
const EYE = 1.0;
const PROBES = 2;

const inside = (ctx: Ctx) => !!ctx.services.interiors?.inside;

export class HallContact implements StanceWatch {
  enabled = true;
  readonly look = LOOK;
  readonly stats = { ms: 0, frames: 0, bodies: 0 };
  private ctx: Ctx; private host: Renderer; private pass: CrowdPass; private B: Budget;
  visit: Visit | null = null;
  private halls = new Map<FloorLight, Hall>(); private fixtures = new Map<number, Fixture[]>();
  private held = new Map<object, Held>();
  private list: Held[] = [];
  private kept: Held[] = [];
  private want = newKey();
  private cast: Cast = { x: 0, z: 0, lead: 0, lit: 1, ground: 0, fade: 1 };
  private outline = new Outline();
  private frame = 0; private probes = 0;

  constructor(ctx: Ctx, host: Renderer, graph: SceneGraph, layer: ContactLayer, B: Budget) {
    this.ctx = ctx; this.host = host; this.B = B; this.pass = new CrowdPass(graph, layer);
    bookOf(ctx).left = (v) => { if (this.visit === v) this.enter(null); };
    ctx.events?.on('interior:exit', () => { if (!ctx.services.interiors?.inside) this.enter(null); });
  }
  get count() { return this.pass.n; }

  follow() {
    const v = this.enabled && inside(this.ctx) && !this.host.shared?.homecontact?.home && this.ctx.services.characters?.watchStances ? occupied(this.ctx) : null;
    this.enter(v);
  }

  enter(v: Visit | null) {
    if (v === this.visit) return;
    this.visit = v; this.held.clear(); this.kept.length = 0; this.halls.clear(); this.fixtures.clear();
    this.pass.attach(!!v);
    if (v || !this.host.shared?.homecontact?.home) this.ctx.services.characters?.watchStances?.(v ? this : null);
  }

  takes(x: number, y: number, z: number, anim?: string) {
    const l = this.visit?.here();
    if (!l || (anim && !footedHero(anim))) return false;
    const cam = this.ctx.camera, e = cam.position, dx = x - e.x, dz = z - e.z, d = Math.hypot(dx, dz);
    if (d > this.B.far || y < l.low - 1 || y > l.y + l.h || !inRect(l.box, x, z, 2)) return false;
    const m = cam.matrixWorld.elements;
    return d < REACH + 0.5 || -(dx * m[8] + dz * m[10]) > -REACH;
  }

  rank(x: number, y: number, z: number, anim: string) {
    const e = this.ctx.camera.position;
    return Math.hypot(x - e.x, z - e.z) + Math.abs(y - e.y) * 0.5 + (upright(anim) ? 0 : 1.5);
  }

  leaves(x: number, y: number, z: number) {
    for (const h of this.kept) if (Math.abs(h.s.x - x) < 0.01 && Math.abs(h.s.z - z) < 0.01 && Math.abs(h.s.y - y) < 0.5) return 1 - h.fade;
    return 1;
  }

  private indoors() { const e = this.ctx.services.env as { within?: boolean; movers?: unknown } | undefined; return !e?.movers || e.within !== false; }

  private hall(v: Visit, F: Field, l: HeroLevel, s: Stance): Hall {
    const L = v.spec.levels;
    let i = L.indexOf(l);
    if (s.y < F.floors[i].base - 0.5 || (i + 1 < L.length && s.y > F.floors[i + 1].base + 0.3 && Math.abs(s.y - l.y) > 1.5)) {
      i = 0; while (i + 1 < L.length && s.y > F.floors[i + 1].base) i++;
    }
    const f = F.floors[i];
    let h = this.halls.get(f);
    if (!h) {
      let fx = this.fixtures.get(i);
      if (!fx) {
        fx = fixturesOf(v.listed, v.spec.origin, L[i].level, L[i].y, L[i].h);
        if (!fx.length) fx = v.spec.lamps.filter((q) => q.level === L[i].level && q.power > 0).map((q) => ({ ...q.at, power: q.power, range: Math.min(12, Math.max(4, q.range)) }));
        this.fixtures.set(i, fx);
      }
      if (this.halls.size > 16) this.halls.clear();
      this.halls.set(f, (h = new Hall(f, fx, 1 / (F.exp || 1), F.fill)));
    }
    return h;
  }

  posed(all: readonly Stance[]) {
    const t0 = performance.now();
    this.place(all);
    this.stats.ms += performance.now() - t0; this.stats.frames++; this.stats.bodies = this.pass.n;
  }

  private place(all: readonly Stance[]) {
    const v = this.visit, P = this.pass, cam = this.ctx.camera, now = this.ctx.time, snap = !!this.ctx.config.capture;
    P.begin(); this.kept.length = 0; this.list.length = 0;
    if (v && !this.indoors()) { this.enter(null); return; }
    if (!v || !all.length) return;
    const F = fieldOf(v.light), l = v.here();
    if (!l || F?.floors.length !== v.spec.levels.length) return;
    this.frame++; this.probes = snap ? Infinity : PROBES;
    const e = cam.position;
    for (const s of all) {
      if (!(s.hero ? footedHero(s.anim) : footed(s.anim))) continue;
      const hall = this.hall(v, F, l, s);
      let h = this.held.get(s.who);
      if (!h) this.held.set(s.who, (h = { s, d: 0, fade: 0, key: newKey(), goal: newKey(), hall, x: 0, z: 0, at: -1e9, asked: -1e9, sky: -1, fan: new Float32Array(RAYS), fx: 1e9, fz: 0, ground: s.y, uneven: false, seen: 0 }));
      h.s = s; h.seen = this.frame;
      h.d = s.hero ? -10 : Math.hypot(s.x - e.x, s.z - e.z) + (upright(s.anim) ? 0 : 1.5);
      if (h.hall !== hall) { h.hall = hall; h.asked = -1e9; }
      this.list.push(h);
    }
    if (this.held.size > 64) for (const [k, h] of this.held) if (this.frame - h.seen > 120) this.held.delete(k);
    const n = choose(this.list, this.B), sky = v.light.rig?.day.value.y ?? 1;
    vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const c = this.cast;
    for (let i = 0; i < n; i++) {
      const h = this.list[i], s = h.s, Q = s.points;
      if (h.fade <= 0) continue;
      const fresh = now - h.at > 1 || now < h.at || Math.hypot(s.x - h.x, s.z - h.z) > 2;
      if (fresh || snap || Math.abs(sky - h.sky) > 0.03 || (now - h.asked > 0.15 && Math.hypot(s.x - h.x, s.z - h.z) > 0.1)) {
        const K = this.want;
        K.x = h.key.x; K.z = h.key.z;
        h.hall.key(s.x, s.y, s.z, sky, K);
        const given = s.hero && K.lead > 0.1 ? this.host.shared?.roomspeople?.key?.() : null;
        if (given) {
          const m = Math.hypot(given.x, given.z);
          if (m > 1e-3) { K.x = given.x / m; K.z = given.z / m; K.run = RUN.lampHigh + (RUN.window - RUN.lampHigh) * Math.min(1, Math.max(0, (0.65 - given.rise) / 0.3)); }
        }
        Object.assign(h.goal, K); h.x = s.x; h.z = s.z; h.asked = now; h.sky = sky;
      }
      const G = h.goal, K = h.key, t = fresh || snap ? 1 : 1 - Math.exp(-Math.max(0, now - h.at) * 4);
      K.x += (G.x - K.x) * t; K.z += (G.z - K.z) * t; K.lead += (G.lead - K.lead) * t; K.run += (G.run - K.run) * t; K.lit += (G.lit - K.lit) * t;
      h.at = now;

      const cx = midX(Q), cz = midZ(Q), moved = Math.hypot(cx - h.fx, cz - h.fz);
      const seated = isSeated(s.anim);
      if (moved > 0.5 || Math.abs(s.y - h.ground) > 0.3 || (moved > (s.hero || h.uneven ? 0.12 : 0.25) && this.probes-- > 0)) this.probe(h, cx, cz, seated);

      const kl = Math.hypot(K.x, K.z) || 1;
      c.x = (-K.x / kl) * K.run; c.z = (-K.z / kl) * K.run; c.lead = K.lead; c.lit = K.lit;
      c.ground = h.uneven ? s.y : h.ground; c.fade = h.fade; c.stairs = h.uneven; c.seated = seated;
      const j = P.n;
      pack(P.data, j, s, c);
      footprint(P.data, j, this.outline);
      this.kept.push(h);
      const band = P.data[j * ROWS * 4 + 11];
      if (this.outline.project(vp.elements, c.ground - band, c.ground + band, 0.012, P.corners, j * SIDES, 3)) { P.fan.set(h.fan, j * RAYS); P.n++; }
    }
    P.upload();
  }

  private floor(x: number, y: number, z: number, up = 0.35, down = 0.6) {
    from.x = x; from.y = y + up; from.z = z;
    const hit = this.ctx.physics.raycast(from, DOWN, up + down, GROUP.static);
    return hit && hit.dist > 0.01 ? hit.point.y : NaN;
  }

  private probe(h: Held, x: number, z: number, seated: boolean) {
    const s = h.s, ph = this.ctx.physics, Q = s.points;
    h.fx = x; h.fz = z;
    const y = seated ? this.floor((Q[3] + Q[15]) / 2, s.y, (Q[5] + Q[17]) / 2, 0.25, 0.6) : this.floor(s.x, s.y, s.z, 0.3, 1.5);
    const g = (h.ground = Number.isNaN(y) || (seated && Math.abs(y - s.y) > 0.15) ? s.y : y);
    let uneven = false;
    for (let i = 0; i < 2 && !uneven && !seated; i++) {
      const a = this.floor(x + COS[i * 6] * 0.4, g, z + SIN[i * 6] * 0.4, 0.35, 0.4) - g;
      const b = this.floor(x - COS[i * 6] * 0.4, g, z - SIN[i * 6] * 0.4, 0.35, 0.4) - g;
      const up = Math.max(a, b), down = -Math.min(a, b);
      if ((up > 0.06 && down > 0.06) || (up > 0.12 && up < 0.3 && down > 0.02) || (down > 0.12 && down < 0.3 && up > 0.02)) uneven = true;
    }
    h.uneven = uneven;
    if (uneven) return;
    from.x = x; from.y = g + EYE; from.z = z; dir.y = 0;
    const step = s.hero ? 1 : 2;
    for (let i = 0; i < RAYS; i += step) {
      dir.x = COS[i]; dir.z = SIN[i];
      const hit = ph.raycast(from, dir, REACH, GROUP.static);
      h.fan[i] = hit && hit.dist > 0.15 ? hit.dist : REACH;
    }
    if (step === 2) for (let i = 1; i < RAYS; i += 2) h.fan[i] = Math.min(h.fan[i - 1], h.fan[(i + 1) % RAYS]);
  }
}
