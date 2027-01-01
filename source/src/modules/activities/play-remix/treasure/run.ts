import { variantAllowed } from '../../peaceful-friendly/variants.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import { Grounds } from '../../play-world/explore/grounds.ts';
import { type Anim, type Appearance, pickModel } from '../../../characters/api.ts';
import type { Markers } from '../../fx.ts';
import { Voice } from '../../play-patience/patience.ts';
import type { Person as Cast } from '../../play-real/api.ts';
import { judged } from '../../nplay/goals.ts';
import type { Gazetteer } from '../../packs/explore/gazetteer.ts';
import { Outing, safely, type Goal, type Person } from '../../packs/explore/outing.ts';
import type { Prop } from '../../packs/explore/props.ts';
import { along, bearing, clamp, compassWord, degText, DIG, gap, warmth } from '../../packs/explore/rules.ts';
import type { Session } from '../../packs.ts';
import { kit } from '../../plan.ts';
import { POSTS } from '../../play-fix/explore/fixes.ts';
import { clock } from '../../store.ts';
import { Hunt, huntScore, purse, step, TUNE, type Ev, type Mover } from './hunt.ts';
import type { Site, Switches } from './layout.ts';
import { Sketch } from './sketch.ts';
import { CARRIERS, GOAL, hello, HOST, LOOT, ofRival, PRANKS, REGGIE, RIVAL, RIVAL_LOOK, TITLE } from './words.ts';
import { type CastLook, keepLook, knownModels, recurringLook, spawning } from '../persona.ts';
import { outingLook, outingPerson } from '../outing-cast.ts';

const L = POSTS, GREEN = '#5fc98a', BLUE = '#4aa8e8', RED = '#ef5a62', AMBER = '#f7bb45', VIOLET = '#b07cff';

interface Puppet { p: Person; m: Mover; leg: number; cast: Cast | null; still: number; was: XZ; check: number; pose: Anim }

export function dress(ctx: Ctx, name: string, plain: Appearance, role = 'walker'): CastLook {
  const C = ctx.services.characters, look = keepLook(plain, { role, name }, C), g = look.gender;
  const m = (safely(() => C?.models?.()) ?? []).filter((q) => /^(casual|student|athlete)$/.test(q.outfit) && /^(student|grad_student|casual|visitor|fan)?$/.test(q.occupation ?? '') && !/winter/i.test(q.season)).sort((a, b) => (a.id < b.id ? -1 : 1));
  const k = pickModel(knownModels(m), g, look.seed ?? 0), fallback = k ? { ...look, outfit: k.outfit, model: k.id } : look;
  return recurringLook(C, { name, id: `treasure-${name}`, gender: g, outfit: look.outfit === 'player' ? undefined : look.outfit, backpack: look.backpack }, fallback, look.role);
}
const rigColor = (j: number) => (j === 2 ? 0x50ff90 : 0x40c0ff);
const postsOf = (S: Site) => (S.stops ? S.posts.slice(0, 2) : S.posts);
const DUG = new Set(['hole', 'chest', 'lid']);

export function stageHunt(w: Grounds, sites: Site[]) {
  const again = w.set.data.sites === sites;
  w.set.data.sites = sites;
  const names: string[] = [], id = (n: string) => { const k = w.slot(n, names.filter((q) => q === n).length); names.push(n); return k; };
  for (const S of sites) {
    postsOf(S).forEach((p, j) => w.prop('tripod', p, kit.yawTo(p, S.at), rigColor(j)));
    const stand = (n: string, at: XZ, look: CastLook) => { const k = id(n); outingPerson((q, l) => spawning(w.ctx.services.pedestrians, () => w.person(q, at, l, w.here, { id: k, pose: 'phone', fixed: true })), n, look, w, k, w.ctx.services.characters); };
    if (S.rival) stand(RIVAL, S.rival.from, dress(w.ctx, RIVAL, RIVAL_LOOK));
    if (S.stops) { const c = CARRIERS[S.flavor]; stand(c.name, S.stops[0], dress(w.ctx, c.name, c.look)); }
  }
  if (!again) w.retain((s) => DUG.has(s.kind) && sites.every((S) => gap(s.at, S.at) > 35 && (!S.decoy || gap(s.at, S.decoy) > 20) && S.posts.every((p) => gap(s.at, p) > 6)));
  w.sweep();
}

