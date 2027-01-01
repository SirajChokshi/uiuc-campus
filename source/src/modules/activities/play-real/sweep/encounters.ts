import { ahead } from '../cast/gender.ts';
import type { Object3D } from 'three/webgpu';
import type { V3 } from '../../../../core/physics.ts';
import type { Appearance } from '../../../characters/api.ts';
import type { ActivityInfo } from '../../api.ts';
import type { Session } from '../../packs.ts';
import type { Offer } from '../../packs/encounters/common.ts';
import type { Person, Stage } from '../../packs/encounters/stage.ts';
import type { Offence, Role, ThingOpts } from '../api.ts';
import { returned, taken } from '../../entry-thief/rejoin.ts';
import { beHeard } from '../../../hud/njack/heard.ts';
import { bystander } from '../../packs/encounters/banter.ts';
import { weigh } from '../justice/rules.ts';
import type { Registry } from '../registry.ts';
import { roster, type Hold, type Roster } from './enrol.ts';
import { BOOS, Fouls } from './foul.ts';
import { castHurtable, thiefFightAllowed } from '../../peaceful-encounters/rules.ts';

interface Inner { last: string; dodge: { reset(): void } }

const REFUSALS = ['Ow! Forget I asked!', 'I asked for help, not a beating!', 'Wow. I’ll handle it myself.', 'Never mind. I’m calling literally anyone else.'];

interface Scene {
  st: Stage; r: Roster; id: string; activity: ActivityInfo | null;
  phase: 'offer' | 'run' | 'over';
  cast: Map<Person, Hold>;
  soured: boolean;
  session?: Session;
  fouls?: Fouls;
}
const scenes = new WeakMap<Stage, Scene>();
const holds = new WeakMap<object, Hold>();
const waiting = new WeakMap<Stage, { p: Person; look: Appearance }[]>();
const kinds = new WeakMap<Object3D, ThingOpts>();

export const held = (p: object) => holds.get(p)?.held === true;
export const reeling = (p: object) => holds.get(p)?.busy === true;

export function mark<T extends Object3D>(o: T, what: string, name = what): T { kinds.set(o, { kind: 'scenery', what, name }); return o; }
export const unmark = (o: Object3D) => { kinds.delete(o); };

export function roleIn(name: string, order: number): Role {
  if (!castHurtable()) return 'exempt';
  if (name === 'Thief') return 'foe';
  return name && order < 2 ? 'client' : 'extra';
}

export function castMember(st: Stage, p: Person, look: Appearance) {
  if (!roster(st.ctx)) return;
  const l = waiting.get(st), a = ahead(look, p.name, 'extra', undefined, true)!;
  if (l) l.push({ p, look: a }); else waiting.set(st, [{ p, look: a }]);
}

export function stageProp(st: Stage, o: Object3D) {
  const r = roster(st.ctx);
  if (!r) return;
  const k = kinds.get(o) ?? { kind: 'exempt' as const, what: 'pickup' };
  const sc = scenes.get(st);
  r.thing(o, { ...k, source: 'encounters', ...(sc ? { activity: sc.activity } : {}) });
}
export const dropProp = (st: Stage, o: Object3D) => roster(st.ctx)?.forget(o);

export function openScene(st: Stage, id: string, offer: Offer, activity: ActivityInfo | undefined) {
  const r = roster(st.ctx);
  if (!r) return;
  const had = scenes.get(st);
  const sc: Scene = had ? Object.assign(had, { phase: 'offer', soured: false, session: undefined }) : { st, r, id, activity: activity ?? null, phase: 'offer', cast: new Map(), soured: false };
  scenes.set(st, sc);
  for (const t of r.real.things) if (t.object.parent === st.root) (t as { activity: ActivityInfo | null }).activity = sc.activity;
  admit(sc);
  const { over, leave } = offer;
  offer.over = () => sc.soured || !!over?.();
  if (!leave) offer.leave = () => (sc.soured ? 8 : 12);
  if (had) return;
  const clear = st.clear.bind(st);
  st.clear = () => {
    sc.phase = 'over';
    for (const o of [...st.root.children]) r.forget(o);
    clear();
  };
}

export function beginScene(st: Stage, s: Session) {
  const sc = scenes.get(st);
  if (!sc) return;
  sc.phase = 'run'; sc.session = s;
  s.cleanup(() => { sc.phase = 'over'; sc.session = undefined; stageFights(sc); });
}
function admit(sc: Scene) {
  const l = waiting.get(sc.st);
  if (!l) return;
  waiting.delete(sc.st);
  for (const { p, look } of l) if (sc.st.people.includes(p)) join(sc, p, look, sc.cast.size);
}

