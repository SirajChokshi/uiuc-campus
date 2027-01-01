import { clamp, damp, ease, mix, wrap } from '../../characters/motionfx/pose.ts';

export class Spot {
  x = 0; y = 0; z = 0; yaw = 0; S = 1; cs = 1; sn = 0;
  set(x: number, y: number, z: number, yaw: number, S: number) { this.x = x; this.y = y; this.z = z; this.yaw = yaw; this.S = S; this.cs = Math.cos(yaw); this.sn = Math.sin(yaw); }
  wx(x: number, z: number) { return this.x + (x * this.cs + z * this.sn) * this.S; }
  wz(x: number, z: number) { return this.z + (z * this.cs - x * this.sn) * this.S; }
  lx(x: number, z: number) { return ((x - this.x) * this.cs - (z - this.z) * this.sn) / this.S; }
  lz(x: number, z: number) { return ((x - this.x) * this.sn + (z - this.z) * this.cs) / this.S; }
}

export class Sole {
  x = 0; z = 0; yaw = 0;
  hx = 0; hz = 0; hyaw = 0;
  u = -1; dur = 0.2; high = 0.06; fx = 0; fz = 0; fyaw = 0; tx = 0; tz = 0;
  up = 0; up0 = 0;
  down = 1;
  g = 0;
  lx = 0; lz = 0; twist = 0;
  get air() { return this.u >= 0; }
}

const curve = (u: number) => { const t = clamp((u - 0.1) / 0.8); return t * t * (3 - 2 * t); };

export class Gait {
  f = [new Sole(), new Sole()];
  vx = 0; vz = 0; spin = 0;
  speed = 0;
  rx = 0; rz = 0; dash = 0;
  last = 1;
  landed = 0;
  quick = 1; lift = 1;
  loose = false;
  private o: Spot;
  constructor(o: Spot) { this.o = o; }

  set(s: number, x: number, z: number, twist = 0, up = 0) {
    const f = this.f[s], o = this.o;
    f.x = o.wx(x, z); f.z = o.wz(x, z); f.yaw = o.yaw + twist; f.u = -1; f.up = up; f.down = 0.2; f.lx = x; f.lz = z; f.twist = twist;
  }
  clear() { this.burst = 0; this.vx = this.vz = this.spin = this.speed = this.rx = this.rz = this.dash = 0; }

  burst = 0; private bt = 0; private gx = 0; private gz = 0; private first = -1; private went = [false, false];
  private ex = 0; private ez = 0;
  shove(over: number) { this.burst = over; this.bt = this.gx = this.gz = this.ex = this.ez = 0; this.first = -1; this.went[0] = this.went[1] = false; this.vx = this.vz = this.speed = this.dash = 0; this.rebase(); }
  private rebase() { for (const f of this.f) if (f.air) { f.fx = f.x; f.fz = f.z; f.fyaw = f.yaw; f.up0 = f.up; f.dur = Math.max(0.12, f.dur * (1 - f.u)); f.high *= 0.5; f.u = 0; } }
  halt() { if (this.burst) { this.burst = 0; this.rebase(); } }

  feel(dx: number, dz: number, dyaw: number, dt: number, lunge = false) {
    this.rx = this.rz = 0;
    if (dt <= 0) return;
    if (this.burst) {
      if (this.bt < this.burst) {
        this.bt += dt; this.gx += dx; this.gz += dz;
        const u = clamp(this.bt / this.burst), r = (1 - u) ** 2, all = Math.hypot(this.gx, this.gz) / (1 - r) / this.o.S, k = (r / (1 - r)) * Math.min(1, 0.75 / (all || 1));
        this.ex = this.gx * k; this.ez = this.gz * k;
        return;
      }
      this.bt += dt;
      if (this.bt < this.burst + 0.3 && (this.f[0].air || this.f[1].air) && Math.hypot(dx, dz) / dt < 1) return;
      this.halt();
    }
    let vx = dx / dt / this.o.S, vz = dz / dt / this.o.S;
    const sp = Math.hypot(vx, vz);
    this.dash = Math.max(lunge ? ease(2.2, 4, sp) : ease(3.6, 6, sp), this.dash - dt * 4);
    const ride = this.dash * 0.9;
    this.rx = dx * ride; this.rz = dz * ride;
    const keep = (sp > 12 ? 12 / sp : 1) * (1 - ride);
    vx *= keep; vz *= keep;
    const k = damp(sp < this.speed ? 22 : 16, dt);
    this.vx += (vx - this.vx) * k; this.vz += (vz - this.vz) * k;
    this.spin += (clamp(dyaw / dt, -8, 8) - this.spin) * damp(10, dt);
    this.speed = Math.hypot(this.vx, this.vz);
  }

