import type * as THREE from 'three/webgpu';
import { makeRng } from '../../../core/load.ts';
import type { Appearance } from '../api.ts';
import { dyeable, type Model, type Wardrobe } from '../authored.ts';
import { isKept, keep, restore, Saved, type Fixed } from '../lanes/mix/kept.ts';
import type { Lineup, Spot } from '../crowds/lineup.ts';
import type { KitLook } from '../kit/format.ts';
import { castKit, defaultLook, recolour, takesShirt, uniformFor, wearable as wearableKit } from '../kit/cast.ts';
import { bit, makeLook, outfitOf, type Look, type Outfit, type Person } from '../looks.ts';
import { femaleShare, genderOf, oldGender, roleGender, type Gender } from '../gender/index.ts';
import { bodyFitsRole } from '../gender/register.ts';
import { allowing, allowUnstated, appearanceGender, askedGender, bodyForRole, isOfficer, shownBy, takesUnstated, unasked, wantedGender, wearable, wears } from './gender.ts';
import { guardCast, hold } from './guard.ts';
import { officerOf, uniformed } from './officer.ts';
import { oneGenderJob, oneGenderPost, tradeGender } from './trade.ts';
import type { Post } from '../posts.ts';
import type { Detail } from './steady.ts';
import { canTint, tintsFor, type Garment } from '../tint.ts';
import { castWork, hasUniform, workUniform } from '../kit/workwear.ts';
import { isResponder } from '../oncall.ts';
import { Crew, rarest, twinned, unlike } from './crew.ts';

const BASE_HEIGHT = 1.72;
const REMEMBERED = [4000, 8000];

export interface Form {
  look: Look; model: Model | null; scale: number;
  tints: Partial<Record<Garment, string>>;
  kit?: KitLook;
}

export interface Identity {
  id: string;
  gender?: Gender;
  asked: Readonly<Appearance>;
  who: Person;
  form: Form;
  key: string;
  waits: 'post' | 'crowd' | null;
  r: number; pick: number;
  bodies: number;
  name: string;
  pinned: boolean;
  settled: boolean;
  lasts?: string;
  job?: string;
  spare?: boolean;
  detail?: Detail;
}

export interface Stage {
  wardrobe: Wardrobe; lineup: Lineup | null; vary: number;
  posts: ((x: number, z: number, anim: string, body?: THREE.Object3D) => Post) | null;
  cab?: (kind: string) => Post;
}

const TRAITS = ['outfit', 'shirt', 'pants', 'skin', 'model', 'occupation'] as const;
const outfitFor = (a: Appearance, seed: number) => outfitOf(a, makeRng(seed, 'person')());
const norm = (s: string | undefined) => s?.toLowerCase().trim().replace(/[\s-]+/g, '_');

function differs(a: Appearance, i: Identity) {
  if (a.seed !== undefined && a.seed !== i.who.seed) return true;
  const b = i.asked, m = i.form.model, g = wantedGender(a);
  if (g && g !== i.who.gender) return true;
  if (!a.role && !a.identity && b.role && m?.roles && bodyFitsRole(m.roles, b.role)) return true;
  for (const k of TRAITS) {
    const v = a[k];
    if (!v || v === b[k]) continue;
    if (k === 'model' && g && !b.model && refused.get(i) === v) continue;
    if (k === 'model' && !b.model && !i.waits && m?.id === v) continue;
    if (k === 'occupation' && !b.occupation && !i.waits && m?.job && m.job === norm(v)) continue;
    if (k === 'occupation' && !b.occupation && !i.waits && i.job && i.job === norm(v)) continue;
    return true;
  }
  return false;
}

function clean(a: Appearance, seed: number, id: string, gender: Gender): Appearance {
  const out: Appearance = { seed, outfit: outfitFor(a, seed), gender };
  for (const k of ['shirt', 'pants', 'skin', 'model', 'occupation', 'role'] as const) if (a[k]) out[k] = a[k];
  if (a.backpack !== undefined) out.backpack = a.backpack;
  out.identity = id;
  return out;
}

const refused = new WeakMap<Identity, string>();

class ById extends Map<string, Identity> {
  stamp: (i: Identity) => void;
  constructor(stamp: (i: Identity) => void) { super(); this.stamp = stamp; }
  override set(id: string, i: Identity) { this.stamp(i); return super.set(id, i); }
}

function askedDriver(usual: Appearance): Appearance {
  if (!Object.getOwnPropertyDescriptor(usual, 'gender')?.get) return usual;
  const first = usual.gender;
  return { ...usual, gender: first ?? usual.gender };
}

const roled = (i: Identity) => !!i.asked.role && !!i.form.model?.roles && bodyFitsRole(i.form.model.roles, i.asked.role);
class ByName extends Map<string, Identity> {
  private twins = new Map<string, Identity>();
  want: Gender | null = null;
  bare = false;
  private twin = (k: string) => `${k}|${this.want}`;
  private hidden(i: Identity | undefined) { return this.bare && !!i && roled(i); }
  override get(k: string) {
    const i = super.get(k);
    const o = !this.want || !i || i.gender === this.want ? i ?? (this.want ? this.twins.get(this.twin(k)) : undefined) : this.twins.get(this.twin(k));
    return this.hidden(o) ? undefined : o;
  }
  override set(k: string, i: Identity) {
    const had = super.get(k);
    if (had && had !== i && roled(i)) return this;
    if (had && had !== i && had.gender !== i.gender) { this.twins.set(`${k}|${i.gender}`, i); return this; }
    return super.set(k, i);
  }
  override delete(k: string) {
    const twin = [`${k}|female`, `${k}|male`].find((t) => this.twins.has(t));
    if (!twin) return super.delete(k);
    super.set(k, this.twins.get(twin)!);
    return this.twins.delete(twin);
  }
  forget(i: Identity) { if (this.twins.get(`${i.name}|${i.gender}`) === i) this.twins.delete(`${i.name}|${i.gender}`); }
  moved(i: Identity) {
    const had = super.get(i.name);
    if (had && had !== i && had.gender === i.gender) this.twins.delete(`${i.name}|${i.gender}`);
    else if (had && had !== i && had.gender !== i.gender) { this.twins.delete(`${i.name}|${had.gender}`); this.twins.set(`${i.name}|${i.gender}`, i); }
    else if (had === i) {
      const t = this.twins.get(`${i.name}|${i.gender}`);
      if (t) { this.twins.delete(`${i.name}|${i.gender}`); super.set(i.name, t); }
    }
  }
}

