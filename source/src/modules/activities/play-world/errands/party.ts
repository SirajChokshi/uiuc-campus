import { Group, type Object3D } from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { yawForward } from '../../../../core/geo.ts';
import type { Ctx } from '../../../../core/types.ts';
import { decideGender, pickModel, type Appearance } from '../../../characters/api.ts';
import { dist } from '../../graph.ts';
import { ahead, type Ground } from '../../packs/errands/places.ts';
import type { Props } from '../../packs/errands/props.ts';
import { ACTS, clueFor, partyCrowd, shuffle, type Guest, type Ticket } from '../../packs/errands/rules.ts';
import { kit, type Plan } from '../../plan.ts';
import { rngFrom } from '../../sites.ts';
import { spotKey, type Cast, type Member, type Scene } from './scene.ts';
import { addVenue, errandLook, errandModels, inWorld, standing, type Bound, type Survey } from './venues.ts';
import { TYPES } from '../../packs/errands/party.ts';
import { castRole } from '../persona.ts';

const ID = 'errands-party';

interface Place { spot: XZ; face: XZ; look: Appearance; lane?: [XZ, XZ]; lift: number }
export interface Gathering {
  lawn: XZ; crowd: Guest[]; places: Place[];
  rugs: { at: [number, number, number]; yaw: number }[]; posts: [number, number, number][];
  served: Set<number>;
  last?: { n: number; tickets: Ticket[] };
}

let ctx: Ctx | undefined;
let upcoming: (() => XZ) | undefined;
const lawnFrom = (g: Ground, at: XZ, rng: () => number) => g.lawn(at, g.m(45), g.m(90), rng) ?? g.lawn(at, g.m(40), g.m(220), rng);

export function lay(g: Survey, sc: Scene, at: XZ, lawn: XZ, crowd: Guest[], n: number): Gathering {
  const rng = rngFrom(`party@${spotKey(lawn)}:${n}`), back = kit.yawTo(at, lawn), mid = sc.h.ground(lawn);
  const spots: XZ[] = [], start = rng() * 6.28, used: XZ[] = [];
  const order = crowd.map((_q, i) => i).sort((a, b) => Number(!!ACTS[crowd[a].act].moves) - Number(!!ACTS[crowd[b].act].moves));
  for (const gi of order) {
    const outer = !!ACTS[crowd[gi].act].moves;
    let spot: XZ | undefined;
    for (let i = 0; i < 160 && !spot; i++) {
      const q = ahead(lawn, start + i * 2.4 + gi, (outer ? 12 : 5) + ((i * 0.37) % 1) * (outer ? 3 : 6.5) + Math.floor(i / 60) * 3), gap = i < 100 ? 4.6 : 3.4;
      if (used.every((o) => dist(o, q) >= gap) && g.standable(q) && g.clear(lawn, q)) spot = q;
    }
    spots[gi] = spot ?? g.beside(lawn, 5 + gi * 0.5, gi * 2.4);
    used.push(spots[gi]);
  }
  const local = (q: XZ): [number, number, number] => [q[0] - mid.x, sc.h.ground(q).y - mid.y, q[1] - mid.z];
  const rugs: Gathering['rugs'] = [];
  const places = crowd.map((q, i): Place => {
    const a = ACTS[q.act], spot = spots[i], face = ahead(spot, kit.yawTo(spot, ahead(lawn, back + Math.PI, 30)) + (rng() - 0.5) * 2, 3);
    const seed = 900 + i * 17 + Math.max(0, n) * 7, role = castRole({ role: TYPES[a.id]?.who ?? 'guest' }), gender = decideGender({ role, seed });
    const look = errandLook(sc.ctx, sc, { seed, gender, role }, pickModel(errandModels(sc.ctx, sc), gender, seed)), seated = a.anim === 'sit_ground';
    if (seated) rugs.push({ at: local(spot), yaw: kit.yawTo(spot, face) });
    return { spot, face, look, lift: seated ? 0.7 : 1.05, lane: a.moves ? [spot, g.beside(spot, 6, kit.yawTo(lawn, spot) + (i % 2 ? 1.7 : -1.7))] : undefined };
  });
  const posts = [-1, 0, 1].map((k) => ahead(lawn, back + k * 0.9, 15)).filter((q) => g.standable(q) && used.every((o) => dist(o, q) > 1.5));
  return { lawn, crowd: crowd.map((q) => ({ ...q })), places, rugs, posts: posts.length > 1 ? posts.map(local) : [], served: new Set() };
}

