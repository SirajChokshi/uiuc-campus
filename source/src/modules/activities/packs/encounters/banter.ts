import { voiceFor } from '../../play-story/people.ts';
import { drivers, lookOf } from './common.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import type { PackHost } from '../../packs.ts';
import type { Sites } from '../../sites.ts';

const decks = new WeakMap<readonly unknown[], { left: number[]; last: number }>();

export function fresh<T>(list: readonly T[], rng: () => number): T {
  let d = decks.get(list);
  if (!d) decks.set(list, (d = { left: [], last: -1 }));
  if (!d.left.length) d.left = list.map((_x, i) => i);
  let i = Math.floor(rng() * d.left.length);
  if (d.left[i] === d.last && d.left.length > 1) i = (i + 1) % d.left.length;
  d.last = d.left.splice(i, 1)[0];
  return list[d.last];
}

const reading = (text: string) => Math.min(4.5, 1.5 + text.length / 22);

export class Mouth {
  private host: Pick<PackHost, 'say' | 'hush'> & { ctx: Pick<Ctx, 'time'> };
  private rng: () => number;
  private gap: number;
  private until = 0;

  constructor(host: Mouth['host'], rng: () => number, gap = 3) { this.host = host; this.rng = rng; this.gap = gap; }

  get idle() { return this.host.ctx.time >= this.until; }
  private pick(line: string | readonly string[]) { return typeof line === 'string' ? line : fresh(line, this.rng); }
  hold<T extends string>(text: T): T { this.until = this.host.ctx.time + reading(text) + this.gap; return text; }

  cut(who: string, line: string | readonly string[]) {
    this.host.hush();
    this.host.say(who, this.hold(this.pick(line)));
  }
  chat(who: string, line: string | readonly string[]) {
    if (!this.idle) return false;
    this.cut(who, line);
    return true;
  }
}

export function shout(ctx: Ctx, v: Vehicle, who: string, text: string) {
  const { x, y, z } = v.position, look = drivers.get(v) ?? lookOf(who, { seed: v.id * 7919, role: 'driver' });
  const ped = { id: v.id, position: v.position, state: 'drive', gender: look.gender, role: look.role, appearance: look, voice: voiceFor(look, who) };
  ctx.events.emit('ped:say', { text, x, y: y + v.size.y + 0.7, z, ped, name: who, kind: 'greet', gender: ped.gender, voice: ped.voice });
}

export function bystander(ctx: Ctx, at: XZ, lines: readonly string[], rng: () => number) {
  const me = ctx.services.player.position;
  const ped = ctx.services.pedestrians?.near(at[0], at[1], 12).find((p) => /^(walk|wait|idle|chat|cross|sit)$/.test(p.state) && Math.hypot(p.position.x - me.x, p.position.z - me.z) < 15);
  if (!ped) return false;
  const { x, y, z } = ped.position;
  ctx.events.emit('ped:say', { text: fresh(lines, rng), x, y: y + 1.95, z, ped, kind: 'greet', gender: ped.gender, voice: ped.voice });
  return true;
}

const LOCAL: [RegExp, string][] = [
  [/^Alma Mater/, 'Best behavior. Alma Mater’s watching.'],
  [/^Main Quad/, 'Flat as a pancake, wind like a jet engine.'],
  [/^Illini Union/, 'I’m still mapping the Union in my head.'],
  [/^Altgeld/, 'Hear those bells? Still better than my alarm.'],
  [/^Foellinger/, 'Careful, the dome has an echo!'],
  [/^Morrow Plots/, 'That corn has seniority over all of us.'],
  [/^Grainger/, 'Don’t shout. Someone in there is coding.'],
  [/^Main Library/, 'Millions of books in there. I’ve opened three.'],
  [/Krannert Center/, 'Let’s try to look cultured.'],
  [/Bell Tower/, 'Is that the bell tower or my ringtone?'],
  [/Bardeen/, 'Someone here is doing math for fun.'],
  [/^Observatory/, 'Somebody up there can see every bad move I make.'],
  [/^Armory/, 'You could fit my whole hometown in that Armory.'],
  [/Arboretum/, 'Gorgeous trees. No time to admire them.'],
];

export function localLine(sites: Pick<Sites, 'landmarks'>, p: XZ, range = 70): string | null {
  let best: string | null = null, d = range;
  for (const l of sites.landmarks) {
    if (!l.known) continue;
    const e = dist(l.at, p);
    if (e >= d) continue;
    const hit = LOCAL.find(([re]) => re.test(l.name));
    if (hit) { best = hit[1]; d = e; }
  }
  return best;
}
