import { dist } from '../../../graph.ts';
import { local } from '../../../packs/jobs/roads.ts';
import { WARN, type Bar } from '../../../packs/jobs/panel.ts';
import { shuffled, type Figure } from '../../../packs/jobs/shift.ts';
import { kit } from '../../../plan.ts';
import type { Behaviour, Crew, KindDef, Place, PlanCtx } from '../api.ts';
import { makeCall } from '../kit.ts';
import { bystander, settleCall } from '../people.ts';
import { sideOf } from '../scout/scout.ts';
import { blaze } from './blaze.ts';
import { CHIEF, isFinale, linesFor } from './lines.ts';
import { FINALES, SCRIPTS, type FinaleId } from './scripts.ts';
import { stage } from './stage.ts';
import { anywhere, venue } from './venues.ts';
import { cheerOff, noteCooled, spreadTip, waveGoal, waveTip } from '../../../play-fix/fire/finale.ts';

const FLAME = '#ff8a3c';
const recent: { id: FinaleId; name: string }[] = [];
export function remember(id: string, name: string) {
  if (!isFinale(id)) return;
  recent.push({ id, name });
  if (recent.length > 6) recent.shift();
}
export const forget = () => { recent.length = 0; };

function choose(c: PlanCtx): { id: FinaleId; p: Place } | null {
  const asked = c.variant && isFinale(c.variant) ? c.variant : null;
  const age = (id: FinaleId) => { const i = recent.map((r) => r.id).lastIndexOf(id); return i < 0 ? 0 : i >= recent.length - 2 ? 2 : 1; };
  const clash = (id: FinaleId) => (c.before.some((b) => SCRIPTS[id].settings.includes(b.place.setting)) ? 1 : 0);
  const order = asked ? [asked] : shuffled(FINALES, c.rng).sort((a, b) => age(a) * 2 + clash(a) - age(b) * 2 - clash(b));
  const stale = recent.map((r) => r.name);
  for (const id of order) { const p = venue(c, id, stale); if (p) return { id, p }; }
  if (c.far < 450) for (const id of order) { const p = anywhere(c, id); if (p && p.stop.leg < c.far * 1.3) return { id, p }; }
  for (const [lo, hi] of c.rough ? [] : [[0.75, c.far * 1.2 + 80], [0.6, Math.max(c.far * 1.3, 900)]]) {
    const wider = { ...c, near: c.near * lo, far: hi };
    for (const id of order) { const p = venue(wider, id, stale); if (p) return { id, p }; }
  }
  for (const id of order) { const p = anywhere(c, id); if (p) return { id, p }; }
  if (asked) {
    const wide = { ...c, near: 80, far: 2600, avoid: [] };
    const p = venue(wide, asked, stale) ?? anywhere(wide, asked);
    if (p) return { id: asked, p };
  }
  return null;
}

export const finale: KindDef = {
  kind: 'finale', variants: FINALES,
  plan(c) {
    const got = choose(c);
    if (!got) return null;
    const { id, p } = got, { recipe, decor } = stage(c, id, p);
    const call = makeCall(c, 'finale', id, p, recipe, linesFor('finale', p, c.rng, id), { decor });
    call.time += Math.ceil(recipe.spots.filter((q) => q.extra?.more).length * 1.5);
    const s = p.stop, side = -sideOf(s, p.center), crowd = [...(call.crowd ?? [])];
    for (const u of [-13, 11, 15, -3]) {
      if (crowd.length >= 5) break;
      const q = c.roads.verge(local(s.center, s.yaw, u), s.yaw, s.width, side, 0.6);
      if (q && dist(q, call.hydrant.at) > 2 && crowd.every((o) => dist(o, q) > 1.5)) crowd.push(q);
    }
    call.crowd = crowd;
    return call;
  },
  live: (crew) => direct(crew),
};

const CHEER_ON = ['You’ve got this!', 'Get it! Get it!', 'Woo! Soak it!'];

