import type { Baked, Clip } from '../anims.ts';
import { Rig, foot } from '../rig.ts';



type Grounded = Baked & { grounded?: Baked };
type Carried = Clip & { course?: { rise?: number[]; obstacle?: unknown } };

const at = (ys: number[], u: number) => {
  const n = ys.length - 1, x = Math.min(1, Math.max(0, u)) * n, i = Math.min(n - 1, Math.floor(x));
  return ys[i] + (ys[i + 1] - ys[i]) * (x - i);
};

export function groundedClip(c: Carried, rise: number[], rig: Rig): Clip {
  const n = c.frames ?? Math.max(8, Math.round(c.dur * 30)), r = new Rig(rig.rest.flatMap((p) => p.toArray()));
  const gain = rise[rise.length - 1] - rise[0], ledge = Math.abs(gain) > 0.2, path: number[] = [], clear: number[] = [];
  for (let f = 0; f <= n; f++) {
    c.pose(r.reset(), f / n); r.fk();
    let lo = Infinity;
    for (const p of r.at) lo = Math.min(lo, p.y - 0.02);
    for (const s of [0, 1]) lo = Math.min(lo, r.at[foot(s)].y - 0.06);
    path.push(ledge ? 0 : Math.max(0, at(rise, f / n) - rise[0]));
    clear.push(f > 0 && f < n ? Math.max(0, -lo - path[f]) : 0);
  }
  const w = 2, near = (f: number, j: number) => Math.min(n, Math.max(0, f + j));
  const tops = clear.map((_, f) => Math.max(...[-2, -1, 0, 1, 2].map((j) => clear[near(f, j)])));
  const up = path.map((y, f) => { let s = 0; for (let j = -w; j <= w; j++) s += tops[near(f, j)]; return y + Math.max(clear[f], (s / (2 * w + 1)) * Math.min(1, f / w, (n - f) / w)); });
  const { rise: _rise, obstacle: _obstacle, ...course } = c.course!;
  const out: Carried = { ...c, frames: n, planted: false, course, pose(o, t) { c.pose(o, t); o.root.y += at(up, t); } };
  return out;
}

export function groundedCopies(clips: readonly Clip[], rig: Rig): Clip[] {
  return (clips as readonly Carried[]).flatMap((c) => (c.course?.rise && !c.loop ? [groundedClip(c, c.course.rise, rig)] : []));
}

export function hangCopies(table: readonly Baked[], clips: Map<string, Baked>, copies: readonly Clip[]) {
  if (!copies.length) return clips;
  const mine = new Set(copies);
  for (const b of table) if (mine.has(b.clip)) {
    const own = table.find((x) => x.clip.name === b.clip.name && !mine.has(x.clip)) as Grounded | undefined;
    if (own) { own.grounded = b; clips.set(b.clip.name, own); }
  }
  return clips;
}

export const onGround = (b: Baked): Baked => (b as Grounded).grounded ?? b;
