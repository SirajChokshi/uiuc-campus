import { lowerFirst } from '../hard-play-firesweep/words.ts';
import type { Anim } from '../../../../characters/api.ts';
import { BAD, GOOD, healthColor, WARN, type Bar } from '../../../packs/jobs/panel.ts';
import { inView, type Fader, type Figure } from '../../../packs/jobs/shift.ts';
import { holdGround } from '../../../../vehicles/njobs/held.ts';
import { inWorld } from '../../../play-world/fire/lean.ts';
import type { Behaviour, Crew, SimEvent, Spot, Threat } from '../api.ts';
import { watcher } from '../people.ts';
import { facing, type Cast, type Scene, type Words } from './layout.ts';
import { fitsCry, Steady } from '../../../play-fix/fire/street.ts';

const lower = lowerFirst;
const hex = (n: number) => Math.round(n).toString(16).padStart(2, '0');

export function pressing(crew: Pick<Crew, 'sim'> & { aim?: Spot | null }): Threat | undefined {
  const { sim } = crew, all = sim.threats();
  const held = crew.aim && all.find((t) => t.at === crew.aim!.i && t.what !== 'victim' && (t.what !== 'surge' || t.left < 3));
  if (held && (held.what === 'stakes' || held.what === 'surge' || sim.cells[held.at].soak > 0)) return held;
  for (const t of all) {
    if (t.what === 'surge') { if (t.left < 3) return t; continue; }
    if (t.what === 'hazard') { const h = sim.hazards.find((q) => q.at === t.at); if (h && sim.cost(h.source) < t.left) continue; }
    if (t.what === 'spread') { const k = sim.chains.find((q) => q.next === t.at); if (k && k.row.reduce((n, i) => n + (sim.cells[i].lit ? sim.cost(i) : 0), 0) < t.left) continue; }
    return t;
  }
  return undefined;
}