export class TreasureRun extends Outing {
  G: Gazetteer; sites: Site[]; sw: Switches;
  h!: Hunt; i = 0;
  tries = TUNE.tries; misses = 0; lost = 0; cash = 0; quick = 0;
  seen: string[] = [];
  private par: number;
  private busy = false; private next = 0; private beep = 0; private redraw = 0; private note = '';
  private sketch?: Sketch; private rigs: Prop[] = [];
  private chest?: { box: Prop; lid: Prop; t: number }; private mound?: Prop; private bait?: Prop;
  private puppets: Puppet[] = []; private who?: Puppet;
  private offs = new Map<string, () => void>();
  private yelp = new Voice();
  private told = false; private ring?: { of: object; pts: XZ[] };

  constructor(s: Session, G: Gazetteer, sites: Site[], par: number, again: boolean, sw: Switches) {
    super(s); this.G = G; this.sites = sites; this.par = par; this.sw = sw;
    this.say(HOST, again ? 'Two fresh caches. My class got creative this time.' : 'My surveying class buried practice caches with radio beacons. Take bearings from the posts and dig where the lines cross.');
    this.music(0.4, 'quest');
    this.hunts = sites.map((q) => new Hunt(q));
    this.hunts.forEach((h, i) => {
      if (h.rival) this.cast[i] = this.puppet(RIVAL, h.rival, this.dress(RIVAL, RIVAL_LOOK), 'foe');
      if (h.carrier) { const c = CARRIERS[h.site.flavor]; this.cast[i] = this.puppet(c.name, h.carrier, this.dress(c.name, c.look), 'extra'); }
    });
  }
  private hunts: Hunt[]; private cast: (Puppet | undefined)[] = [];

  get phase() { return this.busy ? 'busy' : this.h?.phase === 'seek' ? (this.h.carrier ? 'chase' : 'dig') : this.h?.phase === 'over' ? 'found' : this.h?.phase ?? 'go'; }

  private get world() { return Grounds.of(this.s)!; }
  private dress(name: string, look: Appearance) { return dress(this.ctx, name, look); }
  override person(...a: Parameters<Outing['person']>) {
    const C = this.ctx.services.characters, w = Grounds.of(this.s), id = w?.slot(a[0], this.people.filter((q) => q.name === a[0]).length) ?? a[0];
    return outingPerson((n, look) => spawning(this.ctx.services.pedestrians, () => super.person(n, a[1], look, a[3])), a[0], outingLook(a[0], a[2], 'walker', C), w, id, C, a[1]);
  }
  private puppet(name: string, m: Mover, look: Appearance, role: 'foe' | 'extra'): Puppet {
    const p = this.person(name, m.at, look);
    const cast = (safely(() => this.ctx.services.real?.find(p.actor ?? p.body)) as Cast | null | undefined) ?? null;
    if (cast && 'role' in cast) cast.role = role;
    p.stand(undefined, 'phone');
    const q: Puppet = { p, m, leg: m.leg, cast, still: 0, was: [...p.at], check: 0, pose: 'phone' };
    this.puppets.push(q);
    return q;
  }

