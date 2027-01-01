
import type { Ctx } from '../../../core/types.ts';
import type { ChaseGauge, ChaseStatus, GaugeThreat, GaugeWay } from '../api.ts';
import { clamp, dist } from '../nav.ts';
import { hallGauge } from '../ncrowd/hallgauge.ts';
import { BUMPS, type Bumper } from '../tactics/bumps.ts';
import { BREATH, TACKLE, type Breather, type Footwork, type Jink, type Tackle } from '../tactics/footwork.ts';
import type { Host } from '../tactics/host.ts';
import { PRESSURE, type Cling, type Evasion, type Move } from '../tactics/pressure.ts';
import { RESPONSE } from '../wanted.ts';
import { onMission } from '../people-soak/mission.ts';

const MOVES: Record<Move | Jink, string> = {
  corner: 'Sharp turn', slide: 'Nice slide', reverse: 'Doubled back', shortcut: 'Shortcut', dodge: 'Dodged',
  cut: 'Quick cut', duck: 'Ducked out of sight', vault: 'Nice vault',
};

export interface GaugeSource {
  ctx: Ctx; h: Host; status: ChaseStatus; clinging: boolean; lazy: boolean; inside: unknown; holding: boolean;
  cling: Cling; evasion: Evasion; footwork: Footwork; breath: Breather; tackle: Tackle; scrambleOn: boolean;
  bumper: Bumper; box: { warned: boolean; pinned: boolean; free: number };
  quit?: { applies: boolean; on: boolean; share: number };
}

interface Memory { g: ChaseGauge; named: string; was: number; way: GaugeWay; level: number; at: number; found: number }
const kept = new WeakMap<object, Memory>();

function memory(t: object): Memory {
  let m = kept.get(t);
  if (!m) {
    m = { g: { way: 'sight', fill: 0, slip: 0, thrown: false, move: '', gain: 0, moveAt: -99, opening: 0, mark: 0, idle: false, threat: null, side: 0, fuse: 0, worn: 0, gap: Infinity }, named: '', was: 0, way: 'sight', level: 0, at: -99, found: -99 };
    kept.set(t, m);
  }
  return m;
}

export function credit(t: object, move: Move | Jink | null, name?: string) { if (move) memory(t).named = MOVES[move]; else if (name) memory(t).named = name; }

export function slipShare(level: number, car: boolean, clinging: boolean, hold: number, unseen: number, memory: number) {
  const fade = clamp(unseen / Math.max(0.1, memory), 0, 1);
  if (!car) return fade;
  const span = PRESSURE[level].cling || 1, part = span / (span + memory);
  return clinging ? part * (1 - clamp(hold, 0, 1)) : part + (1 - part) * fade;
}

export function gauge(source: object) {
  const t = source as GaugeSource, { ctx, h, status } = t, w = h.wanted, L = w.level, p = ctx.services.player, m = memory(t), g = m.g;
  const now = ctx.time, v = p.mode === 'drive' ? p.vehicle : null, car = !!v && v.size.x >= 1.2, foot = p.mode === 'foot' && !h.indoors;
  status.gauge = g;
  const fresh = now - m.at > 1 || now < m.at;
  m.at = now;

  let way: GaugeWay = 'sight', fill = 0, thrown = false;
  g.opening = g.mark = g.worn = 0;
  if (!w.searching && !h.indoors && !t.inside && (h.everSeen || h.seen)) {
    if (car) { way = 'drive'; fill = t.evasion.share(L); thrown = t.evasion.off >= 0; }
    else if (t.scrambleOn) {
      way = 'jink'; fill = t.footwork.share(L); thrown = t.footwork.off >= 0;
      g.mark = BREATH.ready[L] ?? 0; g.worn = t.tackle.worn;
      if (t.breath.on) g.opening = clamp(t.breath.left / (BREATH.lasts[L] || 8), 0.01, 1);
    } else if (foot && L <= 2 && !t.holding) {
      if (t.quit) { if (t.quit.applies) { way = 'wear'; fill = t.quit.share; thrown = t.quit.on; } }
      else { way = 'wear'; fill = clamp(w.chased / (RESPONSE[L].pressure * 2.5), 0, 1); thrown = w.spent; }
    }
  }
  if (thrown) fill = 1;
  g.way = way; g.fill = fill; g.thrown = thrown;
  g.idle = foot && t.lazy && !onMission(ctx.services.activities) && (way === 'wear' || way === 'jink');
  g.slip = w.searching || h.seen || !h.everSeen || t.inside || h.indoors ? 0 : thrown ? 1 : slipShare(L, car && !h.lostTrail, t.clinging, t.cling.left, w.unseen, w.memory);

  const gain = fill - m.was, same = !fresh && way === m.way && L === m.level && status.foundAt === m.found;
  if (fresh) g.moveAt = -99;
  if (same && !thrown && gain > 0.015 && (m.named || (way === 'wear' && !!t.quit))) { g.move = m.named || 'Good move'; g.gain = gain; g.moveAt = now; }
  m.named = ''; m.was = fill; m.way = way; m.level = L; m.found = status.foundAt;

  let threat: GaugeThreat | null = null, side = 0, fuse = 0;
  const b = t.bumper.now, k = t.tackle.now;
  if (!w.searching) {
    if (t.box.warned) { threat = t.box.pinned ? 'pinned' : 'box'; side = t.box.pinned ? 0 : t.box.free > 0 ? 1 : -1; fuse = 1; }
    else if (k && k.phase !== 'hold') { threat = 'tackle'; fuse = k.phase === 'wind' ? 1 - clamp(k.t / (TACKLE.wind[k.level] || 1), 0, 1) : 0; }
    else if (b && (b.phase === 'hold' || b.phase === 'strike')) {
      threat = b.kind; side = b.kind === 'pit' ? -Math.sign(b.side) : 0;
      fuse = b.phase === 'hold' ? 1 - clamp(b.p / BUMPS[b.level].warn, 0, 1) : 0;
    }
  }
  g.threat = threat; g.side = side; g.fuse = fuse;

  let gap = Infinity;
  const { x, z } = p.position;
  if (!h.indoors) {
    for (const c of h.cars) if (c.mode === 'chase' || c.mode === 'search') gap = Math.min(gap, dist(c.d.x, c.d.z, x, z));
    for (const c of h.cops) if (c.state === 'chase' || c.state === 'search') gap = Math.min(gap, dist(c.position.x, c.position.z, x, z));
  }
  g.gap = gap;
  hallGauge(g, status, !!h.indoors && !!t.inside);
}
