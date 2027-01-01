
export const SHAPE = { wad: 0, sheet: 1, can: 2, cup: 3, bottle: 4, bag: 5, carton: 6, plank: 7, splinter: 8, shard: 9, strip: 10, chunk: 11, shell: 12, tube: 13, twig: 14, rag: 15, board: 16, bolt: 17 } as const;
export type Shape = (typeof SHAPE)[keyof typeof SHAPE];
export const FINISH = { matte: 0, wood: 1, metal: 2, glass: 3, plastic: 4, paper: 5, can: 6, stone: 7, printed: 8, bottle: 9 } as const;

export interface Stuff {
  bounce: number; friction: number; drag: number;
  roll?: boolean;
  faces?: 2 | 4;
  flutter?: boolean;
  wind?: number;
}
export const STUFF: Record<Shape, Stuff> = {
  [SHAPE.wad]: { bounce: 0.3, friction: 5, drag: 1.6, roll: true, wind: 0.6 },
  [SHAPE.sheet]: { bounce: 0, friction: 8, drag: 4, flutter: true, wind: 0.8 },
  [SHAPE.can]: { bounce: 0.38, friction: 4, drag: 0.35, roll: true },
  [SHAPE.cup]: { bounce: 0.32, friction: 4, drag: 1.3, roll: true, wind: 0.4 },
  [SHAPE.bottle]: { bounce: 0.42, friction: 4, drag: 0.5, roll: true, wind: 0.15 },
  [SHAPE.bag]: { bounce: 0.12, friction: 7, drag: 0.3 },
  [SHAPE.carton]: { bounce: 0.2, friction: 6, drag: 1.6, wind: 0.5 },
  [SHAPE.plank]: { bounce: 0.25, friction: 7, drag: 0.1 },
  [SHAPE.splinter]: { bounce: 0.25, friction: 7, drag: 0.25 },
  [SHAPE.shard]: { bounce: 0.25, friction: 6, drag: 0.15 },
  [SHAPE.strip]: { bounce: 0.3, friction: 6, drag: 0.1, faces: 4 },
  [SHAPE.chunk]: { bounce: 0.2, friction: 8, drag: 0.1, faces: 4 },
  [SHAPE.shell]: { bounce: 0.35, friction: 6, drag: 0.4 },
  [SHAPE.tube]: { bounce: 0.28, friction: 4, drag: 0.08, roll: true },
  [SHAPE.twig]: { bounce: 0.2, friction: 7, drag: 0.6 },
  [SHAPE.rag]: { bounce: 0, friction: 9, drag: 4, flutter: true, wind: 0.5 },
  [SHAPE.board]: { bounce: 0.22, friction: 7, drag: 0.12 },
  [SHAPE.bolt]: { bounce: 0.35, friction: 5, drag: 0.1, faces: 4 },
};

export const FREE = 0, FLY = 1, SETTLE = 2, REST = 3, FIXED = 4;
const len2 = (x: number, y: number) => Math.sqrt(x * x + y * y);
export const FADE = 1.2;

export class Piece {
  state = FREE;
  shape: Shape = SHAPE.chunk; finish = 0; stuff: Stuff = STUFF[SHAPE.chunk];
  x = 0; y = 0; z = 0; vx = 0; vy = 0; vz = 0;
  qx = 0; qy = 0; qz = 0; qw = 1;
  wx = 0; wy = 0; wz = 0;
  sx = 0.1; sy = 0.1; sz = 0.1;
  r = 1; g = 1; b = 1;
  seed = 0;
  part: object | null = null;
  floor = 0; fx = 0; fz = 0;
  air = 0; life = 10;
  delay = 0; hits = 0;
  owner = 0;
  tap = -1;
  tx = 0; ty = 0; tz = 0; tw = 1;
  rest = 0;
}

export interface Wall { nx: number; nz: number; d: number }

export interface Pusher { x: number; y: number; z: number; fx: number; fz: number; hw: number; hl: number; vx: number; vz: number }

export class Pieces {
  readonly all: Piece[];
  count = 0;
  moving = 0;
  windX = 0; windZ = 0;
  floorAt: (x: number, y: number, z: number) => number = (_x, _y, _z) => 0;
  landed: ((p: Piece, speed: number) => void) | null = null;
  private walls: (Wall | null)[] = [];
  private of: Int16Array;
  private wall0 = -1;
  readonly budget: number;
  private probes = 0;
  private clock = 0;
  private hurried = 0;

  constructor(budget: number) {
    this.budget = budget;
    const cap = (this.cap = Math.ceil(budget * 1.25) + 4);
    this.all = Array.from({ length: cap }, () => new Piece());
    this.of = new Int16Array(cap).fill(-1);
  }
  readonly cap: number;

