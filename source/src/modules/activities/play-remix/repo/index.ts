import { peaceful } from '../../../../core/peaceful.ts';
import type { XZ } from '../../../../core/data.ts';
import { dist } from '../../graph.ts';
import type { PackActivity, Session } from '../../packs.ts';
import { pickupJob as original } from '../../packs/garage/jobs.ts';
import type { Lot } from '../../packs/garage/lots.ts';
import { COOL, Panel, WARN } from '../../packs/jobs/panel.ts';
import { kit, type Plan, type Step } from '../../plan.ts';
import { chosen } from '../../play-fix/garage/pickup.ts';
import { rngFrom, type Sites } from '../../sites.ts';
import { distance } from '../../controls/units.ts';
import { post, seedOf, type Posted, type Posting } from './board.ts';
import type { Hint } from './contract.ts';
import { expose, forcedNow, pageCtx } from './debug.ts';
import { atlasFor } from './places.ts';
import { GIGS } from './registry.ts';
import { DEZ, fetchText, LiveRun, waitSpot } from './run.ts';
import { Body } from './folk.ts';
import { Preview, reserve } from '../../play-world/garage/pickup.ts';
import { openBay, staffed } from '../../play-world/garage/shop.ts';
import { allowedPickups, pickupAllows, pickupBlurb, pickupKindAllows } from '../../peaceful-missions/jobs/pickup.ts';
import { attendantLook, ownerLook, recastOffer } from './people.ts';

export const BLURB = `Dez moves cars for classmates stuck in class, and no two pickups go to plan: ${peaceful() ? '' : 'joyriders, '}lost cars, back-seat drivers. For gold: handle each job’s twist well and bring the car in without dents. Your own garage opens with H on foot.`;

const TINTS = [WARN, COOL];
let last: LiveRun['result'] = null;

class Choice {
  readonly offers: Posted[];
  pick = 0;
  private s: Session; private from: XZ; private panel: Panel; private offs: (() => void)[] = []; private t = 0;
  constructor(s: Session, offers: Posted[]) {
    this.s = s; this.offers = offers; this.from = s.here;
    this.panel = new Panel(s.ctx, 'Pick a job', s.color);
    s.cleanup(() => this.close());
    offers.forEach((o, i) => this.offs.push(s.marker({ id: `pickup-offer-${i}`, at: o.offer.place.curb, kind: 'goal', icon: 'car', label: `${o.offer.client.name}: ${o.offer.title} · $${o.reward}`, color: TINTS[i] })));
  }
  tick(dt: number): number {
    const me = this.s.here;
    this.t += dt;
    const left = this.offers.map((o) => dist(me, o.offer.place.curb)), was = this.offers.map((o) => dist(this.from, o.offer.place.curb));
    const gain = left.map((d, i) => was[i] - d);
    if (gain[1 - this.pick] > gain[this.pick] + 8) this.pick = 1 - this.pick;
    const [a, b] = this.offers;
    this.s.step.at = this.offers[this.pick].offer.place.curb;
    this.s.step.progress = gain[this.pick] > 10 ? `Heading to ${this.offers[this.pick].offer.client.name}` : undefined;
    this.panel.bars(this.offers.map((o, i) => ({ label: `${o.offer.client.name}: ${o.offer.title} · $${o.reward}`, value: 1 - left[i] / Math.max(1, was[i]), text: distance(left[i]), color: TINTS[i] })));
    this.panel.say(`${a.offer.client.name} (yellow): ${a.offer.pitch}. ${b.offer.client.name} (blue): ${b.offer.pitch}.`);
    this.panel.tick(dt);
    const i = this.pick;
    return this.t > 1 && chosen(left[i], was[i]) ? i : -1;
  }
  draw(fx: Parameters<LiveRun['draw']>[0]) { this.offers.forEach((o, i) => fx.beacon(o.offer.place.curb[0], o.offer.place.curb[1], 3, TINTS[i], this.s.icon)); }
  pilot(bold: boolean): Hint {
    const i = (this.offers[1].reward > this.offers[0].reward) === bold ? 1 : 0;
    return { to: this.offers[i].offer.place.curb, stop: false, moment: 'choice' };
  }
  close() { if (!this.offs.length) return; this.offs.forEach((f) => f()); this.offs = []; this.panel.remove(); }
}

