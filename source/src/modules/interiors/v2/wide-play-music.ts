import type { XZ } from '../../../core/data.ts';
import { clamp } from '../geom.ts';
import type { Made, Piece } from './tpl-f-kit.ts';
import type { Shape } from './tpl-f-shapes.ts';
import { recorded, wordsOf, type Space } from './wide-play-room.ts';

const TONES = [0x7a6a5c, 0x5e6a74, 0x7a5a54, 0x62705e];

export function panels(R: Space, most: number, c = TONES[R.seed % TONES.length]) {
  const h = R.r.h > 3.6 && R.r.area > 40 ? 1.8 : 1.2, w = Math.min(R.W, R.D) < 4 ? 1.2 : 1.8, y = clamp(R.r.h - h - 0.4, 0.9, 1.1);
  return R.spots(w + 0.8, most, () => ({ w, h, y, put: (s, t) => { R.mark(s, t, w / 2, y, y + h); R.deco.push({ t: 'acoustic', p: s.at(t), n: s.n, y, w, h, c }); } }));
}
export function posters(R: Space, most: number) {
  return R.spots(3.2, most, (i) => ({ w: 0.6, h: 0.82, put: (s, t) => R.hangPic(s, t, { k: 'poster', i: (i + R.seed) % 4 }, 0.6, 0.82) }));
}

export function player(R: Space, u: number, v: number, du: number, dv: number, seat: Piece = 'plyChair', stand = true) {
  const l = Math.hypot(du, dv) || 1;
  du /= l; dv /= l;
  const [sx, sz] = R.P(u + du * 0.68, v + dv * 0.68);
  if (stand && !R.free({ x0: sx - 0.18, x1: sx + 0.18, z0: sz - 0.18, z1: sz + 0.18 }, -0.15, 0.05, false)) return null;
  const c = R.at(seat, u, v, du, dv, { gap: -0.08, edge: 0.3 });
  if (c && stand) R.at('stand', u + du * 0.68, v + dv * 0.68, -du, -dv, { gap: -0.25 });
  return c;
}

function instrument(R: Space): Made {
  const w = wordsOf(R.f, R.r);
  if (/double bass|contrabass/.test(w)) return R.prop('bass');
  if (/cello|string|orchestra/.test(w)) return R.shape('cello');
  if (/tuba|euphonium|brass/.test(w)) return R.shape('tuba');
  if (/guitar/.test(w)) return R.prop('guitar');
  if (w.trim() && /violin|viola|oboe|flute|clarinet|sax|trumpet|horn|trombone|voice|harp|bassoon/.test(w)) return R.shape('cases', { i: 1 });
  return [R.shape('cello'), R.prop('guitar'), R.shape('cases', { i: 1 })][R.seed % 3];
}

interface Arc { n: XZ; cu: number; cv: number; spots: [number, number, number, number, number][] }

function arcs(R: Space, choir: boolean, want: number, r0: number): Arc {
  const gap = choir ? 0.72 : 0.78, step = choir ? 1.2 : 1.35, big = R.r.area > 140;
  const cv = clamp(R.D * 0.14, 1.2, 2.4);
  let cu = 0;
  for (const u of [0, -1, 1, -2, 2, -3, 3]) if (R.free(R.box(u - 0.6, cv - 0.5, u + 0.6, cv + 0.8), 0, 0.1)) { cu = u; break; }
  const spread = R.W > R.D * 1.2 ? 1.25 : R.W < 7 ? 0.8 : 1.05, spots: Arc['spots'] = [];
  const back = choir ? 0.9 : R.r.area > 60 ? 1.8 : 1.0;
  for (let k = 0, rad = r0; rad < Math.hypot(R.W, R.D) && spots.length < want; k++, rad += step) {
    const m = Math.floor((rad * spread * 2) / gap), da = gap / rad;
    for (let i = 0; i < m; i++) {
      const a = (i - (m - 1) / 2) * da;
      if (big && Math.abs(a * rad) < 0.65) continue;
      const u = cu + Math.sin(a) * rad, v = cv + Math.cos(a) * rad;
      if (Math.abs(u) > R.W / 2 - 0.9 || v > R.D - back) continue;
      if (!R.free(R.box(u - 0.25, v - 0.25, u + 0.25, v + 0.25), 0, 0.4, false)) continue;
      spots.push([u, v, a, rad, i]);
    }
    if (k > 9) break;
  }
  return { n: R.n, cu, cv, spots: spots.slice(0, want) };
}