  private drive = (m: Mover, dt: number) => {
    const q = this.who;
    if (!q || q.m !== m || q.p.stuck || q.p.gone) { step(m, dt); return; }
    const p = q.p;
    if (q.cast?.seized && !q.cast.yielding) { m.at = [p.at[0], p.at[1]]; return; }
    if (q.leg !== m.leg) {
      q.leg = m.leg; q.still = 0; q.check = 0; q.was = [...p.at];
      if (m.to) p.walk(m.to, m.pace);
      else p.stand(this.h.rival ? this.h.site.at : this.here, this.h.rival?.state === 'dig' || this.h.rival?.state === 'fooled' ? 'kneel' : q.pose);
    }
    m.at = [p.at[0], p.at[1]];
    if (this.h.carrier === m && p.actor) this.h.carrier.yaw = p.actor.yaw;
    if (!m.to || (q.check += dt) < 1.5) return;
    q.still = gap(q.was, p.at) < 0.8 ? q.still + q.check : 0; q.check = 0; q.was = [...p.at];
    if (q.still > 4) { q.still = 0; if (this.d(p.at) > 40) p.jump(m.to); else m.at = [...m.to]; }
    else if (q.still > 1) p.walk(m.to, m.pace);
  };

  begin(i: number) {
    this.i = i; this.h = this.hunts[i]; this.h.tries = this.tries; this.who = this.cast[i];
    this.busy = false; this.note = ''; this.offs.clear();
    this.world.remove(this.mound); this.world.remove(this.bait);
    this.mound = this.bait = undefined;
    const S = this.h.site, h = this.h;
    this.rigs = postsOf(S).map((p, j) => this.prop('tripod', p, kit.yawTo(p, S.at), rigColor(j)));
    this.sketch = new Sketch(this.G, [S.at, ...S.posts, ...(S.stops ?? []), ...(S.decoy ? [S.decoy] : []), ...(S.rival ? [S.rival.post] : []), ...(this.d(S.at) < 160 ? [this.here] : [])]);
    S.posts.forEach((p, j) => this.use(`Use survey post ${L[j]}`, p, 4, () => !this.busy && h.open(j), () => this.tune(j)));
    this.use('Record bearing', () => this.here, 3, () => h.phase === 'tune' && this.t > this.next, () => { h.record(this.heading); this.flush(); });
    this.use('Drop the crackly bearing', null, 0, () => !this.busy && h.phase === 'seek' && h.exposed && h.crossed, () => { h.discard(); this.unmark('area'); this.unmark('c'); this.note = 'Take that bearing again, on the steady double beep.'; this.card(); });
    this.use('Dig here', null, 0, () => !this.busy && h.canDig(this.here) && !(h.exposed && h.crossed && !h.hot(this.here)), () => this.dig());
    if (h.rival) {
      const r = h.rival;
      this.use(`Give ${RIVAL} a fake tip`, () => r.at, TUNE.shout, () => !this.busy && h.canBluff() && this.d(r.at) < TUNE.shout + 1, () => { h.bluff(); this.flush(); });
      this.mark('rival', () => r.at, RIVAL, RED);
    }
    if (h.carrier) { const c = h.carrier; this.use('Take the beacon', () => c.at, TUNE.grab + 1, () => h.canGrab() && this.d(c.at) < TUNE.grab + 1.5, () => { h.grab(this.here); this.flush(); }); }
    this.say(HOST, hello(S), i > 0);
    this.music(S.kind === 'rival' ? 0.7 : 0.45, S.kind === 'rival' ? 'chase' : 'quest');
    this.s.step.text = GOAL[S.kind];
    this.card();
  }
  private dug(kind: 'hole' | 'chest' | 'lid', at: XZ, yaw = 0) { return this.world.prop(kind, at, yaw, undefined, { now: true }); }
  private moundAt(at: XZ) { return this.world.prop('mound', at, 0, undefined, { now: true, after: 'leave' }); }
  private mark(id: string, at: XZ | (() => XZ), label: string, color: string) {
    if (this.offs.has(id)) return;
    const off = safely(() => this.s.marker({ id: `treasure-${id}`, at, kind: 'package', label, color }));
    if (off) { this.offs.set(id, off); this.s.cleanupStep(off); }
  }
  private unmark(id: string) { this.offs.get(id)?.(); this.offs.delete(id); }

