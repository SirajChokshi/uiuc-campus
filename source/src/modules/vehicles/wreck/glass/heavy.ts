
import { severity } from '../../dents.ts';
import type { Blow } from '../api.ts';
import { SLOT, type Drawn, type Wreck } from '../state.ts';
import { CRAZE_MOST, FRONT, REAR, RL, WEB_MOST } from './code.ts';
import { CELLS, channel, codeCell, codeHead, codeScreenHead, codeShape, codeWeb, CUTS, cutB, HEAVY_TEXEL, WEBS } from './heavy-code.ts';
import { glazingOf, type Glazing } from './heavy-layout.ts';
import type { Layout, Pane } from './layout.ts';
import { CRAZE_FROM, crazeAfter, WEB_FROM, webAfter, wornGlass } from './rules.ts';

export interface Kit {
  hang: number; fall: number;
  clock(): number;
  tell(w: Wreck, i: number, was: number, now: number): void;
  shed(f: Drawn, p: Pane, power: number, fell: number): void;
  within(f: Drawn, L: Layout): boolean;
  gone(w: Wreck): number;
}

interface Heavy {
  G: Glazing | null;
  hurt: Float32Array; fell: Float32Array; due: Float32Array;
  web: Float32Array; wx: Float32Array; wy: Float32Array;
  sum: Float32Array; shown: Float32Array;
  held: Float32Array;
  early: Blow[]; wore: boolean;
  restored: boolean; dirty: boolean; inside: boolean; moving: boolean; struck: number;
}

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const rand = (s: number) => { const q = Math.sin(s * 12.9898 + 4.1) * 43758.5453; return q - Math.floor(q); };
export const strain = (b: Pick<Blow, 'amount' | 'force'>) => Math.min(1, Math.max(b.amount * 1.1, Math.min(b.amount * 1.6, severity(b.force || 0) * 0.9)));
const MOST_EARLY = 8;

let K: Kit;
let broke = 0;
const before = new Float32Array(6);

function reset(H: Heavy, G: Glazing | null) {
  const n = G?.panes.length ?? 0;
  H.G = G; H.hurt = new Float32Array(n); H.fell = new Float32Array(n).fill(-1); H.due = new Float32Array(n);
  H.web.fill(0); H.dirty = true;
}

function own(w: Wreck, kit: Kit): Heavy {
  K = kit;
  let H = w.own.glass as Heavy | undefined;
  if (!H) {
    H = w.own.glass = { G: null, hurt: new Float32Array(0), fell: new Float32Array(0), due: new Float32Array(0), web: new Float32Array(WEBS), wx: new Float32Array(WEBS), wy: new Float32Array(WEBS),
      sum: new Float32Array(6), shown: new Float32Array(6), held: new Float32Array(6).fill(-1), early: [], wore: false, restored: false, dirty: true, inside: false, moving: false, struck: 0 } satisfies Heavy;
    reset(H, glazingOf(w.car.model, w.car.spec));
  }
  if (w.own.restoring) H.restored = true;
  follow(w, H);
  for (let i = 0; i < 6; i++) if (w.glass[i] !== H.shown[i]) { adopt(w, H); break; }
  return H;
}

function follow(w: Wreck, H: Heavy) {
  const G = glazingOf(w.car.model, w.car.spec);
  if (G === H.G) return;
  const was = H.sum.slice(), early = H.early, kept = H.restored;
  reset(H, G);
  if (G) {
    for (const b of early) strike(w, H, b, false);
    if (H.wore) wear(w, H);
    total(H);
    if (kept || (!early.length && !H.wore)) for (let i = 0; i < 6; i++) if (Math.abs(was[i] - H.sum[i]) > 0.01) put(w, H, i, was[i]);
  }
  if (!G?.base.guessed) H.early = [];
  total(H);
}

function total(H: Heavy) {
  const s = H.sum.fill(0), G = H.G;
  if (!G) return;
  for (let k = 0; k < WEBS; k++) s[FRONT] = Math.max(s[FRONT], H.web[k]);
  for (let i = 0; i < G.panes.length; i++) { const j = G.panes[i].win; if (H.hurt[i] > s[j]) s[j] = H.hurt[i]; }
}


