
import * as THREE from 'three/webgpu';
import { Keeping } from '../../../core/hillclimb/walkin-street-budget.ts';
import { pacer } from '../../../core/hillclimb/walkin-street-hooks.ts';
import { keepDrawn } from '../../../core/hillclimb/walkin-street-keep.ts';
import { Policy, reach, UNSEEN, type Phase } from '../../../core/hillclimb/walkin-street-policy.ts';
import { Thinning } from '../../../core/hillclimb/walkin-street-switch.ts';
import { Around, viewWalls } from '../../../core/hillclimb/walkin-street-walls.ts';
import { clearStreet, lawnOf, outside, street, tell } from '../../../core/hillclimb/walkin-street.ts';
import { outlook } from '../../../core/outlook.ts';
import { levelOf, type HeroLevel } from '../hero-spec.ts';
import type { Crossing, Doorway, Open, PartMaker, WalkIn } from './walkin-api.ts';
import { holds } from './walkin-exit-grainger-scope.ts';
import { lawnClear } from './walkin-street-lawn.ts';
import { Glimpse } from './walkin-street-life.ts';
import { keepPeek } from './walkin-street-peek.ts';
import { Bearings, Sight } from './walkin-street-sight.ts';

const LOOK = 0.25, EASE = 0.3;
const BACK = 0.5;
const SPREAD = 250;
const SETTLE = 6;
const LINGER = 4;

interface Visit { hero: Open; doors: Doorway[]; sight: Sight; keep: Keeping; peek: () => void; lawn: boolean }
interface Placed { x: number; z: number; radius: number; d: number }

const eye = new THREE.Vector3();

export class Street {
  readonly policy = new Policy();
  readonly thinning: Thinning;
  visit: Visit | null = null;
  life: Glimpse | null = null;
  d = 0; seen = 1;
  private w: WalkIn;
  private look = 0;
  private lawns = new WeakMap<HeroLevel, boolean>();
  private around = new Around();
  private bearings = new Bearings();
  private aimed: HeroLevel | null = null;
  private walled = false;
  private share = 1;
  private shown = 1;
  private ease = 0;
  private told = 1;
  private left: { keep: Keeping; t: number } | null = null;

  constructor(w: WalkIn) {
    this.w = w;
    this.thinning = new Thinning(() => { const h = this.visit?.hero; if (h?.here && w.owner.hero === h) h.sync(); });
    w.ctx.events.on('interior:exit', () => this.end());
  }

  private lawn(l: HeroLevel | undefined) {
    if (!l) return false;
    let ok = this.lawns.get(l);
    if (ok === undefined) this.lawns.set(l, (ok = lawnClear(lawnOf(this.w.ctx), l)));
    return ok;
  }

  opened(c: Crossing) { if (!c.inside) this.lawn(levelOf(c.door.spec, c.door.exit.inside.level)); }

  crossing(c: Crossing) {
    if (c.inside) { this.whole(); return; }
    this.end();
    this.left?.keep.free(); this.left = null;
    const ctx = this.w.ctx, hero = c.door.hero, doors: Doorway[] = [c.door];
    for (const x of hero.spec.exits) {
      if (x === c.door.exit) continue;
      const d: Doorway | null = this.w.doorway(hero, x);
      if (d) doors.push(d);
    }
    const keep = new Keeping(ctx.config?.quality ?? 'high');
    keepDrawn(ctx.renderer, keep);
    this.visit = { hero, doors, sight: new Sight(hero.spec), keep, peek: keepPeek(this.w.owner.peek, keep), lawn: this.lawn(levelOf(hero.spec, c.door.exit.inside.level)) };
    this.policy.reset(); this.d = 0; this.seen = 1; this.look = 0; this.share = this.shown = this.told = this.built = 1; this.age = 0; this.aimed = null;
    this.thinning.begin();
  }

  crossed(c: Crossing) {
    if (!c.inside) { this.end(); return; }
    const v = this.visit;
    if (!v) return;
    if (!this.thinning.wish && !holds(v.hero.spec.id)) { this.end(); return; }
    street.kept = street.full = street.props = true; street.lawn = v.lawn; street.trees = 1; street.hero = this.holds;
    this.life ??= new Glimpse(this.w.ctx);
    this.life.clutter = true;
    this.life.attach();
    pacer.now = this.life;
    this.life.lighten(true);
    const d = v.doors[0];
    outside.at = { x: d.out.x, y: d.out.y + 1.7, z: d.out.z };
  }

  private holds = (h: Placed) => this.built >= 1 || (this.built > 0 && h.d < this.built * SPREAD);
  private built = 1;
  private age = 0;

  private whole() {
    if (!this.visit || !street.kept) return;
    this.life?.stop();
    this.share = this.shown = this.told = this.built = 1; street.trees = 1; street.props = true; street.glide = false;
    if (this.life) this.life.clutter = true;
    this.thinning.restore(false); this.thinning.flush();
  }

