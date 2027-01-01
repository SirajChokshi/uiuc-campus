import type { Ctx } from '../../../core/types.ts';
import { WORLD, type V3 } from '../motionfx/controls.ts';
import { cuesOf, type Cues, type Tone } from './driver.ts';

const LAUGH = /(^|[^a-z])(ha){2,}h?\b|^ha[!,.]/i;
interface Line { at: V3; feet: boolean; tone: Tone; from: number; until: number; taken: Cues | null }
const lines: Line[] = [];

export const lasting = (text: string) => Math.min(6, 0.5 + text.length * 0.055);

export function spoken(text: string, kind: Tone | undefined, at: V3, feet: boolean, now: number) {
  if (!text || !Number.isFinite(at.x + at.y + at.z)) return;
  while (lines.length && (lines[0].until < now || lines.length > 12)) lines.shift();
  lines.push({ at, feet, tone: LAUGH.test(text) ? 'laugh' : kind ?? 'greet', from: now, until: now + lasting(text), taken: null });
}
export function listen(ctx: Ctx) {
  lines.length = 0;
  ctx.events.on('characters:speak', (e) => {
    for (const l of lines) if (l.at === e.at) l.until = 0;
    if (!e.text || !Number.isFinite(e.at.x + e.at.y + e.at.z)) return;
    spoken(e.text, e.tone, e.at, true, ctx.time);
    lines[lines.length - 1].until = ctx.time + e.seconds;
  });
  ctx.events.on('ped:say', (e) => { if (e.ped?.state !== 'drive') spoken(e.text, e.kind, e.ped?.position ?? e, !!e.ped?.position, ctx.time); });
}
export function hush() { lines.length = 0; }

function into(c: Cues, p: V3 | null, x: number, y: number, z: number, face: number, S: number) {
  c.looking = !!p;
  if (!p) return;
  const cs = Math.cos(face), sn = Math.sin(face), dx = (p.x - x) / S, dz = (p.z - z) / S;
  c.look.x = dx * cs - dz * sn; c.look.y = (p.y - y) / S; c.look.z = dx * sn + dz * cs;
}

export function cue(animator: object, dt: number, jump: boolean, hero: boolean, look: V3 | null, blow: { k: number } | null | undefined, own: boolean, x: number, y: number, z: number, face: number, S: number) {
  const c = cuesOf(animator);
  if (jump) { c.since = 9; c.jolt = 0; }
  else c.since = Math.min(9, c.since + dt);
  if (blow) { c.since = 0; c.jolt = blow.k; c.startled = !own && blow.k < 0.5; }
  into(c, look, x, y, z, face, S);
  c.saying = 0;
  if (hero || !lines.length) return;
  const T = WORLD.time;
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i];
    if (l.until <= T) continue;
    if (l.taken !== c) {
      const up = l.at.y - y;
      if (l.taken && !jump) continue;
      if (Math.abs(l.at.x - x) > 0.3 || Math.abs(l.at.z - z) > 0.3 || up < -0.5 || (l.feet ? up > 0.5 : up > 2.6)) continue;
      if (l.taken) l.taken.saying = 0;
      l.taken = c;
    }
    c.saying = l.until - T; c.tone = l.tone;
    return;
  }
}