function span(G: Glazing, k: number): [number, number] {
  if (G.parts === 4) { const e = [-1, -G.bar, 0, G.bar, 1]; return [e[k], e[k + 1]]; }
  if (G.parts === 2) return k & 1 ? [0, 1] : [-1, 0];
  return [-1, 1];
}
const lead = (G: Glazing, u: number) => (G.parts === 4 ? (u < -G.bar ? 0 : u < 0 ? 1 : u < G.bar ? 2 : 3) : G.parts === 2 ? (u < 0 ? 0 : 1) : 0);

function seat(w: Wreck, H: Heavy, k: number, u: number, y: number) {
  const G = H.G!, p = G.screen!, [a, b] = span(G, k), r = (i: number) => rand(w.car.id * 7.13 + k * 3.1 + i);
  let x = clamp(((u - a) / (b - a)) * 2 - 1, -0.7, 0.7);
  if (G.parts === 1 && Math.abs(x) < 0.2) x = (Math.abs(u) > 0.03 ? Math.sign(u) : r(0) < 0.5 ? -1 : 1) * (0.3 + r(1) * 0.2);
  H.wx[k] = x; H.wy[k] = y > p.y - p.by ? clamp(((y - p.y) / Math.max(p.by, 0.1)) * 0.8, -0.65, 0.5) : -0.65 + r(2) * 0.4;
}

function crack(w: Wreck, H: Heavy, k: number, s: number, u: number, y: number) {
  const G = H.G!, was = H.web[k], now = webAfter(was, s);
  if (G.parts === 1 && was > 0) {
    if (H.web[1] > 0) H.web[1] = Math.min(H.web[1] + 0.3 * (s - WEB_FROM + 0.2), 0.85);
    else if (s >= WEB_FROM + 0.08) {
      seat(w, H, 1, u, y);
      if (Math.abs(u - H.wx[0]) < 0.6) { H.wx[1] = clamp(H.wx[0] - (H.wx[0] < 0 ? -0.9 : 0.9), -0.7, 0.7); H.wy[1] = clamp(0.2 - H.wy[0] * 0.5, -0.5, 0.4); }
      H.web[1] = Math.min(0.75, webAfter(0, s) * 0.9);
    }
  }
  if (now <= was) return;
  if (was <= 0) seat(w, H, k, u, y);
  H.web[k] = now;
}

function crackAt(w: Wreck, H: Heavy, s: number, x: number, y: number, spread: number) {
  const G = H.G!, p = G.screen!;
  if (s < WEB_FROM) return;
  let u = clamp((x - p.x) / p.hw, -1, 1);
  if (G.parts === 1) { crack(w, H, 0, s, u, y); return; }
  if (Math.abs(u) < 0.04) u = rand(w.car.id + 3) < 0.5 ? -0.25 : 0.25;
  const k = lead(G, u);
  crack(w, H, k, s, u, y);
  for (let j = 0; j < G.parts; j++) {
    if (j === k) continue;
    const [a, b] = span(G, j), gap = Math.max(0, a - u, u - b) * p.hw;
    const t = s * 0.8 * (1 - smooth(0.1, 1.3, gap - spread * 0.5));
    if (t >= WEB_FROM + 0.06) { const fresh = H.web[j] <= 0; crack(w, H, j, t, clamp(u, a + (b - a) * 0.3, b - (b - a) * 0.3), 0); if (fresh) H.wy[j] = -0.7; }
  }
}


function craze(H: Heavy, i: number, now: number, power: number) {
  if (now <= H.hurt[i]) return;
  H.hurt[i] = now;
  if (now >= 1) { broke |= 1 << H.G!.panes[i].win; H.fell[i] = power > 0 ? 0 : K.hang + K.fall; H.due[i] = power; H.struck = K.clock(); H.moving = true; }
}

