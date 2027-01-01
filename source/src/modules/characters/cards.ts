import * as THREE from 'three/webgpu';
import type { EyeFrame } from './eyes.ts';
import { HEAD, type Rig } from './rig.ts';
import { CARD } from './spec.ts';
import { S, at, flat, islands, pixels, triangles, uvGradients, type Attr } from './surface-read.ts';

const clamp = THREE.MathUtils.clamp;
export const CURL = 0.6;

interface Card {
  n: number; box: THREE.Box3; lo: [number, number]; hi: [number, number];
  mu: number; mv: number; area: number; su: number;
  fine: boolean; axis: number;
}

export function layHair(geo: THREE.BufferGeometry, mat: THREE.MeshStandardMaterial, rig: Rig, out: Float32Array, o: { given?: Attr; lashes?: boolean; eyes?: (EyeFrame | null)[] } = {}) {
  const P = flat(geo.attributes.position as Attr, 3), N = flat(geo.attributes.normal as Attr, 3), U = geo.attributes.uv ? flat(geo.attributes.uv as Attr, 2) : null;
  const idx = triangles(geo), n = P.length / 3, given = o.given;
  const head = rig.rest[HEAD];
  const seen = (o.eyes ?? []).filter((e): e is EyeFrame => !!e);
  const eyeY = seen[0]?.c.y ?? head.y + 0.04, eyeZ = seen.length ? seen[0].c.z - seen[0].r : head.z - 0.09;
  const shift = (e: number, base: number) => (seen.length ? clamp(e - base, -0.06, 0.06) : 0);
  const dy = shift(eyeY, head.y + 0.04), dz = shift(eyeZ, head.z - 0.09);
  const c = new THREE.Vector3(0, head.y + 0.045 + dy, head.z - 0.02 + dz), crown = new THREE.Vector3(0, c.y + 0.105, c.z + 0.03);
  const d = new THREE.Vector3(), p = new THREE.Vector3(), nr = new THREE.Vector3();
  const G = U ? uvGradients(P, U, idx) : null;
  const fall = (q: THREE.Vector3) => { d.copy(q).sub(crown); d.y -= 0.08 + Math.max(0, c.y - q.y) * 3; return d; };

  const code = (i: number) => Math.round((given!.getX(i) * 255) / 32) * 32;
  let infer = false, marked = false;
  if (given) for (let i = 0; i < n; i++) { const c = code(i); if (c === CARD.infer) infer = true; else if (c === CARD.curl || c === CARD.alongU) marked = true; }
  const lay = (found?: Float32Array) => {
    const G0 = given!;
    for (let i = 0; i < n; i++) {
      out[i * 4 + 3] = 1;
      const c = code(i);
      if (o.lashes || G0.getX(i) < 0.5) { out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = 0; continue; }
      if (c === CARD.infer && found) {
        out[i * 4] = found[i * 4]; out[i * 4 + 1] = found[i * 4 + 1]; out[i * 4 + 2] = found[i * 4 + 2]; out[i * 4 + 3] = G0.getZ(i);
        if (!out[i * 4] && !out[i * 4 + 1] && !out[i * 4 + 2]) { fall(p.fromArray(P, i * 3)); settle(d, nr.fromArray(N, i * 3)).toArray(out, i * 4); }
        continue;
      }
      p.fromArray(P, i * 3); nr.fromArray(N, i * 3).normalize();
      if (G && c === CARD.alongU) d.fromArray(G, i * 6); else if (G && G0.getY(i) > 0.5) d.fromArray(G, i * 6 + 3); else fall(p);
      settle(d, nr).multiplyScalar(c === CARD.curl ? CURL : 1).toArray(out, i * 4);
      out[i * 4 + 3] = G0.getZ(i);
    }
  };
  if (given && !infer) {
    lay();
    const tex = marked && U ? pixels(mat.map) : null;
    if (tex && U) geo.userData.hairLook = measure(tex, U, idx, Math.min(mat.alphaTest || 0.4, 0.4));
    return;
  }

  const of = islands(idx, n), cards = new Map<number, Card>(), own: Card[] = new Array(n);
  for (let i = 0; i < n; i++) {
    let k = cards.get(of[i]);
    if (!k) cards.set(of[i], (k = { n: 0, box: new THREE.Box3(), lo: [9, 9], hi: [-9, -9], mu: 0, mv: 0, area: 0, su: 0, fine: false, axis: -1 }));
    own[i] = k; k.n++; k.box.expandByPoint(p.fromArray(P, i * 3));
    if (U) for (let a = 0; a < 2; a++) { const u = U[i * 2 + a]; if (u < k.lo[a]) k.lo[a] = u; if (u > k.hi[a]) k.hi[a] = u; }
  }
  if (U && G) {
    const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), qu = new THREE.Vector3(), qv = new THREE.Vector3();
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const i = idx[t], j = idx[t + 1], l = idx[t + 2], k = own[i];
      p.fromArray(P, i * 3); e1.fromArray(P, j * 3).sub(p); e2.fromArray(P, l * 3).sub(p);
      const a = qu.crossVectors(e1, e2).length() / 2;
      k.area += a;
      const du1 = U[j * 2] - U[i * 2], dv1 = U[j * 2 + 1] - U[i * 2 + 1], du2 = U[l * 2] - U[i * 2], dv2 = U[l * 2 + 1] - U[i * 2 + 1], det = du1 * dv2 - du2 * dv1;
      if (Math.abs(det) < 1e-12 || a <= 0) continue;
      qu.copy(e1).multiplyScalar(dv2).addScaledVector(e2, -dv1).divideScalar(det);
      qv.copy(e2).multiplyScalar(du1).addScaledVector(e1, -du2).divideScalar(det);
      k.mu += qu.length() * a; k.mv += qv.length() * a; k.su += a;
    }
  }
  const asked = typeof mat.userData?.hair_axis === 'string' ? /^(-?)([uv])$/i.exec(mat.userData.hair_axis) : null;
  const size = new THREE.Vector3(), tex = pixels(mat.map), grain = tex && grainOf(tex);
  let straight = 0, total = 0, tufts = 0, squarish = 0, count = 0;
  for (const k of cards.values()) {
    k.box.getCenter(p); k.box.getSize(size);
    const near = Math.abs(p.x) < 0.07 && p.z < eyeZ + 0.018;
    k.fine = !!o.lashes || (near && (seen.length
      ? k.box.max.y < eyeY + 0.036 && k.box.min.y > eyeY - 0.016 && Math.abs(p.x) > 0.006 && size.z < 0.04 && size.y < 0.03
      : p.z < head.z - 0.07 && k.box.max.y < head.y + 0.09 && k.box.min.y > head.y + 0.02 && size.z < 0.045 && size.y < 0.03));
    if (k.fine) continue;
    total += k.area || 1e-9; count++; if (k.n <= 8) tufts++;
    const wu = k.hi[0] - k.lo[0], wv = k.hi[1] - k.lo[1];
    if (k.su <= 0 || wu <= 1e-5 || wv <= 1e-5) continue;
    const lu = (k.mu / k.su) * wu, lv = (k.mv / k.su) * wv, shell = Math.max(size.x, size.y, size.z) > 0.11 && Math.min(size.x, Math.max(size.y, size.z)) > 0.1 && k.n > 120;
    if (asked) k.axis = asked[2].toLowerCase() === 'u' ? 0 : 1;
    else if (!shell) {
      const lie = Math.log(lv / lu) + Math.log(wv / wu) * 0.7;
      if (Math.abs(lie) <= 0.75) squarish++;
      else if (!grain || grain(k.lo, k.hi) * Math.sign(lie) > 0.35) k.axis = lie > 0 ? 1 : 0;
    }
    if (k.axis < 0) continue;
    if (Math.min(lu, lv) < 0.06) straight += k.area;
  }
  const coiled = !asked && total > 0 && straight < total * 0.25 && tufts > 200 && tufts > count * 0.7 && squarish > count * 0.5;
  const groomed = infer || coiled || !!asked || (total > 0 && straight > total * 0.4 && count >= (grain ? 60 : 1));
  if (!groomed) for (const k of cards.values()) k.axis = -1;

  const reach = new Float32Array(12 * 128);
  const cell = (q: THREE.Vector3) => (Math.floor(((Math.atan2(q.z, q.x) + Math.PI) / (2 * Math.PI)) * 12) % 12) * 128 + clamp(Math.floor((q.y + 2.5) * 30), 0, 127);
  const rad = (q: THREE.Vector3) => Math.hypot(q.x, Math.max(q.y, 0), q.z);
  for (let i = 0; i < n; i++) { if (own[i].fine) continue; p.fromArray(P, i * 3).sub(c); const k = cell(p); reach[k] = Math.max(reach[k], rad(p)); }

  const outward = new THREE.Vector3(), keep = !groomed || infer || mat.userData?.keep_backface_normal === true;
  const bent = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    out[i * 4 + 3] = 1;
    nr.fromArray(N, i * 3).normalize(); nr.toArray(bent, i * 3);
    const k = own[i];
    if (k.fine) continue;
    p.fromArray(P, i * 3);
    outward.set(p.x - c.x, p.y > c.y ? p.y - c.y : Math.max(p.y - c.y, -0.04) + clamp(c.y - 0.06 - p.y, 0, 0.1) * 0.6, (p.z - c.z) * 0.85);
    const off = clamp((Math.hypot(outward.x, Math.max(outward.y, 0), outward.z) - 0.11) / 0.05, 0, 1);
    outward.normalize();
    if (!keep && nr.dot(outward) < 0) nr.negate();
    let lie = 1;
    if (k.axis >= 0 && G && U) {
      d.fromArray(G, i * 6 + k.axis * 3);
    } else { fall(p); if (coiled) lie = CURL; }
    if (!keep) nr.lerp(outward, 0.55 - off * 0.35).normalize();
    nr.toArray(bent, i * 3);
    settle(d, nr).multiplyScalar(lie).toArray(out, i * 4);
    p.sub(c);
    const deep = clamp(1 - (reach[cell(p)] - rad(p)) * 16, 0.55, 1);
    out[i * 4 + 3] = deep;
  }
  if (groomed) cohere(P, bent, out, n, (q, o) => o.copy(fall(q)));
  if (!keep) geo.setAttribute('normal', new THREE.BufferAttribute(bent, 3));
  if (given) lay(out.slice());
  if (groomed && tex && U) geo.userData.hairLook = measure(tex, U, idx, Math.min(mat.alphaTest || 0.4, 0.4));
}