class BySeed extends Map<number, Identity> {
  want: Gender | null = null;
  override get(k: number) { const i = super.get(k); return i && (!this.want || i.gender === this.want) ? i : undefined; }
  last(k: number) { return super.get(k); }
}

export class Identities {
  private stage: Stage;
  private byId: Map<string, Identity> = new ById((i) => this.stamp(i));
  private byName: ByName = new ByName();
  private bySeed: BySeed = new BySeed();
  private byObject = new WeakMap<Appearance, Identity>();
  private pastGender = new Map<string, Gender>();
  private roled = new Map<string, Identity>();
  private told = new Set<string>();
  private open = new WeakSet<Identity>();
  private making: { refused?: string; open: boolean; alias?: string } | null = null;
  private guarded = false;
  private keeps: Gender | null = null;
  private free: Identity | null = null;
  private idle = [new Set<Identity>(), new Set<Identity>()];
  private past = new Map<string, { model: Model | null; pack: boolean | undefined; kit?: KitLook; job?: string }>();
  private crew = new Crew();
  private lasting = new Map<string, Identity>();
  private scales = new Map<Model, number>();
  private drivers = new WeakMap<object, Identity>();
  private seats = new WeakMap<object, Appearance>();
  private seatOf = new WeakMap<Appearance, object>();
  private made = 0;
  private mark = Math.floor(Math.random() * 36 ** 6).toString(36);

  saved: Saved;

  constructor(stage: Stage) { this.stage = stage; this.saved = new Saved(stage.wardrobe); }

  find(a: Appearance, fresh: () => number): Identity {
    const worn = this.carried(a);
    if (worn) return worn;
    if (a.seed === undefined) {
      const before = this.byObject.get(a);
      if (before && !differs(a, before) && !this.turns(a, before)) {
        if (!this.byId.has(before.id)) { this.byId.set(before.id, before); this.byName.set(before.name, before); this.bySeed.set(before.who.seed, before); this.rest(before); }
        return before;
      }
      const i = this.make(a, fresh());
      this.byObject.set(a, i);
      return i;
    }
    const name = this.nameOf(a, a.seed), exact = this.byName.get(name);
    if (exact && !a.identity) return exact;
    const back = this.revive(a, a.seed);
    if (back) return back;
    if (exact) return exact;
    const like = this.bySeed.get(a.seed);
    return like && !this.past.has(name) && !differs(a, like) ? like : this.make(a, a.seed);
  }
  private carried(a: Appearance) {
    const i = a.identity ? this.byId.get(a.identity) ?? this.lasting.get(a.identity) : undefined;
    return i && !differs(a, i) ? i : undefined;
  }

  private nameOf(a: Appearance, seed: number) { return [seed, outfitFor(a, seed), ...TRAITS.slice(1).map((k) => a[k] || '')].join('|'); }

  private revive(a: Appearance, seed: number): Identity | undefined {
    const k = a.identity ? this.saved.find(a, seed) : undefined;
    return k && this.make(a, seed, undefined, k);
  }