  private tune(j: number) {
    this.h.tune(j); this.next = this.t + 0.6;
    this.sound('radio_tune', 0.6); this.emote('interact', 0.8, true); this.card();
  }

  dig() {
    const at: XZ = [...this.here], h = this.h;
    if (h.phase !== 'seek' || h.carrier) { if (this.tries <= 1) this.lose(); return; }
    this.busy = true; this.emote('kneel', 1.3);
    this.after(0.2, () => { this.sound('step_dirt', 2, undefined, 0.7); this.ctx.services.fx?.burst('dust', this.s.ground(along(at, this.heading, 0.8), 0.2), { count: 5, scale: 0.35, color: '#6b5238' }); });
    this.after(0.7, () => this.sound('step_dirt', 2, undefined, 0.6));
    this.after(1.3, () => { this.busy = false; h.tries = this.tries; h.dig(at); this.flush(); });
  }
  lose() { this.s.fail('You ran out of digs'); }

  private flush() {
    const evs = this.h.take();
    for (const e of evs) { this.seen.push(`${this.h.site.kind}:${e.t}${'what' in e ? `-${e.what}` : ''}`); this.react(e); }
    if (evs.length) this.card();
  }

  private react(e: Ev) {
    const h = this.h, S = h.site, who = this.who?.p, C = CARRIERS[S.flavor];
    switch (e.t) {
      case 'faint': this.sound('error', 0.6); this.say(HOST, 'Too faint. Keep turning until the signal peaks.', true); this.next = this.t + 0.6; return;
      case 'read':
        this.rigs[e.post].lamp!.emissiveIntensity = 4;
        this.sound('fare_beep'); this.s.hud.toast(`Bearing ${degText(e.deg)} recorded${e.sloppy ? ' (rough)' : ''}`, 2);
        if (e.fake) this.say(HOST, 'Hm. That one sounded awfully crackly.');
        else if (!h.carrier && !h.flat) this.note = '';
        return;
      case 'clash': this.say(HOST, 'Those lines disagree! One was the decoy. I’ve crossed it out for you.', true); return;
      case 'crossed': this.sound('error', 0.5); this.note = ''; this.say(HOST, 'Nothing here. One of those bearings must have been the decoy.', true); return;
      case 'fix':
        this.sound('objective', 0.6);
        this.unmark('area');
        if (!h.carrier) this.mark('area', e.fix.at, e.fix.exact ? 'Dig here' : 'Search area', e.fix.exact ? RED : AMBER);
        if (h.carrier) {
          this.mark('carrier', () => h.carrier!.at, C.name, VIOLET);
          this.say(HOST, `Got them! That’s ${C.name} ${S.where}. Jog up gently, or wait at their next stop.`, true);
        } else if (e.fix.exact) { this.unmark('c'); if (!this.talking) this.say(HOST, 'Pinpoint fix. X marks the spot.'); }
        else {
          if (h.open(2)) this.mark('c', S.posts[2], 'Post 3: exact fix', GREEN);
          if (!this.told) { this.told = true; this.say(HOST, 'Two bearings give a rough circle. Search it with your detector now, or take a third from the green post for an exact fix.', true); }
        }
        return;
      case 'miss': {
        this.tries = e.left; this.misses++;
        this.dug('hole', along(e.at, this.heading, 0.8));
        this.sound('impact_soft'); this.ui.jolt();
        if (e.decoy) {
          this.unmark('area'); this.unmark('c');
          this.world.remove(this.bait); this.bait = undefined; this.note = h.reads.length ? 'That was the decoy. Take a fresh bearing.' : 'That was the decoy. Take fresh bearings.'; this.say(HOST, PRANKS[S.flavor].dug, true); this.s.hud.toast('Decoy! −1 dig', 2.5); return; }
        const way = compassWord(bearing(e.at, S.at));
        this.note = e.d <= 12 ? `Scalding! Try just ${way}.` : `${warmth(e.d)}${e.warmer === undefined ? '' : e.warmer ? ' · warmer' : ' · colder'}. Look ${way}.`;
        this.s.hud.toast(`Nothing here · ${warmth(e.d)}`, 2.5);
        return;
      }
      case 'rival':
        who?.say(e.what === 'half' ? REGGIE.taunt[S.flavor % 2] : REGGIE[e.what]);
        if (e.what === 'fooled') { this.sound('cheer', 0.4); this.s.hud.toast(h.clock < 0 ? ofRival(`${RIVAL} fell for it! {He}’ll start late`) : `${RIVAL} fell for it! +${Math.round(h.rival!.wait)} s`, 3); this.say(RIVAL, REGGIE.fooled, true); }
        else if (e.what === 'back') this.say(RIVAL, REGGIE.back, true);
        else { this.sound('timer_tick'); this.chat(RIVAL, REGGIE[e.what]); }
        return;
      case 'carrier':
        if (e.what === 'bolted') { this.note = ''; this.say(C.name, this.yelp.say(C.bolt[e.mood]), true); this.sound('whistle', 0.5, h.beacon); }
        else if (e.what === 'spent') { this.note = `${C.name} is out of breath.`; this.say(C.name, this.yelp.say(C.bolt.done), true); }
        else if (e.what === 'left') this.note = '';
        else this.note = C.stop;
        return;
      case 'flat': this.sound('error', 0.5); this.note = 'Battery flat. The detector barely hears it now.'; this.say(HOST, 'Battery’s dead. No bonus, but the cache is still down there.', true); return;
      case 'found': this.found(e); return;
      case 'lost':
        if (e.why === 'tries') { this.lose(); return; }
        this.world.remove(this.mound); this.mound = undefined; this.dug('hole', S.at);
        this.lost++; who?.gesture('cheer', 3); who?.say(REGGIE.won);
        this.say(RIVAL, REGGIE.won, true); if (this.i < this.sites.length - 1) this.say(HOST, 'Reggie got there first. Insufferable. Onward.');
        this.sound('error'); this.s.hud.toast(`${RIVAL} dug up the cache`, 3);
        this.ui.set({ title: `${RIVAL} won this one`, body: ofRival('{He}’ll be insufferable for weeks.'), extra: [], stats: [], note: '' });
        this.ui.gauges([]); this.ui.compass(null);
        this.finish();
        return;
      default: { const never: never = e; void never; }
    }
  }

