
import type { Business, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { BuildOpts } from '../build.ts';
import { faceOf, leavesOf, needsWayfinding } from '../gen/wayfinding.ts';
import { clamp, segDist } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import type { Mesher } from '../mesher.ts';
import { floorLabel, type Cut, type Door, type PRoom, type Plan, type Wall } from '../plan.ts';
import { BACK, HOME, tells } from './uptenants-read.ts';
import { boardOn, signName, signed, type Front } from './uptenants-names.ts';

export interface Hung { at: XZ; n: XZ; y: number; w: number; h: number; room: number; door?: Door; of?: Front; rows?: { name: string; where: string }[] }
interface Taken { at: XZ; r: number; y0: number; y1: number }

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const root = (id: string) => id.split('~')[0];
const hall = (r: PRoom) => isCirculation(r.kind) && !r.src.unit && !r.src.tenant;
const core = (r: PRoom) => r.kind === 'stairs' || r.kind === 'elevator';
const hex = (s?: string) => (typeof s === 'string' && /^#?[0-9a-f]{6}$/i.test(s) ? parseInt(s.replace('#', ''), 16) : undefined);
const light = (c: number) => (0.299 * (c >> 16) + 0.587 * ((c >> 8) & 255) + 0.114 * (c & 255)) / 255;
const TONES = [0x1f3a5f, 0x24504a, 0x7a2e2a, 0x3d4450, 0x5a3460, 0x7c4a1e];
function colors(q: Front): [number, number] {
  const bg = hex(q.t?.sign?.background) ?? TONES[[...q.name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 3) % TONES.length];
  const fg = hex(q.t?.sign?.color);
  return [bg, fg !== undefined && Math.abs(light(fg) - light(bg)) > 0.4 ? fg : light(bg) > 0.55 ? 0x1d232b : 0xf6f5f1];
}

function wallOf(r: PRoom, d: Door): { w: Wall; c: Cut } | undefined {
  for (const w of [d.wall, ...r.walls]) {
    if ((w.left !== r.i && w.right !== r.i) || segDist(d.at[0], d.at[1], w.a, w.b).d > (d.gap || 0) + 0.3) continue;
    const t = (d.at[0] - w.a[0]) * w.dx + (d.at[1] - w.a[1]) * w.dz, c = w.cuts.find((q) => q.kind !== 'window' && t > q.t0 - 0.05 && t < q.t1 + 0.05);
    if (c) return { w, c };
  }
}

const laid = new WeakMap<Plan, Hung[]>();
export function upSigns(plan: Plan, find: (id: string) => Business | undefined, guided: boolean): Hung[] {
  const B = boardOn(plan.floor);
  if (!B) return [];
  let out = laid.get(plan);
  if (out) return out;
  laid.set(plan, (out = []));
  const held: Taken[] = [];
  const leaves = plan.doors.flatMap((d) => leavesOf(plan, d).map((l) => ({ ...l, room: d.a })));
  const clear = (r: PRoom, w: Wall, t: number, sw: number, y: number, sh: number, pad = 0.2) => {
    const t0 = t - sw / 2, t1 = t + sw / 2;
    if (t0 < 0.15 || t1 > w.len - 0.15 || y + sh > r.h - 0.06 || w.gap || w.cuts.some((c) => c.t0 < t1 + pad && c.t1 > t0 - pad && c.y0 < y + sh + 0.08 && c.y1 > y - 0.08)) return false;
    const f = faceOf(plan, w, r.i), a = f.at(t0, 0.2), b = f.at(t1, 0.2), m = f.at(t);
    if (plan.roomAt(...f.at(t, 0.6)) !== r.i) return false;
    if (held.some((h) => gap(h.at, m) < h.r + sw / 2 + 0.1 && h.y0 < y + sh && h.y1 > y)) return false;
    if (leaves.some((l) => l.room === r.i && l.top > y && (segDist(m[0], m[1], l.a, l.b).d < sw / 2 + 0.1))) return false;
    return !plan.items.some((it) => it.room === r.i && it.h >= 0.1 && it.y < y + sh && it.y + it.h > y && segDist(it.x, it.z, a, b).d < Math.max(it.w, it.d) / 2 + 0.15);
  };
  const hang = (r: PRoom, w: Wall, t: number, y: number, sw: number, sh: number, more: Partial<Hung>) => {
    const f = faceOf(plan, w, r.i), at = f.at(t);
    out!.push({ at, n: f.n, y, w: sw, h: sh, room: r.i, ...more });
    if (more.door) signed.add(more.door);
    held.push({ at, r: sw / 2, y0: y, y1: y + sh });
  };

  for (const q of B.fronts) {
    if (q.f !== plan.floor) continue;
    const mine = (r: PRoom) => q.rooms.has(root(r.src.id));
    const ways = plan.doors.filter((d) => d.b >= 0 && mine(plan.rooms[d.a]) !== mine(plan.rooms[d.b]) && !core(plan.rooms[d.a]) && !core(plan.rooms[d.b]));
    const side = (d: Door) => (mine(plan.rooms[d.a]) ? [plan.rooms[d.a], plan.rooms[d.b]] : [plan.rooms[d.b], plan.rooms[d.a]]);
    const told = (d: Door) => {
      const A = plan.rooms[d.a], biz = A.src.tenant ? find(A.src.tenant) : undefined;
      return mine(A) && !!biz && !isCirculation(A.kind) && plan.rooms[d.b].src.tenant !== A.src.tenant && tells(A.src.name ?? biz.name, q.name);
    };
    if (ways.some(told)) continue;
    const worth = (d: Door) => { const [A, O] = side(d); return (hall(O) ? 20 : 0) + (A.src === q.main ? 6 : 0) + (isCirculation(A.kind) ? 4 : 0) + (BACK.has(A.kind) ? -40 : 0) + d.w; };
    const shared = (O: PRoom) => !O.src.tenant && !O.src.unit && !BACK.has(O.kind) && !HOME.has(O.kind) && (hall(O) || /lounge|library|gallery|ballroom|dining|concourse/.test(O.kind));
    for (const d of ways.filter((q) => shared(side(q)[1])).sort((m, n) => worth(n) - worth(m)).slice(0, 2)) {
      const [A, O] = side(d), at = wallOf(O, d);
      if (!at || !O.reached || A.src.space?.signs?.length || worth(d) < 0) continue;
      const { w, c } = at, mid = (c.t0 + c.t1) / 2, name = signName(q);
      const sh = Math.min(0.4, O.h - c.y1 - 0.16), sw = Math.min(clamp(name.length * sh * 0.42, Math.max(1.4, c.t1 - c.t0), 2.6), w.len - 0.4);
      const t = clamp(mid, sw / 2 + 0.16, w.len - sw / 2 - 0.16);
      if (sh >= 0.26 && sw >= 1.2 && clear(O, w, t, sw, c.y1 + 0.1, sh, 0.05)) { hang(O, w, t, c.y1 + 0.1, sw, sh, { door: d, of: q }); break; }
      const pw = name.length > 28 ? 1.1 : 0.8, ph = name.length > 28 ? 0.44 : 0.36, s = [c.t1 + 0.3 + pw / 2, c.t0 - 0.3 - pw / 2].find((u) => clear(O, w, u, pw, 1.4, ph));
      if (s !== undefined) { hang(O, w, s, 1.4, pw, ph, { door: d, of: q }); break; }
    }
  }

  if (!B.fronts.some((q) => q.f === plan.floor) && !guided) {
    const seen = new Set<string>();
    const rows = B.fronts.slice().sort((a, b) => b.f.level - a.f.level).filter((q) => !seen.has(q.key) && seen.add(q.key)).slice(0, 8)
      .map((q) => ({ name: signName(q), where: floorLabel(q.f)}));
    const own = B.hall ? plan.rooms.find((r) => r.src.id === B.hall) : undefined;
    const x = own ? plan.exits.find((e) => e.door.a === own.i) : plan.exits.filter((e) => hall(plan.rooms[e.door.a])).sort((m, n) => +!!n.out.main - +!!m.out.main)[0];
    if (x && rows.length) {
      const r = plan.rooms[x.door.a], from = x.land ?? x.spot;
      for (const k of [1, 0.75]) {
        const sw = 1.2 * k, sh = (0.3 + rows.length * 0.2) * k, y = clamp(1.6 - sh / 2, 0.9, 1.35);
        let best: { w: Wall; t: number } | undefined, bs = Infinity;
        for (const w of r.walls) {
          if (w.len < sw + 0.4) continue;
          const f = faceOf(plan, w, r.i), n = Math.max(1, Math.floor((w.len - sw - 0.4) / 0.3));
          for (let i = 0; i <= n; i++) {
            const t = sw / 2 + 0.2 + ((w.len - sw - 0.4) * i) / n, p = f.at(t), far = gap(p, from);
            if (far < 0.5 || far > 12) continue;
            const ahead = ((p[0] - x.door.at[0]) * x.door.n[0] + (p[1] - x.door.at[1]) * x.door.n[1]);
            if (ahead < 0.6) continue;
            const face = (f.n[0] * (from[0] - p[0]) + f.n[1] * (from[1] - p[1])) / far, sc = Math.abs(far - 2.5) - face * 2;
            if (sc < bs && !plan.links.some((l) => gap(l.spot, p) < 0.8) && clear(r, w, t, sw, y, sh, 0.2)) { bs = sc; best = { w, t }; }
          }
        }
        if (best) { hang(r, best.w, best.t, y, sw, sh, { rows }); break; }
      }
    }
  }
  return out;
}

export const upSigned = (o: BuildOpts, d: Door) => { if (!boardOn(o.plan.floor)) return false; signsOf(o); return signed.has(d); };
function signsOf(o: BuildOpts) {
  const had = laid.get(o.plan);
  if (had) return had;
  try { return upSigns(o.plan, o.tenant, needsWayfinding(o.plan, o.layout)); } catch (err) { laid.set(o.plan, []); console.warn('[interiors] could not place tenant signs', err); return []; }
}

const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';
function line(g: CanvasRenderingContext2D, s: string, x: number, y: number, max: number, size: number, c: number, weight = 600, align: CanvasTextAlign = 'left') {
  g.font = `${weight} ${size}px ${FONT}`;
  const k = Math.min(1, max / (g.measureText(s).width || 1));
  g.font = `${weight} ${size * k}px ${FONT}`;
  g.fillStyle = css(c); g.textAlign = align; g.textBaseline = 'middle';
  g.fillText(s, x, y);
}
function lines(g: CanvasRenderingContext2D, s: string, w: number, h: number, c: number) {
  const words = s.split(' ');
  if (w / h > 3.5 || words.length < 2 || s.length < 14) { line(g, s, w / 2, h / 2, w * 0.9, h * 0.55, c, 700, 'center'); return; }
  let k = 1;
  for (let i = 1; i < words.length; i++) if (Math.abs(words.slice(0, i).join(' ').length - s.length / 2) < Math.abs(words.slice(0, k).join(' ').length - s.length / 2)) k = i;
  line(g, words.slice(0, k).join(' '), w / 2, h * 0.32, w * 0.9, h * 0.28, c, 700, 'center');
  line(g, words.slice(k).join(' '), w / 2, h * 0.7, w * 0.9, h * 0.28, c, 700, 'center');
}

export function dressUp(o: BuildOpts, M: Mesher) {
  if (!boardOn(o.plan.floor)) return;
  try {
    const S = M.bufs.get('sign')?.pos ?? [], taken: Taken[] = [];
    for (let i = 0; i + 11 < S.length; i += 12) taken.push({ at: [(S[i] + S[i + 6]) / 2, (S[i + 2] + S[i + 8]) / 2], r: Math.hypot(S[i + 6] - S[i], S[i + 8] - S[i + 2]) / 2, y0: Math.min(S[i + 1], S[i + 7]), y1: Math.max(S[i + 1], S[i + 7]) });
    for (const h of signsOf(o)) {
      if (taken.some((q) => (gap(q.at, h.at) < q.r + h.w / 2 && q.y0 < h.y + h.h && q.y1 > h.y) || (h.door && q.r > 0.3 && gap(q.at, h.door.at) < h.door.w / 2 + 1.2 && q.y0 > 1.2))) continue;
      const W = Math.round(h.w * 320), H = Math.round(h.h * 320);
      const uv = h.rows
        ? o.atlas.add(`up|dir|${o.layout.buildingId}|${h.rows.map((r) => r.name).join()}`, W, H, (g, w, hh) => {
          g.fillStyle = css(0x1d232b); g.fillRect(-4, -4, w + 8, hh + 8);
          const top = (0.22 * w) / 1.2, rh = (0.2 * w) / 1.2;
          line(g, 'DIRECTORY', w * 0.06, top * 0.55, w * 0.8, top * 0.45, 0xd9bd80, 700);
          g.fillStyle = css(0xc8a45a); g.fillRect(w * 0.06, top, w * 0.88, 3);
          h.rows!.forEach((r, i) => {
            const y = top + (0.04 * w) / 1.2 + (i + 0.5) * rh;
            line(g, r.name, w * 0.06, y - rh * 0.14, w * 0.88, rh * 0.42, 0xf6f5f1, 700);
            line(g, r.where, w * 0.06, y + rh * 0.26, w * 0.88, rh * 0.26, 0xc8d0dc, 500);
          });
        })
        : o.atlas.add(`up|${h.of!.key}|${W}|${H}`, W, H, (g, w, hh) => {
          const [bg, fg] = colors(h.of!);
          g.fillStyle = css(bg); g.fillRect(-4, -4, w + 8, hh + 8);
          lines(g, signName(h.of!), w, hh, fg);
        });
      M.place(h.at[0], h.y, h.at[1], yawFromDir(h.n[0], h.n[1]));
      M.box('paint', 0x303034, 0, -0.02, -0.02, h.w + 0.04, h.h + 0.04, 0.04);
      M.quad('sign', 0xffffff, [h.w / 2, 0, -0.044], [-h.w, 0, 0], [0, h.h, 0], uv);
    }
  } catch (err) { console.warn('[interiors] could not hang tenant signs', err); }
  M.place();
}