  private seek(g: Gender | null) { this.byName.want = this.bySeed.want = g; }
  private namedGender(a: Appearance): Gender | null {
    return a.model ? this.saved.genderOfModel(a.model, this.stage.wardrobe) : null;
  }
  private enroll(i: Identity, role: string) {
    const asked = { ...i.asked, role };
    if (takesUnstated(i.asked)) allowUnstated(asked);
    i.asked = Object.freeze(asked);
    this.open.delete(i);
  }
  private turns(a: Appearance, i: Identity) {
    if (!a.model || wantedGender(a) || a.model === i.asked.model || a.model === i.form.model?.id || a.model === refused.get(i)) return false;
    const g = this.namedGender(a);
    return !!g && g !== i.gender;
  }
  private bound(a: Appearance, seed: number): Gender | null {
    const want = wantedGender(a);
    if (want) return want;
    const had = a.identity ? this.byId.get(a.identity) ?? this.lasting.get(a.identity) : undefined;
    if (had) return this.turns(a, had) ? this.namedGender(a) : had.who.gender!;
    return this.saved.gender(a, seed) ?? this.namedGender(a) ?? this.keeps;
  }
  private sought(a: Appearance, seed: number): Gender | null {
    const g = this.bound(a, seed);
    if (g) return g;
    const name = this.nameOf(a, seed);
    return this.pastGender.get(name) ?? null;
  }
  genderOf(a: Appearance): Gender {
    const worn = this.carried(a) ?? (a.seed === undefined ? this.byObject.get(a) : undefined);
    if (worn && !differs(a, worn) && !this.turns(a, worn)) { this.open.delete(worn); return worn.who.gender!; }
    const seed = a.seed ?? (a.identity ? (this.byId.get(a.identity) ?? this.lasting.get(a.identity))?.who.seed : undefined) ?? 0;
    const bound = this.sought(a, seed);
    if (bound) return bound;
    const name = this.nameOf(a, seed), found = this.byName.get(name), exact = found && !a.role && roled(found) ? undefined : found, like = this.bySeed.last(seed);
    const had = exact ?? (like && !differs(a, like) ? like : undefined);
    if (had) { this.open.delete(had); return had.who.gender!; }
    const role = outfitFor(a, seed), pick = makeRng(seed, 'model')(), ask = unasked({ ...a, seed, outfit: role });
    const made = !a.model && !a.skin ? bodyForRole(this.stage.wardrobe, a.role, null, pick) : null;
    const chosen = made ? undefined : this.stage.lineup?.pick(ask, role, pick, `${seed}:${role}`);
    const g = this.trade(a, seed) ?? this.shown(a, seed, made ?? (chosen !== undefined ? chosen : this.stage.wardrobe.choose(ask, role, pick)));
    if (a.seed !== undefined) {
      if (this.told.size > REMEMBERED[1]) this.told.delete(this.told.keys().next().value!);
      this.told.add(name);
    }
    return g;
  }
  private trade(a: Appearance, seed: number): Gender | null {
    const W = this.stage.wardrobe;
    return !W.named(a) && oneGenderJob(W, a) ? tradeGender(a, seed) : null;
  }
  private shown(a: Appearance, seed: number, m: Model | null): Gender {
    return appearanceGender(a, seed, (m && shownBy(m)) ?? oldGender(a, seed), femaleShare(outfitFor(a, seed)));
  }
  private stamp(i: Identity) {
    if (i.gender) return;
    i.gender = i.who.gender!;
    const m = this.making;
    this.making = null;
    if (m?.refused) refused.set(i, m.refused);
    if (m?.open && (i.waits === 'post' || i.spare || i.waits === 'crowd')) this.open.add(i);
  }
  private adopt(i: Identity, m: Model | null) {
    const g = m ? shownBy(m) ?? i.gender : oldGender(i.asked, i.who.seed, i.who);
    if (g === i.gender) return;
    i.gender = i.who.gender = g;
    const asked = { ...i.asked, gender: g };
    if (takesUnstated(i.asked)) allowUnstated(asked);
    i.asked = Object.freeze(asked);
    this.byName.moved(i);
    i.form = this.form(i.asked, i.who, m, i.job);
  }
  private settleTrade(i: Identity, job?: string) {
    const g = tradeGender({ ...i.asked, occupation: job ?? i.asked.occupation }, i.who.seed);
    this.open.delete(i);
    if (g === i.gender) return;
    i.gender = i.who.gender = g;
    const asked = { ...i.asked, gender: g };
    if (takesUnstated(i.asked)) allowUnstated(asked);
    i.asked = Object.freeze(asked);
    this.byName.moved(i);
    i.form = this.form(i.asked, i.who, i.form.model, i.job);
  }
  private casting(i: Identity, run: () => void) {
    if (!this.open.has(i)) { run(); return; }
    this.free = i;
    try { run(); } finally { this.free = null; this.open.delete(i); }
  }
  private guard() {
    if (this.guarded) return;
    this.guarded = true;
    const cast = (this as unknown as { cast?: object }).cast;
    if (!cast) return;
    guardCast(cast, (i) => (this.open.has(i) || this.free === i ? null : { gender: i.who.gender!, unstated: takesUnstated(i.who) }), (i, run) => {
      let free = this.open.has(i) || this.free === i;
      const held: (() => void)[] = [];
      let chose = false;
      const out = run((m, job) => {
        chose = true;
        if (free && job && !m.kit && oneGenderPost(this.stage.wardrobe, [job])) {
          free = false;
          this.settleTrade(i, job);
        }
        if (free && this.wearsUniform(i, m, job)) {
          const g = shownBy(m) ?? i.gender;
          if (g !== i.gender) this.adopt(i, m);
          return this.form(i.asked, i.who, m, job);
        }
        const f = this.form(i.asked, i.who, m, job);
        if (f.model !== m) held.push(hold(f));
        return f;
      });
      for (const h of held) h();
      if (chose && this.free !== i && i.waits !== 'post') this.open.delete(i);
      return out;
    });
  }
  private wearsUniform(i: Identity, m: Model, job?: string) {
    const officer = i.asked.outfit === 'police' || isOfficer(i.asked.occupation) || isOfficer(job);
    return !officer || uniformed(m);
  }

  remember(i: Identity): Appearance {
    this.fix(i); this.keep(i);
    this.open.delete(i);
    const name = (i.lasts ??= keep(i.who.seed, i.form));
    this.lasting.set(name, i);
    return { ...i.asked, identity: name };
  }

