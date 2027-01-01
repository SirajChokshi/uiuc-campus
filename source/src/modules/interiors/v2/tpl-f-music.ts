import type { XZ } from '../../../core/data.ts';
import { clamp } from '../geom.ts';
import { ART, type Made, type Piece, type Room } from './tpl-f-kit.ts';
import type { Shape } from './tpl-f-shapes.ts';

const has = (R: Room, re: RegExp) => Array.isArray(R.r.src.furnishings) && R.r.src.furnishings.some((q) => re.test(q?.item ?? ''));
const words = (R: Room) => `${R.r.src.name ?? ''} ${R.r.src.use ?? ''}`.toLowerCase();

function panels(R: Room, most: number, c = 0x5a6068) {
  const h = R.r.h > 3.4 ? 1.8 : 1.2, w = 1.8, y = Math.max(0.9, Math.min(1.1, R.r.h - h - 0.3));
  R.spots(3.6, Math.ceil(most / 2), () => ({ w, h, y, put: (s, t) => { R.mark(s, t, w / 2, y, y + h); R.deco.push({ t: 'acoustic', p: s.at(t), n: s.n, y, w, h, c }); } }));
}
function posters(R: Room, most: number) {
  R.spots(4, most, (i) => {
    const m = i % 3 === 1 ? R.fresh(ART.music) : null;
    if (m) { R.unshow(m); return { w: m.w, h: m.h, y: m.y, put: (s, t) => { R.fresh(ART.music); R.hangOn(s, t, m); } }; }
    return { w: 0.7, h: 0.96, put: (s, t) => R.hangPic(s, t, { k: 'poster', i: (i + R.seed) % 4 }, 0.7, 0.96) };
  });
}
const screen = (R: Room, s: 'audio' | 'news' | 'edit', goal: XZ, y = 1.35, i = 0) => R.picNear({ k: 'screen', s, i }, 1.4, 0.79, goal, y, 0x1a1a1c);
const put = (R: Room, s: Shape, goal?: XZ) => R.wall(R.shape(s, { i: R.items.length }), { goal, front: 0.4, gap: 0.1 });

function player(R: Room, u: number, v: number, du: number, dv: number, sit = false, seat: Piece = 'plyChair') {
  const l = Math.hypot(du, dv) || 1;
  du /= l; dv /= l;
  const [sx, sz] = R.P(u + du * 0.7, v + dv * 0.7);
  if (!R.free({ x0: sx - 0.2, x1: sx + 0.2, z0: sz - 0.2, z1: sz + 0.2 }, -0.2, 0.05)) return null;
  const c = R.at(seat, u, v, du, dv, { gap: -0.1 });
  if (!c) return null;
  R.at('stand', u + du * 0.7, v + dv * 0.7, -du, -dv, { gap: -0.25 });
  if (sit) R.sit(c);
  return c;
}

export function practice(R: Room) {
  const piano = R.wall('upright', { goal: R.P(0, 0), front: 0.2, gap: 0.05 });
  let n = 0;
  const most = R.r.area > 30 ? 4 : R.r.area > 16 ? 2 : 1;
  for (let w = R.D - 0.5; w > 0.4 && n < most; w -= 0.4) for (let u = -R.W / 2 + 0.5; u < R.W / 2 - 0.4 && n < most; u += 0.4) {
    if (R.items.some((i) => i.seat && Math.hypot(i.x - R.P(u, w)[0], i.z - R.P(u, w)[1]) < 1.3)) continue;
    for (const [du, dv] of [[0, -1], [1, 0], [-1, 0], [0, 1]]) if (player(R, u, w, du, dv)) { n++; break; }
  }
  if (!n) {
    const c = R.wall('plyChair', { front: 0.3, gap: 0.02 });
    if (c) R.by(c, 'stand', 0, 0.7);
    else if (!piano) R.wall('stand', { front: 0.3 });
  }
  put(R, R.seed % 3 === 0 ? 'cello' : 'cases');
  if (R.r.area > 20) { R.wall('homeBooks'); R.wall('cubbies'); }
  if (R.seed % 2) R.picNear({ k: 'poster', i: R.seed % 4 }, 0.6, 0.82, R.P(-R.W / 2, R.D / 2));
  panels(R, 4, 0x8a7c6c);
}