function settle(d: THREE.Vector3, nr: THREE.Vector3) {
  if (d.lengthSq() > 0) d.normalize();
  d.addScaledVector(nr, -d.dot(nr));
  if (d.lengthSq() < 1e-6) d.set(0.01, -1, 0.02).addScaledVector(nr, nr.y);
  return d.normalize();
}

function measure(tex: Uint8ClampedArray, U: Float32Array, idx: ArrayLike<number>, cut: number) {
  let sum = 0, n = 0, part = 0, all = 0;
  const step = 3 * Math.max(1, Math.floor(idx.length / 6000)), lin = (x: number) => (x / 255) ** 2.2;
  for (let t = 0; t + 2 < idx.length; t += step) {
    const i = idx[t], j = idx[t + 1], k = idx[t + 2];
    for (const [a, b] of [[1 / 3, 1 / 3], [0.6, 0.2], [0.2, 0.6], [0.2, 0.2]]) {
      const q = at(U[i * 2] * a + U[j * 2] * b + U[k * 2] * (1 - a - b), U[i * 2 + 1] * a + U[j * 2 + 1] * b + U[k * 2 + 1] * (1 - a - b)), al = tex[q + 3] / 255;
      all++;
      if (al > 0.04 && al < 0.9) part++;
      if (al > cut) { sum += 0.2126 * lin(tex[q]) + 0.7152 * lin(tex[q + 1]) + 0.0722 * lin(tex[q + 2]); n++; }
    }
  }
  return n ? { mean: Math.max(sum / n, 0.002), fill: clamp(0.14 + (part / Math.max(all, 1)) * 0.2, 0.14, 0.26) } : undefined;
}

