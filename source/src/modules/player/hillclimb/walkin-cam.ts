import { middle, wayIn, type Way } from '../../../core/hillclimb/walkin-way.ts';
import { GROUP, RAPIER } from '../../../core/physics.ts';
import { levelOf, roomIn } from '../../interiors/hero-spec.ts';
import type { Crossing, Doorway, Part, WalkIn } from '../../interiors/hillclimb/walkin-api.ts';
import { solidOf } from '../../interiors/hillclimb/walkin-cross-parts.ts';
import { stairOn } from '../../interiors/hillclimb/walkin-dh-view.ts';
import { Stay, tightSpace } from '../steadyview/view.ts';
import { clamp, Frame, Gate, type Cast } from './walkin-cam-gate.ts';
import { Ghosts } from './walkin-cam-ghost.ts';
import { Probe } from './walkin-cam-probe.ts';
import { kept, leafOpening, type Leaves, type Opening } from './walkin-cam-shell.ts';
import { breadth, innerFace, outerFace, readRoom, type Room } from './walkin-cam-survey.ts';
import { View, type Portal, type Rig } from './walkin-cam-view.ts';
import { Walk, type Leader, type Passage, type Walker } from './walkin-cam-walk.ts';

export function viewFor(d: Pick<Doorway, 'spec'>, site: Doorway['building'], homes: readonly { buildingId?: string }[] | undefined, cramped: () => boolean) {
  const stay = new Stay(), L = d.spec.layout;
  stay.enter(`${site.id}|${L.id ?? ''}|made`, () => !!homes?.some((h) => h.buildingId === site.id) || (tightSpace(L, site) ?? cramped()));
  return stay.first;
}

export function neckOf(d: Pick<Doorway, 'reachIn' | 'reachOut'>, face: { lo: number; hi: number } | null, outer: number | null | undefined) {
  return {
    hi: Math.max(0.1, Math.min(outer ?? Math.min(0.4, d.reachOut - 0.3), d.reachOut), face ? Math.min(face.hi, d.reachOut - 0.3) : 0),
    lo: Math.min(-0.1, face ? Math.max(face.lo, -d.reachIn + 0.3) : -0.3),
  };
}

const bends = (w: Way) => Math.abs(middle(w, -w.in)) > 0.05 || Math.abs(middle(w, w.out)) > 0.05;

interface Known { probe: Probe; room: Room; face: { lo: number; hi: number } | null; outer: number | null | undefined; load: object; hero: Doorway['hero']; x: number; z: number }
interface Now { c: Crossing; portal: Portal; pass: Passage; k: Known; shell: ReturnType<typeof kept>; leaf: Opening | null; half: number; top: number; neck: { lo: number; hi: number }; bent: boolean }