export function tutor(R: Room) {
  const g = (R.r.area > 24 && (R.near('grand', -R.W / 2 + 1.2, 1.9, 0, 1, 1.5, 0.3) ?? R.near('grand', R.W / 2 - 1.2, 1.9, 0, 1, 1, 0.3))) || R.wall('upright', { goal: R.P(0, 0) });
  const d = R.wall(R.r.area < 32 ? 'homeDesk' : 'desk', { goal: R.P(R.W / 2, R.D - 1), front: 0 });
  if (d) { R.by(d, 'plyChair', 0, 0.7); R.on(d, 'stack', -0.25); R.on(d, 'tableLamp', 0.4); }
  R.wall('books', { goal: R.P(R.W / 2, 1) });
  const [gu, gv] = g ? R.UV([g.x, g.z]) : [0, 1];
  let n = 0;
  for (const [u, v] of R.grid(1.8, 1.8, 1, R.D - 0.8, 0.6)) {
    if (n >= (R.r.area > 45 ? 5 : 2)) break;
    if (Math.hypot(u - gu, v - gv) > 1.8 && player(R, u, v, gu - u, gv - v, n === 0)) n++;
  }
  if (!n) { const c = R.anywhere('plyChair', R.n, 0.3); if (c) R.by(c, 'stand', 0, 0.7); }
  R.at('rug', 0, R.D * 0.6, 0, 1);
  if (R.r.area > 30) R.wall('wing');
  put(R, (['cello', 'tuba', 'cases'] as Shape[])[R.seed % 3]);
  posters(R, 2);
  panels(R, 4, 0x8a7c6c);
}

export function ensemble(R: Room, choir: boolean) {
  if (R.W < R.D * 0.75 && R.W < 9) R.face([R.n[1], -R.n[0]]);
  const big = R.r.area > 150, want = Math.min(big ? 80 : 44, Math.round((R.r.src.capacity || R.r.area / 1.8) * 0.9));
  const cv = big ? 2.6 : 1.6;
  let cu = 0;
  for (const u of [0, -1, 1, -2, 2]) if (R.at('stand', u, cv + 0.5, 0, -1, { gap: 0 })) { cu = u; break; }
  const side = R.W / 2 - 1.6;
  if (R.r.area > 70) R.near('grand', cu - Math.min(side, 4), 1.8, 1, 0.3, 1.5, 0.2) ?? R.wall('upright', { goal: R.P(-R.W / 2, 1) });
  else R.wall('upright', { goal: R.P(-R.W / 2, 1) });
  if (!choir) {
    const kit: Shape[] = big ? ['timpani', 'marimba', 'bassDrum', 'chimes', 'gong'] : R.r.area > 60 ? ['timpani', 'marimba'] : ['marimba'];
    kit.forEach((k, i) => put(R, k, R.P(((i + 0.5) / kit.length - 0.5) * R.W * 0.8, R.D)));
    for (let i = 0; i < (big ? 4 : R.r.area > 60 ? 2 : 1); i++) R.wall(R.r.area > 60 ? 'lockers' : 'cabinet', { goal: R.P(i % 2 ? R.W / 2 : -R.W / 2, R.D * 0.7), front: 0.6 });
    R.wall('cabinet', { goal: R.P(R.W / 2, 1) });
    if (big) { R.wall('trophies', { goal: R.P(R.W / 2, R.D * 0.3) }); put(R, 'tuba', R.P(-R.W / 2, R.D)); put(R, 'cello', R.P(R.W / 2, R.D)); }
  } else { R.wall('books', { goal: R.P(R.W / 2, 1) }); R.wall('books', { goal: R.P(R.W / 2, 1.5) }); }

  const seat: Piece = big ? 'chair' : 'plyChair', gap = choir ? 0.7 : big ? 0.8 : 0.72, step = choir ? 1.15 : big ? 1.35 : 1.25, r0 = big ? 3.2 : 2.1;
  const spread = R.W > R.D ? 1.35 : 1.15;
  let n = 0;
  for (let k = 0, rad = r0; rad < Math.hypot(R.W, R.D) && n < want; k++, rad += step) {
    const m = Math.floor((rad * spread * 2) / gap), da = gap / rad;
    for (let i = 0; i < m && n < want; i++) {
      const a = (i - (m - 1) / 2) * da;
      if (big && Math.abs(a * rad) < 0.6) continue;
      const su = Math.sin(a), sv = Math.cos(a), u = cu + su * rad, v = cv + sv * rad;
      const c = R.at(seat, u, v, -su, -sv, { gap: -0.2, edge: 0.6 });
      if (!c) continue;
      n++;
      if (R.rand() < (big ? 0.08 : 0.14)) R.sit(c);
      if (!choir && i % 2 === 0) {
        const b = a + da / 2, q = rad - 0.62;
        R.at('stand', cu + Math.sin(b) * q, cv + Math.cos(b) * q, Math.sin(b), Math.cos(b), { gap: -0.3 });
      }
    }
  }
  if (n < 4) for (const [u, v] of R.grid(1.2, 1.5, 2, R.D - 0.8, 0.6).slice(0, 12)) player(R, u, v, 0, -1);
  R.picNear({ k: 'stave' }, 3.3, 1.1, R.P(cu, 0), 1.0, 0xa0a4a8);
  if (has(R, /speaker|artwork/)) { for (const s of [-1, 1]) R.near('speaker', cu + s * 3, 0.8, 0, 1, 1); R.line(() => R.fresh(ART.modern), 3.5, 8); }
  else { R.hang('bulletin', R.entry); posters(R, 4); }
  panels(R, big ? 24 : 12, choir ? 0x8a6a64 : 0x6e7680);
}