  get room() { return Math.max(0, 1 - (this.count - this.hurried) / this.budget); }

  behind(w: Wall | null) {
    if (!w) { this.wall0 = -1; return; }
    const i = this.next; this.next = (i + 1) % 16;
    this.walls[i] = w; this.wall0 = i;
    for (let k = 0; k < this.count; k++) if (this.of[k] === i) this.of[k] = -1;
  }
  private next = 0;

  spawn(shape: Shape): Piece | null {
    if (this.count >= this.cap) return null;
    if (this.count - this.hurried >= this.budget) this.hurry();
    const i = this.count++, p = this.all[i];
    this.of[i] = this.wall0;
    p.state = FLY; p.shape = shape; p.stuff = STUFF[shape]; p.finish = 0;
    p.vx = p.vy = p.vz = p.wx = p.wy = p.wz = 0;
    p.qx = p.qy = p.qz = 0; p.qw = 1;
    p.part = null; p.air = 0; p.life = 8; p.delay = 0; p.hits = 0; p.owner = 0; p.tap = -1; p.rest = 0;
    this.moving++;
   
    return p;
  }
  place(p: Piece, x: number, y: number, z: number, floor: number, fx = x, fz = z) {
    p.x = x; p.y = y; p.z = z; p.floor = floor; p.fx = fx; p.fz = fz;
    return p;
  }
  fix(p: Piece) {
    if (p.state === FLY) this.moving--;
    p.state = FIXED; this.of[this.all.indexOf(p)] = -1; p.delay = 0;
   
  }
  private hurry() {
    let best: Piece | null = null, score = Infinity;
    for (let i = 0; i < this.count; i++) {
      const p = this.all[i];
      if (p.life <= FADE) continue;
      const s = p.life + p.sx * 20 + (p.state === FIXED ? 40 : 0);
      if (s < score) { score = s; best = p; }
    }
    if (best) this.dismiss(best);
  }
  dismiss(p: Piece, within = FADE) {
    if (p.life > FADE) { p.life = Math.min(within, FADE); this.hurried++; }
    else if (within < p.life) p.life = within;
  }
  release(owner: number) { for (let i = 0; i < this.count; i++) if (this.all[i].owner === owner) this.dismiss(this.all[i]); }
  clear() { for (let i = 0; i < this.count; i++) { this.all[i].state = FREE; this.all[i].part = null; } this.count = this.moving = this.hurried = 0; }

  private kill(i: number) {
    const p = this.all[i], last = --this.count;
    if (p.state === FLY) this.moving--;
    if (p.life <= FADE) this.hurried--;
    p.state = FREE; p.part = null;
    if (i !== last) { this.all[i] = this.all[last]; this.all[last] = p; this.of[i] = this.of[last]; }
   
  }

  private probe(p: Piece) {
    if (this.probes <= 0) return;
    const dx = p.x - p.fx, dz = p.z - p.fz;
    if (dx * dx + dz * dz < 1.5) return;
    this.probes--;
    p.fx = p.x; p.fz = p.z;
    const f = this.floorAt(p.x, p.floor + 0.5, p.z);
    if (Math.abs(f - p.floor) < 3) p.floor = f;
  }

  static low(p: Piece) {
    const { qx, qy, qz, qw } = p;
    const ax = 2 * (qx * qy + qw * qz), ay = 1 - 2 * (qx * qx + qz * qz), az = 2 * (qy * qz - qw * qx);
    if (p.stuff.roll) return Math.abs(ax) * p.sx + Math.sqrt(Math.max(0, 1 - ax * ax)) * p.sy;
    return Math.abs(ax) * p.sx + Math.abs(ay) * p.sy + Math.abs(az) * p.sz;
  }

  step(dt: number, eyeX: number, eyeZ: number, far: number, push?: Pusher | null) {
    if (!this.count || !(dt > 0)) return;
    this.clock += dt; this.probes = 8;
    for (let i = this.count - 1; i >= 0; i--) {
      const p = this.all[i];
      if (p.delay > 0) { p.delay -= dt; continue; }
      if (p.state === FLY) {
        p.air += dt;
        this.fly(p, i, dt);
        if (p.life <= FADE || p.air > 8) { if (p.life > FADE) this.dismiss(p); p.life -= dt; }
        if (push && p.sx + p.sz > 0.4) this.nudge(p, push);
      } else {
        if (p.state === SETTLE) this.ease(p, dt);
        if (p.life > FADE) {
          p.life -= dt;
          if (p.life <= FADE) this.hurried++;
          else if (push && p.stuff.flutter && p.state === REST) this.stir(p, push);
        } else p.life -= dt;
      }
      const ddx = p.x - eyeX, ddz = p.z - eyeZ;
      if (p.life <= 0 || ddx * ddx + ddz * ddz > far * far) this.kill(i);
    }
    if (this.hurried < 0) this.hurried = 0;
  }