export function walkInCam(w: WalkIn, leaves?: Leaves): Part | null {
  const ctx = w.ctx, P = ctx.services.player as unknown as Walker & { cam: Rig };
  const core = w as unknown as Leader;
  if (!P?.cam || !P.gait || !P.body || !P.legs || typeof P.tryTraverse !== 'function' || typeof core.steer !== 'function' || typeof core.lead !== 'number') return null;
  const body = P.body, ball = new RAPIER.Ball(0.15), ghosts = new Ghosts();
  const walk = new Walk(ctx, P, core);
  const view = new View(ctx, P.cam, body);
  const known = new Map<object, Known>();
  let now: Now | null = null, held: Known | null = null;

  const ray: Cast = (from, dir, dist) => ctx.physics.raycast(from, dir, dist, GROUP.static | GROUP.prop)?.dist ?? dist;
  const street: Cast = (from, dir, dist) => body.sweep(from, dir, dist, ball, GROUP.ground | GROUP.static, undefined, P.cam.blocks);

  const both: Cast = (a, b, n) => ghosts.sight(a, b, ray(a, b, n));

  const forget = () => {
    for (const [key, k] of known) if (k !== held && (known.size > 3 || k.hero.got !== k.load)) { k.probe.free(); known.delete(key); }
  };

  const learn = (c: Crossing, f: Frame): Known => {
    const d = c.door;
    let k = known.get(d.exit);
    if (k && k.load === c.load && k.x === d.at.x && k.z === d.at.z) return k;
    k?.probe.free();
    const probe = new Probe(solidOf(c.load), d.at);
    const room = readRoom(f, d.spec, d.exit.inside.level, d.in, d.exit.inside.at, probe.sight);
    k = { probe, room, face: innerFace(f, probe.sight, d.reachIn, d.in.y, d.width / 2), outer: undefined, load: c.load, hero: d.hero, x: d.at.x, z: d.at.z };
    known.set(d.exit, k);
    return k;
  };

  const look = (d: Doorway, f: Frame, k: Known, cast: Cast) => {
    k.outer = outerFace(f, cast, Math.max(d.reachOut, 0.7) + 0.4, Math.max(d.out.y, d.at.y), d.width / 2);
  };

  const shape = (N: Now) => {
    const g = N.portal.gate, { f, way } = N.pass;
    let lo = N.neck.lo - 0.2, hi = N.neck.hi + 0.2, half = N.half, top = N.top, off = 0;
    const O = N.shell?.opening ?? N.leaf;
    if (O && O.nx * f.nx + O.nz * f.nz > 0.95) {
      const a = f.along(O.at.x, O.at.z);
      off = clamp(f.aside(O.at.x, O.at.z), -0.6, 0.6);
      half = clamp(O.half, 0.4, 3); top = Math.max(O.top, O.at.y + 1.95);
      hi = Math.max(hi, Math.min(a + O.hi, 2.5) + 0.15);
      lo = Math.min(lo, Math.max(a + O.lo, -0.3) - 0.1);
    }
    if (N.bent) {
      const m0 = middle(way, -way.in), m1 = middle(way, way.out), l = Math.min(0, m0, m1), r = Math.max(0, m0, m1);
      off = (l + r) / 2; half = Math.max(half, (r - l) / 2 + 0.6);
      if (Math.abs(m0) > 0.05) lo = Math.min(lo, -way.in);
      if (Math.abs(m1) > 0.05) hi = Math.max(hi, way.out);
    }
    g.x = f.x + f.wx(0, off); g.z = f.z + f.wz(0, off);
    const S = stairOn(way);
    if (S) top = Math.max(top, S.high + 1.95);
    g.lo = lo; g.hi = hi; g.half = half; g.top = top;
  };

  const follow = (N: Now) => {
    if (N.shell) return;
    N.shell = kept(w, N.c.door.exit);
    if (N.shell) shape(N);
  };

  const opened = (c: Crossing) => {
    const d = c.door, way: Way | undefined = core.fit?.way ?? wayIn(ctx.physics);
    if (!way) return;
    const f = new Frame(d.at, d.nx, d.nz), k = learn(c, f);
    held = k; forget();
    ghosts.drop();
    if (c.inside) {
      ghosts.gather(ctx.physics, d.at, P.cam.blocks);
      if (k.outer === undefined && ghosts.count) look(d, f, k, both);
    } else look(d, f, k, ray);
    const y = d.in.y + 1.2, neck = neckOf(d, k.face, k.outer), bent = bends(way);
    const wide = bent ? 3 : Math.min(breadth(f, k.probe.sight, Math.min(neck.lo - 0.35, -0.5), y), breadth(f, k.probe.sight, -d.reachIn, y));
    const site = ctx.geo.buildings.get(d.spec.b.id) ?? d.building;
    const first = c.inside ? P.cam.firstPerson : viewFor(d, site, ctx.data?.homes, () => k.room.width < 4);
    const level = levelOf(d.spec, d.exit.inside.level);
    const gone = (x: number, yy: number, z: number) => (N.shell ? N.shell.gone(x, yy, z) : !!level && !!roomIn(level, x, z));
    const shell: Cast = (a, b, n) => (portal.inside ? ghosts.spared(a, b, n, gone) : n);
    const inner: Cast = (a, b, n) => (portal.inside ? shell(a, b, view.room(a, b, n)) : k.probe.clear(a, b, n));
    const outer: Cast = (a, b, n) => (view.probing ? view.street(a, b, n) : shell(a, b, street(a, b, n)));
    const gate = new Gate(d.at, d.nx, d.nz, d.width, d.height, inner, outer);
    const portal: Portal = { gate, room: k.room, inside: c.inside, first, dir: 0, led: false, mouth: neck.hi, turn: core.fit?.turn ?? 0, shell, way };
    const pass: Passage = { f, way, inside: c.inside, slow: k.room.slow, snug: k.room.snug };
    const N: Now = { c, portal, pass, k, neck, bent, shell: null, leaf: null, half: Math.min(d.width, Math.max(0.9, wide * 2 + 0.2)) / 2, top: Math.max(d.at.y, d.in.y) + clamp(d.height, 2.1, 2.6) };
    now = N;
    shape(N); follow(N);
    if (!N.shell && leaves?.prepareOpening) leaves.prepareOpening(d as never, c.load as never).then((o) => { if (now === N && (N.leaf = leafOpening(o))) shape(N); }, () => {});
    walk.begin(pass); view.begin(portal);
  };

  let tidy = 0;

  return {
    opened,
    crossing(c) {
      if (now?.c === c && !c.inside) ghosts.watch(ctx.physics, c.door.at, P.cam.blocks);
    },
    crossed(c) {
      const N = now;
      if (N?.c !== c) return;
      N.pass.inside = c.inside;
      if (c.inside) ghosts.gather(ctx.physics, c.door.at, P.cam.blocks);
      else {
        ghosts.drop();
        N.bent = bends(N.pass.way);
        if (N.k.outer === undefined) { look(c.door, N.pass.f, N.k, ray); N.neck = neckOf(c.door, N.k.face, N.k.outer); }
        shape(N);
      }
      follow(N);
      view.cross(c.inside);
    },
    update(c) {
      if (now?.c !== c) return;
      now.portal.dir = walk.dir; now.portal.led = walk.leading;
      follow(now);
    },
    closed(c) {
      if (now?.c !== c) return;
      if (now.pass.inside && now.pass.way.side === 1) { now.pass.inside = false; ghosts.drop(); view.cross(false); }
      walk.end(); view.close(); now = null;
    },
    rest() { now = held = null; walk.rest(); view.rest(); ghosts.drop(); for (const k of known.values()) k.probe.free(); known.clear(); },
    tick(dt) {
      if (!known.size || (tidy -= dt) > 0) return;
      tidy = 2;
      if (!view.portal) { held = null; ghosts.drop(); }
      forget();
    },
  };
}