export function watchScene(st: Stage) { const sc = scenes.get(st); if (sc) { admit(sc); stageFights(sc); } }

function stageFights(sc: Scene) {
  const on = !!sc.session?.live && !!sc.session.data.brawl && thiefFightAllowed();
  for (const [p, h] of sc.cast) if (p.name === 'Thief' && h.person) { if (on) h.person.opts.ownFight = true; else delete h.person.opts.ownFight; }
}
export function yieldBody(st: Stage, p: Person) {
  const sc = scenes.get(st), h = holds.get(p);
  if (sc) stageFights(sc);
  if (!h?.held) return;
  (sc?.r.real as Registry | undefined)?.part?.(h.person!);
  h.person!.resume();
}

function join(sc: Scene, p: Person, look: Appearance, order: number) {
  const { st, r } = sc, inner = p as unknown as Inner;
  let owed: (() => void)[] = [];
  const put = (at: V3, yaw: number) => { p.pos[0] = at.x; p.pos[1] = at.z; p.position.set(at.x, at.y, at.z); p.yaw = yaw; };
  const whenFree = p.whenFree.bind(p);
  const h = r.enrol(p.actor ?? p.ch, {
    source: 'encounters', role: roleIn(p.name, order), name: p.name, look, activity: sc.activity,
    touchable: () => !p.hidden && !p.lent && !st.gone && !Object.prototype.hasOwnProperty.call(p, 'update'),
    take: () => { p.speed = 0; p.ch?.lookAt?.(null); taken(p, st.ctx, st.host.sites); },
    follow: put,
    back: (at, yaw) => {
      put(at, yaw);
      p.speed = 0;
      inner.dodge.reset();
      inner.last = '';
      if (p.path) p.s = Math.min(p.stopAt, p.path.project(p.pos, Math.max(0, p.s - 15), p.s + 15).s);
      const me = st.ctx.services.player.position;
      p.ch?.lookAt?.(() => (!p.moving && !p.hidden && Math.hypot(p.pos[0] - me.x, p.pos[1] - me.z) < 14 ? { x: me.x, y: me.y + 1.6, z: me.z } : null));
      const due = owed; owed = [];
      for (const f of due) f();
      returned(p);
    },
    judge: (o) => judge(sc, p, o),
  });
  if (!h) return;
  holds.set(p, h); sc.cast.set(p, h);
  p.whenFree = (f) => { if (h.held) owed.push(f); else whenFree(f); };
  if (h.person) r.real.link?.(h.person, p.ped);
  const remove = p.remove.bind(p);
  p.remove = () => { owed = []; h.drop(); sc.cast.delete(p); remove(); };
}

const line = (l: readonly string[], n: number) => l[n % l.length];

function sour(sc: Scene, p: Person) { if (!sc.soured) { sc.soured = true; p.say(line(REFUSALS, p.ped.id), 'annoyed'); } }

function judge(sc: Scene, p: Person, o: Offence): boolean {
  const { r, st } = sc;
  if (!castHurtable()) return true;
  if (p.name === 'Thief') return false;
  if (!o.byPlayer || o.cause === 'shove' || o.cause === 'knock') return false;
  if (o.cause === 'vehicle' && (weigh(o) === 'nudge' || (sc.id === 'bike' && (o.speed ?? 99) < 7))) return true;
  if (sc.phase === 'offer') {
    sour(sc, p);
    return false;
  }
  if (sc.phase === 'run' && sc.id === 'sprint' && sc.session?.live) {
    const ctx = st.ctx, fouls = (sc.fouls ??= new Fouls(ctx.rng?.('sprint-fouls') ?? Math.random));
    const me = ctx.services.player.position, behind = -Math.sin(p.yaw) * (me.x - p.pos[0]) - Math.cos(p.yaw) * (me.z - p.pos[1]) < 0;
    const crowd = !!ctx.services.pedestrians?.near?.(p.pos[0], p.pos[1], 12).some((q) => q !== p.actor?.ped && /^(walk|wait|idle|chat|cross|sit)$/.test(q.state));
    const f = fouls.take(o, ctx.time, behind, crowd);
    beHeard((p.actor?.ped ?? p.ped).position);
    p.say(f.line, 'annoyed');
    if (crowd && f.mood !== 'easy') bystander(ctx, p.pos, BOOS, fouls.pick);
    if (f.out) r.real.fail(`${p.name} called off the race over your fouls`);
    return true;
  }
  return false;
}