export const guest = (G: Gathering, i: number): Cast => {
  const a = ACTS[G.crowd[i].act], p = G.places[i], anim = a.moves ? 'idle' : a.anim;
  return { id: `guest:${i}`, name: 'Guest', at: p.spot, yaw: kit.yawTo(p.spot, p.face), look: p.look, anim, pose: anim, named: false, stays: true, role: 'extra', lane: p.lane, slack: p.lane ? 9 : 1.5, reach: 1e9 };
};

function holdBalloon(o: Object3D, m: Member, lift: number, sway: number, cam: { x: number; z: number }) {
  const b = m.a.position, [fx, fz] = yawForward(m.a.yaw);
  o.position.set(b.x - fz * 0.3 - fx * 0.1, b.y + lift + Math.sin(sway * 1.7) * 0.04, b.z + fx * 0.3 - fz * 0.1);
  o.rotation.set(Math.sin(sway) * 0.04, Math.atan2(cam.x - b.x, cam.z - b.z), 0);
}

function gather(sc: Scene, g: Survey, at: XZ, lawn: XZ, crowd: Guest[], n: number): Gathering {
  const G: Gathering = (sc.data.party ??= lay(g, sc, at, lawn, crowd, n));
  sc.data.fixed = 'table';
  sc.prop('table', 'table', G.lawn, kit.yawTo(at, G.lawn) + Math.PI, (p) => p.table());
  if (G.rugs.length || G.posts.length) sc.prop('dressing', 'dressing', G.lawn, 0, (p) => p.dressing(G.rugs, G.posts), { size: 16 });
  G.crowd.forEach((q, i) => {
    const m = sc.person(guest(G, i), false);
    if (!m) return;
    const cam = sc.ctx.camera.position;
    const k = sc.keep<{ o: Object3D; sway: number }>(`balloon:${i}`, {
      size: 1, blocks: false, at: () => [m.a.position.x, m.a.position.z],
      build: () => ({ o: sc.own(() => sc.props.balloon(q.balloon)), sway: i * 1.3 }),
      rest: (b) => { b.o.visible = true; b.o.scale.setScalar(1); if (!b.o.parent) sc.props.root.add(b.o); },
      idle: (b, dt) => {
        const who = sc.get<Member>(`guest:${i}`);
        b.o.visible = !!who && Math.hypot(who.a.position.x - cam.x, who.a.position.z - cam.z) < 260;
        if (who && b.o.visible) holdBalloon(b.o, who, G.places[i].lift, (b.sway += dt), cam);
      },
      drop: (b) => { b.o.removeFromParent(); sc.disown(); },
    });
    holdBalloon(k.o, m, G.places[i].lift, k.sway, cam);
  });
  return G;
}

export function partyVenue(g: Ground, at: XZ, c?: Ctx) {
  ctx = c; upcoming = undefined;
  const first = lawnFrom(g, at, rngFrom('errands-party-first'));
  if (!first) return;
  let visits = 0;
  const seedOf = (n: number) => rngFrom(n ? `errands-party-visit-${n}` : 'errands-party-first');
  let coming: { n: number; lawn: XZ } | undefined;
  upcoming = () => { if (coming?.n !== visits) coming = { n: visits, lawn: lawnFrom(g, at, seedOf(visits)) || first }; return coming.lawn; };
  addVenue({
    id: ID, at, daytime: true, area: { path: [at, first], r: 30 },
    host: { name: 'Pip', seed: 61, gender: 'female', pose: 'idle', hail: 'Psst! Can you help with drinks?' },
    post: (s) => { const q = s.beside(at, 6, kit.yawTo(at, first) + 0.5); return { at: q, yaw: kit.yawTo(q, at) }; },
    furnish(sc, s) {
      if (sc.data.party) { gather(sc, s, at, first, [], 0); return; }
      if (sc.data.want) { visits++; return; }
      const lawn = upcoming!(), n = visits++, rng = seedOf(n);
      lawnFrom(g, at, rng);
      gather(sc, s, at, lawn, partyCrowd(n ? 11 : 10, n ? 5 : 4, rng, !n).crowd, n);
    },
  });
}

export function reorder(crowd: Guest[], orders: number, rng: () => number, easy: boolean, served: Set<number>): Ticket[] | null {
  const out: Ticket[] = [];
  for (let k = 0; k < orders; k++) {
    const tricky = !(easy && k === 0);
    const opts = shuffle(crowd.map((_q, i) => i), rng).filter((i) => !out.some((t) => t.guest === i))
      .map((guest) => ({ guest, clue: clueFor(crowd, guest, tricky, rng() < 0.5), tricky })).filter((t): t is Ticket => !!t.clue);
    const t = opts.find((o) => !served.has(o.guest)) ?? opts[0];
    if (!t) return null;
    out.push(t);
  }
  return out;
}

