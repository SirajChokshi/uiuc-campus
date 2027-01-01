import { Grid } from '../../util.ts';

type Off = () => void;
type At = { x: number; y: number; z: number };

export interface Dimmer {
  addLamp(at: At, color?: number, intensity?: number, range?: number): Off;
  dimLamp?(lamp: Off, share: number): void;
}

export interface Post {
  stands(x: number, z: number): boolean;
}

export const NEAR = 70, FAR = 120;
export const EASE = 0.5;
const REGROUP = 16;
const NUDGE = 1;
const LOOK = 0.25;
const NOWHERE = { x: 0, y: -1e5, z: 0 };

const ease = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
export const tied = (d: number) => 1 - ease((d - NEAR) / (FAR - NEAR));

export const shining = { rev: 0 };

interface Held {
  at: At; post: Post; off: Off; turn: number;
  on: boolean; k: number;
  share: number;
  out: boolean;
}

export class PostLights {
  private env: Dimmer;
  private grid = new Grid<Held>(64);
  private near: Held[] = [];
  private dim = new Set<Held>();
  private left = new Map<Post, Held>();
  private home = { x: 1e9, z: 1e9 };
  private eye = { x: 1e9, z: 1e9 };
  private stale = true;
  private turn = 0;
  private owed = false;
  private wait = 0;
  private look = 0;
  private started = false;

  constructor(env: Dimmer) { this.env = env; }

  tie(off: Off | undefined, at: At, post: Post | undefined): Off | undefined {
    if (!off || !post || !this.env.dimLamp) return off;
    const h: Held = { at: { x: at.x, y: at.y, z: at.z }, post, off, turn: 0, on: true, k: 1, share: 1, out: false };
    this.grid.add(h, at.x, at.z);
    if (this.started && this.inside(h)) {
      h.turn = this.turn; this.near.push(h);
      const was = this.left.get(post);
      if (was) { h.on = was.on; h.k = was.k; if (h.k < 1 || !h.on) this.dim.add(h); this.apply(h); this.stale = true; }
      else this.snap(h);
    }
    let gone = false;
    return () => {
      if (gone) return;
      gone = true;
      const cell = this.grid.at(h.at.x, h.at.z), i = cell.indexOf(h);
      if (i >= 0) cell.splice(i, 1);
      if (this.started && h.turn === this.turn) {
        const j = this.near.indexOf(h);
        if (j >= 0) this.near.splice(j, 1);
        if (this.left.size < 256) this.left.set(post, h);
      }
      this.dim.delete(h);
      off();
    };
  }

  touch() { this.stale = true; }

  update(x: number, z: number, dt: number, snap: boolean) {
    snap ||= !this.started;
    this.wait -= dt; this.look -= dt;
    this.left.clear();
    this.eye.x = x; this.eye.z = z;
    if (snap || Math.hypot(x - this.home.x, z - this.home.z) > REGROUP) this.gather(x, z);
    if (snap || this.stale || this.look <= 0) {
      this.stale = false; this.look = LOOK;
      for (const h of this.near) {
        const on = h.post.stands(x, z);
        if (on !== h.on) { h.on = on; this.dim.add(h); }
      }
    }
    if (this.dim.size) for (const h of this.dim) {
      const to = h.on ? 1 : 0;
      if (snap) h.k = to;
      else if (h.k !== to) h.k = h.on ? Math.min(1, h.k + dt / EASE) : Math.max(0, h.k - dt / EASE);
      this.apply(h);
      if (h.on && h.k === 1) this.dim.delete(h);
    }
    if (this.owed && (snap || this.wait <= 0)) {
      this.owed = false; this.wait = NUDGE;
      this.env.addLamp(NOWHERE, 0, 0, 1)();
    }
  }

  private inside(h: Held) { return Math.hypot(h.at.x - this.home.x, h.at.z - this.home.z) <= FAR + REGROUP; }

  private gather(x: number, z: number) {
    const was = this.near, turn = ++this.turn;
    this.started = true; this.stale = true;
    this.home.x = x; this.home.z = z;
    this.near = [];
    for (const h of this.grid.near(x, z, FAR + REGROUP)) {
      if (!this.inside(h)) continue;
      if (h.turn !== turn - 1) this.snap(h);
      h.turn = turn; this.near.push(h);
    }
    for (const h of was) if (h.turn !== turn) { h.on = true; h.k = 1; this.dim.delete(h); this.set(h, 1); }
  }

  private snap(h: Held) {
    h.on = h.post.stands(this.eye.x, this.eye.z); h.k = h.on ? 1 : 0;
    if (!h.on) this.dim.add(h);
    this.apply(h);
  }
  private apply(h: Held) {
    this.set(h, h.k >= 1 ? 1 : 1 - (1 - h.k) * tied(Math.hypot(h.at.x - this.eye.x, h.at.z - this.eye.z)));
  }
  private set(h: Held, k: number) {
    if (k === h.share) return;
    const was = h.share;
    h.share = k;
    this.env.dimLamp!(h.off, k);
    if ((was > 0) !== (k > 0)) shining.rev++;
    if (k === 0) h.out = true;
    else if (k === 1 && h.out) { h.out = false; this.owed = true; shining.rev++; }
  }
}