export function live(crew: Crew): Behaviour {
  const sc = crew.call.extra?.vehicle as Scene | undefined;
  if (!sc) return {};
  const { shift: S, sim, call } = crew, who = call.lines.who, party = sc.mood === 'party';

  for (const d of sc.dress) if (crew.ctx.assets?.get?.(d.model)) crew.prop(d.form, d.at, d.yaw, d.model);
  const from = call.stop.center;
  let holding = true;
  crew.own(() => { holding = false; });
  if (!inWorld(S) && (Math.hypot(crew.here[0] - from[0], crew.here[1] - from[1]) > 200 || !inView(crew.ctx, from))) {
    for (const q of crew.spots) {
      const dx = from[0] - q.at[0], dz = from[1] - q.at[1], n = Math.hypot(dx, dz) || 1;
      for (let k = 4; k < Math.min(n, 18); k += 5) holdGround(S.S.vehicles, q.at[0] + (dx / n) * k, q.at[1] + (dz / n) * k, facing(q.at, from), 7, 6, () => holding);
    }
    for (const c of sc.cast) holdGround(S.S.vehicles, c.at[0], c.at[1], 0, 4, 4, () => holding);
  }
  for (const q of crew.spots) if (q.prop && q.spec.form === 'grill') q.prop.scale.setScalar(1.5);
  const cast: { f: Figure; c: Cast; fled: boolean }[] = [];
  for (const [i, c] of sc.cast.entries()) {
    const f = crew.actor(c.at, facing(c.at, call.place.center), 'idle', watcher(call, c.look, c.lead ? call.lines.who : c.look?.occupation ?? 'bystander', i));
    if (f) cast.push({ f, c, fled: false });
  }
  for (const s of crew.spots) if (s.vehicle && s.spec.on === undefined && !sim.cells[s.i].lit && !sim.cells.some((o) => o.lit && o.spec.on === s.i)) s.vehicle.indicator = null;

  const glad = call.lines.bye;
  const keys = new Map<number, object>();
  const key = (i: number) => { let k = keys.get(i); if (!k) keys.set(i, (k = {})); return k; };
  const char = new Map<number, { rgb: number[]; k: number; shown: number }>();
  const paid = new Set<string>();
  const steady = new Steady(), urge = () => steady.hold(sim, pressing(crew));
  let crowd: Fader | undefined, spark = 0, urged = false, over = false;

  const react = (good: boolean, strong = false) => cast.forEach((m, n) => m.f.after(n * 0.15, () => {
    if (over || m.f.moving) return;
    if (good) { if (!m.f.act(party ? 'cheer_jump' : 'nod', 1.6)) m.f.act('clap', 1.5); return; }
    if (strong && !m.fled && m.c.back && (party ? n % 2 === 0 : true)) {
      m.fled = true; const to = m.c.back;
      m.f.walk(() => to, 3.6, () => { m.f.face(call.place.center); m.f.play(m.c.idle, 'talk'); });
      return;
    }
    m.f.act((['gasp', 'startle', 'shake_head'] as Anim[])[n % 3]);
  }));
  const quip = (list: string[], cut = false) => { if (cut) S.remark(`veh-${call.variant}-${list[0]}`, who, list, 8); else S.chat(who, list, 1); };

  const words = (e: SimEvent): Words | undefined => ('at' in e ? sc.say[`${e.type}:${e.at}`] : undefined) ?? sc.say[e.type];
  const good = (e: SimEvent & { at: number }, w: Words | undefined) => {
    const id = `${e.type}${e.at}`;
    if (!w) return false;
    if (paid.has(id)) { S.panel.callout(w[0], GOOD, w[1], true); return true; }
    paid.add(id); S.sound('splash_big', 0.6); S.award(S.c.pay * 0.03, w[0], GOOD, w[1]); return true;
  };
  const bad = (w: Words, sound = 'wreck_ignite') => { S.alarm(w[0], w[1], sound); return true; };

  const scorch = (s: Spot, dt: number) => {
    const v = s.vehicle;
    if (!v?.repaint || v.kind === 'truck') return;
    let c = char.get(v.id);
    if (!c) {
      const p = /^#?([0-9a-f]{6})$/i.exec(String(v.object.userData.paint ?? s.spec.car?.color ?? ''));
      if (!p) return;
      const n = parseInt(p[1], 16);
      char.set(v.id, (c = { rgb: [n >> 16, (n >> 8) & 255, n & 255], k: 0, shown: 0 }));
    }
    if (c.k >= 1) return;
    c.k = Math.min(1, c.k + dt / 10);
    if (c.k - c.shown < 0.05) return;
    c.shown = c.k;
    const m = c.k * 0.7, soot = [38, 34, 31];
    v.repaint(`#${c.rgb.map((x, i) => hex(x + (soot[i] - x) * m)).join('')}`);
  };

  return {
    arrive() {
      cast.forEach((m, n) => m.f.after(0.2 + n * 0.25, () => { m.f.face(call.place.center); m.f.play(m.c.idle, 'talk'); }));
      if (party) { crowd = S.loop('amb_crowd', 0.5, S.s.ground(call.place.center, 1)); crew.own(() => crowd?.end(1)); }
      const lead = crew.spots.find((s) => s.vehicle && sim.cells[s.i].lit);
      if (lead && !party) S.sound('horn_double', 0.5, lead.src);
    },

    tick(dt) {
      for (const s of crew.spots) if (s.vehicle && sim.cells[s.i].lit) scorch(s, dt);
      if (sim.over && !over) {
        over = true; crowd?.end(0.8);
        call.lines.bye = sim.setbacks ? sc.glum : glad;
        cast.forEach((m, n) => m.f.after(n * 0.25, () => { if (m.f.moving) return; m.f.face(crew.here); m.f.play(n ? 'clap' : 'cheer', 'cheer'); m.f.after(6, () => { if (!m.f.moving) m.f.play('idle'); }); }));
        if (!sim.setbacks && party) { S.burst('confetti', S.s.ground(call.place.center, 3), { count: 60, scale: 1.5 }); S.sound('applause', 0.6); }
        return;
      }
      if (sim.t <= 0) return;
      const t = urge();
      if (!t) return;
      const s = crew.spots[t.at];
      if (!urged && sim.t > 1.5 && !(crew.dousing && crew.aim?.i === t.at) && fitsCry(sim, call.kind, call.variant, t)) urged = S.chat(who, sc.quips.panic, 0);
      if ((spark -= dt) <= 0) {
        spark = t.share < 0.4 ? 0.35 : 0.8;
        if (t.what === 'hazard' || t.what === 'surge') S.burst('sparks', s.src, { count: 10, scale: 1.2 });
        else if (t.what === 'spread') {
          const k = sim.chains.find((q) => q.next === t.at), from = k && crew.spots[k.from];
          if (from) {
            const dx = s.src.x - from.src.x, dz = s.src.z - from.src.z, n = Math.hypot(dx, 2, dz);
            S.burst('sparks', { x: (from.src.x + s.src.x) / 2, y: (from.src.y + s.src.y) / 2 + 0.5, z: (from.src.z + s.src.z) / 2 }, { count: 8, scale: 1, dir: { x: dx / n, y: 2 / n, z: dz / n } });
          }
        }
      }
    },

    on(e) {
      const w = words(e);
      switch (e.type) {
        case 'cooled':
        case 'soaked': case 'held': react(true); quip(sc.quips.good); return good(e, w);
        case 'saved': react(true); quip(sc.quips.good, true); if (party) S.sound('cheer', 0.6); return good(e, w);
        case 'blown': {
          const s = crew.spots[e.at];
          S.sound('explosion', 0.35, s.src, 1.3); S.burst('fire', s.src, { scale: 4 }); S.burst('smoke', s.src, { scale: 3, color: '#2a2725' }); S.feel(0.8, 350); S.accent(4);
          s.vehicle?.shatterGlass?.('rear');
          react(false, true); quip(sc.quips.bad, true);
          return w && bad(w);
        }
        case 'lost': case 'burst': react(false, true); quip(sc.quips.bad, e.type === 'lost'); return w && bad(w);
        case 'caught': {
          const s = crew.spots[e.at];
          if (s.vehicle) { s.vehicle.indicator = 'hazard'; S.sound('horn_double', 0.4, s.src); }
          if (sim.chains.some((k) => k.row.includes(e.at) && k.row.includes(e.from))) { react(false, true); quip(sc.quips.bad); }
          return w && bad(w, 'notify');
        }
        case 'warn': {
          const s = crew.spots[e.at];
          if (e.what === 'hazard') { S.panel.callout(`${s.spec.label} overheating!`, WARN, 'Spray it to cool it down'); S.sound('buzzer', 0.5, s.src); return true; }
          if (e.what !== 'surge') return false; S.burst('sparks', s.src, { count: 24, scale: 1.5 }); if (!w) return; S.panel.callout(w[0], WARN, w[1]); S.sound('gust', 0.7, s.src); return true; }
        default: return;
      }
    },

    goal() {
      const t = urge();
      if (!t) return undefined;
      const l = lower(crew.spots[t.at].spec.label);
      switch (t.what) {
        case 'stakes': return `Save the ${l}`;
        case 'hazard': return `Cool the ${l}`;
        case 'spread': return `Soak the ${l} to stop the spread`;
        case 'surge': return `Smother the ${l}`;
        default: return undefined;
      }
    },

    hint() {
      const t = urge();
      if (!t) return undefined;
      const l = lower(crew.spots[t.at].spec.label);
      if (crew.aim?.i === t.at) return t.what === 'surge' ? 'Hold [E] on it until the flare-up passes' : `Hold [E] to ${t.what === 'stakes' ? 'save' : t.what === 'hazard' ? 'cool' : 'soak'} the ${l}`;
      return `[H] Switch to the ${l}`;
    },

    bars(bars: Bar[]) {
      return bars.map((b) => {
        if (b.label === 'Next surge') {
          const g = sim.surges.find((q) => sim.cells[q.at].lit);
          return g ? { ...b, label: `${sim.cells[g.at].label} flare-up`, urgent: g.surge.gather > 0, color: g.surge.gather > 0 ? BAD : WARN } : b;
        }
        const h = sim.hazards.find((q) => sim.cells[q.at].label === b.label);
        if (h && b.text) return { ...b, label: `${b.label} heat`, value: 1 - b.value, color: b.value < 0.35 ? BAD : WARN };
        const st = sim.stakes.find((q) => q.what === b.label);
        if (st && b.text) return { ...b, label: `${st.what} left`, color: healthColor(b.value) };
        if (b.label.startsWith('Spreading to ')) return { ...b, label: `Spread: ${b.label.charAt(13).toUpperCase()}${b.label.slice(14)}` };
        return b;
      });
    },

    paint() {
      for (const k in sc.guard) {
        const i = +k, s = crew.spots[i], c = sim.cells[i];
        if (!s || !c) continue;
        const h = sim.hazards.find((q) => q.at === i);
        const open = h ? h.state === 'live' && !sim.targetable(i) : !c.burned && !sim.targetable(i);
        if (open) crew.mark(key(i), { x: s.src.x, y: s.src.y + 2.6, z: s.src.z }, sc.guard[i]);
      }
    },

    end() { over = true; crowd?.end(1); call.lines.bye = glad; },
  };
}

