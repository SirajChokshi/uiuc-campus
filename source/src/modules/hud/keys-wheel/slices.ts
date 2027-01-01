import type { Router } from '../../../core/keys/router.ts';
import type { Act, Context } from '../../../core/keys/scheme.ts';
import type { Page, Slice, Source } from '../../../core/keys/wheel.ts';
import type { Ctx } from '../../../core/types.ts';
import type { InventoryItem } from '../../activities/api.ts';
import type {} from '../../audio/api.ts';
import type {} from '../../homes/api.ts';
import type {} from '../../interiors/api.ts';
import type {} from '../../player/api.ts';
import type {} from '../../police/api.ts';
import type {} from '../../skate/api.ts';
import type {} from '../../transit/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { hasActivitiesKey, restart, shortcuts } from '../gameplay.ts';
import { resetOffered } from '../move-popin/hold.ts';
import { healing, healsCarried, quickPick } from '../ninput/quickpick.ts';

const CHASED = 'Lose the police first';
const BUSY = 'Finish or abandon the current activity first';

const STATIONS: Record<string, string> = {
  lofi: '#b79cff', synth: '#ff5fa8', house: '#35d0e8', jazz: '#6f9dff', folk: '#e8b04f', hiphop: '#ff8a3d', rock: '#f2535f',
};
const SPARE = ['#5fd3a0', '#c9a0ff', '#ffc24d', '#7fb8ff'];

export const hasRadio = (v: Vehicle | null | undefined) =>
  !!v && v.kind !== 'bike' && v.kind !== 'scooter' && !(v.kind === 'hatchback' && /\bcart\b/i.test(v.name ?? ''));
const twoWheels = (v: Vehicle) => v.kind === 'bike' || v.kind === 'scooter';
const sirens = (v: Vehicle) => v.kind === 'police' || v.kind === 'ambulance' || v.kind === 'firetruck';

export function splitStation(name: string): [string, string] {
  const m = /^(.*\S)\s+(\d{2,3}(?:\.\d)?)$/.exec(name);
  return m ? [m[1], m[2]] : [name, ''];
}

function itemLook(i: InventoryItem): [string, string] {
  const n = `${i.id} ${i.name}`.toLowerCase();
  if (/first ?aid|kit/.test(n)) return ['kit', '#f2535f'];
  if (/bandage/.test(n)) return ['bandage', '#f0a58a'];
  if (/energy/.test(n)) return ['bolt', '#c6e84a'];
  if (/water|bottle|soda|juice/.test(n)) return ['bottle', '#5fb8ff'];
  if (/coffee|latte|tea\b/.test(n)) return ['cup', '#d6a274'];
  if (/slice|pizza/.test(n)) return ['pizza', '#ffb04d'];
  return ['food', '#e8a066'];
}

const count = (n: number) => (n > 1 ? `×${n}` : undefined);
const brief = (effect: string) => effect.replace(/ \([^)]*\)/g, '').split(', ').slice(0, 2).join(', ');

interface Behind { flow?: { guided?: boolean; going?: boolean; b?: { free?: () => boolean } } }

