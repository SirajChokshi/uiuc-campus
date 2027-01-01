import { walking } from '../../play-world/story/cast.ts';
import { layerOf } from '../../play-world/story/lanes.ts';
import { Openings, prepare } from '../../play-world/story/opening.ts';
import type { XZ } from '../../../../core/data.ts';
import { announce } from '../../../hud/nhome/billing.ts';
import type { Markers } from '../../fx.ts';
import { dist } from '../../graph.ts';
import { lateInvite } from '../../nmission/resume.ts';
import type { Almanac } from '../../lore.ts';
import { endParting, partWays, stillParting } from '../../nfollow/parting.ts';
import { definePack, type PackActivity, type PackHost, type Session } from '../../packs.ts';
import { kit, type Plan } from '../../plan.ts';
import { closeApproach, guardApproaches, openApproach, tendApproach } from '../../play-story/approach.ts';
import { away, watchStoryHost } from '../../play-real/justice/absence.ts';
import { handOffText, linkStory, textInvite } from '../../phone-story/hook.ts';
import { Atlas } from './atlas.ts';
import { stageOf } from './beats.ts';
import { CAST, CLUB, CLUB_COLOR, dress, parseLine } from './cast.ts';
import { baseFor, type Base, type World } from './chapter.ts';
import { PLACES } from './chapters.ts';
import { CHAPTERS } from '../../play-remix/story.ts';
import { actorOf, restoreCast, settleCast, writeCast, CAST_KEY } from '../../play-story/people.ts';
import { restore, resumeAt, save, spotOf, type Saved } from './resume.ts';
import { lineTime } from './rules.ts';
import { inSight } from './sight.ts';
import { Stage, type Scenery } from './stage.ts';
import { beginHelp, closeHelp, endHelp, enterHelp, lendSpot, skipFrom, tendHelp } from '../../play-story/help.ts';
import { behindCover, EVE_INVITE, nightOwed, oweNight, wake, wakeHere, watchNight } from '../../play-story/morning.ts';
import { deferLore } from '../../play-story/bridge.ts';
import { endSendOff, sendOff, tendSendOff } from '../../play-story/sendoff.ts';

const text = (t: string | ((w: Pick<World, 'fair'>) => string), w: World) => (typeof t === 'string' ? t : t(w));
const pay = (secs: number) => kit.wage(secs, 1.1);

export function layout(A: Atlas, lore?: Almanac) {
  const bases: Base[] = [];
  const world: World = { A, lore, fair: lore?.find(/^Quad Day$/i) ? 'Quad Day' : 'Club Day', bases };
  for (const p of PLACES) bases.push(baseFor(A, p, bases));
  return { world, bases };
}

let bases: Base[] = [];
let afterglow: { set: Scenery; t: number; bye?: boolean } | null = null;
let waiting: { id: string; off: () => void; spot: XZ } | null = null;
let invite: { i: number; t: number } | null = null;
let outro: { lines: [string, string][]; t: number } | null = null;
let poll = 0;
let failed = '';
let kept: Saved | null = null;

const clearGlow = () => {
  const g = afterglow?.set;
  if (g?.world) { for (const p of [...g.people.values(), ...g.leaving]) g.world.part(p, p.who.pick); g.people.clear(); g.leaving.clear(); }
  afterglow?.set.clear(); afterglow = null;
};
let openings = new Openings(), told: World | null = null;
const dismiss = () => { waiting?.off(); waiting = null; };