  private time(hurry: number) { return mix(0.3, 0.18, ease(0.3, 3, this.speed)) * this.quick * mix(1, 0.85, hurry) * mix(1, 0.95, this.across); }
  across = 0;
  private gate(hurry: number) { return hurry > 1 ? 0.3 : mix(mix(mix(1, 0.9, this.across), 0.62, ease(1, 3, this.speed)), 0.6, hurry); }
  private ahead(T: number, gate: number) {
    const stand = T * (2 * gate - 1) + 0.06;
    return Math.min(this.speed * stand * 0.5, mix(0.2, 0.16, this.across));
  }

  private aim(s: number, left: number, lead: number) {
    const f = this.f[s], o = this.o, sp = this.speed || 1, go = (sp * left + lead) * o.S;
    if (this.burst) { f.tx = o.wx(f.hx, f.hz) + this.ex; f.tz = o.wz(f.hx, f.hz) + this.ez; return; }
    const turn = clamp(this.spin * left, -0.5, 0.5), c = Math.cos(turn), n = Math.sin(turn);
    let hx = f.hx * c + f.hz * n, hz = f.hz * c - f.hx * n;
    f.tx = o.wx(hx, hz) + (this.vx / sp) * go; f.tz = o.wz(hx, hz) + (this.vz / sp) * go;
    if (this.loose) return;
    const b = this.f[1 - s], side = s ? 1 : -1;
    hx = o.lx(f.tx, f.tz); hz = o.lz(f.tx, f.tz);
    const bx = o.lx(b.air ? b.tx : b.x, b.air ? b.tz : b.z), bz = o.lz(b.air ? b.tx : b.x, b.air ? b.tz : b.z);
    const room = Math.min(0.14, Math.abs(this.f[1].hx - this.f[0].hx) * 0.6);
    if ((hx - bx) * side < room && Math.abs(hz - bz) < 0.3) hx = bx + side * room;
    const nx = this.f[s].hx - b.hx, nz = this.f[s].hz - b.hz, l = Math.hypot(nx, nz) || 1, gap = ((hx - bx) * nx + (hz - bz) * nz) / l, least = l * 0.68;
    if (gap < least) { hx += (nx / l) * (least - gap); hz += (nz / l) * (least - gap); }
    const far = Math.hypot(hx - bx, hz - bz), most = l + (b.air ? 0.3 : 0.24);
    if (far > most) { hx = bx + ((hx - bx) / far) * most; hz = bz + ((hz - bz) / far) * most; }
    f.tx = o.wx(hx, hz); f.tz = o.wz(hx, hz);
  }

  private begin(s: number, T: number, lead: number) {
    const f = this.f[s];
    f.fx = f.x; f.fz = f.z; f.fyaw = f.yaw; f.up0 = f.up; f.u = 0;
    this.aim(s, T, lead);
    const len = Math.hypot(f.tx - f.x, f.tz - f.z) / this.o.S;
    f.dur = T * mix(0.8, 1, ease(0.05, 0.25, len));
    f.high = mix(0.035, 0.07, ease(0.06, 0.5, len)) * this.lift;
    this.last = s;
  }

  step(dt: number, hurry: number, slack: number) {
    const o = this.o;
    this.across = this.speed > 0.1 ? Math.abs(this.vx * o.cs - this.vz * o.sn) / this.speed : 0;
    const T = this.time(hurry), gate = this.gate(hurry), lead = this.ahead(T, gate);
    this.landed = 0;
    if (this.rx || this.rz) for (const f of this.f) { f.x += this.rx; f.z += this.rz; f.fx += this.rx; f.fz += this.rz; f.tx += this.rx; f.tz += this.rz; }
    for (let s = 0; s < 2; s++) {
      const f = this.f[s];
      if (!f.air) { f.down += dt; f.up = Math.max(0, f.up - dt * 0.8); continue; }
      const ox = f.tx, oz = f.tz;
      f.u = Math.min(1, f.u + dt / f.dur);
      this.aim(s, (1 - f.u) * f.dur, lead);
      const k = this.burst ? (f.u > 0.9 ? 0 : 1) : f.u > 0.75 ? 0 : damp(25, dt);
      f.tx = ox + (f.tx - ox) * k; f.tz = oz + (f.tz - oz) * k;
      const c = curve(f.u);
      f.x = mix(f.fx, f.tx, c); f.z = mix(f.fz, f.tz, c);
      f.yaw = f.fyaw + wrap(o.yaw + f.hyaw - f.fyaw) * c;
      f.up = f.up0 * (1 - ease(0, 0.6, f.u)) + f.high * Math.sin(Math.PI * f.u) ** 1.3;
      if (f.u >= 1) { f.u = -1; f.up = 0; f.down = 0; this.landed = 1; }
    }
    if (dt > 0) { if (this.burst) this.bound(); else this.choose(T, gate, lead, slack, hurry); }
    if (this.dash > 0.5 && (this.rx || this.rz) && !this.f[0].air && !this.f[1].air) {
      const dx = this.rx * o.cs - this.rz * o.sn, dz = this.rx * o.sn + this.rz * o.cs;
      this.begin((this.f[0].hx - this.f[1].hx) * dx + (this.f[0].hz - this.f[1].hz) * dz > 0 ? 0 : 1, 0.18, 0);
    }
    for (const f of this.f) {
      let lx = o.lx(f.x, f.z), lz = o.lz(f.x, f.z);
      const ex = lx - f.hx, ez = lz - f.hz, e = Math.hypot(ex, ez), most = this.burst ? 0.5 : 0.36;
      if (e > most) { lx = f.hx + (ex / e) * most; lz = f.hz + (ez / e) * most; this.drag(f, lx, lz); }
      let tw = wrap(f.yaw - o.yaw);
      if (Math.abs(tw) > 0.6) { tw = clamp(tw, -0.6, 0.6); f.yaw = o.yaw + tw; f.fyaw = f.yaw; }
      f.lx = lx; f.lz = lz; f.twist = tw;
    }
  }