export function builtIn(ctx: Ctx, R: Router): Source {
  const S = ctx.services;

  const indoors = () => !!S.interiors?.inside || !!S.homes?.current;
  const chased = () => (S.police?.level ?? 0) > 0;

  function radio(): Slice[] {
    const A = S.audio, list = A?.stations ?? [];
    if (!A || !list.length || !hasRadio(S.player?.vehicle)) return [];
    const now = A.station ?? null;
    const out = list.map((q, i): Slice => {
      const on = now === q.name || now === q.id, [title, freq] = splitStation(q.name), song = on ? A.nowPlaying : null;
      return {
        id: `station:${q.id}`, label: title, short: q.genre, badge: freq || undefined,
        detail: song ? `♪ ${song}` : [q.genre, freq].filter(Boolean).join(' · '),
        icon: Object.hasOwn(STATIONS, q.id) ? q.id : 'music', color: STATIONS[q.id] ?? SPARE[i % SPARE.length],
        on, order: i, run: () => A.setStation(q.id),
      };
    });
    out.push({ id: 'station:off', label: 'Radio off', short: 'Off', detail: now ? 'Turn the radio off' : 'The radio is off', icon: 'power', color: '#a6b2c4', on: !now, order: 1000, run: () => A.setStation(null) });
    return out;
  }

  function pack(): Slice[] {
    const A = S.activities;
    if (!A?.useItem) return [];
    return (A.inventory ?? []).filter((i) => i.usable && i.count > 0).map((i, k): Slice => {
      const [icon, color] = itemLook(i);
      return { id: `item:${i.id}`, label: i.name, detail: brief(i.effect ?? ''), icon, color, badge: count(i.count), off: i.idle || undefined, order: k, run: () => { A.useItem!(i.id); } };
    });
  }

  function heal(order: number): Slice | null {
    const A = S.activities;
    if (!A?.useItem) return null;
    const items = A.inventory ?? [], { health, stamina } = ctx.state, pick = quickPick(items, health, stamina);
    const base = { id: 'heal', label: 'Quick heal', short: 'Heal', icon: 'cross', color: '#52d391', act: 'heal' as Act, order };
    if (pick) return { ...base, detail: `${pick.name} · ${brief(pick.effect ?? '')}`, badge: count(healing(pick) ? healsCarried(items) : pick.count) };
    const carried = items.filter((i) => i.usable && i.count > 0);
    const off = !carried.length ? 'Your backpack is empty' : health <= 90 ? 'Nothing in your backpack heals' : 'You don’t need healing right now';
    return { ...base, off, badge: count(healsCarried(carried)) };
  }

  function board(order: number, c: Context): Slice | null {
    const K = S.skate, P = S.player;
    if (!K) return null;
    if (c === 'skate') return { id: 'skate', label: 'Get off', detail: 'Put the skateboard away', icon: 'skate', color: '#4fc3f7', act: 'skateboard', order, off: K.held ? 'Wait for the start' : undefined };
    const off = K.forbidden || (indoors() ? 'No skating indoors' : P.swimming || (P.waterDepth ?? 0) > 0.3 ? 'Can’t skate in water' : c === 'fight' ? 'Finish the fight first' : '');
    return { id: 'skate', label: 'Skateboard', short: 'Skate', detail: 'Hop on and ride', icon: 'skate', color: '#4fc3f7', act: 'skateboard', order, off: off || undefined };
  }

  function activities(order: number, c: Context): Slice[] {
    const A = S.activities;
    if (!A) return [];
    const o = A.objective, run = A.active;
    if (o || run) {
      const title = o?.title || run?.name || 'This activity', id = run?.id;
      const only = (f: () => void) => () => { if ((A.objective || A.active) && A.active?.id === id) f(); };
      const out: Slice[] = [];
      const again = restart(S), held = !again && chased() && !!restart({ ...S, police: undefined });
      if (again || held) out.push({
        id: 'restart', label: 'Restart activity', short: 'Restart', detail: title, icon: 'restart', color: '#ffc24d', order,
        off: held ? CHASED : c === 'ride' ? 'Get off first' : undefined, confirm: `${title} starts over from the beginning`,
        run: only(() => { if (!again?.()) S.hud?.toast('Can’t restart right now', 2); }),
      });
      const leave = c === 'game';
      out.push({
        id: 'abandon', label: leave ? 'Leave' : 'Abandon activity', short: leave ? 'Leave' : 'Abandon', detail: title, icon: leave ? 'leave' : 'quit', color: '#f2535f', order: order + 1,
        confirm: `Your progress in ${title} will be lost`, run: only(() => A.abandon()),
      });
      return out;
    }
    const r = A.reputation;
    if (!A.openProgress || !r) return A.openMenu ? [{ id: 'activities', label: 'Activities', detail: 'Find something to do', icon: 'star', color: '#ffc24d', order, off: chased() ? CHASED : undefined, run: () => A.openMenu!() }] : [];
    const next = A.retryable ? `Retry: ${A.retryable.name}` : A.suggestion ? `Up next: ${A.suggestion.name}` : `Level ${r.level} · ${r.title}`;
    const s: Slice = { id: 'activities', label: 'Activities', detail: next, icon: 'star', color: '#ffc24d', order, off: chased() ? CHASED : undefined };
    const f = (A as Behind).flow;
    const keyed = (c === 'foot' || c === 'fight' || c === 'skate') && hasActivitiesKey(A) && f?.guided !== false && !f?.going && f?.b?.free?.() !== false;
    return [keyed ? { ...s, act: 'activities' } : { ...s, run: () => A.openProgress!() }];
  }

  function garage(order: number): Slice | null {
    const g = S.vehicles && shortcuts(S, ctx.interactions).find((q) => q.label === 'My garage');
    if (!g) return null;
    const off = g.disabled ? g.detail : S.activities?.active ? BUSY : indoors() ? 'Step outside first' : '';
    return { id: 'garage', label: 'My garage', short: 'Garage', detail: g.detail, icon: 'garage', color: g.color, act: 'horn', order, off: off || undefined };
  }

  function walk(order: number): Slice {
    const on = R.latched.has('walk');
    return { id: 'walk', label: 'Walk', detail: on ? 'Walking · choose to jog again' : 'Slow down to a stroll', icon: 'walk', color: '#9fd18b', on, order, off: S.player.swimming ? 'You’re swimming' : undefined, run: () => R.toggle('walk') };
  }

  function unstick(order: number, c: Context): Slice {
    const asked = resetOffered(ctx), p = ctx.interactions?.active.find((q) => q.action === 'unstick');
    if (c === 'drive') {
      const v = S.player.vehicle, st = v && S.vehicles?.status?.(v);
      const detail = p?.label || (st?.condition === 'flooded' ? 'Tow it back to shore' : st?.flipped ? 'Put it back on its wheels' : 'Put it back on the road');
      return { id: 'unstick', label: 'Reset vehicle', short: 'Reset', detail, icon: 'wrench', color: asked ? '#ff8a3d' : '#c3cdda', act: 'unstick', order };
    }
    return { id: 'unstick', label: 'Get unstuck', short: 'Unstick', detail: c === 'skate' ? 'Step off onto clear ground' : 'Move to the nearest clear spot', icon: 'unstick', color: asked ? '#ff8a3d' : '#c3cdda', act: 'unstick', order };
  }

  const map = (order: number): Slice => ({ id: 'map', label: 'Map', detail: 'Find places and set a waypoint', icon: 'map', color: '#c77dff', act: 'map', order });
  const phone = (order: number): Slice => ({ id: 'phone', label: 'Phone', detail: 'Jobs, homes and your backpack', icon: 'phone', color: '#7fb8ff', act: 'phone', order });
  const camera = (order: number): Slice => ({ id: 'camera', label: 'Camera', detail: 'Change the view', icon: 'camera', color: '#8fd3d0', act: 'camera', order });

  function offers(): Slice[] {
    if (R.offered === 'talent') return [{ id: 'talent', label: 'Choose a talent', short: 'Talent', detail: 'Pick a new edge for activities', icon: 'gem', color: '#ffc24d', act: 'talent', order: 1 }];
    if (R.offered === 'swap') return [{ id: 'swap', label: 'Swap offer', short: 'Swap', detail: 'See another job', icon: 'swap', color: '#ffc24d', act: 'swap', order: 1 }];
    return [];
  }

  function vehicle(v: Vehicle): (Slice | null)[] {
    const st = S.vehicles?.status?.(v), lit = !!v.lights;
    const out: (Slice | null)[] = [{
      id: 'lights', label: twoWheels(v) ? 'Lights' : 'Headlights', short: 'Lights', detail: lit ? 'On' : 'Off', icon: 'lights', color: '#ffe08a', act: 'lights', on: lit, order: 10,
      off: st?.condition === 'wrecked' || v.health <= 0 ? 'The vehicle is wrecked' : undefined,
    }];
    if (sirens(v)) out.push({ id: 'siren', label: 'Siren', detail: v.siren ? 'On' : 'Off', icon: 'siren', color: '#ff6b6b', act: 'horn', on: !!v.siren, order: 15 });
    return out;
  }

  function actions(c: Context): (Slice | null)[] {
    const P = S.player;
    switch (c) {
      case 'foot': case 'fight':
        return [board(10, c), heal(20), ...activities(30, c), map(40), phone(50), camera(60), walk(70), unstick(80, c), garage(90)];
      case 'skate':
        return [board(10, c), heal(20), ...activities(30, c), map(40), phone(50), camera(60), unstick(80, c)];
      case 'drive':
        return [...(P.vehicle ? vehicle(P.vehicle) : []), heal(20), ...activities(30, c), map(40), phone(50), camera(60), unstick(80, c)];
      case 'ride':
        return [heal(20), ...activities(30, c), map(40), phone(50), camera(60)];
      case 'game':
        return [...(S.activities?.objective || S.activities?.active ? activities(30, c) : []), map(40), camera(60)];
      default: { const never: never = c; void never; return []; }
    }
  }

  return (c, page: Page) => {
    if (!S.player) return [];
    switch (page) {
      case 'radio': return c === 'drive' ? radio() : [];
      case 'pack': return c === 'game' ? [] : pack();
      case 'actions': return [...offers(), ...actions(c)].filter((s): s is Slice => !!s);
      default: { const never: never = page; void never; return []; }
    }
  };
}
