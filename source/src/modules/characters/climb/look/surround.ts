import { carrying } from '../idle/carried.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { V3 } from '../../motionfx/controls.ts';
import type { Ped } from '../../../pedestrians/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { AROUND, type Sight, type Surround } from './interest.ts';

const LOUD = new Set(['confront', 'shove', 'startle', 'fight', 'panic', 'intervene']);
const NOTICE = new Set(['bump', 'meet', 'invite', 'cheer', 'talk', 'point', 'play', 'help', 'gape']);
const DRIVERS = new Set(['dodge', 'panic', 'nearMiss', 'rage']);

const GAMES = new Set(['basketball', 'field_goals', 'disc_catch', 'volleyball', 'drumline', 'club_fair', 'photo', 'skate_session']);
const STROLLS = new Set(['intro', 'tour', 'tour_guide', 'collectibles', 'story', 'delivery']);

const low = (state: string) => (state === 'sit' ? 1.15 : state === 'down' || state === 'hit' ? 0.5 : state === 'cower' ? 0.9 : 1.6);
const eyesOf = (p: Ped) => (p.anim?.startsWith('sit_ground') ? 0.75 : p.anim === 'sit' ? 1.15 : low(p.state));
const roof = (v: Vehicle) => Math.min(1.6, (v.size?.y ?? 1.4) * 0.8);

let hear: (() => void) | null = null;
export const hearInput = () => hear?.();