function station(R: Room, d: Made | null, sit = 0.4, gear: Piece = 'pc') {
  if (!d) return null;
  R.on(d, gear, 0, -0.05);
  const c = R.by(d, 'taskChair', 0, d.d / 2 + 0.35);
  if (c && R.rand() < sit) R.sit(c);
  return d;
}
function mixing(R: Room, u: number, v: number) {
  const m = (R.r.area > 30 && R.near('mixer', u, v, 0, 1, 1.5, 0.1)) || R.wall('mixer', { goal: R.P(u, 0), front: 0 });
  if (m) { const c = R.by(m, 'taskChair', 0, 0.8); if (c) R.sit(c); }
  return m;
}
function speakers(R: Room, u: number, v: number, off: number) {
  for (const s of [-1, 1]) R.near('speaker', u + s * off, v, -s * 0.5, 1, 0.5, 0.05) ?? R.wall('speaker', { goal: R.P(u + s * off, v), front: 0.2, gap: 0.05 });
}

export function radio(R: Room) {
  screen(R, 'audio', R.P(0, 0), 1.4);
  if (R.r.area < 14) {
    station(R, R.wall('homeDesk', { goal: R.P(0, 0), front: 0 }), 1, 'phones');
    R.wall('mic', { front: 0.2 }) ?? R.anywhere('mic', R.n, 0.1);
    R.wall('speaker', { front: 0.2 });
  } else {
    const m = mixing(R, 0, 1.3);
    speakers(R, m ? R.UV([m.x, m.z])[0] : 0, 0.8, 1.5);
    const t = R.r.area > 30 ? R.near('workTable', 0, Math.max(3.6, R.D * 0.6), 0, 1, 1, 0.6) ?? R.near('smallTable', 0, R.D * 0.6, 0, 1, 1.5, 0.6) : null;
    if (t) {
      R.seatAround(t, 'plyChair', t.w > 1.5 ? 2 : 1, 0.4);
      R.on(t, 'phones', -0.3); R.on(t, 'pad', 0.35);
      R.by(t, 'mic', t.w / 2 + 0.55, 0, -Math.PI / 2);
      R.by(t, 'mic', -t.w / 2 - 0.55, 0, Math.PI / 2);
    } else {
      station(R, R.wall('homeDesk', { front: 0 }), 0.5, 'phones');
      R.anywhere('mic', R.n, 0.2) ?? R.wall('mic', { front: 0.2, gap: 0.05 });
      if (R.r.area > 18) R.wall('plyChair', { front: 0.3 });
    }
    if (R.r.area > 35) { station(R, R.wall('desk', { front: 0 })); station(R, R.wall('desk', { front: 0 })); R.wall('serverRack'); put(R, 'roadcase'); }
  }
  posters(R, 2);
}