  private finish() {
    this.s.step.progress = `${this.i + 1}/${this.sites.length}`;
    for (const o of this.offs.values()) o();
    this.offs.clear();
    this.target = null;
    if (this.i === this.sites.length - 1) {
      if (this.lost === this.sites.length) { this.after(2.5, () => this.s.fail(`${RIVAL} took every cache`)); return; }
      const t = this.s.elapsed, score = huntScore(this.misses, this.lost, t, this.par);
      const note = [this.lost ? `${RIVAL} took ${this.lost}` : '', this.misses ? `${this.misses} wasted dig${this.misses > 1 ? 's' : ''}` : 'No wasted digs', this.quick ? `${this.quick} quick find${this.quick > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ');
      this.settle(score, note);
      this.s.bonus += this.cash;
      const n = (label: string, v: number) => ({ label, v, best: 0, step: 1, show: (x: number) => String(Math.round(x)) });
      judged(this.s, [n('Wasted digs', this.misses), n('Caches lost', this.lost), { label: 'Time', v: t, best: Math.floor(this.par / 5) * 5, step: 5, show: clock }], ([m, l, a]) => huntScore(m, l, a, this.par), score);
      this.s.plan.finale = [HOST, this.lost ? 'One out of two. Reggie will frame that certificate.' : score >= 0.8 ? 'Textbook triangulation. My class could learn from you.' : 'You found them. The groundskeepers have questions about the holes.'];
    }
    this.after(3, () => { this.done = true; });
  }

  private found(e: Extract<Ev, { t: 'found' }>) {
    const h = this.h, S = h.site, pay = purse(h), C = CARRIERS[S.flavor];
    this.cash += pay; if (e.quick) this.quick++;
    this.world.remove(this.mound); this.mound = undefined;
    if (h.carrier) {
      this.who?.p.stand(this.here); this.who?.p.gesture('cheer', 2.5);
      this.sound('coins', 1.2); this.sound('unlock_reward', 0.7); this.burst(e.at);
      this.say(C.name, C.caught, true);
    } else {
      const ahead = along(this.here, this.heading + 12, 2.4), at = this.G.free(ahead, 0.8) ? ahead : along(this.here, this.heading + 90, 1.8), yaw = kit.yawTo(at, this.here) + Math.PI;
      this.sound('impact_wood', 1.2); this.sound('unlock');
      if (this.chest) this.open(this.chest, 2);
      this.dug('hole', at, yaw);
      const ch = (this.chest = { box: this.dug('chest', at, yaw), lid: this.dug('lid', at, yaw), t: 0 });
      this.world.settles(ch.box, () => this.open(ch, 2));
      this.chest.lid.o.rotation.order = 'YXZ';
      this.chest.lid.o.position.set(this.chest.box.o.position.x - Math.sin(yaw) * 0.28, this.chest.box.o.position.y + 0.44, this.chest.box.o.position.z - Math.cos(yaw) * 0.28);
      this.frame(this.s.ground(at), 2.4, 4.5);
      this.after(0.6, () => { this.sound('coins', 1.2); this.sound('unlock_reward', 0.7); this.burst(at); });
      if (h.rival) { this.who?.p.gesture('angry', 2.5, 'idle'); this.say(RIVAL, REGGIE.lost, true); }
      else this.say(HOST, S.kind === 'decoy' ? 'The real one! Take that, pranksters.' : `Nicely triangulated, right ${S.where === 'nearby' ? 'on the mark' : S.where}!`, true);
    }
    if (pay) this.s.hud.toast(`+$${pay} bonus`, 3);
    this.ui.gauges([]); this.ui.compass(null);
    this.ui.set({ title: h.carrier ? 'Beacon recovered!' : e.d < 3 ? 'Bullseye!' : 'Cache found!', body: LOOT[(S.flavor + this.i * 2) % LOOT.length], extra: [], stats: pay ? [['Bonus', `$${pay}`]] : [], note: '' });
    this.finish();
  }

  private card() {
    const h = this.h, S = h.site, f = h.fix, C = CARRIERS[S.flavor];
    if (h.phase === 'over') return;
    const stats: [string, string][] = h.carrier ? [] : [['Digs left', String(this.tries)]];
    if (h.rival) stats.push([RIVAL, h.rival.state === 'fooled' ? 'Fooled' : h.clock < 0 ? 'Waiting' : clock(Math.max(0, h.rival.left))]);
    if (S.kind === 'faint') stats.push(['Battery', h.flat ? 'Flat' : clock(h.battery)]);
    if (h.carrier?.seen) stats.push([C.name, h.carrier.to ? 'Moving' : `Rests ${Math.ceil(h.carrier.wait)} s`]);
    let title = TITLE[S.kind], body = '', extra: string[] = [];
    const next = h.nextPost;
    if (h.phase === 'tune') {
      title = `Survey post ${L[h.at]}`;
      body = h.jammed ? 'Two signals! The real one gives a steady double beep. The loud, crackly one is a decoy.' : 'Turn until the signal is strongest, then record the bearing.';
    } else if (h.phase === 'go') {
      body = h.reads.length ? `One bearing down. Head to post ${L[next]} for a second.` : `Take a bearing at post 1 or 2. The beacon is somewhere ${S.where}.`;
      if (h.rival && h.clock < 0) extra = [`${RIVAL} sets off at your first bearing.`];
      if (h.canBluff()) extra.push(ofRival(`Get near ${RIVAL} (marked on your map) to feed {him} a fake tip and buy time.`));
    } else if (h.carrier) {
      title = `Catch ${C.name}`;
      body = `Jog up to ${C.name} for the beacon, or wait at their next stop.`;
      extra = variantAllowed('explore-treasure', 'chase') ? ['Sprinting at them up close makes them bolt.', 'Catch them walking for +$10.'] : ['Catch them walking for +$10.'];
    } else if (h.exposed && h.crossed) {
      title = 'Crossed signals';
      body = `One bearing came from the decoy. Press ${this.key()} to drop it and take it again.`;
      if (h.open(2)) extra = ['Or take a third bearing at post 3 to sort them out.'];
    } else if (f?.exact) { title = 'X marks the spot'; body = 'Go to the X on your map and dig.'; }
    else if (f) {
      title = 'Rough fix';
      body = 'Follow your compass to the orange circle. Dig when the detector turns green.';
      if (h.open(2)) extra = ['Or take a third bearing at post 3 for an exact fix.'];
      if (h.canBluff()) extra.push(`Or feed ${RIVAL} a fake tip to buy time.`);
    }
    this.ui.set({ eye: `Cache ${this.i + 1} of ${this.sites.length}`, title, body, extra, stats, note: this.note });
    if (h.phase !== 'tune' && !(h.phase === 'seek' && !h.carrier)) { this.ui.gauges([]); this.ui.compass(null); }
  }

  private open(ch: { box: Prop; lid: Prop }, t: number) { const k = clamp((t - 0.4) / 0.7); ch.lid.o.rotation.x = -1.7 * (1 - (1 - k) ** 3); ch.box.mesh.position.y = ch.lid.mesh.position.y = -0.5 * (1 - clamp(t / 0.4)); }

  override tick(dt: number) {
    const ch = this.chest;
    if (ch && ch.t < 2) this.open(ch, (ch.t += dt));
    const h = this.h;
    if (!h || !this.sketch) return;
    if (!this.busy) { h.tick(dt, this.here, this.gait.rushing ? Math.max(this.speed, 5.7) : 0, this.drive); this.flush(); }
    const S = h.site;
    let aim: { at: XZ; deg: number; fake: boolean } | null = null;
    this.target = h.phase === 'go' && h.nextPost >= 0 ? S.posts[h.nextPost] : null;
    if (h.phase === 'tune') {
      const p = S.posts[h.at];
      if (this.d(p) > 7) { h.leave(); this.card(); }
      else {
        const r = h.hear(this.heading), on = r.e <= DIG.lock;
        aim = { at: p, deg: this.heading, fake: r.fake };
        const v = r.fake ? clamp(r.v * (0.75 + 0.25 * Math.sin(this.t * 23) * Math.sin(this.t * 7))) : r.v;
        this.ui.gauges([['Signal', v, r.fake ? VIOLET : on ? GREEN : BLUE]]);
        this.ui.compass(this.heading, undefined, h.jammed && r.v > 0.3 ? (r.fake ? 'Loud crackle' : 'Steady double beep') : on ? 'Locked on' : r.v > 0.4 ? 'Strong signal' : 'Searching');
        if ((this.beep -= dt) <= 0) {
          if (r.fake) { this.beep = 0.08 + Math.random() * 0.3; this.sound('click', 0.5 + v, undefined, 0.5 + Math.random() * 1.5); }
          else { this.beep = 0.9 - v * 0.6; this.sound('click', 0.4 + v, undefined, 0.8 + v * 1.2); if (h.jammed) this.after(0.12, () => this.sound('click', 0.4 + v, undefined, 0.8 + v * 1.2)); }
        }
      }
    } else if (h.phase === 'seek' && !h.carrier && h.fix) {
      const v = h.detect(this.here), hot = h.hot(this.here);
      this.ui.gauges([['Detector', v, hot ? GREEN : AMBER]]);
      const away = !h.fix.exact && !hot && this.d(h.fix.at) > h.fix.r + 4 && v < 0.5;
      this.ui.compass(this.heading, h.fix.exact || away ? bearing(this.here, h.fix.at) : undefined, hot ? 'Dig here!' : away ? 'To search area' : v > 0.5 ? 'Getting warm' : v > 0 ? 'Faint' : 'No signal');
      if (v > 0 && !this.busy && (this.beep -= dt) <= 0) { this.beep = 1 - v * 0.85; this.sound('click', 0.3 + v * 0.7, undefined, 0.7 + v * 1.3); }
      if (S.decoy && h.jammed && !this.bait && this.d(S.decoy) < TUNE.spot) { this.bait = this.moundAt(S.decoy); this.note = 'That dirt looks awfully fresh…'; this.chat(HOST, 'Hm. Somebody dug here very recently. Suspiciously recently.'); }
      if (!this.mound && this.d(S.at) < (h.fix.exact ? 14 : 6)) this.mound = this.moundAt(S.at);
    }
    if ((this.redraw -= dt) <= 0) {
      this.redraw = 0.1;
      this.card();
      const map = this.ui.map(true, h.phase !== 'go');
      if (h.phase !== 'go' && map.canvas.parentElement) map.canvas.parentElement.style.width = 'min(22em, 40vh)';
      this.sketch.draw(map, this.here, this.heading, h, aim);
    }
  }

  override draw(fx: Markers) {
    const h = this.h;
    if (!h || !this.sketch || h.phase === 'over') return;
    const S = h.site;
    if (h.phase !== 'tune') S.posts.forEach((p, i) => { if (h.open(i)) fx.beacon(p[0], p[1], 1.8, i === 2 ? GREEN : this.s.color, this.s.icon); });
    if (h.phase === 'seek' && h.fix && !h.carrier) {
      const f = h.fix;
      if (f.exact) fx.beacon(f.at[0], f.at[1], 2, RED, 'collectibles', false);
      else {
        if (this.ring?.of !== f) this.ring = { of: f, pts: Array.from({ length: 33 }, (_, k) => along(f.at, (k * 360) / 32, f.r)) };
        fx.trail(this.ring.pts, AMBER, 0.8, 0, 0.7);
      }
    }
    if (h.rival && this.who) fx.cue(h.rival.at[0], h.rival.at[1], RED, 'dash');
    if (h.carrier?.seen) {
      fx.cue(h.carrier.at[0], h.carrier.at[1], VIOLET, 'collectibles');
      const n = h.carrier.to ? h.stop : h.nextStop;
      fx.beacon(n[0], n[1], 2.5, VIOLET, 'check', false);
    }
  }

  goal(): Goal {
    const h = this.h;
    if (!h) return { at: this.here, wait: true };
    if (this.busy) return { at: this.here, wait: true, beat: 'dig' };
    const a = h.advise(this.here, this.sw);
    switch (a.do) {
      case 'wait': return { at: this.here, wait: true, face: a.face, beat: h.phase === 'over' ? 'chest' : undefined };
      case 'walk': return { at: a.at, gap: 1.5 };
      case 'post': return { at: a.at, use: `Use survey post ${L[a.i]}`, gap: 2.2 };
      case 'record': return { at: this.here, use: 'Record bearing', face: along(this.here, bearing(a.from, a.face), 50) };
      case 'dig': return { at: a.at, use: 'Dig here', gap: 1.8 };
      case 'bluff': return { at: a.at, use: `Give ${RIVAL} a fake tip`, gap: 3.5 };
      case 'grab': return { at: a.at, use: 'Take the beacon', gap: 3, calm: a.calm };
      default: { const never: never = a; return never; }
    }
  }
}