  drag(f: Sole, lx: number, lz: number) {
    const x = this.o.wx(lx, lz), z = this.o.wz(lx, lz);
    if (f.air) { f.fx += x - f.x; f.fz += z - f.z; }
    f.x = x; f.z = z; f.lx = lx; f.lz = lz;
  }

  private bound() {
    const o = this.o, gone = Math.hypot(this.gx, this.gz) / o.S;
    if (this.first < 0) {
      if (gone < 0.01) return;
      const dx = this.gx * o.cs - this.gz * o.sn, dz = this.gx * o.sn + this.gz * o.cs;
      this.first = (this.f[0].hx - this.f[1].hx) * dx + (this.f[0].hz - this.f[1].hz) * dz > 0 ? 0 : 1;
      this.leap(this.first, clamp(this.burst * 0.85, 0.16, 0.26), 0.09);
      return;
    }
    const s = 1 - this.first, f = this.f[s], a = this.f[this.first];
    if (this.went[s]) return;
    const lag = Math.hypot(o.lx(f.x, f.z) - f.hx, o.lz(f.x, f.z) - f.hz);
    if (lag > 0.1 || !a.air || a.u > 0.3) this.leap(s, clamp(this.burst - this.bt + 0.06, 0.17, 0.24), 0.06);
  }
  private leap(s: number, T: number, high: number) {
    const f = this.f[s];
    this.begin(s, T, 0); f.dur = T; f.high = high; this.went[s] = true;
  }

  private choose(T: number, gate: number, lead: number, slack: number, hurry: number) {
    const o = this.o, sp = this.speed;
    let best = -1, top = 0;
    const cx = (this.f[0].hx + this.f[1].hx) / 2, cz = (this.f[0].hz + this.f[1].hz) / 2;
    const dx = (this.vx * o.cs - this.vz * o.sn) / (sp || 1), dz = (this.vx * o.sn + this.vz * o.cs) / (sp || 1);
    const need = Math.max(slack, lead * 0.9);
    for (let s = 0; s < 2; s++) {
      const f = this.f[s], b = this.f[1 - s];
      if (f.air) continue;
      const lx = o.lx(f.x, f.z), lz = o.lz(f.x, f.z);
      const e = Math.hypot(lx - f.hx, lz - f.hz) + Math.max(0, Math.abs(wrap(f.yaw - o.yaw - f.hyaw)) - 0.15) * 0.3;
      const open = Math.hypot(lx - o.lx(b.x, b.z), lz - o.lz(b.x, b.z)) - Math.hypot(f.hx - b.hx, f.hz - b.hz);
      if (b.air && b.u < (e > 0.24 || open > 0.26 ? Math.min(gate, 0.35) : gate)) continue;
      const fore = ((f.hx - cx) * dx + (f.hz - cz) * dz) * ease(0.15, 0.6, sp);
      const follow = this.last !== s && b.down < 0.25;
      const lim = follow ? need * 0.8 : fore > 0.03 && b.down > 0.5 ? need * 0.6 : need;
      if (e < lim || (f.down < 0.04 && e < 0.25 && hurry < 0.5)) continue;
      const score = e - lim + fore * 0.4 + (follow ? 0.1 : 0);
      if (best < 0 || score > top) { best = s; top = score; }
    }
    if (best >= 0) this.begin(best, T, lead);
  }
}