export function ensemble(R: Space, choir: boolean) {
  const A = R.r.area, w = wordsOf(R.f, R.r), big = A > 140;
  const chamber = /chamber|quartet|small ensemble/.test(w), jazz = /jazz/.test(w);
  const want = clamp(Math.round(Math.min(R.r.src.capacity || 999, A / (chamber ? 4 : choir ? 2.2 : 2.6))), 6, big ? 72 : 32);
  const r0 = big ? 3 : A > 60 ? 2.3 : 1.9;
  const first = R.n;
  let best: Arc | undefined, score = -1;
  for (const n of [first, [first[1], -first[0]], [-first[1], first[0]], [-first[0], -first[1]]] as XZ[]) {
    R.face(n);
    const a = arcs(R, choir, want, r0), s = a.spots.length * (n === first ? 1.25 : 1) * (R.front ? 1.1 : 1);
    if (s > score) { score = s; best = a; }
  }
  const { cu, cv, spots } = best!;
  R.face(best!.n);
  R.keepWays();

  const side = cu > 0.5 ? -1 : cu < -0.5 ? 1 : R.seed % 2 ? 1 : -1;
  let piano: Made | null = null;
  if (A > 110 && R.W > 9) for (const s of [side, -side]) if (!piano) piano = R.near('grand', cu + s * Math.min(R.W / 2 - 1.7, 3.8), 1.6, -s, 0.25, 1, 0.15);
  piano ??= R.wall('upright', { goal: R.P(cu + side * 2.2, 0), front: 0.3, gap: 0.1 });

  R.near('stand', cu, cv + 0.3, 0, -1, 0.5, 0);
  R.hold(R.box(cu - 0.6, cv - 0.7, cu + 0.6, cv + 0.7));
  const bw = clamp(R.W - 3, 1.8, 3);
  R.picNear({ k: 'stave' }, bw, bw / 3, R.P(cu - side * 0.8, 0), 1.05, 0xa0a4a8);

  const last = spots.reduce((m, s) => Math.max(m, s[1]), cv + 3);
  if (!choir && !chamber) {
    const kit: (Shape | 'drums')[] = big ? ['timpani', 'marimba', 'bassDrum', 'chimes'] : jazz ? ['drums', 'marimba'] : A > 60 ? ['timpani', 'marimba'] : ['marimba'];
    kit.forEach((k, i) => {
      const u = ((i + 0.5) / kit.length - 0.5) * R.W * 0.7, v = Math.min(R.D - 0.8, last + 1.4), make = () => (k === 'drums' ? R.prop('drums') : R.shape(k));
      R.near(make(), u, v, 0, -1, 1, 0.15) ?? R.wall(make(), { goal: R.P(u, R.D), front: 0.3, gap: 0.1 });
    });
  }
  if (chamber || /string|orchestra/.test(w)) R.wall(R.prop('bass'), { goal: R.P(-side * R.W / 2, last), front: 0.3 });

  const seat: Piece = big || choir ? 'chair' : 'plyChair';
  let n = 0;
  for (const [u, v, a, rad, i] of spots) {
    const su = Math.sin(a), sv = Math.cos(a);
    const c = R.at(seat, u, v, -su, -sv, { gap: -0.22, edge: 0.5 });
    if (!c) continue;
    n++;
    if (R.rand() < 0.15) R.sit(c);
    if (!choir && (i % 2 === 0 || chamber)) {
      const b = chamber ? a : a + 0.39 / rad, q = rad - 0.66;
      R.at('stand', cu + Math.sin(b) * q, cv + Math.cos(b) * q, Math.sin(b), Math.cos(b), { gap: -0.3 });
    }
  }
  if (n < 6) for (const [u, v] of R.grid(1.1, 1.5, 2.2, R.D - 0.8, 0.7)) { if (n >= 12) break; if (player(R, u, v, cu - u, cv - v, seat, !choir)) n++; }

  R.wall(R.prop('scores'), { goal: R.P(cu - side * 3, 0), front: 0.5, gap: 0.1 });
  if (!choir) for (let i = 0; i < (big ? 3 : A > 60 ? 2 : 1); i++) R.wall(R.prop('lockers'), { goal: R.P(i % 2 ? R.W / 2 : -R.W / 2, R.D * 0.75), front: 0.6, gap: 0.1 });
  else R.wall(R.prop('scores'), { goal: R.P(R.W / 2, R.D * 0.5), front: 0.5 });
  if (!choir && A > 50) R.wall(instrument(R), { goal: R.P(side * R.W / 2, last), front: 0.3, gap: 0.1 });
  if (recorded(R.r, /speaker/)) for (const s of [-1, 1]) R.near('speaker', cu + s * Math.min(R.W / 2 - 0.7, 4.5), 0.7, 0, 1, 1);
  posters(R, clamp(Math.round(A / 40), 1, 3));
  panels(R, clamp(Math.round(A / 14), 3, 12));
}

