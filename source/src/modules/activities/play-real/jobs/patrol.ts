import type { XZ } from '../../../../core/data.ts';
import type { Appearance } from '../../../characters/api.ts';
import type { Figure, Shift } from '../../packs/jobs/shift.ts';
import { may } from '../../peaceful-people/rules.ts';
import type { Person, Role } from '../api.ts';
import { held, roster, safe, xz } from './enrol.ts';

type AnyShift = Shift<unknown>;
interface Quarry { look?: Appearance; who?: { name?: string }; fig?: Figure | null }
interface Runner {
  over?: unknown; p?: XZ; speed?: number; s?: number; buzzed?: boolean; stuck?: number; markT?: number; mark?: XZ; surge?: number; off?: number; offTo?: number;
  path?: { project(p: XZ, a?: number, b?: number): { s: number; d: number }; sample(s: number): { at: XZ } };
  field?: { clear(a: XZ, b: XZ): boolean };
  tick?(dt: number, c: unknown): { k: string }[];
}
interface Chase { fig?: Figure | null; s?: Quarry; r?: Runner | null; ending?: unknown; y?: number; gait?: number; tick?(dt: number): void }
interface Patrol { ledger?: unknown; live?: { list?: Quarry[]; foot?: Chase | null } | null; leaving?: Quarry[] }

export interface Casting {
  role: Role;
  name?: string;
  open?(plain: boolean): boolean;
  keeps?(plain: boolean): boolean;
  seize?(): void;
  resume?(): boolean;
  bound?(p: Person): void;
}

const inner = (sh: AnyShift) => sh as unknown as Patrol;
export const isPatrol = (sh: AnyShift) => !!inner(sh).ledger;

const bare = (n?: string) => { const s = n?.replace(/^the /, ''); return s ? s[0].toUpperCase() + s.slice(1) : undefined; };

export function patrolCast(sh: AnyShift, f: Figure, look: Appearance): Casting {
  const P = inner(sh), q = [...(P.live?.list ?? []), ...(P.leaving ?? [])].find((s) => s.look === look || s.fig === f);
  if (!q && look.outfit === 'police') return { role: 'ally', name: 'the backup officer' };
  const ctx = sh.s.ctx, r = roster(ctx)!;
  const chase = () => { const c = P.live?.foot; return c && (c.fig === f || (q && c.s === q)) ? c : null; };
  const boarding = () => !!(f.goal && f.arrive);
  const running = () => { const c = chase(); return c && c.fig === f && c.r && !c.r.over && !c.ending && !f.carried && f.ch.object.parent === sh.root ? c : null; };
  const gated = new WeakSet<Chase>();
  let felled: Chase | null = null;
  return {
    role: 'foe', name: bare(q?.who?.name),
    open: (plain) => (plain || !!running()) && !boarding(),
    keeps: (plain) => (plain || !!running()) && !boarding(),
    seize: () => {
      const c = (felled = running());
      if (!c || !c.tick || gated.has(c)) return;
      gated.add(c);
      const tick = c.tick.bind(c), who = roster(ctx)!.real.find(f.ch) as Person;
      c.tick = (dt) => { if (felled === c && held(f.ch)) f.p = xz(who.position); else tick(dt); };
    },
    resume: () => {
      const c = felled;
      felled = null;
      if (!c || c !== running()) return false;
      safe(() => getUp(c, f));
      return true;
    },
    bound: (p) => {
      let off: (() => void) | undefined, last = -9, n = 0;
      const sync = () => {
        const on = sh.s.live && may('engage') && !!chase();
        if (on) p.opts.ownFight = true; else delete p.opts.ownFight;
        if (on && !off) off = ctx.events?.on?.('player:attack', (e) => safe(() => {
          const c = chase();
          if (!c || c.fig !== f || !c.r || c.r.over || c.ending || e.target || ctx.time - last < 1.2) return;
          const dx = f.p[0] - e.x, dz = f.p[1] - e.z, d = Math.hypot(dx, dz);
          if (d > 2.6 || (d > 1.5 && (-Math.sin(e.yaw) * dx - Math.cos(e.yaw) * dz) / d < 0.3)) return;
          last = ctx.time;
          f.ch.impact?.({ x: e.x, y: e.y, z: e.z }, 0.4);
          if (!f.act(n++ % 2 ? 'dodge_left' : 'dodge_right', 0.6)) f.act('flinch');
        }));
        else if (!on && off) { off(); off = undefined; }
      };
      r.during(() => {
        if (!p.alive || p.released || !sh.s.live) { off?.(); off = undefined; delete p.opts.ownFight; return false; }
        sync();
        return true;
      });
    },
  };
}

function getUp(c: Chase, f: Figure) {
  const r = c.r!;
  if (!r.p) return;
  let at: XZ = [f.p[0], f.p[1]];
  if (r.path && r.field) {
    const on = r.path.project(at, Math.max(0, (r.s ?? 0) - 15), (r.s ?? 0) + 20), to = r.path.sample(on.s).at;
    if (!r.field.clear(at, to)) {
      const from = at;
      for (let k = 1; k <= 10; k++) { at = [from[0] + ((to[0] - from[0]) * k) / 10, from[1] + ((to[1] - from[1]) * k) / 10]; if (r.field.clear(at, to)) break; }
    }
    r.s = on.s;
  }
  r.p = at; r.speed = 0; r.mark = at; r.markT = 0; r.stuck = 0; r.surge = 0; r.off = r.offTo = 0;
  f.p = [at[0], at[1]]; f.lift = 0; f.place(); f.play('idle');
  c.y = f.ch.object.position.y; c.gait = 0;
  if (r.buzzed === false && r.tick) {
    const tick = r.tick.bind(r);
    r.tick = (dt, by) => { delete r.tick; const b = tick(dt, by); if (!r.buzzed && !r.over) { r.buzzed = true; b.push({ k: 'buzzed' }); } return b; };
  }
}