export function recording(R: Room) {
  const dj = has(R, /dj_booth/);
  screen(R, 'audio', R.P(0, 0), 1.45);
  const m = dj ? R.near('dj', 0, 1.6, 0, 1, 1.5) ?? mixing(R, 0, 1.3) : mixing(R, 0, 1.3);
  const mu = m ? R.UV([m.x, m.z])[0] : 0;
  speakers(R, mu, 0.8, 1.6);
  if (!m) station(R, R.wall('desk', { goal: R.P(0, 0), front: 0 }), 1);
  else if (R.r.area > 20) station(R, R.wall('desk', { goal: R.P(mu + 3, 0), front: 0 }));
  if (R.r.area > 28) {
    const v = R.D * 0.65;
    R.at('rug', 0, v, 0, 1);
    player(R, -0.8, v, 0.5, -1, true);
    R.near('mic', 0.8, v - 0.3, -0.5, 1, 1);
    if (!dj) { R.near(R.shape('kit'), 0.8, v + 1.4, -0.3, -1, 1, 0.2); player(R, 1.2, v + 0.2, -0.5, -1); R.wall('upright', { goal: R.P(R.W / 2, v) }); put(R, 'cello', R.P(R.W / 2, R.D)); }
    if (dj) station(R, R.wall('desk', { front: 0 }));
    R.wall('couch', { goal: R.P(-R.W / 2, R.D) });
  } else if (R.r.area > 14) R.wall('lounge') ?? R.wall('plyChair');
  if (/ambisonic|multichannel/.test(words(R))) speakers(R, 0, R.D - 1, R.W / 2 - 0.8);
  if (R.r.area > 30) { R.wall('serverRack'); put(R, 'roadcase'); }
  if (R.r.area > 50) { station(R, R.wall('desk', { front: 0 })); put(R, 'roadcase'); }
  posters(R, 3);
}

export function editing(R: Room) {
  screen(R, 'edit', R.P(0, 0), 1.3);
  if (has(R, /dj_booth/)) { R.near('dj', 0, 1.5, 0, 1, 1); speakers(R, 0, 0.8, 1.8); }
  else if (has(R, /mixing_console/)) { mixing(R, 0, 1.2); speakers(R, 0, 0.8, 1.6); }
  let n = 0;
  for (const [u, v] of R.grid(2.0, 2.4, R.items.length > 1 ? 3.4 : 1.2, R.D - 0.8, 0.7)) {
    if (n >= 8) break;
    if (station(R, R.at('desk', u, v, 0, 1, { gap: 0.1 }), 0.35)) n++;
  }
  for (let i = n; i < 3; i++) if (!station(R, R.wall('desk', { front: 0 }) ?? R.wall('homeDesk', { front: 0 }))) break;
  if (has(R, /microphone/)) R.anywhere('mic', R.n, 0.5);
  if (has(R, /speaker/) && !R.items.some((i) => i.src === 'util_speaker')) R.wall('speaker');
  R.wall('serverRack');
  panels(R, 10, 0x4e5662);
}

function tvSet(R: Room, u: number, v: number, w: number, kind: 'news' | 'talk' | 'green' | 'kitchen', cams: number) {
  const h = Math.min(R.r.h - 0.3, 3.4), wall = R.near(R.shape('setwall', kind === 'green' ? { c: 0x3c9a50 } : { i: kind === 'news' ? 1 : 0 }, [w, h, 0.3]), u, v, 0, 1, 1.5, 0.2);
  if (!wall) return false;
  const [c, b] = R.UV([wall.x, wall.z]);
  if (kind === 'news') {
    const t = R.near(R.shape('anchor', { i: 1 }, [Math.min(2.8, w - 1), 0.95, 0.9]), c, b + 1.9, 0, 1, 0.5);
    if (t) for (const a of [-0.55, 0.55]) { const ch = R.by(t, 'taskChair', a, -0.8, 0); if (ch) R.sit(ch); }
  } else if (kind === 'talk') {
    const s = R.near('couch', c, b + 1.3, 0, 1, 1, 0.05);
    if (s) { R.sit(s); R.on(R.by(s, 'coffee', 0, 1.2, 0), 'artBooks'); }
    if (w > 5) for (const g of [-1, 1]) R.near('lounge', c + g * 2, b + 2.2, -g, 0.6, 0.5);
    if (s) R.at('rug', c, b + 2.2, 0, 1); else R.near('lounge', c, b + 1.4, 0, 1, 1, 0.05);
  } else if (kind === 'kitchen') {
    R.near('kitchenette', c - 1.2, b + 0.6, 0, 1, 0.5);
    const t = R.near('workTable', c + 0.8, b + 2, 0, 1, 0.5);
    R.spread(t, 'flowers'); R.seatAround(t, 'plyChair', 1, 0.5);
  } else R.near('stool', c, b + 1.3, 0, 1, 0.5);
  for (const g of [-1, 1]) R.near(R.shape('softbox'), c + g * (w / 2 - 0.2), b + 3.2, -g, -0.7, 0.5);
  for (let i = 0; i < cams; i++) { const o = (i - (cams - 1) / 2) * 2; R.near('camera', c + o, Math.min(b + 5.4, R.D - 0.8), -o * 0.2, -1, 1, 0.02); }
  R.hold(R.box(c - 1.2, b, c + 1.2, b + 4.5));
  return true;
}

