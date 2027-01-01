import type * as THREE from 'three/webgpu';
import { makeRng } from '../../../core/load.ts';
import type { Appearance } from '../api.ts';
import { dyeable, type Model, type Wardrobe } from '../authored.ts';
import { isKept, keep, restore, Saved, type Fixed } from '../lanes/mix/kept.ts';
import type { Lineup, Spot } from '../crowds/lineup.ts';
import type { KitLook } from '../kit/format.ts';
import { castKit, defaultLook, recolour, takesShirt, uniformFor } from '../kit/cast.ts';
import { bit, makeLook, outfitOf, type Look, type Person } from '../looks.ts';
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
  const b = i.asked, m = i.form.model;
  for (const k of TRAITS) {
    const v = a[k];
    if (!v || v === b[k]) continue;
    if (k === 'model' && !b.model && !i.waits && m?.id === v) continue;
    if (k === 'occupation' && !b.occupation && !i.waits && m?.job && m.job === norm(v)) continue;
    if (k === 'occupation' && !b.occupation && !i.waits && i.job && i.job === norm(v)) continue;
    return true;
  }
  return false;
}

function clean(a: Appearance, seed: number, id: string): Appearance {
  const out: Appearance = { seed, outfit: outfitFor(a, seed) };
  for (const k of ['shirt', 'pants', 'skin', 'model', 'occupation'] as const) if (a[k]) out[k] = a[k];
  if (a.backpack !== undefined) out.backpack = a.backpack;
  out.identity = id;
  return out;
}