  private end() {
    const v = this.visit;
    if (!v) return;
    const O = this.w.owner, stay = O.hero === v.hero && !!O.inside;
    const mine = street.kept;
    if (mine) { this.life?.detach(); if (pacer.now === this.life) pacer.now = null; outside.at = null; }
    clearStreet();
    this.thinning.end(stay);
    if (mine && stay && outlook.thin) { tell('trees'); tell('heroes'); tell('props'); }
    this.visit = null; this.around.clear(); this.bearings.clear();
    v.peek();
    if (stay) v.keep.free(); else this.left = { keep: v.keep, t: LINGER };
  }

  tick(dt: number) {
    const v = this.visit;
    if (!v) { if (this.left && (this.left.t -= dt) <= 0) { this.left.keep.free(); this.left = null; } return; }
    const O = this.w.owner, ctx = this.w.ctx;
    if (O.hero !== v.hero || !O.inside) { this.end(); return; }
    v.keep.tick(dt); this.age += dt;
    this.thinning.tick();
    if (O.transit || !v.hero.here) return;
    if (!street.kept || this.thinning.outside) return;
    if (!this.thinning.wish) { if (!this.thinning.held || this.life!.on) { this.policy.reset(); this.whole(); } return; }
    const p = ctx.services.player.position, l = v.hero.here.l;
    let d = Infinity, by = v.doors[0];
    for (const q of v.doors) { const k = reach(p.x - q.at.x, p.y - q.at.y, p.z - q.at.z); if (k < d) { d = k; by = q; } }
    this.d = d;
    if ((this.look -= dt) <= 0) {
      this.look = LOOK; this.seen = v.sight.share(ctx.camera as THREE.PerspectiveCamera, l, viewWalls(ctx.renderer));
      this.life!.lighten(true);
      if (v.doors.length > 1) { outside.at = { x: by.out.x, y: by.out.y + 1.7, z: by.out.z }; }
    }
    const was = this.policy.phase, now = this.policy.step(dt, d, this.seen), blind = this.seen <= UNSEEN;
    if (now !== was) this.turn(was, now, l, blind);
    this.move(dt, now, l, blind);
  }

  private aim(l: HeroLevel) {
    const ctx = this.w.ctx, B = this.bearings;
    eye.setFromMatrixPosition(ctx.camera.matrixWorld);
    if (this.aimed === l && Math.abs(eye.x - B.x) + Math.abs(eye.z - B.z) < 1 && (this.walled || !viewWalls(ctx.renderer))) return;
    const walls = this.around.at(ctx.renderer, eye);
    this.aimed = l; this.walled = !!walls;
    B.aim(this.visit!.sight, l, eye, walls);
    this.life!.level = l; this.life!.seen = B;
    this.life!.soon();
  }

  private turn(was: Phase, now: Phase, l: HeroLevel, blind: boolean) {
    const L = this.life!;
    if (now === 'whole') {
      if (blind || !outlook.thin) { this.whole(); return; }
      this.aim(l);
      if (!L.on) L.start(0); else { L.sleep(false); L.choose(); }
      this.share = 0.01;
      return;
    }
    if (was === 'whole') {
      if (now === 'shut') { this.shown = 0; if (this.age > SETTLE) this.built = this.told = 0; street.trees = 0; street.props = L.clutter = false; }
      this.thinning.thin();
    }
    this.aim(l);
    this.share = 0;
    if (!L.on) L.start(was === 'whole' ? 1 : 0);
    L.sleep(now === 'shut');
  }

  private move(dt: number, now: Phase, l: HeroLevel, blind: boolean) {
    const L = this.life!;
    if (L.on) {
      if (this.look === LOOK && !L.asleep) this.aim(l);
      if (now === 'whole') {
        this.share = blind ? 1 : Math.min(1, this.share + dt / Math.min(BACK, this.policy.left(this.d)));
        if (this.share >= 1 && this.shown >= 1) { this.whole(); return; }
      }
      L.tick(dt, this.share);
    }
    street.full = now === 'whole' || this.shown > 0;
    if (!outlook.thin) { street.glide = false; return; }
    const want = this.policy.detail;
    this.built = this.age > SETTLE ? want : Math.max(this.built, want);
    if (this.built !== this.told && (this.built === 0 || this.built === 1 || Math.round(this.built * 3) !== Math.round(this.told * 3))) { this.told = this.built; tell('heroes'); }
    if ((this.ease -= dt) > 0 && want !== 1 && want !== 0) return;
    if (want === this.shown) { if (street.glide && (this.ease -= dt) < -1) street.glide = false; return; }
    this.ease = EASE;
    this.shown = street.trees = want; street.glide = true;
    tell('trees');
    if (want > 0 && now === 'whole' && !street.props) { street.props = L.clutter = true; tell('props'); }
    if (want === 0 && street.props) { street.props = L.clutter = false; tell('props'); }
  }

  rest() { this.end(); this.left?.keep.free(); this.left = null; }
}

const make: PartMaker = (w) => {
  const s = new Street(w);
  return { opened: (c) => s.opened(c), crossing: (c) => s.crossing(c), crossed: (c) => s.crossed(c), tick: (dt) => s.tick(dt), rest: () => s.rest() };
};
export default make;
