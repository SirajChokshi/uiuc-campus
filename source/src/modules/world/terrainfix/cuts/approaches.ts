
import type { Model } from '../../model.ts';
import { Grid, clamp } from '../../util.ts';

export interface Strip { x: number; z: number; dx: number; dz: number; len: number; hw: number; kind: 'built' | 'door' | 'bridge'; of: string }

export interface Front {
  of: string;
  x: number; z: number; nx: number; nz: number;
    half: number;
  main: boolean;
  steps?: { half: number; foot: number };
  built: [number, number, number][];
}

const PAST = 2.5, PAST_SIDE = 1.5;
const WIDEST = 2;
const LANDING = 2.5;
const LEVEL = 1;

export class Approaches {
  readonly list: Strip[] = [];
  private grid = new Grid<Strip>(16);

  add(s: Strip) {
    if (s.len < 0.05 || s.hw <= 0) return;
    const ex = s.x + s.dx * s.len, ez = s.z + s.dz * s.len;
    this.list.push(s);
    this.grid.add(s, Math.min(s.x, ex) - s.hw, Math.min(s.z, ez) - s.hw, Math.max(s.x, ex) + s.hw, Math.max(s.z, ez) + s.hw);
  }

  hit(x: number, z: number, r: number): Strip | undefined {
    for (const s of this.grid.near(x, z, r)) {
      const rx = x - s.x, rz = z - s.z, t = rx * s.dx + rz * s.dz, l = Math.abs(rz * s.dx - rx * s.dz);
      if (Math.hypot(Math.max(0, -t, t - s.len), Math.max(0, l - s.hw)) < r) return s;
    }
    return undefined;
  }
}

function crossing(M: Model, x: number, z: number, dx: number, dz: number) {
  const g = M.ground(x, z, -1e9), e = g.st?.e;
  if (!e) return false;
  if (e.kind === 'steps') return false;
  const [, , ex, ez] = e.line.at(e.line.project(x, z)[0]);
  return Math.abs(ex * dx + ez * dz) < 0.6 && (e.cls === 'walk' || M.L.band(x, z)?.key === 'sidewalk');
}

function open(M: Model, x: number, z: number, dx: number, dz: number, most: number, least = Infinity) {
  for (let t = 0.25; t <= most + 0.01; t += 0.25) {
    const px = x + dx * t, pz = z + dz * t;
    if (M.L.onRoad(px, pz) || M.F.inBuilding(px, pz)) return t - 0.25;
    if (t > least && crossing(M, px, pz, dx, dz)) return t - 0.25;
  }
  return most;
}

export function addFront(A: Approaches, M: Model, f: Front) {
  const tx = -f.nz, tz = f.nx;
  const strip = (c: number, from: number, len: number, hw: number, kind: Strip['kind']) =>
    A.add({ x: f.x + tx * c + f.nx * from, z: f.z + tz * c + f.nz * from, dx: f.nx, dz: f.nz, len, hw, kind, of: f.of });
  for (const [a, b, d] of f.built) strip((a + b) / 2, 0, d, (b - a) / 2, 'built');
  if (!f.steps) return;
  const foot = f.steps.foot;
  strip(0, 0, foot, f.steps.half, 'built');
  const hw = clamp(Math.min(f.steps.half + 0.3, f.half + 1.2), 1.1, WIDEST);
  strip(0, foot, open(M, f.x + f.nx * foot, f.z + f.nz * foot, f.nx, f.nz, f.main ? PAST : PAST_SIDE, 1), hw, 'door');
}

export function addLandings(A: Approaches, M: Model) {
  for (const st of M.L.streets) {
    const e = st.e, len = e.line.len;
    if (e.cls !== 'walk' || !e.bridge || e.hidden || len < 1) continue;
    for (const k of [0, 1]) {
      const n = k ? e.b : e.a, s = k ? len : 0, on = n.edges.filter((q) => q !== e && !q.hidden);
      if (on.length && on.every((q) => q.bridge)) continue;
      if (M.L.deck(st, s) - M.t.at(n.x, n.z) > LEVEL) continue;
      const [x, z] = e.line.pt(s), [bx, bz] = e.line.pt(k ? len - Math.min(1.5, len) : Math.min(1.5, len)), l = Math.hypot(x - bx, z - bz);
      if (l < 0.1) continue;
      const dx = (x - bx) / l, dz = (z - bz) / l, back = Math.min(1, len / 2);
      A.add({ x: x - dx * back, z: z - dz * back, dx, dz, len: back + open(M, x, z, dx, dz, LANDING), hw: Math.min(e.hw, 2.5), kind: 'bridge', of: e.road.id });
    }
  }
}