  change(now: Identity, a: Appearance): Identity {
    this.guard();
    const worn = this.carried(a);
    if (worn) return worn;
    const seed = now.who.seed;
    if (a.seed !== undefined && a.seed !== seed) return this.find(a, () => a.seed!);
    if (isKept(a.identity)) return this.find({ ...a, seed }, () => seed);
    if (!differs(a, now) && !this.turns(a, now)) {
      if (a.role && a.role !== now.asked.role) this.enroll(now, a.role);
      return now;
    }
    const { identity: _, ...want } = a, next: Appearance = { ...want, seed };
    const gender = wantedGender(want) ?? (a.model ? this.namedGender(want) : null) ?? now.who.gender!;
    if (a.seed !== undefined) {
      this.seek(gender);
      const had = this.byName.get(this.nameOf(a, seed));
      this.seek(null);
      if (had) return had;
    }
    const m = now.form.model, role = a.outfit ?? now.asked.outfit;
    const dressed: Appearance = { outfit: role, occupation: now.asked.outfit === role ? now.asked.occupation : undefined, ...Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)) };
    dressed.backpack ??= now.asked.backpack;
    dressed.gender = gender;
    if (roleGender(dressed.occupation) && roleGender(dressed.occupation) !== gender) delete dressed.occupation;
    if (!dressed.role && now.asked.role && now.gender === gender) dressed.role = now.asked.role;
    if (gender === now.gender && takesUnstated(now.who)) allowUnstated(dressed);
    this.open.delete(now);
    if (gender !== now.gender) {
      if (a.seed !== undefined) return this.find({ ...want, gender }, () => seed);
      const j = this.make(dressed, seed);
      if (j.form.model?.kit && a.model === j.form.model.id) this.dressKit(j.form, recolour(defaultLook(j.form.model.kit), a, j.form.model.kit));
      return j;
    }
    const dyed = !!(a.shirt || a.pants);
    if (!a.skin && !a.model && !a.occupation && role === now.asked.outfit) {
      if (!m) return this.make({ ...now.asked, ...dressed, model: undefined }, seed, now.who, { model: null });
      if (dyed && now.form.kit && takesShirt(now.form.kit, a, m.kit!)) return this.make(dressed, seed, now.who, { model: m, kit: recolour(now.form.kit, a, m.kit) });
      if (dyed && canTint(m.tint, a)) return this.make(dressed, seed, now.who, { model: m, tints: { ...now.form.tints, ...tintsFor(m.tint!, a) } });
    }
    if (a.seed !== undefined) {
      this.keeps = gender;
      if (takesUnstated(now.who)) allowUnstated(want);
      try { return this.find(want, () => seed); } finally { this.keeps = null; }
    }
    const i = this.make(dressed, seed, now.who);
    if (i.form.model?.kit && a.model === i.form.model.id) this.dressKit(i.form, recolour(defaultLook(i.form.model.kit), a, i.form.model.kit));
    return i;
  }

  private make(a: Appearance, seed: number, same?: Person, fixed?: Fixed): Identity {
    const id = `${this.mark}.${++this.made}`;
    const name = this.nameOf(a, seed), before = same || fixed ? undefined : this.past.get(name);
    const S = this.stage, pick = makeRng(seed, 'model')(), role = outfitFor(a, seed), key = `${seed}:${role}`;
    const bound = genderOf(same) ?? this.bound(a, seed) ?? (before ? this.pastGender.get(name) ?? (before.model ? shownBy(before.model) : null) : null) ?? this.trade(a, seed);
    const unstated = !wantedGender(a) || takesUnstated(a) || takesUnstated(same) || (!!fixed?.model && !shownBy(fixed.model));
    const old = before && wears(before.model, bound, unstated) ? before : undefined;
    if (fixed && !wears(fixed.model, bound, unstated)) fixed = undefined;
    let first: Model | null = null;
    if (!bound && !fixed && !old) {
      const bare = unasked({ ...a, seed, outfit: role, identity: id });
      const made = !a.model && !a.skin ? bodyForRole(S.wardrobe, a.role, null, pick) : null;
      const chosen = made ? undefined : S.lineup?.pick(bare, role, pick, key);
      first = made ?? (chosen !== undefined ? chosen : S.wardrobe.choose(bare, role, pick));
    }
    const gender = bound ?? this.shown(a, seed, first);
    const ask = clean(old ? { ...a, backpack: old.pack } : a, seed, id, gender);
    const lost = ask.model && !wears(S.wardrobe.named(ask), gender, unstated) ? ask.model : undefined;
    if (lost) delete ask.model;
    if (roleGender(ask.occupation) && roleGender(ask.occupation) !== gender) delete ask.occupation;
    if (unstated) allowUnstated(ask);
    const asked = Object.freeze(ask);
    const who = same ?? { seed, hero: false, base: role, gender };
    if (unstated) allowUnstated(who);
    this.making = { refused: lost, open: !bound && !fixed && !old && !this.told.has(name) };
    let model: Model | null, waits: Identity['waits'] = null, job = old?.job, spare = false;
    if (fixed || old) model = (fixed ?? old)!.model;
    else if (!asked.model && !asked.skin && (model = !bound && first?.roles && bodyFitsRole(first.roles, asked.role) ? first : bodyForRole(S.wardrobe, asked.role, gender, pick))) {
      job = undefined;
      this.making.open = false;
    } else {
      const chosen = bound ? S.lineup?.pick(asked, role, pick, key) : undefined;
      model = !bound ? first : chosen !== undefined ? chosen : this.choose(asked, role, pick);
      const post = role === 'staff' && !asked.occupation && !asked.model && !asked.shirt && !asked.pants && !asked.skin;
      waits = post ? (S.posts ? 'post' : null) : S.lineup?.owns(asked, role, model) ? 'crowd' : null;
      if (this.stands(asked, model)) { job = this.workOf(asked, model!, seed); spare = true; }
      else if (model?.summons && isResponder(model.job) && !S.wardrobe.named(asked)) spare = true;
      else if (role === 'staff' && model && !model.summons && !asked.model && !post && S.wardrobe.kits?.().length) spare = true;
    }
    const form = this.form(asked, who, model, job);
    if (form.model !== model) { model = form.model; if (!model) spare = false; }
    if (old?.kit && model?.kit) this.dressKit(form, old.kit);
    else if (model?.kit && !fixed && !old && a.model === model.id && a.seed === undefined && !a.identity) this.dressKit(form, recolour(defaultLook(model.kit), a, model.kit));
    if (fixed) restore(form, asked, fixed);
    const i: Identity = { id, asked, who, key, pick, r: makeRng(seed, 'motion')(), form, bodies: 0, pinned: false, waits, name, settled: !!(fixed || old) };
    if (job) i.job = job;
    if (spare) i.spare = true;
    this.byId.set(id, i);
    this.byName.set(name, i);
    this.bySeed.set(seed, i);
    if (fixed && isKept(a.identity)) { i.lasts = a.identity; i.pinned = true; this.lasting.set(a.identity, i); }
    this.rest(i);
    return i;
  }

  form(a: Appearance, who: Person, model: Model | null, job?: string): Form {
    const gender = who.gender ?? askedGender(a) ?? this.shown(a, who.seed, model), W = this.stage.wardrobe;
    const given = model;
    if (given) model = allowing(takesUnstated(who) || takesUnstated(a), () => this.fitting(a, who, given, gender, job));
    const officer = !model && isOfficer(job) && !who.hero;
    const look = makeLook({ ...a, gender, role: undefined, ...(officer && { outfit: 'police' as const }) }, who.seed, who);
    const plain = who.hero || model?.role === 'player' || (!!model && W.named(a) === model);
    if (!model) return { look, model, scale: look.height / BASE_HEIGHT, tints: {} };
    const r = makeRng(who.seed, 'motion')(), vary = plain ? 1 : 1 + this.stage.vary * (((r * 7919) % 1) * 2 - 1);
    look.parts = who.hero && a.backpack && !model.backpack ? bit('backpack') : 0;
    look.height = model.height * vary;
    const summons = model.summons?.waiting ? model.summons : null, base = summons ? 1 : this.base(model);
    const f: Form = { look, model, scale: base * vary, tints: model.tint ? tintsFor(model.tint, model.summons ? {} : a, plain ? undefined : makeRng(who.seed, 'tint')()) : {} };
    if (summons) summons.after((ok) => { if (ok) f.scale *= this.base(model); });
    if (model.kit) {
      const role = a.outfit ?? look.outfit;
      this.dressKit(f, who.hero ? defaultLook(model.kit) : job && role === 'staff' && !uniformFor(model.kit, job) ? castWork(model.kit, a, who.seed, job)
        : castKit(model.kit, a, role, who.seed, who.base, { job }));
    }
    return f;
  }
  private choose(a: Appearance, role: Outfit, pick: number) {
    const W = this.stage.wardrobe, g = wantedGender(a), unstated = takesUnstated(a);
    return allowing(unstated, () => {
      const m = W.choose(a, role, pick);
      if (!g || role === 'player' || W.namedFor(a) || (role !== 'police' && !isOfficer(a.occupation))) return m;
      return m && this.dressed(a, m, role) ? m : officerOf(W, a, g, pick);
    });
  }
  private dressed(a: Appearance, m: Model, role: string, job?: string) {
    return uniformed(m) || !!m.summons || (this.stage.wardrobe.named(a) === m && !isOfficer(job)) || (role === 'police' && !!m.kit && !!a.occupation && !isOfficer(a.occupation) && !!workUniform(m.kit, a.occupation));
  }
  private fitting(a: Appearance, who: Person, model: Model, gender: Gender, job?: string): Model | null {
    const W = this.stage.wardrobe, unstated = takesUnstated(who) || takesUnstated(a), ok = wears(model, gender, unstated);
    const role = a.outfit ?? who.base;
    const officer = !who.hero && role !== 'player' && (role === 'police' || isOfficer(a.occupation) || isOfficer(job));
    const dressed = !officer || this.dressed(a, model, role, job);
    if (ok && (dressed || (model.roles && bodyFitsRole(model.roles, a.role)))) return model;
    const ask: Appearance = { ...a, gender, model: undefined }, pick = makeRng(who.seed, 'model')();
    if (unstated) allowUnstated(ask);
    const made = !a.skin && !who.hero ? bodyForRole(W, a.role, gender, pick) : null;
    if (made) return made;
    if (officer) return officerOf(W, ask, gender, pick);
    if (model.summons) return W.crew(model.job, gender)[0] ?? W.choose(ask, role, pick);
    if (model.kit) {
      const kits = W.kits(gender);
      return kits.find((k) => job && workUniform(k.kit!, job)) ?? kits[0] ?? W.choose(ask, role, pick);
    }
    if (role === 'staff') return (job ? W.fitting([job], false, gender)[0] : undefined) ?? W.choose({ ...ask, occupation: a.occupation ?? job }, role, pick);
    const chosen = this.stage.lineup?.pick(ask, role, pick, `${who.seed}:${role}`);
    return chosen !== undefined ? chosen : W.choose(ask, role, pick);
  }
  private base(model: Model) {
    let base = this.scales.get(model);
    if (base === undefined) this.scales.set(model, (base = model.scale));
    return base;
  }
  forsake(i: Identity) {
    if (i.form.model?.summons?.state !== 'lost') return;
    this.open.delete(i);
    const S = this.stage, role = i.asked.outfit!, chosen = S.lineup?.pick(i.asked, role, i.pick, i.key);
    const to = chosen !== undefined ? chosen : this.choose(i.asked, role, i.pick);
    if (this.stands(i.asked, to)) i.job = this.workOf(i.asked, to!, i.who.seed);
    i.form = this.form(i.asked, i.who, to, i.job);
  }
  private stands(a: Appearance, model: Model | null) {
    return a.outfit === 'staff' && !!model?.kit && !this.stage.wardrobe.named(a) && (!!a.occupation || !hasUniform(model.kit, a));
  }
  private workOf(a: Appearance, model: Model, seed: number) {
    if (a.occupation) return workUniform(model.kit!, a.occupation)?.name ?? norm(a.occupation)!;
    return a.shirt || a.pants ? 'staff' : ['worker', 'professor', 'clerk', 'truck_driver'][Math.floor(makeRng(seed, 'work')() * 4) % 4];
  }
  private dressKit(f: Form, kit: KitLook) {
    if (!f.model?.kit || !wearableKit(f.model.kit, kit)) return;
    f.kit = kit;
    if (f.model?.tint) for (const c of f.model.tint.channels) { const v = kit.colours[c.garment]; if (v) f.tints[c.garment] = v; }
  }

  appear(i: Identity, slot: number, x: number, z: number, anim: string, body: THREE.Object3D | undefined, spot: () => Spot | null) {
    const S = this.stage, role = i.asked.outfit!, was = i.form.model;
    if (i.waits === 'crowd') {
      this.open.delete(i);
      const to = S.lineup!.place(slot, i.asked, role, i.pick, i.key, was!, x, z, spot);
      this.settle(i, to);
      const kit = to.kit;
      if (kit) {
        const first = i.form.kit!;
        const key = `${i.key}:${!!i.asked.shirt}:${!!i.asked.pants}:${i.asked.backpack}`;
        this.dressKit(i.form, S.lineup!.combine(slot, key, to, x, z, (v) => (v ? castKit(kit, i.asked, role, i.who.seed, i.who.base, { variant: v }) : first)));
      }
      return;
    }
    if (i.waits === 'post') this.dress(i, S.posts?.(x, z, anim, body) ?? null, this.crew.near(i.key, x, z));
    else if (was && this.counted(i)) S.lineup!.join(slot, i.key, was, spot, i.form.kit);
    if (role !== 'staff') return;
    if (i.spare) { const near = this.crew.near(i.key, x, z); this.casting(i, () => this.part(i, !near.length && i.form.model?.summons ? this.crew.lately(i.key) : near)); }
    this.open.delete(i);
    this.staffed(i, slot, spot);
  }
  staffed(i: Identity, slot: number, spot: () => Spot | null) {
    if (i.asked.outfit === 'staff' && i.form.model) this.crew.join(slot, i.key, () => i.form, spot, () => i.bodies > 0);
  }
  private part(i: Identity, near: ReturnType<Crew['near']>) {
    i.spare = false; i.settled = true;
    const m = i.form.model, job = i.job;
    if (!m || !near.length) return;
    allowing(takesUnstated(i.who), () => this.partFrom(i, m, job, near));
  }
  private partFrom(i: Identity, m: Model, job: string | undefined, near: ReturnType<Crew['near']>) {
    const g = this.free === i ? undefined : i.who.gender, unstated = takesUnstated(i.who);
    if (m.kit) {
      const kits = wearable(this.stage.wardrobe.kits(), g).filter((k) => !job || !!workUniform(k.kit!, job) === !!workUniform(m.kit!, job));
      const to = rarest(kits.filter((k) => job || hasUniform(k.kit!, i.asked)), m, near);
      if (to !== m) { if (!g) this.adopt(i, to); i.form = this.form(i.asked, i.who, to, job); }
      this.dressKit(i.form, unlike(to, i.form.kit!, near, (variant) => (job && !uniformFor(to.kit!, job) ? castWork(to.kit!, i.asked, i.who.seed, job, variant)
        : castKit(to.kit!, i.asked, 'staff', i.who.seed, i.who.base, { job, variant }))));
    } else if (m.summons) {
      const to = rarest(wearable(this.stage.wardrobe.crew(m.job, g), g, unstated), m, near);
      if (to !== m) { if (!g) this.adopt(i, to); i.form = this.form(i.asked, i.who, to, job); }
    } else if (twinned(m, near)) {
      const W = this.stage.wardrobe, ask = i.asked.occupation, alike = ask ? W.fitting([norm(ask)!], true, g).filter((o) => wears(o, g, unstated) && !twinned(o, near) && dyeable(o, i.asked, 'staff')) : [];
      const to = alike[Math.floor(((i.pick * 7919) % 1) * alike.length)];
      if (to) { if (!g) this.adopt(i, to); i.form = this.form(i.asked, i.who, to); return; }
      const k = W.kitStaff((i.pick * 104729) % 1, 0, g ? i.asked : unasked(i.asked));
      if (!k || isOfficer(ask)) return;
      i.job = ask ? norm(ask)! : m.job || 'staff';
      if (!g) this.adopt(i, k);
      i.form = this.form(i.asked, i.who, k, i.job);
      this.part(i, near);
    }
  }
  fix(i: Identity) { i.spare = false; if (i.waits) this.settle(i, i.form.model); }
  private dress(i: Identity, post: Post, near: ReturnType<Crew['near']> = []) {
    const W = this.stage.wardrobe, kits = post ? W.kits() : [];
    const crew = post ? post.jobs.map((j) => W.crew?.(j) ?? []).find((l) => l.length) : undefined;
    if (post && this.open.has(i) && oneGenderPost(W, post.jobs, post.mixed)) this.settleTrade(i, post.jobs[0]);
    allowing(takesUnstated(i.who), () => this.casting(i, () => this.dressFor(i, post, near, kits, crew)));
  }
  private dressFor(i: Identity, post: Post, near: ReturnType<Crew['near']>, all: Model[], first: Model[] | undefined) {
    const W = this.stage.wardrobe, g = this.free === i ? undefined : i.who.gender, unstated = takesUnstated(i.who);
    const kits = wearable(all, g);
    const crew = first && post ? post.jobs.map((j) => wearable(W.crew?.(j, g) ?? [], g, unstated)).find((l) => l.length) : undefined;
    if (crew) {
      const m = rarest(crew, crew[Math.floor(i.pick * crew.length) % crew.length], near);
      i.waits = null; i.settled = true; i.spare = false; i.job = m.job;
      if (!g) this.adopt(i, m);
      i.form = this.form(i.asked, i.who, m, i.job);
      return;
    }
    if (kits.length) {
      const jobs = post!.jobs.filter((j) => kits.some((m) => uniformFor(m.kit!, j)));
      const cab = post!.cab && kits.some((m) => workUniform(m.kit!, post!.cab!)) ? post!.cab : undefined;
      const job = (post!.mixed ? jobs[Math.floor(i.pick * jobs.length) % Math.max(1, jobs.length)] : jobs[0]) ?? cab;
      if (job) { this.enlist(i, job, kits, near); return; }
    }
    if (g && post && !post.mixed && isOfficer(post.jobs[0]) && i.asked.outfit === 'staff') {
      i.job = 'police'; i.spare = false; i.waits = null; i.settled = true;
      i.form = this.form(i.asked, i.who, officerOf(W, i.asked, g, i.pick), 'police');
      return;
    }
    const want = post ? W.post(post.jobs, i.pick, post.mixed, g) : undefined;
    if (kits.length && want !== undefined) {
      const least = post!.cab ? 0.9 : 0;
      const free = want && !want.kit && twinned(want, near, least) ? W.fitting(post!.jobs, post!.mixed, g).filter((m) => wears(m, g, unstated) && !twinned(m, near, least) && (!post!.mixed || !W.streetStaff || W.streetStaff(m))) : null;
      const to = free ? free[Math.floor(((i.pick * 7919) % 1) * free.length)] ?? kits[Math.floor(((i.pick * 104729) % 1) * kits.length) % kits.length] : want;
      if (to?.kit) {
        const work = post!.cab ?? (post!.mixed ? post!.jobs[Math.floor(((i.pick * 3571) % 1) * post!.jobs.length) % Math.max(1, post!.jobs.length)] : post!.jobs[0]) ?? 'staff';
        i.waits = null; i.settled = true; i.job = norm(work);
        if (!g) this.adopt(i, to);
        i.form = this.form(i.asked, i.who, to, i.job);
        this.part(i, near);
        return;
      }
      i.job = undefined; i.spare = false;
      this.settle(i, to);
      return;
    }
    if (kits.length && i.form.model?.kit && !i.job) i.spare = true;
    if (want && W.kitless && twinned(want, near)) {
      const to = rarest(wearable(W.spareStaff(g ? { gender: g } : {}, post!.jobs), g, unstated), want, near);
      this.settle(i, to);
      return;
    }
    this.settle(i, want === undefined ? i.form.model : want);
  }
  private enlist(i: Identity, job: string, kits: Model[], near: ReturnType<Crew['near']> = []) {
    const fit = kits.filter((m) => workUniform(m.kit!, job)), m = fit[Math.floor(i.pick * fit.length) % fit.length];
    i.waits = null; i.settled = true; i.job = norm(job);
    if (this.free === i) this.adopt(i, m);
    i.form = this.form(i.asked, i.who, m, i.job);
    if (i.asked.outfit === 'staff') this.part(i, near);
  }
  private settle(i: Identity, to: Model | null) {
    i.waits = null; i.settled = true;
    if (this.free === i && to !== i.form.model) this.adopt(i, to);
    if (to !== i.form.model) i.form = this.form(i.asked, i.who, to);
  }
  private counted(i: Identity) { return i.asked.outfit !== 'staff' && !!this.stage.lineup?.owns(i.asked, i.asked.outfit!, i.form.model); }
  expected(i: Identity) { return !!i.waits || this.counted(i) || (i.asked.outfit === 'staff' && !!i.form.model && (this.stage.wardrobe.kits?.().length > 0 || !!this.stage.wardrobe.kitless || !!i.form.model.summons)); }
  leave(slot: number) { this.crew.drop(slot); }

  carry(a: Appearance, fresh: () => number, lasting = false): Appearance {
    const i = this.find(a, fresh);
    this.keep(i);
    const out = lasting ? this.remember(i) : this.slip(i);
    if (a.worn === 'cape') out.worn = a.worn;
    return out;
  }
  slip(i: Identity): Appearance {
    this.open.delete(i);
    const out = { ...i.asked };
    out.identity = this.idOf(i);
    return out;
  }

  driver(vehicle: object, usual: Appearance, fresh: () => number, replace = false): Appearance {
    let i = this.drivers.get(vehicle);
    if (i && !replace && !this.byId.has(i.id)) { usual = i.asked; i = undefined; }
    if (!i || replace) {
      const made = this.made;
      i = this.find(askedDriver(usual), fresh); this.keep(i);
      if (made === this.made) this.open.delete(i);
      this.driving(i, vehicle);
      const kind = (vehicle as { kind?: string }).kind;
      const cab = kind ? this.stage.cab?.(kind) : undefined;
      const rescues = !!cab?.jobs.some(isResponder) && i.waits === 'crowd' && !i.bodies && !i.asked.occupation && !i.asked.model && cab.jobs.some((j) => this.stage.wardrobe.crew?.(j).length);
      if (i.waits === 'post' && kind && this.stage.cab) {
        this.dress(i, cab && !cab.jobs.length && this.stage.wardrobe.kits().some((m) => uniformFor(m.kit!, 'driver')?.name === 'driver') ? { jobs: ['driver'], cab: cab.cab } : cab ?? null, this.crew.lately(i.key));
        this.crew.drove(i.key, i.form);
      } else if (rescues) {
        this.dress(i, cab!, this.crew.lately(i.key));
        this.crew.drove(i.key, i.form);
      } else if (i.waits === 'crowd' && kind && this.stage.cab && !i.bodies) {
        const kits = wearable(this.stage.wardrobe.kits(), this.open.has(i) ? undefined : i.gender), job = kits.length ? this.stage.cab(kind)?.jobs.find((j) => kits.some((m) => uniformFor(m.kit!, j))) : undefined;
        if (job) { const d = i; this.casting(d, () => this.enlist(d, job, kits)); }
      }
      this.drivers.set(vehicle, i);
    }
    let out = this.seats.get(vehicle);
    if (!out || out.identity !== this.idOf(i)) { this.seats.set(vehicle, (out = this.slip(i))); this.seatOf.set(out, vehicle); }
    return out;
  }
  private driving(i: Identity, vehicle: object) {
    if (this.open.has(i) || i.waits !== 'crowd' || i.bodies) return;
    const kind = (vehicle as { kind?: string }).kind, cab = kind ? this.stage.cab?.(kind) : undefined, W = this.stage.wardrobe;
    if (!cab?.jobs.some(isResponder) || !cab.jobs.some((j) => W.crew?.(j).length)) return;
    if (!cab.jobs.some((j) => allowing(takesUnstated(i.who), () => W.crew(j, i.gender)).length)) this.settle(i, i.form.model);
  }
  static {
    const P = Identities.prototype, find = P.find, carried = P.carried, revive = P.revive, fix = P.fix;
    P.find = function (a, fresh) {
      this.guard();
      const was = this.byName.want, bare = this.byName.bare;
      this.seek(a.seed === undefined ? null : this.sought(a, a.seed));
      this.byName.bare = !a.role && !a.identity;
      try {
        const k = a.role && a.seed !== undefined && !a.identity ? `${this.nameOf(a, a.seed)}|${a.role}|${this.byName.want ?? ''}` : null;
        const had = k ? this.roled.get(k) : undefined;
        if (had) return had;
        const i = find.call(this, a, fresh);
        if (k && roled(i) && a.role === i.asked.role) this.roled.set(k, i);
        if (!a.role || a.role === i.asked.role) return i;
        const m = i.form.model, made = !a.model && !a.skin && bodyForRole(this.stage.wardrobe, a.role, i.who.gender!, i.pick);
        if (made && !(m?.roles && bodyFitsRole(m.roles, a.role))) {
          const j = this.make(a, i.who.seed);
          if (k) this.roled.set(k, j);
          return j;
        }
        this.enroll(i, a.role);
        return i;
      } finally { this.seek(was); this.byName.bare = bare; }
    };
    P.carried = function (a) {
      const i = carried.call(this, a);
      if (!i || this.turns(a, i)) return undefined;
      if (a.role && a.role !== i.asked.role) this.enroll(i, a.role);
      return i;
    };
    P.revive = function (a, seed) {
      const g = a.identity ? this.bound(a, seed) : null;
      if (!g || !isKept(a.identity)) return revive.call(this, a, seed);
      const had = this.lasting.get(a.identity), ask = { ...a, gender: g };
      const i = revive.call(this, ask, seed);
      if (!i || i.lasts !== a.identity) return i;
      const m = i.form.model, saved = this.saved.gender(a, seed);
      if (saved === g && wears(m, g, true) && (!had || had === i)) return i;
      if (had) this.lasting.set(a.identity, had); else this.lasting.delete(a.identity);
      i.lasts = keep(seed, i.form);
      this.lasting.set(i.lasts, i);
      return i;
    };
    P.fix = function (i) { fix.call(this, i); this.open.delete(i); };
  }
  idOf(i: Identity) { return i.lasts ?? i.id; }
  steering(a: Appearance) { return this.seatOf.get(a); }

  hold(i: Identity) { i.bodies++; this.idle[+i.pinned].delete(i); }
  drop(i: Identity) { if (--i.bodies <= 0) { i.bodies = 0; this.rest(i); } }
  private keep(i: Identity) {
    if (i.pinned) return;
    this.idle[0].delete(i); i.pinned = true;
    if (!i.bodies) this.rest(i);
  }
  private rest(i: Identity) {
    const k = +i.pinned, list = this.idle[k];
    list.add(i);
    if (list.size <= REMEMBERED[k]) return;
    const old = list.values().next().value!;
    this.byName.forget(old);
    if (old.settled && this.byName.get(old.name) === old) this.pastGender.set(old.name, old.gender!);
    list.delete(old); this.byId.delete(old.id);
    if (this.byName.get(old.name) === old) {
      this.byName.delete(old.name);
      if (old.settled) this.past.set(old.name, { model: old.form.model, pack: old.asked.backpack, kit: old.form.kit, job: old.job });
    }
    if (this.bySeed.get(old.who.seed) === old) this.bySeed.delete(old.who.seed);
  }
}