function build(w: World, i: number, retry: boolean): Plan {
  const c = CHAPTERS[i], sc = c.script(w, bases[i], bases[(i + 1) % bases.length], retry), total = sc.steps.length;
  const skip = skipFrom(c.id, sc.steps, kept), last = i === CHAPTERS.length - 1;
  let dawn = false;
  const cp = skip?.cp ?? (kept?.id === c.id && kept.total === total ? resumeAt(sc.steps[kept.index]) : undefined), from = skip?.at ?? (cp ? kept : null);
  let reached: Saved | null = from;
  const fact = sc.lore && w.lore?.all.find((l) => sc.lore!.test(l.name));
  if (fact) sc.steps[sc.steps.length - 1].lore = [fact.id];
  const plan: Plan = {
    steps: from ? sc.steps.slice(from.index) : sc.steps, reward: pay(c.secs), bonus: kit.five(pay(c.secs) * 0.25),
    from: cp && spotOf(cp),
    script: {
      police: false, fastTravel: false, traffic: sc.traffic ?? 0.4, crowd: 0.7, timeout: sc.timeout,
      countdown: cp?.car && !cp.walk && !skip ? 3 : undefined,
      stage(q, h, ahead, p) { sc.stage?.(q, h, ahead, p); prepare(q, h, c.id, sc, bases[i].at, ahead, !!from); },
      enter(s: Session) {
        stageOf(s).world?.enter(s.step);
        const j = s.plan.steps.indexOf(s.step) + (from?.index ?? 0);
        if (resumeAt(sc.steps[j]) && reached?.index !== j) { reached = save(c.id, j, total, stageOf(s)); s.hud.toast('Checkpoint reached', 2.5); }
        enterHelp(stageOf(s));
      },
      begin(s: Session) {
        clearGlow(); dismiss(); invite = null;
        if (from) restoreCast(s.ctx.state?.flags?.[`activities.${CAST_KEY}`] ?? from.data.cast);
        const st = new Stage(s);
        if (last && !from && !dawn && !s.completions(c.id)) dawn = wakeHere(s.ctx, s.eco, s.hud, () => s.live);
        if (!retry || dawn) announce(s.hud, 'opening', c.title, dawn ? `The next morning · ${CLUB}` : `${CLUB} · Chapter ${i + 1} of ${CHAPTERS.length}`);
        if (s.car) s.ctx.services.vehicles.exit();
        sc.setup?.(st);
        if (from && cp) restore(st, lendSpot(cp, st), from);
        else s.data.opening = bases[i].host;
        st.world?.plan(s.plan.steps, sc.traffic ?? 0.4);
        deferLore(last && !s.completions(c.id) ? fact?.id : undefined);
        beginHelp(st, c.id, sc.steps, from?.index ?? 0, CAST[c.host].name, !!skip);
      },
      tick(s: Session, dt: number) { stageOf(s).tick(dt); tendHelp(stageOf(s)); },
      draw(s: Session, fx: Markers) { stageOf(s).draw(fx); },
      end(s: Session, success: boolean) {
        const st = s.data.story as Stage | undefined;
        closeHelp(s); deferLore(undefined);
        writeCast(s.eco);
        failed = success ? '' : c.id;
        kept = success ? null : reached;
        if (st?.world) st.world.covered = false;
        if (st && !success) { if (st.world) st.world.end(false); else partWays(st); }
        if (!st || !success) return;
        st.handed = true;
        st.unload();
        for (const p of [...st.set.people.values()]) if (p.seat) st.exit(p.who);
        st.world?.end(true);
        afterglow = { set: st.set, t: 10 };
        outro = { lines: (sc.finale ?? []).map(parseLine), t: 0.3 };
        if (s.completions(c.id) === 1) {
          if (i === CHAPTERS.length - 2) oweNight(s.eco, s.hour);
          if (last) { const o = sendOff(st); afterglow.t = o.stay; outro = { lines: o.lines.map(parseLine), t: 1.5 }; }
        }
      },
    },
  };
  const h = owner;
  return last && !from && h ? behindCover(plan, () => { if (!h.completions(c.id)) dawn = wake(h.ctx, h.eco); }) : plan;
}
let owner: PackHost | null = null;

const lingering = (h: PackHost, i: number) => { const q = layerOf(h.ctx); return !!q && walking(q, CAST[CHAPTERS[i].host].name); };

function host(h: PackHost) {
  const i = CHAPTERS.findIndex((c) => !h.completions(c.id));
  const a = i >= 0 && !h.active && !h.indoors && !afterglow?.set.people.size && !afterglow?.set.leaving.size && !stillParting() && !lingering(h, i) ? h.activities.find((q) => q.id === CHAPTERS[i].id) : undefined;
  const near = a && dist(a.at, h.here) < (waiting ? 150 : 120) ? a : undefined;
  if (waiting && waiting.id !== near?.id) { if (!h.active && inSight(h.ctx, waiting.spot, 200)) return; dismiss(); }
  if (!near || (!waiting && away(h.ctx, near.id, () => inSight(h.ctx, bases[i].host, 60)))) return;
  const who = CAST[CHAPTERS[i].host], spot = bases[i].host;
  if (!waiting) {
    const look = dress(who, h.ctx.services.characters);
    const off = h.ctx.services.pedestrians?.spawnNpc(h.ground(spot), kit.yawTo(spot, h.here), { ...actorOf(look, who.role), anim: who === CAST.sal ? 'sit_ground' : 'idle', name: who.name, indoor: false, greet: true, invulnerable: true, lines: [CHAPTERS[i].invite] });
    if (off !== undefined) waiting = { id: near.id, off, spot };
  }
}

function offer(h: PackHost, i: number) {
  const c = CHAPTERS[i], a = h.activities.find((q) => q.id === c.id);
  if (!a || textInvite(h, i)) return;
  h.hush();
  h.say(`${CAST[c.host].name} (text)`, i === CHAPTERS.length - 1 && nightOwed(h.eco) ? EVE_INVITE : c.invite);
  h.ctx.services.audio?.play('message', { volume: 0.8 });
  h.hud.toast(`New story: ${a.name}`, 5);
  mark(h, i, a.at);
}
function mark(h: PackHost, i: number, at: XZ) {
  if (!h.ctx.state.waypoint && dist(at, h.here) > 60) { h.ctx.state.waypoint = [at[0], at[1]]; h.eco.set('story.wp', i + 1); }
}
function handed(h: PackHost) {
  const c = CHAPTERS[0], a = h.activities.find((q) => q.id === c.id);
  return !!a && handOffText(h, { id: c.id, at: a.at, who: CAST[c.host].name, text: c.invite, mark: () => mark(h, 0, a.at), tell: () => offer(h, 0) });
}