function cohere(P: Float32Array, N: Float32Array, out: Float32Array, n: number, fall: (q: THREE.Vector3, o: THREE.Vector3) => THREE.Vector3, cell = 0.04) {
  let x0 = 9, y0 = 9, z0 = 9, x1 = -9, y1 = -9, z1 = -9;
  for (let i = 0; i < n * 3; i += 3) {
    x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); y0 = Math.min(y0, P[i + 1]); y1 = Math.max(y1, P[i + 1]); z0 = Math.min(z0, P[i + 2]); z1 = Math.max(z1, P[i + 2]);
  }
  if (!n) return;
  cell = Math.max(cell, Math.max(x1 - x0, y1 - y0, z1 - z0) / 40);
  const X = Math.ceil((x1 - x0) / cell) + 2, Y = Math.ceil((y1 - y0) / cell) + 2, Z = Math.ceil((z1 - z0) / cell) + 2, acc = new Float32Array(X * Y * Z * 6);
  const w = new Float32Array(8), at = new Int32Array(8), A = [0, 1, 2, 0, 0, 1], B = [0, 1, 2, 1, 2, 2], M = new Float32Array(6);
  const around = (i: number) => {
    const fx = (P[i * 3] - x0) / cell, fy = (P[i * 3 + 1] - y0) / cell, fz = (P[i * 3 + 2] - z0) / cell, a = Math.floor(fx), b = Math.floor(fy), e = Math.floor(fz);
    for (let c = 0; c < 8; c++) {
      const u = c & 1, v = (c >> 1) & 1, t = c >> 2;
      at[c] = (((a + u) * Y + b + v) * Z + e + t) * 6;
      w[c] = (u ? fx - a : 1 - fx + a) * (v ? fy - b : 1 - fy + b) * (t ? fz - e : 1 - fz + e);
    }
  };
  for (let i = 0; i < n; i++) {
    if (!out[i * 4] && !out[i * 4 + 1] && !out[i * 4 + 2]) continue;
    around(i);
    for (let k = 0; k < 6; k++) { const v = out[i * 4 + A[k]] * out[i * 4 + B[k]]; for (let c = 0; c < 8; c++) acc[at[c] + k] += v * w[c]; }
  }
  const d = new THREE.Vector3(), one = new THREE.Vector3(), nr = new THREE.Vector3(), r = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    one.fromArray(out, i * 4); const len = one.length();
    if (len < 0.1) continue;
    one.divideScalar(len); around(i); M.fill(0);
    for (let c = 0; c < 8; c++) for (let k = 0; k < 6; k++) M[k] += acc[at[c] + k] * w[c];
    d.copy(one);
    for (let it = 0; it < 4; it++) d.copy(r.set(M[0] * d.x + M[3] * d.y + M[4] * d.z, M[3] * d.x + M[1] * d.y + M[5] * d.z, M[4] * d.x + M[5] * d.y + M[2] * d.z)).normalize();
    d.multiplyScalar(0.75).addScaledVector(one, 0.25);
    if (d.dot(fall(nr.fromArray(P, i * 3), r)) < 0) d.negate();
    settle(d, nr.fromArray(N, i * 3)).multiplyScalar(len).toArray(out, i * 4);
  }
}