function strike(w: Wreck, H: Heavy, b: Blow, live: boolean) {
  const G = H.G!, { w: wide, l } = w.car.spec, hw = wide / 2, hl = l / 2, a = strain(b);
  const end = smooth(0.35, 0.75, Math.abs(b.nz)), side = smooth(0.35, 0.75, Math.abs(b.nx)), fore = b.nz < 0, spread = clamp(b.spread, 0.1, 1.5);
  const power = (s: number) => (live ? clamp(0.35 + (s - 0.5) * 1.3, 0.35, 1) : 0);
  push.fill(0, 0, G.panes.length);
  const hit = (i: number, s: number) => { if (s > push[i]) push[i] = s; };

  if (end > 0) {
    const p = fore ? G.screen : G.rear;
    if (p) {
      const far = Math.max(0, hl - p.z * p.nz - Math.abs(p.bz));
      const s = a * end * (fore ? 1 - 0.35 * smooth(2.4, 5, far) : 1 - smooth(1.2, 3.6, far));
      if (fore) crackAt(w, H, s, b.x, b.y, spread); else hit(0, s);
    }
    const off = clamp((b.x / hw) * 1.4, -1, 1);
    for (const sd of [-1, 1]) {
      let pick = -1;
      for (let i = 0; i < G.panes.length; i++) {
        const q = G.panes[i];
        if (q.nx !== sd) continue;
        if (fore) { if (q.win < RL && (pick < 0 || q.hw > G.panes[pick].hw * 1.3)) pick = i; } else pick = i;
      }
      if (pick < 0) continue;
      const q = G.panes[pick], far = Math.max(0, hl - (fore ? -q.z : q.z) - q.hw);
      hit(pick, a * end * (0.52 + 0.2 * off * sd) * (1 - smooth(2, 3.6, far)));
    }
  }

  if (side > 0) {
    const sd = b.nx > 0 ? 1 : -1;
    let main = -1, near = Infinity;
    for (let i = 0; i < G.panes.length; i++) {
      const q = G.panes[i];
      if (q.nx !== sd) continue;
      const d = Math.abs(b.z - q.z) - q.hw + (Math.abs(b.z - q.z) / q.hw) * 0.01;
      if (d < near) { near = d; main = i; }
    }
    for (let i = 0; i < G.panes.length; i++) {
      const q = G.panes[i];
      if (q.nx !== sd) continue;
      const gap = Math.max(0, Math.abs(b.z - q.z) - q.hw);
      let share = 1 - smooth(0.1, 0.9, gap - spread * 0.35);
      if (i !== main) {
        const m = G.panes[main], apart = Math.max(0, Math.abs(q.z - m.z) - q.hw - m.hw), lean = clamp(((b.z - m.z) * Math.sign(q.z - m.z)) / m.hw, -1, 1);
        const give = (rand(m.cell * 3.7 + 1) < 0.5) === q.z < m.z ? 0.06 : -0.08;
        share = (0.56 + give + 0.16 * lean) * (1 - smooth(0.15, 0.8, apart - Math.max(0, spread - 0.6))) * (1 - smooth(0.3, 1.2, near));
      }
      hit(i, a * side * share);
    }
    for (const p of [G.screen, G.rear]) {
      if (!p) continue;
      const s = a * side * 0.55 * (1 - smooth(0, 0.5, Math.max(0, Math.abs(b.z - p.z) - Math.abs(p.bz))));
      if (p === G.screen) { if (!(end > 0 && fore)) crackAt(w, H, s, sd * 3, b.y, 0.1); } else hit(0, s);
    }
  }
  for (let i = 0; i < G.panes.length; i++) if (push[i] >= CRAZE_FROM) craze(H, i, crazeAfter(H.hurt[i], push[i]), power(push[i]));
}
const push = new Float32Array(64);


function choose(w: Wreck, H: Heavy, j: number) {
  const P = H.G!.panes;
  let n = 0, worst = -1;
  for (let i = 0; i < P.length; i++) if (P[i].win === j) { n++; if (H.hurt[i] > 0 && (worst < 0 || H.hurt[i] > H.hurt[worst])) worst = i; }
  if (worst >= 0 || !n) return worst;
  let k = j < RL ? 0 : Math.floor(rand(w.car.id + j) * n);
  for (let i = 0; i < P.length; i++) if (P[i].win === j && k-- === 0) return i;
  return -1;
}

function settleWeb(w: Wreck, H: Heavy, v: number) {
  const G = H.G!, z = w.zones;
  if (!G.screen) return;
  let top = 0;
  for (let k = 1; k < WEBS; k++) if (H.web[k] > H.web[top]) top = k;
  if (H.web[top] <= 0) {
    const lean = z[1] - z[0], u = (Math.abs(lean) > 0.02 ? Math.sign(lean) : rand(w.car.id) < 0.5 ? -1 : 1) * 0.45;
    top = lead(G, u); seat(w, H, top, u, 0);
  }
  H.web[top] = Math.min(v, WEB_MOST);
  if (v > 0.6) {
    const other = G.parts === 1 ? 1 : G.parts === 2 ? top ^ 1 : top < 2 ? 2 : 1, [a, b] = span(G, other);
    if (other !== top && H.web[other] <= 0) { seat(w, H, other, (a + b) / 2, 0); if (G.parts === 1) { H.wx[other] = -H.wx[top]; H.wy[other] = 0.1; } }
    if (other !== top) H.web[other] = Math.max(H.web[other], Math.min(v, (v - 0.5) * 1.4));
  }
}

