import { peacefulStarts } from '../../player/peaceful-start/start.ts';
import { swung } from '../keys-story/words.ts';
import { thiefFightAllowed } from '../peaceful-encounters/rules.ts';
import type { XZ } from '../../../core/data.ts';
import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import type { Fighter, FighterState } from '../../player/api.ts';
import { dist } from '../graph.ts';
import { fresh, type Mouth } from '../packs/encounters/banter.ts';
import { may, spares } from '../peaceful-people/rules.ts';
import { anim } from '../packs/encounters/extras.ts';
import { clamp } from '../packs/encounters/layout.ts';
import type { Person, Stage } from '../packs/encounters/stage.ts';
import { boltSpot, patchAt, type Patch } from './ground.ts';
import { BOLTS, CORNERED, PANIC, PUFFED, share, SPENT } from './terms.ts';

const DASH = 5.4, BREATHER = 1.1;
const LULL = 0.45, OPENING = 1.3, PATIENCE = 4;
const NEVER = () => false;

type Mood = 'steady' | 'bolting' | 'puffed' | 'cornered';

export class Panic {
  mood: Mood = 'steady';
  private st: Stage; private p: Person; private mouth: Mouth; private rng: () => number;
  private f: Fighter | null = null;
  private to: XZ = [0, 0];
  private t = 0; private v = 0; private hold = 0; private waited = 0; private heat = 0;
  patch: () => Patch;

  constructor(st: Stage, p: Person, mouth: Mouth, rng: () => number) {
    this.st = st; this.p = p; this.mouth = mouth; this.rng = rng;
    this.patch = () => patchAt(st.ctx, st.host.sites, p.position.y, 0.2);
  }

  bind(f: Fighter) { this.f = f; }
  get away() { return this.mood === 'bolting' || this.mood === 'puffed'; }

  get note() { return this.mood === 'bolting' ? 'They’re bolting!' : this.mood === 'puffed' ? 'They’re out of breath!' : ''; }

  stirred(opened = false) { this.hold = Math.max(this.hold, opened ? OPENING : LULL); }
  swung() { this.heat = Math.min(6, this.heat + 1); this.stirred(); }

  tick(dt: number) {
    if (!may('thief-panic')) return;
    const f = this.f, M = this.st.ctx.services.player.melee;
    if (!f || this.mood !== 'steady') return;
    if (swung(this.st.ctx.input)) this.swung();
    if (M?.action === 'attack') this.stirred();
    this.hold -= dt; this.heat = Math.max(0, this.heat - dt * 1.2);
    const left = share(f);
    if (left > PANIC || f.health <= 0 || !peacefulStarts()) return;
    if (left < SPENT || this.waited > PATIENCE) { this.mood = 'cornered'; return; }
    if (f.state !== 'down' && f.state !== 'rising') this.waited += dt;
    if (this.hold > 0 || this.heat > 3 || f.state !== 'circle') return;
    const to = boltSpot(this.patch(), this.p.pos, this.st.host.here);
    if (!to) { this.mood = 'cornered'; return; }
    this.to = to; this.mood = 'bolting'; this.t = 0; this.v = 2.5;
    if (f.body) M?.engage(f.body, { passive: true });
    const pose = this.p.ch?.brawl?.();
    if (pose?.clip) pose.play(null);
    this.mouth.cut('Thief', BOLTS);
  }

  strays(dt: number): boolean {
    if (!this.away) return false;
    if (!peacefulStarts()) { this.mood = 'cornered'; this.p.borrowPose('idle'); return false; }
    if (!may('thief-panic')) return false;
    const p = this.p, me = this.st.host.here;
    this.t += dt;
    if (this.mood === 'bolting') {
      const d = dist(p.pos, this.to), dx = (this.to[0] - p.pos[0]) / (d || 1), dz = (this.to[1] - p.pos[1]) / (d || 1);
      this.turn(yawFromDir(dx, dz), 12, dt);
      this.v = Math.min(DASH, this.v + 16 * dt, Math.max(3, d * 5));
      const s = Math.min(d, this.v * dt);
      p.nudge(dx * s, dz * s, NEVER);
      p.borrowPose('run', this.v);
      if (d - s < 0.05 || this.t > 2.5) {
        this.mood = 'puffed'; this.t = 0;
        p.borrowPose(anim(this.st.ctx, 'catch_breath') ?? 'idle');
        p.say(fresh(PUFFED, this.rng), 'annoyed');
      }
      return true;
    }
    const face = yawFromDir(me[0] - p.pos[0], me[1] - p.pos[1]);
    if (this.t > 0.3) this.turn(face, 7, dt);
    p.nudge(0, 0, NEVER);
    const caught = this.t > 0.4 && dist(p.pos, me) < 2.4;
    if (this.t < BREATHER && !(caught && Math.abs(wrapAngle(face - p.yaw)) < 0.6)) return true;
    this.stand();
    return false;
  }

  changed(s: FighterState) { if (!thiefFightAllowed()) return; if (this.away && s !== 'approach' && s !== 'circle') this.stand(); }

  private stand() {
    if (spares('thief-panic')) return;
    const f = this.f;
    this.mood = 'cornered';
    if (!f?.body || f.health <= 0) return;
    if (!peacefulStarts()) { this.p.borrowPose('idle'); return; }
    this.st.ctx.services.player.melee?.engage(f.body, { passive: false });
    this.mouth.cut('Thief', CORNERED);
    this.st.ctx.services.audio?.setIntensity?.(1, 'chase');
  }

  private turn(to: number, rate: number, dt: number) { this.p.yaw = wrapAngle(this.p.yaw + clamp(wrapAngle(to - this.p.yaw), -rate * dt, rate * dt)); }
}