interface Spec { at: XZ; lawn: XZ; crowd: Guest[]; tickets: Ticket[]; n: number }
interface PartyLike { p: Spec; guests: { g: Guest; balloon: Object3D }[]; gather(): void; props: Props }

const standingParty = () => standing(ctx, ID)?.data.party as Gathering | undefined;

export function planInWorld(g: Ground, at: XZ, n: number, rng: () => number, plan: (g: Ground, at: XZ, n: number, rng: () => number) => Plan | null) {
  if (n < 0 || !ctx) return plan(g, at, n, rng);
  const G = standingParty(), own = g.lawn, there = G?.lawn ?? (ctx.services?.questWorld ? upcoming?.() : undefined);
  if (there) g.lawn = (p, min, max, r) => { own.call(g, p, min, max, r); return there; };
  let made: Plan | null;
  try { made = plan(g, at, n, rng); } finally { delete (g as { lawn?: unknown }).lawn; }
  if (!made) return made;
  const lawn = made.steps[1].at, seed = `party-orders:${n}:${rng()}`;
  return inWorld(made, ID, {
    layout: `party@${spotKey(lawn)}`, area: { path: [at, lawn], r: 30 }, want: true,
    bind: (b) => join(b, b.st as unknown as PartyLike, rngFrom(seed)),
  });
}

function join(b: Bound, st: PartyLike, rng: () => number) {
  const sc = b.sc, p = st.p, had = sc.data.party as Gathering | undefined;
  if (had) {
    const same = had.crowd.length === p.crowd.length && had.crowd.every((q, i) => q.act === p.crowd[i].act && q.balloon === p.crowd[i].balloon);
    const k = p.tickets.length;
    const tickets = (had.last?.n === p.n && had.last.tickets.length === k ? had.last.tickets : null)
      ?? (same && !had.served.size ? p.tickets : null) ?? reorder(had.crowd, k, rng, p.n <= 0, had.served) ?? reorder(had.crowd, k, rng, true, had.served)
      ?? p.tickets.map((t, i) => ({ ...t, guest: i % had.crowd.length, clue: clueFor(had.crowd, i % had.crowd.length, true, false) ?? t.clue }));
    p.crowd = had.crowd.map((q) => ({ ...q })); p.tickets = tickets.map((t) => ({ ...t }));
  }
  const G = gather(sc, b.st, p.at, p.lawn, p.crowd, p.n);
  G.last = { n: p.n, tickets: p.tickets.map((t) => ({ ...t })) };
  for (const t of p.tickets) G.served.add(t.guest);
  if (G.served.size > G.crowd.length - p.tickets.length) G.served = new Set(p.tickets.map((t) => t.guest));
  sc.data.cast = (i: number) => guest(G, i);
  b.ended = () => traded(b, st.guests);

  const real = st.gather.bind(st), props = st.props;
  st.gather = () => {
    let i = 0;
    const own = st as unknown as Record<string, unknown>;
    own.standable = () => true; own.clear = () => true; own.beside = (q: XZ) => q;
    props.balloon = (c) => { const o = sc.get<{ o: Object3D }>(`balloon:${i++}`)?.o; if (!o) return Object.getPrototypeOf(props).balloon.call(props, c); o.visible = true; return o as ReturnType<Props['balloon']>; };
    props.dressing = () => (sc.get<{ o: Object3D }>('dressing')?.o ?? new Group()) as ReturnType<Props['dressing']>;
    try { real(); } finally {
      for (const k of ['standable', 'clear', 'beside']) delete own[k];
      delete (props as Partial<Props>).balloon; delete (props as Partial<Props>).dressing;
    }
  };
  b.begun = () => { if (!st.guests.length) st.gather(); };
}

function traded(b: Bound, now: { g: Guest; balloon: Object3D }[]) {
  const G = b.sc.data.party as Gathering | undefined;
  if (!G) return;
  now.forEach((q, i) => {
    const k = b.sc.get<{ o: Object3D }>(`balloon:${i}`);
    if (!k || G.crowd[i].balloon === q.g.balloon) return;
    G.crowd[i] = { ...q.g }; G.last = undefined;
    const o = b.sc.props.balloon(q.g.balloon);
    o.position.copy(q.balloon.position); o.rotation.copy(q.balloon.rotation);
    k.o.removeFromParent(); k.o = o;
  });
}
