
import { EVERYTHING, roomsIn, type Rooms } from '../../../../core/intrusion.ts';
import { Free, Vacancy, intrudes, vacancyOf } from '../../../../core/vacancy.ts';

const GROWTH = EVERYTHING;
const WALL = 0.1;
const BEHIND = 0.3;
const SPREAD: Record<string, number> = { reed: 1.5, fountain: 1.5, grasses: 1.2, fern: 1.2, cover: 1.15, salvia: 1.2, drift_salvia: 1.1 };

interface Body { kind?: string; x: number; y: number; z: number; yaw: number }

const RING = Array.from({ length: 12 }, (_, i) => [Math.cos((i * Math.PI) / 6), Math.sin((i * Math.PI) / 6)]);

export class Sheltered extends Free {
  readonly rooms: Rooms;
  private seen = new WeakMap<object, boolean>();

  constructor(rooms: Rooms) {
    super([]);
    this.rooms = rooms; this.core = rooms.held;
    rooms.box.forEach((n, i) => { this.box[i] = n; });
    Object.assign(this.bounds, rooms.bounds);
  }

  override at(x: number, y: number, z: number, h = 0, pad = 0) {
    return this.rooms.held?.at(x, y, z, h, pad) ?? this.rooms.room(x, y, z, Math.max(0.3, h), GROWTH);
  }

  takes(p: Body, w: number, h: number, d: number) {
    let out = this.seen.get(p);
    if (out === undefined) this.seen.set(p, (out = (!!this.core && intrudes(this.core, p.x, p.y, p.z, w, Math.max(0.3, h), d, p.yaw)) || this.enters(p, w, h, d)));
    return out;
  }

  private enters({ kind = '', x, y, z, yaw }: Body, w: number, h: number, d: number) {
    const R = this.rooms, tall = Math.max(0.3, h);
    if (!R.near(x, y, z, tall, Math.max(w, d))) return false;
    if (kind === 'bed') return !!R.room(x, y + 0.05, z, 0, GROWTH);
    const hit = (px: number, pz: number) => !!R.room(px, y, pz, tall, GROWTH);
    if (hit(x, z)) return true;
    const c = Math.cos(yaw), s = Math.sin(yaw), at = (u: number, t: number) => hit(x + u * c + t * s, z - u * s + t * c);

    if (kind.startsWith('ivy')) {
      const half = w * 0.62, n = Math.ceil(half / 0.4);
      for (let i = -n; i <= n; i++) for (const t of [-0.25, 0, BEHIND]) if (at((half * i) / n, t)) return true;
      return false;
    }
    const k = SPREAD[kind] ?? 1, hw = Math.max(0, (w * k) / 2 - WALL), hd = Math.max(0, (d * k) / 2 - WALL);
    if (!/hedge|cover|crop|snow/.test(kind) && Math.abs(w - d) < 0.1) {
      for (const [u, t] of RING) if (hit(x + u * hw, z + t * hw)) return true;
      return false;
    }
    const n = Math.min(6, Math.ceil(hw / 0.5)), m = Math.min(12, Math.ceil(hd / 0.5));
    for (let i = -n; i <= n; i++) for (let j = -m; j <= m; j++) if ((i || j) && at(n ? (hw * i) / n : 0, m ? (hd * j) / m : 0)) return true;
    return false;
  }
}

const known = new WeakMap<object, Vacancy>();

export function plantVacancy(ctx: object): Vacancy {
  let v = known.get(ctx);
  if (v) return v;
  const all = vacancyOf(ctx), mine = (v = new Vacancy());
  mine.join = () => { const R = roomsIn(all.now); return R ? new Sheltered(R) : all.now; };
  mine.tell();
  all.watch(() => mine.tell());
  known.set(ctx, v);
  return v;
}

export const wholeOut = (V: Vacancy, p: Body & { sx: number; sy: number; sz: number }) => !!V.now && intrudes(V.now, p.x, p.y, p.z, p.sx, Math.max(0.3, p.sy), p.sz, p.yaw);
