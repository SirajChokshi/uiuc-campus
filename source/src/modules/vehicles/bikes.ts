import type { RideFit } from '../characters/api.ts';
import { label } from './decals.ts';
import { at, M, MeshBuilder, solid, type Mat, type P3 } from './mesh.ts';
import { crankRig, drawnTurn, pedalRig } from './nride/cranks.ts';
import type { Spec } from './specs.ts';



function fender(b: MeshBuilder, s: Spec, z: number, a0: number, a1: number, m: Mat) {
  const r = s.r + 0.03, w = s.tw / 2 + 0.015;
  b.with(at(0, s.r, z), () => { b.lathe([[-w, r - 0.02], [-w * 0.6, r], [w * 0.6, r], [w, r - 0.02]], m, b.lod ? 6 : 14, a0, a1); b.lathe([[w, r - 0.02], [-w, r - 0.02]], m, b.lod ? 6 : 14, a0, a1); });
}

function basket(b: MeshBuilder, y: number, z: number) {
  const w = 0.36, h = 0.2, d = 0.26;
  b.box(0, y, z, w, 0.015, d, M.black);
  b.both((sd) => { b.box(sd * w / 2, y + h / 2, z, 0.015, h, d, M.black); b.box(0, y + h / 2, z + sd * d / 2, w, h, 0.015, M.black); });
  if (b.lod === 0) {
    const t = label('veo', '#fff', '#12a89a', 128, 64);
    b.quad([0.1, y + 0.05, z - d / 2 - 0.01], [-0.1, y + 0.05, z - d / 2 - 0.01], [-0.1, y + 0.15, z - d / 2 - 0.01], [0.1, y + 0.15, z - d / 2 - 0.01], M.white, t);
  }
}

function bars(f: MeshBuilder, top: P3, grip: P3) {
  f.both((sd) => {
    f.tube([top, [sd * 0.12, grip[1], grip[2] - 0.04], [sd * 0.2, grip[1], grip[2]]], 0.014, M.black, 6);
    f.tube([[sd * 0.19, grip[1], grip[2]], [sd * 0.31, grip[1], grip[2] + 0.01]], 0.02, M.rubber, 8);
    if (f.lod === 0) f.tube([[sd * 0.17, grip[1], grip[2] - 0.04], [sd * 0.29, grip[1] - 0.01, grip[2] - 0.06]], 0.006, M.alloy, 4);
  });
  f.box(0, grip[1] + 0.02, grip[2] - 0.05, 0.1, 0.05, 0.08, M.gloss, 0.015);
}

export interface BikeFrame { axis: [P3, P3]; fit: RideFit; cranks?: number }