export function lesson(R: Space, teach: boolean) {
  const A = R.r.area;
  const g = (teach && A > 24 && R.near('grand', -R.W / 2 + 1.3, 1.9, 0, 1, 1.5, 0.2)) || R.wall('upright', { goal: R.P(0, 0), front: 0.2, gap: 0.05 });
  const [gu, gv] = g ? R.uv(g) : [0, 0.5];
  if (teach) {
    const d = R.wall('oldDesk', { goal: R.P(R.W / 2, R.D - 1), front: 0 }) ?? R.wall('homeDesk', { front: 0 });
    if (d) { R.by(d, 'plyChair', 0, d.d / 2 + 0.3); R.spread(d, 'papers'); }
    R.wall('books', { goal: R.P(R.W / 2, 1), front: 0.5 }) ?? R.wall(R.prop('scores'), { front: 0.5 });
  }
  let n = 0;
  const most = A > 40 ? 5 : A > 16 ? 2 : 1;
  for (let v = R.D - 0.7; v > 0.6 && n < most; v -= 0.5) for (let u = -R.W / 2 + 0.6; u < R.W / 2 - 0.5 && n < most; u += 0.5) {
    const [x, z] = R.P(u, v);
    if (Math.hypot(u - gu, v - gv) < 1.5 || R.items.some((i) => i.seat && Math.hypot(i.x - x, i.z - z) < 1.3)) continue;
    if (player(R, u, v, gu - u, gv - v)) n++;
  }
  if (!n) { const c = R.wall('plyChair', { front: 0.3, gap: 0.02 }); if (c) R.by(c, 'stand', 0, 0.7); }
  if (A > 18) R.at('rug', 0, R.D * 0.6, 0, 1);
  R.wall(instrument(R), { front: 0.3, gap: 0.1 });
  if (A > 30) R.wall('wing');
  posters(R, A > 20 ? 2 : 1);
  panels(R, clamp(Math.round(A / 8), 1, 5));
}