export default definePack({
  kinds: { story: { color: CLUB_COLOR, icon: 'intro' } },
  build({ sites, pc, existing, big, ctx }) {
    const A = new Atlas(sites, big, existing);
    if (ctx) A.nav = (a, b) => ctx.services.world?.route(a, b, 'drive') ?? [];
    if (A.empty) return [];
    const l = layout(A, pc.lore);
    bases = l.bases; told = l.world; openings = new Openings();
    return CHAPTERS.map((c, i): PackActivity => {
      const b = bases[i];
      return {
        id: c.id, kind: 'story', name: c.title, description: `${text(c.about, l.world)} (${CLUB}, chapter ${i + 1} of ${CHAPTERS.length})`,
        at: b.at, reward: pay(c.secs), meet: true,
        available: i ? (h) => h.completions(CHAPTERS[i - 1].id) > 0 : undefined,
        plan(from, attempt) {
          if (attempt < 0) return { steps: [{ type: 'custom', text: c.id, at: b.at, radius: 4, time: 60 }], reward: pay(c.secs) };
          bases = l.bases;
          const p = build(l.world, i, attempt > 0 || failed === c.id);
          p.steps[0].at = [from[0], from[1]];
          return p;
        },
      };
    });
  },
  setup(h) {
    settleCast(h.ctx.state?.flags, h.eco);
    guardApproaches(h);
    h.ctx.events.on('activity:end', ({ activity, success }) => {
      closeApproach(h);
      if (kept?.id === activity.id && h.ctx.services.activities?.retryable?.id !== activity.id) kept = null;
      if (lateInvite(h, activity.id, success, CHAPTERS[0].id)) { h.eco.set('story.invited', 1); invite = { i: 0, t: 6 }; }
      if (!success) return;
      if (activity.id === 'intro' && !h.completions(CHAPTERS[0].id) && !h.eco.num('story.invited')) { h.eco.set('story.invited', 1); if (!handed(h)) invite = { i: 0, t: 10 }; }
      const i = CHAPTERS.findIndex((c) => c.id === activity.id);
      if (i >= 0 && CHAPTERS[i + 1] && h.completions(activity.id) === 1) invite = { i: i + 1, t: 9 };
    });
    watchStoryHost(h.ctx, () => waiting, (id) => { const c = CHAPTERS.find((q) => q.id === id); return c && CAST[c.host].name; }, () => { waiting = null; });
    h.ctx.events.on('activity:start', ({ activity }) => {
      clearGlow(); endParting(); dismiss(); outro = null;
      openApproach(h, bases[CHAPTERS.findIndex((c) => c.id === activity.id)]);
      const k = h.eco.num('story.wp');
      if (k && activity.id === CHAPTERS[k - 1]?.id) {
        const wp = h.ctx.state.waypoint;
        if (wp && dist(wp, activity.at) < 2) h.ctx.state.waypoint = null;
        h.eco.set('story.wp', 0);
      }
      invite = null;
      endSendOff();
    });
    owner = h; linkStory(h, CHAPTERS, bases);
    h.ctx.events.on('activity:end', ({ cause }) => endHelp(cause));
  },
  update(dt, h) {
    tendSendOff(h, dt); watchNight(h.eco, h.hour);
    if (afterglow) {
      const g = afterglow;
      g.set.update(dt, h.here);
      g.t -= dt;
      if (g.t <= 0 && !g.bye) {
        g.bye = true;
        for (const p of [...g.set.people.values()]) { p.gesture('wave', 1); g.set.leave(p, true); }
      }
      if (g.bye && (poll - dt <= 0)) { g.set.tidy(); if (!g.set.busy) clearGlow(); }
    }
    if (outro && (outro.t -= dt) <= 0) {
      const l = outro.lines.shift();
      if (!l) outro = null;
      else { h.hush(); outro.t = lineTime(l[1]); h.hud.subtitle(l[0], l[1], outro.t + 0.5); }
    }
    if (invite && !h.active && (invite.t -= dt) <= 0) { const i = invite.i; invite = null; offer(h, i); }
    if ((poll -= dt) <= 0) { poll = 0.6; if (bases.length) { host(h); if (told && layerOf(h.ctx)) { const i = CHAPTERS.findIndex((c) => !h.completions(c.id)), w = told; openings.tend(h, i < 0 ? undefined : { id: CHAPTERS[i].id, at: bases[i].at, script: () => CHAPTERS[i].script(w, bases[i], bases[(i + 1) % bases.length], false) }); } tendApproach(h, 0.6, waiting ? bases[CHAPTERS.findIndex((c) => c.id === waiting!.id)] : undefined); } }
  },
});