export function buildBike(b: MeshBuilder, f: MeshBuilder, s: Spec, scooter: boolean): BikeFrame {
  const [zf, zr] = s.axles, r = s.r, grey = solid(0x3a3d42, 0.5, 0.3, 0.2);
  const T = (m: MeshBuilder, pts: P3[], rad: number, mt: Mat = M.paint) => m.tube(pts, b.lod === 2 ? rad * 1.4 : rad, mt, 10);
  const logo = (x: number, y: number, z: number) => {
    if (b.lod) return;
    const t = label('veo', '#fff', '#12a89a', 128, 64);
    b.quad([x, y - 0.05, z + 0.1], [x, y - 0.05, z - 0.1], [x, y + 0.05, z - 0.1], [x, y + 0.05, z + 0.1], M.white, t);
    b.quad([-x, y - 0.05, z - 0.1], [-x, y - 0.05, z + 0.1], [-x, y + 0.05, z + 0.1], [-x, y + 0.05, z - 0.1], M.white, t);
  };
  if (scooter) {
    const hz = zf + 0.14;
    b.box(0, 0.17, -0.08, 0.3, 0.07, 0.62, grey, 0.03);
    b.box(0, 0.21, -0.1, 0.26, 0.01, 0.5, M.rubber);
    const col = (y: number): P3 => [0, y, hz + (y - 0.44) * 0.21];
    T(b, [[0, 0.17, -0.36], [0, 0.3, hz + 0.06], col(0.55)], 0.045);
    T(b, [col(0.5), col(0.72)], 0.04);
    b.box(0, 0.45, 0.26, 0.2, 0.56, 0.3, M.paint, 0.06);
    logo(0.103, 0.5, 0.26);
    b.box(0, 0.78, 0.25, 0.24, 0.09, 0.42, M.black, 0.04);
    b.both((sd) => T(b, [[sd * 0.07, 0.2, 0.2], [sd * 0.07, r, zr]], 0.02, grey));
    fender(b, s, zr, -1.2, 1.6, M.paint);
    b.box(0, r + 0.12, zr + 0.2, 0.08, 0.04, 0.03, M.tail);
    basket(b, 0.72, hz - 0.17);
    b.tube([[0, r + 0.42, hz - 0.02], [0, r + 0.42, hz - 0.08]], 0.045, M.head, 10);
    b.both((sd) => T(f, [[sd * 0.065, r, zf], [sd * 0.065, 0.45, hz]], 0.018, grey));
    T(f, [col(0.44), col(1.05)], 0.03);
    fender(f, s, zf, -1.0, 1.3, M.paint);
    bars(f, col(1.05), [0, 1.08, hz + 0.2]);
    return { axis: [col(0.44), col(1.05)], fit: { hand: [0.25, 1.08, hz + 0.2], foot: [0.1, 0.215, -0.2] } };
  }
  const head: P3 = [0, 0.78, zf + 0.16], bb: P3 = [0, 0.3, 0.08], post: P3 = [0, 0.78, 0.2];
  T(b, [[0, 0.7, head[2] - 0.02], [0, 0.9, head[2] + 0.04]], 0.035);
  T(b, [head, [0, 0.5, -0.22], [0, 0.34, -0.05], bb], 0.045);
  T(b, [bb, post], 0.035);
  T(b, [post, [0, 0.9, 0.23]], 0.018, M.alloy);
  b.box(0, 0.92, 0.22, 0.2, 0.07, 0.28, M.black, 0.03);
  b.box(0, 0.6, 0.62, 0.14, 0.03, 0.4, grey);
  b.extrude([[0.4, 0.62], [0.86, 0.62], [0.8, 0.4], [0.55, 0.36]], -0.06, 0.06, M.paint);
  logo(0.063, 0.52, 0.66);
  b.box(0, 0.6, 0.87, 0.08, 0.04, 0.03, M.tail);
  b.both((sd) => {
    T(b, [[sd * 0.04, bb[1], bb[2]], [sd * 0.065, r, zr]], 0.016);
    if (b.lod < 2) { b.rig = crankRig(bb[1], bb[2]); T(b, [[0.07, bb[1], bb[2]], [0.07, bb[1] - sd * 0.12, bb[2] + sd * 0.1]].map(([x, y, z]): P3 => [x * sd, y, z]), 0.012, M.alloy); b.rig = pedalRig(-sd * 0.12, sd * 0.1); b.box(sd * 0.13, bb[1] - sd * 0.12, bb[2] + sd * 0.1, 0.1, 0.025, 0.07, M.black); b.rig = [0, 0, 0, 0]; }
  });
  if (b.lod < 2) b.box(0.06, 0.31, 0.32, 0.02, 0.12, 0.5, grey, 0.01);
  basket(b, 0.82, head[2] - 0.2);
  b.tube([[0, 0.76, head[2] - 0.25], [0, 0.76, head[2] - 0.32]], 0.04, M.head, 10);
  b.both((sd) => T(f, [[sd * 0.065, r, zf], [sd * 0.06, 0.68, head[2] - 0.03]], 0.018, grey));
  f.box(0, 0.68, head[2] - 0.03, 0.14, 0.03, 0.04, grey);
  T(f, [[0, 0.9, head[2] + 0.04], [0, 1.06, head[2] + 0.1]], 0.02, grey);
  fender(f, s, zf, -0.9, 1.5, M.paint);
  bars(f, [0, 1.06, head[2] + 0.1], [0, 1.08, head[2] + 0.2]);
  return { axis: [[0, 0.7, head[2] - 0.02], [0, 0.9, head[2] + 0.04]], fit: { hand: [0.25, 1.08, head[2] + 0.2], crank: bb, crankRadius: Math.hypot(0.12, 0.1), foot: [0.13, bb[1], bb[2]] }, cranks: drawnTurn(-0.12, 0.1) };
}