export function surround(ctx: Ctx) {
  const news: Surround['news'] = [];
  const from = { x: 0, y: 0, z: 0 }, to = { x: 0, y: 0, z: 0 };
  const spots = new Map<unknown, V3>();
  let swung = -9, last = -1, struck = -9;

  const spot = (key: unknown, x: number, y: number, z: number) => {
    let p = spots.get(key);
    if (!p) { if (spots.size > 128) spots.clear(); spots.set(key, (p = { x, y, z })); }
    p.x = x; p.y = y; p.z = z;
    return p;
  };
  const tell = (at: V3 | undefined, up: number, pull: number, reach: number, hold = 1.8, urgent = false) => {
    if (!at || !Number.isFinite(at.x + at.y + at.z)) return;
    if (news.length > 8) news.shift();
    news.push({ key: at, at, up, pull, reach, hold, again: 5, urgent, open: true, when: ctx.time });
  };
  const car = (v: Vehicle | undefined, pull: number, reach: number, urgent = false) => { if (v && v.driver !== 'player') tell(v.position, roof(v), pull, reach, 1.8, urgent); };

  const E = ctx.events;
  E.on('ped:react', (e) => {
    if (!e.ped) return;
    if (LOUD.has(e.reaction)) tell(e.ped.position, 1.6, 2, 12, 2, true);
    else if (NOTICE.has(e.reaction)) tell(e.ped.position, eyesOf(e.ped), 1.3, 7, 1.4);
  });
  E.on('traffic:honk', (e) => car(e.vehicle, 1.8, 20, true));
  E.on('traffic:react', (e) => { if (DRIVERS.has(e.kind)) car(e.vehicle, 1.6, 14, e.kind === 'nearMiss'); });
  E.on('vehicle:siren', (e) => { if (e.on) car(e.vehicle, 2, 40, true); });
  E.on('vehicle:wrecked', (e) => car(e.vehicle, 2.2, 25, true));
  E.on('world:prop-broken', (e) => { if (e.prop) tell({ x: e.prop.x, y: e.prop.y, z: e.prop.z }, 0.8, 2, 20, 1.8, true); });
  E.on('squirrel:beg', (e) => tell(e.squirrel?.position, 0.15, 1.3, 5, 2.5));
  E.on('player:attack', () => { struck = ctx.time; });

  const S: Surround = {
    free: false, busy: false, news, view: NaN,
    scan(x, y, z, out) {
      const G = ctx.services, inside = !!G.interiors?.inside;
      for (const p of ctx.interactions?.active ?? []) {
        const it = p.item;
        if (!it.at || (it.radius ?? 2.5) > 8 || it.reach === false) continue;
        const at = typeof it.at === 'function' ? it.at() : it.at;
        if (!at) continue;
        out.push({ key: it, at: typeof it.at === 'function' ? spot(it, at.x, at.y, at.z) : at, up: at.y - y > 0.5 ? 0 : 1.1, pull: 0.9, reach: 6, hold: 1.3, again: 12, open: true });
      }
      let people = 0;
      for (const p of G.pedestrians?.near(x, z, 9) ?? []) {
        if (p.state === 'drive') continue;
        people++;
        const v = p.velocity ? Math.hypot(p.velocity.x, p.velocity.z) : p.state === 'walk' || p.state === 'cross' ? 1.3 : 0;
        const odd = p.state === 'flee' || p.state === 'down' || p.state === 'hit' || p.state === 'dodge' || p.state === 'cower';
        const pull = odd ? 1.3 : p.state === 'greet' || p.reaction ? 1 : p.state === 'npc' ? 0.85 : v > 2.5 ? 0.95 : v > 0.4 ? 0.7 : p.state === 'chat' ? 0.65 : 0.55;
        out.push({ key: p.position, at: p.position, up: eyesOf(p), pull, reach: odd ? 9 : 7, hold: odd ? 1.8 : 1.5, again: 14 });
      }
      if (inside && !people && G.indoorlife?.active) for (const d of G.indoorlife.dwellers()) {
        if (d.id === undefined || Math.abs(d.x - x) > 6 || Math.abs(d.z - z) > 6) continue;
        const key = `d${d.id}`;
        out.push({ key, at: spot(key, d.x, y, d.z), up: d.anim?.startsWith('sit') ? 1.15 : 1.6, pull: d.moving ? 0.7 : 0.55, reach: 6, hold: 1.2, again: 14 });
      }
      const goal = G.activities?.objective;
      if (goal?.target && !goal.path) {
        const [gx, gz] = goal.target;
        if (Math.hypot(gx - x, gz - z) < 30) out.push({ key: goal.title, at: spot('goal', gx, goal.y ?? y, gz), up: 1.4, pull: 0.8, reach: 30, hold: 1.3, again: 10 });
      }
      if (inside) return;
      for (const v of G.vehicles?.near(x, z, 18) ?? []) {
        const sp = Math.abs(v.speed);
        if (v.driver === 'player' || (sp < 2.5 && !v.siren)) continue;
        const two = v.kind === 'bike' || v.kind === 'scooter';
        out.push({ key: v.position, at: v.position, up: two ? 1.5 : roof(v), pull: v.siren ? 1.6 : two ? 0.85 : 0.6 + Math.min(0.4, sp / 30), reach: v.siren ? 18 : two ? 9 : 14, hold: 1.5, again: 15 });
      }
      for (const o of G.police?.officers ?? []) {
        if (Math.abs(o.position.x - x) < 20 && Math.abs(o.position.z - z) < 20) out.push({ key: o.position, at: o.position, up: 1.6, pull: 1.2, reach: 20, hold: 1.4, again: 6, urgent: true });
      }
      for (const l of G.landmarks?.list ?? []) {
        if (l.hidden || l.buildingId !== null || l.lod < 0 || l.radius > 10) continue;
        if (Math.abs(l.at[0] - x) > 35 || Math.abs(l.at[1] - z) > 35) continue;
        out.push({ key: l.key, at: spot(l.key, l.at[0], y, l.at[1]), up: 3, pull: 0.75, reach: 35, hold: 1.8, again: 90, open: true });
      }
    },
    sees(x, y, z, s: Sight) {
      from.x = x; from.y = y; from.z = z; to.x = s.at.x; to.y = s.at.y; to.z = s.at.z;
      return ctx.interactions?.reaches(from, to) ?? true;
    },
  };
  AROUND.now = S;
  hear = () => {
    const i = ctx.input, now = ctx.time;
    if (!i) return;
    if (i.pressed('attack')) struck = now;
    else if (i.pressed('interact') && ctx.interactions?.active.length) struck = Math.max(struck, now - 2);
    if (Math.abs(i.lookX) > 0 || i.held('lookLeft') || i.held('lookRight')) swung = now;
  };

  return () => {
    const P = ctx.services.player, now = ctx.time;
    if (now < last) { news.length = 0; swung = struck = -9; }
    last = now;
    while (news.length && news[0].when < now - 1) news.shift();
    S.free = !!P && P.mode === 'foot' && !P.vehicle && !P.dead && !P.firstPerson && !P.boarding && !P.traversing && !P.performing && now - struck > 3;
    const A = ctx.services.activities, kind = A?.active?.kind;
    if (kind === 'lantern_event') carrying();
    S.aboard = !!P && (!!P.vehicle || P.mode === 'drive' || P.mode === 'ride' || !!P.boarding || !!ctx.services.skate?.riding);
    S.busy = !!kind && (GAMES.has(kind) || (!STROLLS.has(kind) && A!.objective?.timeLeft !== undefined));
    S.view = P && (P.cameraFocused || now - swung < 0.6) && !P.cameraShotActive ? P.cameraYaw : NaN;
  };
}