  private fly(p: Piece, i: number, dt: number) {
    const s = p.stuff, w = s.wind ?? 0;
    const k = 1 / (1 + s.drag * dt + 0.5 * s.drag * s.drag * dt * dt), wx = this.windX * w, wz = this.windZ * w;
    p.vx = wx + (p.vx - wx) * k; p.vz = wz + (p.vz - wz) * k;
    p.vy = (p.vy - 9.81 * dt) * k;
    if (p.rest === 1) { this.rolling(p, dt); if (p.state !== FLY) return; }
    if (s.flutter) {
      const q = this.clock * (3 + p.seed * 2) + p.seed * 40;
      p.vx += Math.sin(q) * 5 * dt; p.vz += Math.cos(q * 0.8) * 5 * dt;
      p.vy = Math.max(p.vy, -1.8);
    } else {
      p.vx *= 1 - 0.25 * dt; p.vz *= 1 - 0.25 * dt;
    }
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    const wall = this.of[i] >= 0 ? this.walls[this.of[i]] : null;
    if (wall) {
      const gap = p.x * wall.nx + p.z * wall.nz + wall.d - p.sx;
      if (gap < 0) {
        p.x -= wall.nx * gap; p.z -= wall.nz * gap;
        const into = p.vx * wall.nx + p.vz * wall.nz;
        if (into < 0) { const j = into * (1 + s.bounce); p.vx -= wall.nx * j; p.vz -= wall.nz * j; }
      }
    }
    this.spin(p, dt);
    if (p.vy < 0 && p.y - p.floor < 1.5) this.probe(p);
    const low = Pieces.low(p) * 0.85;
    if (p.y - low < p.floor) {
      p.y = p.floor + low;
      const v = -p.vy;
      if (s.roll && p.rest === 1) { p.vy = 0; return; }
      if (v > 0.3 || p.hits === 0) {
        p.hits++;
        if (p.tap >= 0 && v > 1 && this.landed) this.landed(p, v);
      }
      const keep = Math.max(0.25, 1 - s.friction * 0.09);
      p.vy = Math.max(0, v) * s.bounce;
      p.vx *= keep; p.vz *= keep;
      p.wx *= -0.45; p.wz *= -0.45; p.wy *= 0.6;
      if (s.roll && !s.flutter && p.vy < 1.1) { p.vy = 0; p.rest = 1; }
      else if (p.vy < 0.7 || s.flutter || p.hits > 4) this.land(p);
    }
  }

  private rolling(p: Piece, dt: number) {
    let ax = 1 - 2 * (p.qy * p.qy + p.qz * p.qz), az = 2 * (p.qx * p.qz - p.qw * p.qy);
    const l = len2(ax, az) || 1; ax /= l; az /= l;
    const along = p.vx * ax + p.vz * az, scrub = along * Math.min(1, 7 * dt);
    p.vx -= ax * scrub; p.vz -= az * scrub;
    const sp = len2(p.vx, p.vz), slow = Math.max(0, sp - (1 + (p.stuff.wind ?? 0) * 3) * dt * (p.sx > 0.2 ? 1.5 : 1.2));
    const across = -p.vx * az + p.vz * ax;
    if (slow < 0.12 || p.air > 6) { p.rest = 0; this.land(p); return; }
    p.vx *= slow / sp; p.vz *= slow / sp;
    if (p.shape === SHAPE.cup) { const c = Math.cos(0.8 * dt), s = Math.sin(0.8 * dt), x = p.vx; p.vx = x * c - p.vz * s; p.vz = x * s + p.vz * c; }
    const turn = across / Math.max(0.03, p.sy);
    p.wx = -ax * turn; p.wy = p.shape === SHAPE.cup ? -0.8 : 0; p.wz = -az * turn;
    this.level(p);
    this.toward(p, Math.min(1, dt * 10));
    this.probe(p);
  }

  private spin(p: Piece, dt: number) {
    const { qx, qy, qz, qw, wx, wy, wz } = p, h = 0.5 * dt;
    const x = qx + h * (wx * qw + wy * qz - wz * qy), y = qy + h * (wy * qw + wz * qx - wx * qz);
    const z = qz + h * (wz * qw + wx * qy - wy * qx), w = qw - h * (wx * qx + wy * qy + wz * qz);
    const n = 1 / (Math.sqrt(x * x + y * y + z * z + w * w) || 1);
    p.qx = x * n; p.qy = y * n; p.qz = z * n; p.qw = w * n;
  }