export class Identities {
  private stage: Stage;
  private byId = new Map<string, Identity>();
  private byName = new Map<string, Identity>();
  private bySeed = new Map<number, Identity>();
  private byObject = new WeakMap<Appearance, Identity>();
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
      if (before && !differs(a, before)) {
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

  remember(i: Identity): Appearance {
    this.fix(i); this.keep(i);
    const name = (i.lasts ??= keep(i.who.seed, i.form));
    this.lasting.set(name, i);
    return { ...i.asked, identity: name };
  }

  change(now: Identity, a: Appearance): Identity {
    const worn = this.carried(a);
    if (worn) return worn;
    const seed = now.who.seed;
    if (a.seed !== undefined && a.seed !== seed) return this.find(a, () => a.seed!);
    if (isKept(a.identity)) return this.find({ ...a, seed }, () => seed);
    if (!differs(a, now)) return now;
    const { identity: _, ...want } = a, next: Appearance = { ...want, seed };
    if (a.seed !== undefined) { const had = this.byName.get(this.nameOf(a, seed)); if (had) return had; }
    const m = now.form.model, role = a.outfit ?? now.asked.outfit;
    const dressed: Appearance = { outfit: role, occupation: now.asked.outfit === role ? now.asked.occupation : undefined, ...Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)) };
    dressed.backpack ??= now.asked.backpack;
    const dyed = !!(a.shirt || a.pants);
    if (!a.skin && !a.model && !a.occupation && role === now.asked.outfit) {
      if (!m) return this.make({ ...now.asked, ...dressed, model: undefined }, seed, now.who, { model: null });
      if (dyed && now.form.kit && takesShirt(now.form.kit, a, m.kit!)) return this.make(dressed, seed, now.who, { model: m, kit: recolour(now.form.kit, a, m.kit) });
      if (dyed && canTint(m.tint, a)) return this.make(dressed, seed, now.who, { model: m, tints: { ...now.form.tints, ...tintsFor(m.tint!, a) } });
    }
    if (a.seed !== undefined) return this.find(want, () => seed);
    const i = this.make(dressed, seed, now.who);
    if (i.form.model?.kit && a.model === i.form.model.id) this.dressKit(i.form, recolour(defaultLook(i.form.model.kit), a, i.form.model.kit));
    return i;
  }

  private make(a: Appearance, seed: number, same?: Person, fixed?: Fixed): Identity {
    const id = `${this.mark}.${++this.made}`;
    const name = this.nameOf(a, seed), old = same || fixed ? undefined : this.past.get(name);
    const asked = Object.freeze(clean(old ? { ...a, backpack: old.pack } : a, seed, id)), role = asked.outfit!;
    const who = same ?? { seed, hero: false, base: role };
    const pick = makeRng(seed, 'model')(), key = `${seed}:${role}`, S = this.stage;
    let model: Model | null, waits: Identity['waits'] = null, job = old?.job, spare = false;
    if (fixed || old) model = (fixed ?? old)!.model;
    else {
      const chosen = S.lineup?.pick(asked, role, pick, key);
      model = chosen !== undefined ? chosen : S.wardrobe.choose(asked, role, pick);
      const post = role === 'staff' && !asked.occupation && !asked.model && !asked.shirt && !asked.pants && !asked.skin;
      waits = post ? (S.posts ? 'post' : null) : S.lineup?.owns(asked, role, model) ? 'crowd' : null;
      if (this.stands(asked, model)) { job = this.workOf(asked, model!, seed); spare = true; }
      else if (model?.summons && isResponder(model.job) && !S.wardrobe.named(asked)) spare = true;
      else if (role === 'staff' && model && !model.summons && !asked.model && !post && S.wardrobe.kits?.().length) spare = true;
    }
    const form = this.form(asked, who, model, job);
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
    const look = makeLook(a, who.seed, who), plain = who.hero || model?.role === 'player' || !!this.stage.wardrobe.named(a);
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
      look.female = model.kit.family === 'f';
    }
    return f;
  }
  private base(model: Model) {
    let base = this.scales.get(model);
    if (base === undefined) this.scales.set(model, (base = model.scale));
    return base;
  }
  forsake(i: Identity) {
    if (i.form.model?.summons?.state !== 'lost') return;
    const S = this.stage, role = i.asked.outfit!, chosen = S.lineup?.pick(i.asked, role, i.pick, i.key);
    const to = chosen !== undefined ? chosen : S.wardrobe.choose(i.asked, role, i.pick);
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
    f.kit = kit;
    if (f.model?.tint) for (const c of f.model.tint.channels) { const v = kit.colours[c.garment]; if (v) f.tints[c.garment] = v; }
  }

  appear(i: Identity, slot: number, x: number, z: number, anim: string, body: THREE.Object3D | undefined, spot: () => Spot | null) {
    const S = this.stage, role = i.asked.outfit!, was = i.form.model;
    if (i.waits === 'crowd') {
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
    if (i.spare) { const near = this.crew.near(i.key, x, z); this.part(i, !near.length && i.form.model?.summons ? this.crew.lately(i.key) : near); }
    this.staffed(i, slot, spot);
  }
  staffed(i: Identity, slot: number, spot: () => Spot | null) {
    if (i.asked.outfit === 'staff' && i.form.model) this.crew.join(slot, i.key, () => i.form, spot, () => i.bodies > 0);
  }
  private part(i: Identity, near: ReturnType<Crew['near']>) {
    i.spare = false; i.settled = true;
    const m = i.form.model, job = i.job;
    if (!m || !near.length) return;
    if (m.kit) {
      const kits = this.stage.wardrobe.kits().filter((k) => !job || !!workUniform(k.kit!, job) === !!workUniform(m.kit!, job));
      const to = rarest(kits.filter((k) => job || hasUniform(k.kit!, i.asked)), m, near);
      if (to !== m) i.form = this.form(i.asked, i.who, to, job);
      this.dressKit(i.form, unlike(to, i.form.kit!, near, (variant) => (job && !uniformFor(to.kit!, job) ? castWork(to.kit!, i.asked, i.who.seed, job, variant)
        : castKit(to.kit!, i.asked, 'staff', i.who.seed, i.who.base, { job, variant }))));
    } else if (m.summons) {
      const to = rarest(this.stage.wardrobe.crew(m.job), m, near);
      if (to !== m) i.form = this.form(i.asked, i.who, to, job);
    } else if (twinned(m, near)) {
      const W = this.stage.wardrobe, ask = i.asked.occupation, alike = ask ? W.fitting([norm(ask)!], true).filter((o) => !twinned(o, near) && dyeable(o, i.asked, 'staff')) : [];
      const to = alike[Math.floor(((i.pick * 7919) % 1) * alike.length)];
      if (to) { i.form = this.form(i.asked, i.who, to); return; }
      const k = W.kitStaff((i.pick * 104729) % 1, 0, i.asked);
      i.job = ask ? norm(ask)! : m.job || 'staff';
      i.form = this.form(i.asked, i.who, k, i.job);
      this.part(i, near);
    }
  }
  fix(i: Identity) { i.spare = false; if (i.waits) this.settle(i, i.form.model); }
  private dress(i: Identity, post: Post, near: ReturnType<Crew['near']> = []) {
    const W = this.stage.wardrobe, kits = post ? W.kits() : [];
    const crew = post ? post.jobs.map((j) => W.crew?.(j) ?? []).find((l) => l.length) : undefined;
    if (crew) {
      const m = rarest(crew, crew[Math.floor(i.pick * crew.length) % crew.length], near);
      i.waits = null; i.settled = true; i.spare = false; i.job = m.job;
      i.form = this.form(i.asked, i.who, m, i.job);
      return;
    }
    if (kits.length) {
      const jobs = post!.jobs.filter((j) => kits.some((m) => uniformFor(m.kit!, j)));
      const cab = post!.cab && kits.some((m) => workUniform(m.kit!, post!.cab!)) ? post!.cab : undefined;
      const job = (post!.mixed ? jobs[Math.floor(i.pick * jobs.length) % Math.max(1, jobs.length)] : jobs[0]) ?? cab;
      if (job) { this.enlist(i, job, kits, near); return; }
    }
    const want = post ? W.post(post.jobs, i.pick, post.mixed) : undefined;
    if (kits.length && want !== undefined) {
      const least = post!.cab ? 0.9 : 0;
      const free = want && !want.kit && twinned(want, near, least) ? W.fitting(post!.jobs, post!.mixed).filter((m) => !twinned(m, near, least) && (!post!.mixed || !W.streetStaff || W.streetStaff(m))) : null;
      const to = free ? free[Math.floor(((i.pick * 7919) % 1) * free.length)] ?? kits[Math.floor(((i.pick * 104729) % 1) * kits.length) % kits.length] : want;
      if (to?.kit) {
        const work = post!.cab ?? (post!.mixed ? post!.jobs[Math.floor(((i.pick * 3571) % 1) * post!.jobs.length) % Math.max(1, post!.jobs.length)] : post!.jobs[0]) ?? 'staff';
        i.waits = null; i.settled = true; i.job = norm(work);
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
      const to = rarest(W.spareStaff({}, post!.jobs), want, near);
      this.settle(i, to);
      return;
    }
    this.settle(i, want === undefined ? i.form.model : want);
  }
  private enlist(i: Identity, job: string, kits: Model[], near: ReturnType<Crew['near']> = []) {
    const fit = kits.filter((m) => workUniform(m.kit!, job)), m = fit[Math.floor(i.pick * fit.length) % fit.length];
    i.waits = null; i.settled = true; i.job = norm(job);
    i.form = this.form(i.asked, i.who, m, i.job);
    if (i.asked.outfit === 'staff') this.part(i, near);
  }
  private settle(i: Identity, to: Model | null) {
    i.waits = null; i.settled = true;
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
    const out = { ...i.asked };
    out.identity = this.idOf(i);
    return out;
  }

  driver(vehicle: object, usual: Appearance, fresh: () => number, replace = false): Appearance {
    let i = this.drivers.get(vehicle);
    if (i && !replace && !this.byId.has(i.id)) { usual = i.asked; i = undefined; }
    if (!i || replace) {
      i = this.find(usual, fresh); this.keep(i);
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
        const kits = this.stage.wardrobe.kits(), job = kits.length ? this.stage.cab(kind)?.jobs.find((j) => kits.some((m) => uniformFor(m.kit!, j))) : undefined;
        if (job) this.enlist(i, job, kits);
      }
      this.drivers.set(vehicle, i);
    }
    let out = this.seats.get(vehicle);
    if (!out || out.identity !== this.idOf(i)) { this.seats.set(vehicle, (out = this.slip(i))); this.seatOf.set(out, vehicle); }
    return out;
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
    list.delete(old); this.byId.delete(old.id);
    if (this.byName.get(old.name) === old) {
      this.byName.delete(old.name);
      if (old.settled) this.past.set(old.name, { model: old.form.model, pack: old.asked.backpack, kit: old.form.kit, job: old.job });
    }
    if (this.bySeed.get(old.who.seed) === old) this.bySeed.delete(old.who.seed);
  }
}