export function tvStudio(R: Room) {
  const green = has(R, /green_screen/), big = R.r.area > 120;
  if (R.D > R.W * 1.2 && R.W > 8) R.face([R.n[1], -R.n[0]]);
  R.keepWays();
  if (big) for (const s of R.sides) for (const k of s.w.cuts) if (k.kind === 'window') {
    const w = k.t1 - k.t0 + 0.5, h = Math.min(R.r.h - 0.2, Math.max(k.y1 + 0.3, 3.2)), t = (k.t0 + k.t1) / 2;
    if (s.w.cuts.some((o) => o !== k && o.kind !== 'window' && o.t0 < t + w / 2 && o.t1 > t - w / 2)) continue;
    R.mark(s, t, w / 2, 0, h);
    R.deco.push({ t: 'drape', p: s.at(t), n: s.n, w, h });
  }
  const main = has(R, /kitchenette/) ? 'kitchen' : has(R, /sofa|armchair|dining_table/) ? 'talk' : green ? 'green' : R.r.area > 80 ? 'news' : 'green';
  const two = R.r.area > 120 && R.W > 12, w = two ? clamp(R.W / 2 - 2, 3.5, 6.5) : clamp(R.W - 2, 2.4, 6.5);
  const cams = R.r.area > 200 ? 3 : R.r.area > 90 ? 2 : 1;
  if (two) {
    tvSet(R, -R.W / 4, 1.2, w, main === 'green' && R.r.area > 200 ? 'news' : main, Math.min(cams, 2));
    tvSet(R, R.W / 4, 1.2, w, main === 'talk' ? 'green' : green ? 'green' : 'talk', 2);
  } else if (!tvSet(R, 0, 0.8, w, main, cams)) { R.near('camera', 0, R.D / 2, 0, -1, 2); R.near(R.shape('softbox'), 1, 1.2, -0.5, 1, 1.5); }
  if (R.r.area > 60) {
    mixing(R, R.W / 4, R.D - 2);
    R.wall('serverRack', { goal: R.P(R.W / 2, R.D) });
    for (const s of [-1, 1]) R.wall('speaker', { goal: R.P(s * R.W / 2, 2), front: 0.3 });
  }
  station(R, R.wall('desk', { goal: R.P(-R.W / 2, R.D), front: 0 }));
  if (R.r.area > 200) {
    station(R, R.wall('desk', { goal: R.P(R.W / 2, R.D), front: 0 }));
    if (has(R, /chair/)) {
      let n = 0;
      for (let v = 9; v < R.D - 3 && n < 40; v += 1.2) for (let x = -4; x <= 4; x += 0.7) if (Math.abs(x) > 0.7 && R.at('chair', x, v, 0, -1, { gap: -0.1 })) n++;
    } else {
      const t = R.near('bigTable', -R.W / 5, R.D - 3, 0, 1, 2, 0.8);
      if (t) { R.seatAround(t, 'taskChair', 3, 0.35); R.on(t, 'laptop', -0.7); R.on(t, 'phones', 0.6, 0, Math.PI); }
      const s = R.anywhere('couch', R.dir(0, -1), 1.5);
      if (s) { R.by(s, 'coffee', 0, 1.2, 0); R.by(s, 'camera', 0, 3); R.by(s, R.shape('softbox'), 1.6, 1.8, Math.PI * 0.75); }
    }
  }
  for (let i = 0; i < clamp(Math.round(R.r.area / 50), 1, 5); i++) put(R, 'roadcase', R.P(i % 2 ? R.W / 2 : -R.W / 2, R.D * (0.4 + i * 0.12)));
  if (R.r.area <= 60) R.wall('rack');
  for (let i = 0; i < (big ? 3 : 1); i++) screen(R, i % 2 ? 'edit' : 'news', R.P(i % 2 ? R.W / 2 : -R.W / 2, R.D * (0.5 + i * 0.2)), 1.5, i);
  panels(R, 12, 0x4a4e54);
}