function direct(crew: Crew): Behaviour {
  const { shift: sh, sim, call } = crew;
  settleCall(call, crew.ctx?.services?.characters, sim.victims);
  if (!isFinale(call.variant)) return {};
  const id = call.variant, S = SCRIPTS[call.variant], last = S.acts.length - 1;
  let act = 0, since = 0, over = false, close = false;
  const fans: Figure[] = [];
  const key = {}, burn = blaze(crew);
  let freedAt = -99;

  sh.later(0.4, () => {
    if (over || crew.arrived) return;
    sh.panel.callout(sh.L.scenes.length > 1 ? 'Final call' : 'Major fire', FLAME, `${S.title} · ${call.place.name}`);
    sh.sound('siren_blip', 0.7);
    sh.music(0.7, 'chase');
  });
  for (const v of sim.victims.slice(0, 1)) {
    const s = call.stop, side = sideOf(s, v.at);
    for (const u of [-22, 22]) {
      const q = sh.c.roads.verge(local(s.center, s.yaw, u), s.yaw, s.width, side, 0.6);
      if (!q || sim.cells.some((c) => dist(c.spec.at, q) < 6)) continue;
      const f = crew.actor(q, kit.yawTo(q, call.place.center), 'cower', bystander(call, q));
      if (f) fans.push(f);
    }
  }
  const mine = (i: number) => (sim.cells[i]?.spec.extra?.act ?? act) === act;
  const brewing = () => {
    if (act >= last || sim.burning !== 1) return undefined;
    const now = sim.cells.find((c) => c.lit), next = sim.cells.find((c) => c.pending === act + 1);
    return now && next && now.heat < 0.4 ? crew.spots[next.i] : undefined;
  };

  return {
    arrive() {
      since = crew.onScene;
      sh.music(0.85, 'chase');
    },
    tick() {
      burn();
      if (!close && act === last && sim.burning === 1 && sim.cells.some((c) => c.lit && c.heat < 0.35)) {
        close = true;
        sh.chat(call.lines.who, CHEER_ON, 1);
      }
    },
    on(e) {
      switch (e.type) {
        case 'wave': {
          act = Math.min(last, e.wave); since = crew.onScene;
          const A = S.acts[act];
          sh.alarm(A.shout, act === last ? `Final wave · ${sim.burning} fires · ${A.goal}` : `Wave ${act + 1} of ${last + 1} · ${A.goal}`, 'wreck_ignite');
          sh.sound('siren_chirp', 0.5);
          sh.feel(0.6, 300);
          sh.music(act === last ? 1 : 0.92, 'chase');
          crew.spots.filter((f) => sim.cells[f.i].lit).slice(0, 3).forEach((f) => sh.burst('fire', f.src, { scale: act === last ? 4 : 3 }));
          for (const f of fans) { f.play('cower'); f.after(2.5, () => f.play('point', 'talk')); }
          if (crew.onScene - freedAt < 6) sh.also(CHIEF, A.radio); else sh.say(CHIEF, A.radio);
          return true;
        }
        case 'fled': freedAt = crew.onScene; return;
        case 'freed': {
          freedAt = crew.onScene;
          for (const f of fans) f.play('cheer');
          return;
        }
        case 'cooled': noteCooled(sim, e.at); return;
        case 'blown': sh.chat(CHIEF, 'Whoa! Shake it off and keep spraying!', 0); return;
        case 'lost': sh.chat(call.lines.who, 'Oh no! Well… it builds character.', 0); return;
        case 'out':
          if (sim.over) { sh.burst('confetti', sh.s.ground(call.place.center, 4), { count: 60 }); sh.sound('applause', 0.6); sh.music(0.3, 'quest'); cheerOff(fans, crew.here); }
          return;
        default: return;
      }
    },
    goal() {
      const stuck = sim.victims.filter((q) => sim.active(q)), v = stuck[0];
      if (stuck.length > 1) return S.acts[act].goal;
      return v ? `Free ${v.name}, the ${v.role === 'RA' ? 'RA' : v.role.toLowerCase()}` : waveGoal(sim, id, act, act === 0 && call.variant === 'dorm' ? 'Stop the fire spreading' : S.acts[act].goal);
    },
    hint() {
      if (!crew.aim || sim.cells.some((c) => c.embers)) return undefined;
      if (brewing()) return 'More smoke nearby. This isn’t over yet';
      const t = crew.onScene - since;
      if (!act) return t > 2.5 && t < 8 ? (sim.victims.some((v) => sim.active(v)) ? S.acts[0].tip : spreadTip(sim)) : undefined;
      return t < 6 ? waveTip(sim, id, act, S.acts[act].tip) : undefined;
    },
    bars(bars: Bar[]) {
      if (bars.length > 4) return bars;
      const cells = sim.cells.filter((c) => mine(c.i) && c.burned);
      const left = cells.reduce((n, c) => n + c.heat * c.spec.tough, 0), all = cells.reduce((n, c) => n + c.spec.tough, 0) || 1;
      const bar: Bar = { label: act === last ? 'Final wave' : `Wave ${act + 1} of ${last + 1}`, value: (act + 1 - left / all) / (last + 1), color: WARN };
      return [bars[0], bar, ...bars.slice(1)].filter(Boolean);
    },
    paint() {
      burn();
      const f = brewing();
      if (f) crew.mark(key, { x: f.src.x, y: f.src.y + 3.5, z: f.src.z }, 'flame');
    },
    end() { over = true; },
  };
}
