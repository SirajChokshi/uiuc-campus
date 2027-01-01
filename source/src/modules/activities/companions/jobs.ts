import type { V3 } from '../../../core/physics.ts';
import type { Figure, Shift, Stage } from '../packs/jobs/shift.ts';
import { over } from '../peaceful-missions/over.ts';
import { after, before } from './hook.ts';
import { hostileWords } from './hostile.ts';
import { lower } from './roles.ts';
import { join, joined, part } from './roster.ts';

type Any = Shift<unknown>;
const stageOf = (f: Figure) => (f as unknown as { stage: Stage }).stage;
const nameOf = (f: Figure) => (stageOf(f).ctx.services.real?.find?.(f.ch) as { name?: string } | null | undefined)?.name ?? '';

export function jobRole(kind: string): { role: string; plain: string } | null {
  if (kind === 'paramedic') return { role: 'patient', plain: 'Neighbor' };
  if (kind === 'furniture_delivery') return { role: 'moving day customer', plain: 'Customer' };
  if (kind === 'firefighter') return { role: 'rescued neighbor', plain: 'Neighbor' };
  return null;
}

export function joinFigure(f: Figure, here: () => boolean, name?: string, role?: string, withYou = () => true) {
  const st = stageOf(f), r = jobRole(st.host.activity?.kind ?? '');
  if (!r) return;
  const feet: V3 = { x: 0, y: 0, z: 0 }, o = f.ch.object;
  join(st.ctx, f, {
    name: name || nameOf(f) || r.plain, role: role ?? r.role,
    here: () => st.host.live && st.figs.has(f) && here(),
    at: () => {
      if (!o.visible || !o.parent) return null;
      if (o.parent === st.root) return o.position;
      o.updateWorldMatrix(true, false);
      feet.x = o.matrixWorld.elements[12]; feet.y = o.matrixWorld.elements[13]; feet.z = o.matrixWorld.elements[14];
      return feet;
    },
    with: withYou,
    body: () => f.ch,
  });
}

const boarding = (f: Figure) => !f.carried && (!!f.goal || !!f.each || f.anim === 'walk');
const watched = new WeakSet<object>();

export function watchShifts(shift: object, stage: object) {
  const take = (f: Figure) => { if (!joined(f)) joinFigure(f, () => boarding(f)); };
  after(shift, 'frame', (sh: Any) => {
    if ((sh.s.activity?.kind as string) === 'parade_escort' && !joined(sh) && !sh.closing) parade(sh);
    if (watched.has(sh)) return;
    watched.add(sh);
    over<Any['takeIn']>(sh, 'takeIn', (g) => function (this: unknown, f, goal, speed, done) {
      g()!.call(this, f, goal, speed, done);
      take(f);
    });
    before(sh, 'dismiss', (_s: Any, a: any[]) => part(a[0]));
    before(sh, 'retire', () => { for (const f of sh.stage.figs) part(f); });
    const rear = (sh as unknown as { rearWay?: object }).rearWay;
    if (rear && typeof (rear as { board?: unknown }).board === 'function') after(rear, 'board', (_r: unknown, _o: unknown, a: any[]) => {
      const f = a[0] as Figure;
      if (f?.ch && !joined(f)) joinFigure(f, () => !!f.each || !!f.goal);
    });
  });
  before(stage, 'unfig', (_s: Stage, a: any[]) => part(a[0]));
  before(stage, 'clear', (st: Stage) => { for (const f of st.figs) part(f); });
}

interface Pat { name: string; state: string; escorting: number; actor: { fig?: Figure; gone?: boolean } | null }

export function watchMedics(desk: object) {
  after(desk, 'escort', (_d: unknown, _o: unknown, a: any[]) => {
    const p = a[0] as Pat, f = p.actor?.fig;
    if (!f || !p.escorting) return;
    joinFigure(f, () => !p.actor?.gone && ((p.state === 'waiting' && p.escorting > 0) || p.state === 'boarding'), p.name, 'patient');
  });
}

interface Victim { f: Figure; v: { name: string; role?: string }; phase: string; glad: boolean; sc: { ended: boolean } }

export function watchFireRescue(person: object) {
  after(person, 'release', (p: Victim) => {
    if (!p.glad) return;
    const role = p.v.role && !hostileWords(p.v.role) ? `rescued ${lower(p.v.role)}` : 'rescued neighbor';
    joinFigure(p.f, () => !p.sc.ended && (p.phase === 'exit' || p.phase === 'run'), p.v.name, role);
  });
  before(person, 'end', (p: Victim) => part(p.f));
}

interface Parade { lead?: { v: { position: V3 }; name?: string; out?: boolean } }
function parade(sh: Any) {
  const q = sh as unknown as Parade;
  if (!q.lead) return;
  join(sh.s.ctx, sh, {
    name: q.lead.name || 'Parade', role: 'lead float',
    here: () => sh.s.live && !sh.closing && !!q.lead && !q.lead.out,
    at: () => q.lead?.v.position ?? null, with: () => true, lift: () => 4.5,
  });
}