export function topUp(R: Space, teach: boolean) {
  const A = R.r.area, was = R.kept, piano = was.find((i) => /piano/.test(`${i.kind} ${i.src ?? ''}`));
  const [gu, gv] = piano ? R.uv(piano) : [0, 0];
  if (A >= 16) {
    R.keepWays();
    const seats = was.filter((i) => i.seat).length, want = A > 40 ? 4 : 2;
    let n = seats;
    for (let v = R.D - 0.8; v > 0.8 && n < want; v -= 0.5) for (let u = -R.W / 2 + 0.7; u < R.W / 2 - 0.6 && n < want; u += 0.5) {
      const [x, z] = R.P(u, v);
      if (Math.hypot(u - gu, v - gv) < 1.8 || R.all().some((i) => i.seat && Math.hypot(i.x - x, i.z - z) < 1.4)) continue;
      if (player(R, u, v, gu - u, gv - v)) n++;
    }
    R.wall(instrument(R), { front: 0.3, gap: 0.15 });
    if (A > 20 && !teach) R.wall(R.prop('scores'), { front: 0.6 });
  }
  posters(R, 1);
  panels(R, clamp(Math.round(A / 10), 1, 4));
}

function station(R: Space, d: Made | null, sit = false) {
  if (!d) return null;
  R.on(d, 'pc', 0, -0.05);
  const c = R.by(d, 'plyChair', 0, d.d / 2 + 0.32);
  if (c && sit) R.sit(c);
  return d;
}

function control(R: Space) {
  const m = R.wall('mixer', { goal: R.P(0, 0), front: 0.1, gap: 0.05, off: 0.15 }) ?? R.near('mixer', 0, 1.2, 0, 1, 1.5, 0.05);
  if (!m) return station(R, R.wall('desk', { goal: R.P(0, 0), front: 0 }) ?? R.wall('homeDesk', { front: 0 }), true);
  const c = R.by(m, 'taskChair', 0, m.d / 2 + 0.4);
  if (c) R.sit(c);
  for (const s of [-1, 1]) R.by(m, R.prop('monitor'), s * (m.w / 2 + 0.3), 0, -s * 0.45);
  R.picNear({ k: 'screen', s: 'audio', i: 0 }, 1.5, 0.84, [m.x, m.z], 1.45, 0x1a1a1c);
  return m;
}

function talkTable(R: Space, v: number) {
  const t = R.near('workTable', 0, v, 0, 1, 1.5, 0.7) ?? R.near('smallTable', 0, v, 0, 1, 1.5, 0.6) ?? R.anywhere('smallTable', R.n, 0.6, 0.7);
  if (!t) return null;
  R.seatAround(t, 'plyChair', t.w > 1.5 ? 2 : 1, 0.3);
  R.onto(t, R.prop('mics', [t.w, 0.4, t.d]));
  return t;
}