export function pickupJob(sites: Sites, lots: Lot[], staff: (on: boolean) => void = () => {}): PackActivity | null {
  const base = original(sites, lots, staff);
  if (!base) return null;
  const recent: string[] = [];
  const drawn = new Map<number, { recent: string[]; driving: boolean; forced: ReturnType<typeof forcedNow> }>();
  const defs = allowedPickups(GIGS);
  expose(base.id, Object.fromEntries(defs.map((g) => [g.kind, g.variants])), () => last);

  const build = (P: Posting): Plan => {
    const { offers, lot, hard } = P, lead = offers[0], two = offers.length > 1;
    let run: LiveRun | null = null, choice: Choice | null = null, ahead: Preview[] = [];
    const desk = { at: lot.desk, yaw: kit.yawTo(lot.desk, lot.at), appearance: attendantLook(lot), anim: 'wave' as const };
    const npcOf = (o: Posted): NonNullable<Step['npc']> => {
      const at = waitSpot(o.offer) ?? o.offer.place.curb;
      return { at, yaw: kit.yawTo(at, o.offer.place.lane), appearance: recastOffer(o.offer).client.look, anim: 'wave' };
    };
    const take = (s: Session, i: number) => {
      const o = offers[i];
      if (!pickupAllows(o.offer)) { s.fail('Nothing to do here right now'); return; }
      plan.reward = o.reward;
      first.done = [o.offer.client.name, o.offer.handover];
      if (two) first.npc = npcOf(o);
      ahead.forEach((p, k) => (k === i ? p.claim() : p.drop())); ahead = [];
      run = new LiveRun(s, o.def, o.offer, atlasFor(sites, lot), lot, seedOf(o), hard);
      if (two) { run.choose(`took:${o.offer.kind}`); run.say(DEZ, o.offer.intro); run.call(o.offer.title, `$${o.reward}`); }
      else run.heard(o.offer.intro);
      recent.unshift(o.offer.kind); recent.length = Math.min(recent.length, 3);
    };
    const first: Step = {
      type: 'custom', radius: 8, at: lead.offer.place.curb, npc: npcOf(lead), done: [lead.offer.client.name, lead.offer.handover],
      text: two ? 'Head for the job you want' : fetchText(lead.offer),
      intro: [DEZ, two ? `Two classmates need a car moved and I’ve got one of you. ${offers[0].offer.client.name} pays $${offers[0].reward}, ${offers[1].offer.client.name} pays $${offers[1].reward}. Head for whoever you like.` : lead.offer.intro],
      script: {
        enter() { first.npc = npcOf(lead); },
        exit(s) { if (staffed(s.ctx)) second.npc = undefined; },
        tick(s, dt) {
          if (choice) {
            for (const p of ahead) p.tick(dt);
            const i = choice.tick(dt);
            if (i < 0) return false;
            choice.close(); choice = null; s.data.choice = null;
            take(s, i);
          }
          return run?.fetch(dt) ?? false;
        },
        draw(_s, fx) { if (choice) choice.draw(fx); else run?.draw(fx); },
        hide: () => !!run?.hidden,
      },
    };
    const second: Step = {
      type: 'custom', text: `Drive it to ${lot.name}`, at: lot.at, radius: 10,
      npc: desk,
      script: {
        enter() { second.npc = desk; run?.haul(); },
        tick(_s, dt) { return run?.drive(dt) ?? false; },
        draw(_s, fx) { run?.draw(fx); },
        hide: () => !!run?.hidden,
      },
    };
    const plan: Plan = {
      reward: Math.max(...offers.map((o) => o.reward)), steps: [first, second],
      finale: ['Dez', 'You’re a lifesaver. Need anything for your own car? That shop does it all.'],
      script: {
        police: false, traffic: 0.7,
        stage(_w, h) { openBay(h.ctx, lot); for (const o of offers) reserve(o.offer, h, o.def.ground?.(o.offer)); },
        begin(s) {
          const C = s.ctx.services.characters;
          for (const o of offers) { recastOffer(o.offer); o.offer.client.look = ownerLook(o.offer.client, o.offer.place.name, C); }
          desk.appearance = attendantLook(lot, C);
          plan.script!.fastTravel = undefined;
          staff(false); s.cleanup(() => staff(true));
          first.npc = undefined;
          if (two) ahead = offers.map((o) => {
            const at = waitSpot(o.offer), look = o.offer.client.look, yaw = at ? kit.yawTo(at, o.offer.place.lane) : 0;
            return new Preview(s, o.offer, o.def.ground?.(o.offer), at && { at, yaw, make: () => Body.actor(s.ctx, at, yaw, { name: o.offer.client.name, anim: 'wave' }, look) });
          });
          if (two) s.data.choice = choice = new Choice(s, offers); else take(s, 0);
        },
        end(_s, won) { run?.end(won); if (run) last = won ? run.result : null; },
      },
    };
    return plan;
  };

  return {
    ...base, description: pickupBlurb(BLURB),
    plan(from, n, rng) {
      const key = rng(), v = n >= 0 ? pageCtx()?.services?.player?.vehicle : null;
      const how = (n >= 0 && drawn.get(key)) || { recent: [...recent], driving: !!v && v.size.x > 1.2, forced: n >= 0 ? forcedNow() : null };
      if (n >= 0) { drawn.set(key, how); if (drawn.size > 8) drawn.delete(drawn.keys().next().value!); }
      const P = post({ sites, lots, defs, from, n, rng: rngFrom(`pickup:${key}`), ...how, forced: how.forced?.filter((f) => pickupKindAllows(f.kind)) ?? how.forced });
      return P ? build(P) : base.plan(from, n, rng);
    },
  };
}