function wear(w: Wreck, H: Heavy) {
  const G = H.G!, z = w.zones;
  total(H);
  for (let j = 0; j < 6; j++) {
    let now = wornGlass(j, z);
    if (j >= RL) now = Math.max(now, wornGlass(j - 2, z));
    if (now <= H.sum[j]) continue;
    if (j === FRONT) { settleWeb(w, H, now); continue; }
    const i = choose(w, H, j);
    if (i < 0) continue;
    craze(H, i, now, 0);
    if (j >= RL && now > 0.7) { const n = G.panes[i + 1]?.win === j ? i + 1 : i - 1; if (G.panes[n]?.win === j) craze(H, n, Math.min(CRAZE_MOST, now * 0.6), 0); }
  }
}

function put(w: Wreck, H: Heavy, j: number, v: number) {
  const G = H.G;
  if (!G) return;
  total(H);
  const was = H.sum[j];
  if (j === FRONT) {
    if (v <= 0) { H.web.fill(0); return; }
    if (was > v) for (let k = 0; k < WEBS; k++) H.web[k] *= v / was;
    else settleWeb(w, H, v);
    return;
  }
  if (v > was) { const i = choose(w, H, j); if (i >= 0) craze(H, i, v, 0); return; }
  for (let i = 0; i < G.panes.length; i++) {
    if (G.panes[i].win !== j || H.hurt[i] <= 0) continue;
    H.hurt[i] = v <= 0 ? 0 : Math.min(v, (H.hurt[i] * v) / was); H.fell[i] = -1; H.due[i] = 0;
  }
}

function adopt(w: Wreck, H: Heavy) {
  H.restored = true; H.dirty = true;
  for (let j = 0; j < 6; j++) {
    const v = w.glass[j];
    if (v === H.shown[j]) continue;
    H.shown[j] = v;
    const now = v > 0 ? Math.min(1, v) : 0;
    total(H);
    if (Math.abs(now - H.sum[j]) > 0.002 || (now >= 1) !== (H.sum[j] >= 1)) put(w, H, j, now);
    H.held[j] = now;
  }
  total(H);
}

export function heavyBlow(w: Wreck, b: Blow, kit: Kit) {
  const H = own(w, kit), live = !w.own.restoring;
  if (live) H.restored = false;
  if (H.G) {
    if (H.G.base.guessed && H.early.length < MOST_EARLY) H.early.push({ ...b });
    before.set(H.sum); broke = 0;
    strike(w, H, b, live);
    total(H);
    for (let j = 0; j < 6; j++) {
      if (H.sum[j] === before[j]) continue;
      H.held[j] = -1;
      if (live) kit.tell(w, j, before[j], H.sum[j]);
    }
    if (live) for (let j = REAR; j < 6; j++) if (broke & (1 << j) && before[j] >= 1) kit.tell(w, j, 0, 1);
    H.dirty = true;
  }
  publish(w, H);
}

export function heavyWorn(w: Wreck, k: number, kit: Kit) {
  const H = own(w, kit);
  if (k >= 1) {
    if (H.restored) H.restored = !!w.own.restoring;
    else if (H.G) {
      H.wore = true; before.set(H.sum); wear(w, H); total(H); H.dirty = true;
      for (let j = 0; j < 6; j++) if (H.sum[j] !== before[j]) H.held[j] = -1;
    }
    publish(w, H);
    return;
  }
  H.restored = false; H.held.fill(-1);
  const less = (v: number) => (v * k < 0.08 ? 0 : v * k);
  for (let i = 0; i < WEBS; i++) H.web[i] = less(H.web[i]);
  for (let i = 0; i < H.hurt.length; i++) { H.hurt[i] = Math.min(less(H.hurt[i]), CRAZE_MOST); H.fell[i] = -1; H.due[i] = 0; }
  for (const b of H.early) b.amount *= k;
  total(H); H.dirty = true;
  publish(w, H);
}