  private level(p: Piece) {
    const { qx, qy, qz, qw } = p;
    const ax = 1 - 2 * (qy * qy + qz * qz), az = 2 * (qx * qz - qw * qy);
    const uy = 1 - 2 * (qx * qx + qz * qz), uz = 2 * (qy * qz - qw * qx);
    const yaw = Math.atan2(-az, ax);
    let roll = Math.atan2(-uz, uy);
    if (!p.stuff.roll) { const q = p.stuff.faces === 4 ? Math.PI / 2 : Math.PI; roll = Math.round(roll / q) * q; }
    const sy = Math.sin(yaw / 2), cy = Math.cos(yaw / 2), sx = Math.sin(roll / 2), cx = Math.cos(roll / 2);
    p.tx = cy * sx; p.ty = sy * cx; p.tz = -sy * sx; p.tw = cy * cx;
  }

  private toward(p: Piece, k: number) {
    const s = p.qx * p.tx + p.qy * p.ty + p.qz * p.tz + p.qw * p.tw < 0 ? -1 : 1;
    const x = p.qx + (p.tx * s - p.qx) * k, y = p.qy + (p.ty * s - p.qy) * k, z = p.qz + (p.tz * s - p.qz) * k, w = p.qw + (p.tw * s - p.qw) * k;
    const n = 1 / (Math.sqrt(x * x + y * y + z * z + w * w) || 1);
    p.qx = x * n; p.qy = y * n; p.qz = z * n; p.qw = w * n;
  }

  private land(p: Piece) {
    this.moving--;
    p.state = SETTLE; p.rest = 0.35;
    if (len2(p.x - p.fx, p.z - p.fz) > 0.5) { const f = this.floorAt(p.x, p.floor + 0.5, p.z); if (Math.abs(f - p.floor) < 3) p.floor = f; p.fx = p.x; p.fz = p.z; }
    p.vy = 0;
    this.level(p);
  }

  private ease(p: Piece, dt: number) {
   
    this.toward(p, 1 - Math.exp(-14 * dt));
    const k = Math.exp(-p.stuff.friction * 1.5 * dt);
    p.vx *= k; p.vz *= k; p.x += p.vx * dt; p.z += p.vz * dt;
    p.y += (p.floor + Pieces.low(p) * 0.9 - p.y) * Math.min(1, dt * 20);
    if ((p.rest -= dt) <= 0) { p.state = REST; p.y = p.floor + Pieces.low(p) * 0.9; p.rest = 0; }
  }

  private nudge(p: Piece, c: Pusher) {
    const dx = p.x - c.x, dz = p.z - c.z, a = dx * c.fx + dz * c.fz, b = dz * c.fx - dx * c.fz;
    if (Math.abs(a) > c.hl || Math.abs(b) > c.hw || p.y > c.y + 1.4 || p.y < c.y - 0.3) return;
    const side = b < 0 ? -1 : 1, out = c.hw - Math.abs(b), fore = c.hl - a;
    const along = p.vx * c.fx + p.vz * c.fz, lead = c.vx * c.fx + c.vz * c.fz;
    if (fore < out + 0.5 && lead > along) {
      const d = (lead - along) * 0.6 + 0.3, m = Math.min(fore, 0.12);
      p.vx += c.fx * d; p.vz += c.fz * d; p.x += c.fx * m; p.z += c.fz * m;
    }
    const across = p.vz * c.fx - p.vx * c.fz, want = side * Math.min(4, 1.5 + out * 2.5);
    if ((want - across) * side > 0) { const d = (want - across) * 0.4; p.vx -= c.fz * d; p.vz += c.fx * d; }
  }

  private stir(p: Piece, c: Pusher) {
    const dx = p.x - c.x, dz = p.z - c.z;
    if (dx * dx + dz * dz > (c.hl + 1) ** 2 || p.hits > 3) return;
    const sp = len2(c.vx, c.vz), b = dz * c.fx - dx * c.fz;
    if (sp < 5 || Math.abs(b) > c.hw + 0.8 || Math.abs(p.floor - c.y) > 1) return;
    const side = b < 0 ? -1 : 1;
    p.vx = c.vx * 0.35 - c.fz * side * 2.5; p.vz = c.vz * 0.35 + c.fx * side * 2.5; p.vy = 3.5 + p.seed * 2.5;
    p.wx = 6 * side; p.wy = 3; p.wz = -4;
    p.air = 0; p.state = FLY; p.rest = 0; this.moving++;
    p.hits++;
  }
}

export function randomTurn(p: Piece, r: () => number) {
  const u = r(), a = r() * 6.2832, b = r() * 6.2832, s = Math.sqrt(1 - u), t = Math.sqrt(u);
  p.qx = s * Math.sin(a); p.qy = s * Math.cos(a); p.qz = t * Math.sin(b); p.qw = t * Math.cos(b);
}
