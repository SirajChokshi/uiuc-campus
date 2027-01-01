import type { Ctx } from '../../../core/types.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { Person } from '../play-real/api.ts';
import { caseyNow } from './casey.ts';
import { runOf } from '../play-real/justice/settle.ts';
import { actorGone, actorHidden, claim, claimed, join, joined } from './roster.ts';

interface Guide { a: Actor; who: { name: string }; mode: string }
interface Outings { guide?: Guide; o?: { kind: string } }
const outingsOf = (ctx: Ctx) => (ctx.services.activities as unknown as { flow?: { outings?: Outings } } | undefined)?.flow?.outings;

const ELSEWHERE = /taxi|cabby|delivery|dash|gig|courier/;
const following = (a: Actor) => a.state === 'follow' || a.state === 'lead';

export const elsewhere = (a: { id: string; kind: string } | null | undefined) => !!a && (ELSEWHERE.test(a.id) || ELSEWHERE.test(a.kind));

export function otherRole(kind: string, leading: boolean) {
  if (kind === 'tour') return 'tour guide';
  if (leading) return 'guide';
  return 'friend';
}

let wait = 0;

export function watchOthers(ctx: Ctx, dt: number) {
  const out = outingsOf(ctx), g = out?.guide;
  if (g?.a && !joined(g)) {
    const a = g.a, me = ctx.services.player.position;
    join(ctx, g, {
      name: g.who.name, role: out!.o?.kind === 'custom' ? 'traditions guide' : 'tour guide',
      here: () => out!.guide === g && !actorGone(a),
      at: () => (actorHidden(a) ? null : a.position),
      with: () => g.mode === 'follow' || Math.hypot(me.x - a.position.x, me.z - a.position.z) < 10,
      body: () => a,
    });
    claim(a);
  }
  if ((wait -= dt) > 0) return;
  wait = 0.3;
  const run = ctx.services.activities?.active, people = ctx.services.real?.people;
  if (!run || !people || elsewhere(run)) return;
  greeter(ctx, run.kind, people);
  for (const p of people) {
    const a = p.actor;
    if (!a || !p.alive || p.released || claimed(a) || !following(a) || p.activity?.id !== run.id || p.name === 'Casey' || caseyNow()?.actor === a) continue;
    if (p.role !== 'client' && p.role !== 'ally') continue;
    add(ctx, p, a, run.kind);
  }
}

function add(ctx: Ctx, p: Person, a: Actor, kind: string) {
  join(ctx, a, {
    name: p.name || a.ped?.name || 'Neighbor', role: otherRole(kind, a.state === 'lead'),
    here: () => p.alive && !p.released && following(a) && !actorGone(a),
    at: () => (actorHidden(a) ? null : a.position),
    with: () => true,
    body: () => a,
  });
}


interface Run { i: number; plan: { steps: { npc?: { at: [number, number] } }[] }; session?: { data: { firstDay?: object } } }

function greeter(ctx: Ctx, kind: string, people: readonly Person[]) {
  if (kind !== 'tour' && kind !== 'intro') return;
  const r = runOf(ctx) as unknown as Run | null, step = r?.plan.steps[r.i], at = step?.npc?.at;
  if (!r || !at || (r.session?.data.firstDay && 'company' in r.session.data.firstDay)) return;
  for (const p of people) {
    const a = p.actor;
    if (!a || !p.alive || p.released || claimed(a) || Math.hypot(p.position.x - at[0], p.position.z - at[1]) > 1.5) continue;
    const casey = kind === 'intro';
    join(ctx, a, {
      name: casey ? 'Casey' : 'Guide', role: casey ? 'orientation leader' : 'campus guide',
      here: () => p.alive && !p.released && !actorGone(a) && runOf(ctx) === (r as unknown) && r.plan.steps[r.i] === step && !!step.npc,
      at: () => (actorHidden(a) ? null : a.position), with: () => false, body: () => a,
    });
    return;
  }
}
