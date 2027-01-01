import * as THREE from 'three/webgpu';
import type { Way } from '../../../core/hillclimb/walkin-way.ts';
import { wakeMatrix } from '../../../core/matrices.ts';
import type { V3 } from '../../../core/physics.ts';
import { along, aside, point, type Doorway } from './walkin-api.ts';
import { footing, type Layout } from './walkin-dh-steps-plan.ts';
import { toFrame, type Frame } from './walkin-sill-probe.ts';

const PAST = 0.4;
const STEP = 0.05;

export interface Fit { key: Doorway; door: Doorway; way: Way; ok: boolean; fitted: boolean; turn?: number }

export function straighten(F: Fit, f: Frame, L: Layout, free: (p: V3) => V3 | null) {
  if (L.kind === 'sill') return;
  const d = F.door, w = F.way, off = along(d, f.x, f.z), out = L.side === 'out';
  const e = out ? w.a : w.b, s = aside(d, e.x, e.z);
  if (Math.abs(s) < 0.1) return;
  const run = (out ? off + L.a1 : -(off + L.a0)) + 0.15, len = out ? w.out : w.in, dir = out ? 1 : -1;
  if (run <= 0) return;
  let end: V3 | null = null, at = len;
  for (const more of [Math.min(1.6, 0.5 + Math.abs(s) * 0.6), 0.6]) {
    at = Math.max(len, run + more);
    end = at === len ? e : free(point(d, dir * at, s, e.y));
    if (end) break;
  }
  if (!end) return;
  if (end !== e) {
    if (out) { d.out = end; d.reachOut = at; w.a = end; w.out = at; } else { d.in = end; d.reachIn = at; w.b = end; w.in = at; }
  }
  w.straight = out ? [run, 0] : [0, run];
}

export function layWay(F: Fit, f: Frame, L: Layout) {
  const d = F.door, w = F.way, off = along(d, f.x, f.z);
  const y = (t: number) => f.y + footing(L, t - off);
  if (L.side === 'out') {
    const end = off + L.a1 + PAST;
    if (end > w.out) {
      const s = aside(d, d.out.x, d.out.z);
      d.out = point(d, end, s, d.out.y); d.reachOut = end; w.a = d.out; w.out = end;
    }
    w.halfOut = Math.min(w.halfOut ?? w.half, Math.max(0.05, (L.s1 - L.s0) / 2 - 0.35));
  } else {
    const end = -(off + L.a0) + PAST;
    if (end > w.in) {
      const s = aside(d, d.in.x, d.in.z);
      d.in = point(d, -end, s, d.in.y); d.reachIn = end; w.b = d.in; w.in = end;
    }
    w.halfIn = Math.min(w.halfIn ?? w.half, Math.max(0.05, (L.s1 - L.s0) / 2 - 0.35));
  }
  const from = -w.in - 0.6, n = Math.ceil((w.out + 0.6 - from) / STEP) + 1, ys: number[] = [];
  const a0 = off + L.a0, a1 = off + L.a1;
  for (let i = 0; i < n; i++) {
    const t = from + i * STEP;
    let v = y(t);
    if (t > a1 + 0.2) { const k = Math.min(1, (t - a1 - 0.2) / Math.max(0.2, w.out - a1 - 0.2)); v += (w.a.y - (f.y + L.outY)) * k; }
    if (t < a0 - 0.2) { const k = Math.min(1, (a0 - 0.2 - t) / Math.max(0.2, a0 - 0.2 + w.in)); v += (w.b.y - (f.y + L.inY)) * k; }
    ys.push(v);
  }
  w.floor = { from, step: STEP, y: ys };
}

export function stands(f: Frame, L: Layout, p: V3, pad = 0.3) {
  const [s, y, a] = toFrame(f, p.x, p.y, p.z);
  return s > L.s0 - pad && s < L.s1 + pad && a > L.a0 - pad && a < L.a1 + pad && Math.abs(y - L.sillY) < 2;
}

interface Rig { hung: boolean; twins?: { m: THREE.Mesh; src: THREE.Mesh; leaf: number }[]; pose(k: number): void }
const fitted = new WeakMap<object, THREE.Matrix4 | null>();

export function seatLeaves(rig: Rig, from: number, to: number, top: number) {
  const M = Math.abs(to - from) < 0.06 || top - to < 1.2 ? null : new THREE.Matrix4().makeTranslation(0, top, 0).multiply(new THREE.Matrix4().makeScale(1, (top - to) / (top - from), 1)).multiply(new THREE.Matrix4().makeTranslation(0, -top, 0));
  const had = fitted.has(rig);
  fitted.set(rig, M);
  if (had || !M) return;
  const pose = rig.pose.bind(rig), W = new THREE.Matrix4(), inv = new THREE.Matrix4();
  rig.pose = (k) => {
    pose(k);
    const S = fitted.get(rig);
    if (!S || !rig.hung) return;
    for (const t of rig.twins ?? []) {
      const p = t.src.parent;
      if (t.leaf < 0 || !p) continue;
      W.multiplyMatrices(p.matrixWorld, t.m.matrix).premultiply(S);
      t.m.matrix.multiplyMatrices(inv.copy(p.matrixWorld).invert(), W);
      t.m.matrixWorldNeedsUpdate = true; wakeMatrix(t.m);
    }
  };
}

interface Hole { y0: number; y1: number; front: number; back: number }
interface PortalSite { axes: Frame; fit: { door: Hole; way: Hole; inner: number }; lining?: { meshes: THREE.Mesh[] } | null; room?: { y0: number } }
const opened = new WeakSet<object>();

export function fitOpening(site: PortalSite, f: Frame, L: Layout) {
  if (opened.has(site) || !site.fit?.door) return;
  opened.add(site);
  const D = site.fit.door, W = site.fit.way, dy = f.y - site.axes.y;
  if (L.sillY < L.inY - 0.05) {
    D.y0 = Math.min(D.y0, L.sillY + dy - 0.02);
    if (site.room) site.room.y0 = Math.min(site.room.y0, f.y + L.sillY);
  } else if (L.sillY > L.inY + 0.05) W.y0 = Math.max(W.y0, L.sillY + dy);
  if (L.side === 'out' && !L.sunk && D.front - D.back > 0.01) { D.y0 = Math.min(D.y0, L.outY + dy - 0.02); if (site.room) site.room.y0 = Math.min(site.room.y0, f.y + L.outY); }
  if (L.side === 'out' && D.front - D.back > 0.01 && (L.through || L.risers.some((r) => r.t < D.front - D.back + 0.05))) for (const m of site.lining?.meshes ?? []) if (m.name === 'walkin-line:floor') m.visible = false;
}