function publish(w: Wreck, H: Heavy) {
  const gone = K.gone(w), G = H.G;
  let out = 0;
  if (gone) {
    out = gone & 3;
    for (let i = 0; G && i < G.panes.length; i++) if (G.panes[i].bit & gone) out |= 1 << G.panes[i].win;
    if (!G || G.base.guessed) out = gone;
  }
  for (let j = 0; j < 6; j++) {
    const v = out & (1 << j) ? 1 : H.held[j] >= 0 ? H.held[j] : H.sum[j];
    H.shown[j] = v;
    if (w.glass[j] !== v) { w.glass[j] = v; w.rev++; }
  }
}

const cells = new Uint8Array(CELLS * 2), used = new Float64Array(CUTS.length), taken = new Uint8Array(64);
const alike = (a: number, b: number) => !!b && !((a ^ b) & 3) && Math.abs(((a >> 2) & 31) - ((b >> 2) & 31)) <= 2 && Math.abs(cutB(a >> 7) - cutB(b >> 7)) < 0.45;

function write(w: Wreck, H: Heavy, G: Glazing) {
  const d = w.data, P = G.panes;
  cells.fill(0); used.fill(0);
  let rear = 0;
  for (let i = 0; i < P.length; i++) {
    const v = H.hurt[i];
    if (v <= 0) continue;
    const c = codeCell(v, clamp((H.fell[i] - K.hang) / K.fall));
    if (P[i].win === REAR) rear = c; else cells[P[i].cell] = Math.max(cells[P[i].cell], c);
  }
  for (let k = 0; k < 4; k++) { let v = 0; for (let i = 6; i >= 0; i--) v = v * 8 + cells[k * 7 + i]; d[channel(k)] = v; }
  d[channel(4)] = codeScreenHead(G.parts, G.bar, rear, G.rear?.cuts[0] ?? 0);
  for (let k = 0; k < 2; k++) { const i = k * 2; d[channel(5 + k)] = codeWeb(H.web[i], H.wx[i], H.wy[i]) + 2048 * codeWeb(H.web[i + 1], H.wx[i + 1], H.wy[i + 1]); }
  d[channel(8)] = codeHead(H.inside, G.z0, G.pitch);
  let n = 0;
  for (let c = 0; c < 2 && n < CUTS.length; c++) {
    while (n < CUTS.length) {
      let pick = -1;
      for (let i = 0; i < P.length; i++) {
        const p = P[i];
        if (p.cell < 0 || !p.cuts[c] || H.hurt[i] < 1 || taken[i] > c) continue;
        if (pick < 0 || p.cut > P[pick].cut) pick = i;
      }
      if (pick < 0) break;
      const p = P[pick], cell = p.cell % CELLS;
      let flanks = p.cell < CELLS ? 1 : 2;
      taken[pick] = c + 1;
      for (let i = 0; i < P.length; i++) if (i !== pick && P[i].cell >= 0 && P[i].cell % CELLS === cell && taken[i] <= c && alike(p.cuts[c], P[i].cuts[c])) { flanks = 3; taken[i] = c + 1; }
      used[n++] = codeShape(p.cuts[c], cell, flanks);
    }
  }
  taken.fill(0, 0, P.length);
  for (let k = 0; k < CUTS.length; k++) d[channel(CUTS[k])] = used[k];
}

export function clearHeavy(w: Wreck) { w.data.fill(0, SLOT.glass * 4, SLOT.glass * 4 + 8); w.data.fill(0, HEAVY_TEXEL * 4, HEAVY_TEXEL * 4 + 4); }

export function heavyPack(f: Drawn, kit: Kit) {
  const w = f.w, H = own(w, kit), G = H.G;
  publish(w, H);
  if (!G || G.base.guessed) { if (H.dirty) { clearHeavy(w); H.dirty = false; } return; }
  if (H.moving) {
    H.moving = false; H.dirty = true;
    const end = kit.hang + kit.fall;
    let thrown = 0;
    for (let i = 0; i < H.fell.length; i++) {
      if (H.fell[i] < 0) continue;
      if (H.due[i] > 0) {
        if (kit.clock() - H.struck > 0.5) H.fell[i] = end;
        else if (thrown++ < 3) kit.shed(f, G.panes[i], H.due[i], H.fell[i]);
        H.due[i] = 0;
      }
      if (H.fell[i] < end) { H.fell[i] += f.dt; H.moving = true; }
    }
  }
  const inside = kit.within(f, G.base);
  if (inside !== H.inside) { H.inside = inside; H.dirty = true; }
  if (H.dirty) { write(w, H, G); H.dirty = false; }
}
