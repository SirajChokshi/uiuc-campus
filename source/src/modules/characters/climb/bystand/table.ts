import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import type { Baked, Clip } from '../../anims.ts';
import { chestPt, clamp, inChest } from '../../motionfx/pose.ts';
import { CHEST, JAW, NB, Rig, fing, hand, sx } from '../../rig.ts';
import type { TumbleWay } from '../../tumble/names.ts';

type Meta = Readonly<Record<string, unknown>>;
type Got = { clip: Clip; meta: Meta };
export type Later = { meta: Meta; dur: number; make: () => Clip | null };

export const SLOTS = ['stagger', 'gasp', 'duck', 'shove', 'angry', 'apologize', 'calm_down', 'film', 'point', 'glower', 'gape', 'complain'] as const;
export type Slot = (typeof SLOTS)[number];
export const WAYS: readonly TumbleWay[] = ['forward', 'back', 'left', 'right'];

const STANDS_FOR: Partial<Record<Slot, string>> = { glower: 'hands_on_hips', gape: 'idle', complain: 'shake_head' };

export const LINGERS: Partial<Record<Slot, number>> = { stagger: 1.2, duck: 2.6 };

export const isBystand = (n: string) => n.startsWith('by_');

export interface Take { name: string; slot: Slot; way: TumbleWay | null; baked: Baked;   carried: boolean }

const twin = (r: Rig) => new Rig(r.rest.flatMap((p) => p.toArray()));

const HALF = 0.075;
const DOWN = new Vector3(0, -1, 0);
const POINT = (s: number) => new Vector3(-sx(s) * 0.05, 0.7, -0.7), PALM = (s: number) => new Vector3(-sx(s), 0, 0.2);
function handTurn(s: number, point: Vector3, palm: Vector3) {
  const frame = (d: Vector3, p: Vector3) => {
    const y = d.clone().normalize(), x = p.clone().addScaledVector(y, -p.dot(y)).normalize(), z = new Vector3().crossVectors(x, y);
    return new Matrix4().makeBasis(x, y, z);
  };
  return new Quaternion().setFromRotationMatrix(frame(point, palm).multiply(frame(DOWN, new Vector3(-sx(s), 0, 0)).invert()));
}
const TURN = [0, 1].map((s) => handTurn(s, POINT(s), PALM(s)));

function holding(c: Clip, rig: Rig, high: number, side: number, grip: unknown): Clip {
  const one = grip === 'one';
  const ref = twin(rig), mid = (r: Rig) => (one ? r.at[hand(1)].clone() : r.at[hand(0)].clone().add(r.at[hand(1)]).multiplyScalar(0.5));
  const mean = new Vector3(), n = 16;
  for (let i = 0; i < n; i++) { c.pose(ref.reset(), i / n); ref.fk(); mean.add(mid(ref)); }
  mean.divideScalar(n);
  return { ...c, pose(r, t) {
    c.pose(r, t); r.fk();
    const sway = mid(r).sub(mean).clampLength(0, 0.09);
    const at = chestPt(r, side, high + 0.08, -0.36).add(sway);
    for (const s of [0, 1]) {
      const wrist = at.clone().add(inChest(r, sx(s) * (HALF + 0.035), -0.1, 0.045));
      r.arm(s, wrist, inChest(r, sx(s) * 0.8, -1, 0.2), PALM(s).applyQuaternion(r.world[CHEST]), POINT(s).applyQuaternion(r.world[CHEST]));
      r.setWorld(hand(s), TURN[s].clone().premultiply(r.world[CHEST]));
      r.grip(s, 0.5); r.fk1(fing(s));
    }
    r.fk();
  } };
}

function expressing(c: Clip, like: Clip, rig: Rig, grip: boolean): Clip {
  const ref = twin(rig);
  return { ...c, pose(r, t) {
    c.pose(r, t); like.pose(ref.reset(), t);
    r.local[JAW].copy(ref.local[JAW]);
    if (grip) for (const s of [0, 1]) r.local[fing(s)].copy(ref.local[fing(s)]);
  } };
}

const num = (x: unknown, d: number) => (typeof x === 'number' && Number.isFinite(x) ? x : d);

export class Bystanders {
  static now = new Bystanders();
  data = new Float32Array(0);
  readonly by = new Map<string, Take[]>();
  private turn = new Map<string, number>();
  private own = new WeakMap<object, Map<string, Take>>();
  private dealt = new Map<string, { take: Take; x: number; z: number }[]>();
  private waiting = new Map<Take, () => void>();