const grains = new WeakMap<Uint8ClampedArray, (lo: number[], hi: number[]) => number>();
function grainOf(tex: Uint8ClampedArray) {
  const had = grains.get(tex);
  if (had) return had;
  const W = S + 1, gx = new Float64Array(W * W), gy = new Float64Array(W * W), l = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) l[i] = (tex[i * 4 + 3] / 255) * (1 + tex[i * 4 + 1] / 255);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, inside = x > 0 && y > 0 && x < S - 1 && y < S - 1, o = (y + 1) * W + x + 1;
    gx[o] = (inside ? Math.abs(l[i + 1] - l[i - 1]) : 0) + gx[o - 1] + gx[o - W] - gx[o - W - 1];
    gy[o] = (inside ? Math.abs(l[i + S] - l[i - S]) : 0) + gy[o - 1] + gy[o - W] - gy[o - W - 1];
  }
  const px = (t: number) => clamp(Math.round(t * S), 0, S);
  const of = (lo: number[], hi: number[]) => {
    const ix = (hi[0] - lo[0]) * 0.15, iy = (hi[1] - lo[1]) * 0.15;
    const a = px(lo[1] + iy) * W + px(lo[0] + ix), b = Math.max(px(hi[1] - iy), px(lo[1] + iy)) * W + Math.max(px(hi[0] - ix), px(lo[0] + ix));
    const sum = (t: Float64Array) => t[b] - t[Math.floor(a / W) * W + (b % W)] - t[Math.floor(b / W) * W + (a % W)] + t[a];
    const x = sum(gx), y = sum(gy);
    return x + y > 1e-3 ? (x - y) / (x + y) : 0;
  };
  grains.set(tex, of);
  return of;
}