export function studio(R: Space, talk: boolean) {
  const A = R.r.area, w = wordsOf(R.f, R.r), dj = recorded(R.r, /dj_booth/);
  const booth = /control room|composition|electroacoustic|ambisonic|multichannel/.test(w) && !recorded(R.r, /drum/);
  if (A >= 16) R.keepWays();
  let m: Made | null = null;
  if (dj) {
    m = R.near('dj', 0, 1.5, 0, 1, 1.5) ?? R.wall('dj', { goal: R.P(0, 0) });
    if (m) { for (const s of [-1, 1]) R.by(m, 'speaker', s * (m.w / 2 + 0.55), -0.2, 0); R.picNear({ k: 'screen', s: 'audio', i: 1 }, 1.5, 0.84, [m.x, m.z], 1.6, 0x1a1a1c); }
  }
  m ??= control(R);
  const [mu, mv] = m ? R.uv(m) : [0, 0.6];
  if (A < 16) {
    if (A > 10) R.anywhere('mic', R.n, 0.2, 0.4);
    R.wall(R.prop('rack'), { front: 0.4, gap: 0.05 });
    posters(R, 1);
    return;
  }
  R.wall(R.prop('rack'), { goal: R.P(mu + 2, mv), front: 0.4, gap: 0.1 });
  if (dj || A > 30) station(R, R.wall('desk', { goal: R.P(mu - 2.8, 0), front: 0 }));
  const v = clamp(R.D * 0.62, 3.6, R.D - 1.6);
  if (talk) {
    if (A > 22) talkTable(R, v) ?? R.anywhere('mic', R.n, 0.3, 0.4);
    else { const c = R.anywhere('plyChair', R.dir(0, -1), 0.3, 0.4); if (c) R.by(c, 'mic', 0, 0.8); }
    if (A > 40) station(R, R.wall('desk', { goal: R.P(R.W / 2, R.D), front: 0 }));
    R.wall(R.prop('scores'), { goal: R.P(-R.W / 2, R.D), front: 0.5 });
  } else if (booth) {
    if (A > 24) {
      R.at('rug', 0, v, 0, 1);
      R.near('couch', 0, v + 0.4, 0, -1, 1, 0.3) ?? R.near('lounge', 0, v, 0, -1, 1, 0.2);
      for (const [a, b] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) if (b > 0 || /ambisonic|multichannel/.test(w)) R.facing(R.prop('monitor'), a * Math.min(2.6, R.W / 2 - 0.5), v + b * 1.6, 0, v, 1);
    } else R.wall('lounge', { front: 0.4 }) ?? R.wall('plyChair', { front: 0.3 });
    if (A > 20) R.wall(R.prop('keyboard'), { goal: R.P(R.W / 2, R.D / 2), front: 0.6, off: 0.1 });
  } else if (A > 24 && recorded(R.r, /music_stand/) && !recorded(R.r, /drum/)) {
    R.at('rug', 0, v, 0, 1);
    R.near('mic', 0, v - 0.8, 0, 1, 1, 0.1);
    for (const [a, b] of [[-1.2, 0.4], [1.2, 0.4], [0, 1.1], [-2.2, 1.2], [2.2, 1.2]]) player(R, a, v + b, -a, -0.8 - b);
    R.wall('upright', { goal: R.P(R.W / 2, R.D), front: 0.3 });
  } else if (A > 24) {
    R.at('rug', 0, v, 0, 1);
    const kit = !dj || recorded(R.r, /drum/) ? R.near(R.prop('drums'), R.W > 6 ? -1 : 0, Math.min(R.D - 1.1, v + 0.8), 0.2, -1, 1.5, 0.2) : null;
    const kb = R.wall(R.prop('keyboard'), { goal: R.P(R.W / 2, v), front: 0.6, off: 0.1 });
    if (kb) R.by(kb, 'stool', 0, 0.6);
    const amp = R.wall(R.prop('amp'), { goal: R.P(kit && R.W > 6 ? R.W / 2 : -R.W / 2, R.D), front: 0.4, gap: 0.1 });
    if (amp) R.by(amp, R.prop('guitar'), 0.75, 0.1, 0.3) ?? R.by(amp, R.prop('guitar'), -0.75, 0.1, -0.3);
    R.near('mic', R.W > 6 ? 1.1 : 0.6, v - 0.9, -0.3, 1, 1, 0.1);
    if (dj) talkTable(R, v);
    if (A > 50) R.wall('couch', { goal: R.P(-R.W / 2, R.D * 0.4), front: 0.6 });
    if (A > 70) R.wall('upright', { goal: R.P(0, R.D), front: 0.3 });
  } else {
    R.anywhere('mic', R.n, 0.2, 0.4);
    R.wall(R.prop('amp'), { front: 0.3, gap: 0.05 });
    R.wall('plyChair', { front: 0.3, gap: 0.05 });
  }
  if (A > 45) R.wall(R.shape('roadcase'), { goal: R.P(R.W / 2, R.D), front: 0.4 });
  if (A > 40) R.picNear({ k: 'screen', s: 'audio', i: 2 }, 1.3, 0.73, R.P(-R.W / 2, R.D * 0.6), 1.4, 0x1a1a1c);
  posters(R, A > 30 ? 2 : 1);
}