  static of(rig: Rig, list: readonly Clip[], got: ReadonlyMap<string, Got | Later>) {
    const S = new Bystanders(), R = twin(rig);
    let rows = 0;
    for (const [name, g] of got) {
      if (!isBystand(name)) continue;
      const meta = g.meta;
      const slot = SLOTS.find((s) => s === meta.slot) ?? SLOTS.find((s) => name.slice(3).startsWith(s));
      const like = slot && list.find((c) => c.name === (STANDS_FOR[slot] ?? slot));
      if (!slot || !like) continue;
      const way = WAYS.find((w) => w === meta.way) ?? null;
      if (slot === 'stagger' && !way) continue;
      const len = 'clip' in g ? g.clip.dur : g.dur;
      const loop = like.loop, most = LINGERS[slot];
      const dur = loop ? clamp(len, Math.min(like.dur * 0.8, 2.4), 6) : most ? clamp(len, like.dur, most) : like.dur;
      const frames = Math.round(clamp(dur * (loop ? 20 : 30), 12, 120));
      const baked: Baked = { clip: { name, dur, loop, frames, pose: () => {} }, start: rows, frames };
      rows += frames + 1;
      const t: Take = { name, slot, way, baked, carried: meta.carried === true };
      const l = S.by.get(slot) ?? [];
      l.push(t);
      S.by.set(slot, l);
      S.waiting.set(t, () => {
        const clip = 'clip' in g ? g.clip : g.make();
        let c: Clip = { ...(clip ?? like), name, dur, loop, frames };
        if (slot === 'film') c = holding(c, R, num(meta.high, 1.42), num(meta.side, 0), meta.grip);
        if (slot === 'angry' || slot === 'gasp' || slot === 'point') c = expressing(c, like, R, slot !== 'gasp');
        for (let f = 0; f <= frames; f++) {
          R.reset();
          c.pose(R, loop && f === frames ? 0 : f / frames);
          R.fk();
          R.write(S.data, (baked.start + f) * NB * 8);
        }
      });
    }
    if (rows) S.data = new Float32Array((rows + 1) * NB * 8);
    return S;
  }

  ready(t: Take) {
    const w = this.waiting.get(t);
    if (w) { this.waiting.delete(t); w(); }
    return t;
  }

  spare() {
    const t = this.waiting.keys().next().value;
    if (t) this.ready(t);
    return this.waiting.size > 0;
  }

  all() { while (this.spare()); return this; }

  pick(slot: string, body: object, x = 0, z = 0): Take | null {
    const l = this.by.get(slot);
    return l ? this.deal(slot, l, body, x, z) : null;
  }

  private deal(key: string, l: Take[], body: object, x: number, z: number): Take {
    let mine = this.own.get(body);
    if (!mine) this.own.set(body, (mine = new Map()));
    let t = mine.get(key);
    if (t) return t;
    const n = this.turn.get(key) ?? 0;
    this.turn.set(key, n + 1);
    let near = this.dealt.get(key);
    if (!near) this.dealt.set(key, (near = []));
    let best = Infinity;
    for (let i = 0; i < l.length; i++) {
      const c = l[(n + i) % l.length];
      let cost = 0;
      near.forEach((d, j) => { if (d.take === c) cost += (1 + j) / (1 + Math.hypot(d.x - x, d.z - z)); });
      if (cost < best) { best = cost; t = c; }
    }
    near.push({ take: t!, x, z });
    if (near.length > 6) near.shift();
    mine.set(key, t!);
    return this.ready(t!);
  }

  order(t: Take) { return Math.max(0, this.by.get(t.slot)?.indexOf(t) ?? 0); }

  stagger(way: TumbleWay, body?: object, x = 0, z = 0): Take | null {
    const l = this.by.get('stagger');
    if (!l) return null;
    const these = l.filter((t) => t.way === way);
    if (!these.length) return this.ready(l[0]);
    return body && these.length > 1 ? this.deal(`stagger_${way}`, these, body, x, z) : this.ready(these[0]);
  }
}

export function bystandTakes(list: Clip[], got: ReadonlyMap<string, Got | Later>, rig: Rig): Clip[] {
  try { Bystanders.now = Bystanders.of(rig, list, got); } catch (err) { console.warn('characters: bystander reactions', err); Bystanders.now = new Bystanders(); }
  return list;
}
