import { planOwned, type AssetEntry, type Assets } from '../../core/assets.ts';
import { Backoff, STALLED, recovery, watchdog } from '../../core/recovery.ts';
import { vehicleTexels } from './climb/bold/texels.ts';
import { skinPlanner } from './drive-skins/share.ts';
import type { VehicleKind } from './api.ts';
import { borrow } from './cabby-fleet/body.ts';
import { looksOf } from './cabby-fleet/retired.ts';
import type { OwnFirst } from './popin/gaps-first.ts';
import { chooseFleet, isElectric, isRare, isShared, KIND_OF, loadAsset, matchAssets, ownCar, release, seasonOf, specOf, textureMB, type Role, type Source } from './assets.ts';
import { openBus } from './entry-seats/busdoorway.ts';
import { Grading } from './grade.ts';
import type { Shelf } from './memcap/shelf.ts';
import { drawShare, type Draw } from './mix.ts';
import type { WalkShare } from './hillclimb/ppwalkcars-share.ts';
import { drawModel, type Model, type Part } from './model.ts';
import { packLater } from './packed.ts';
import type { DetailGate } from './popin/detail-gate.ts';
import { withShells } from './shell-ahead.ts';
import type { SkinPixels } from './skin-pixels.ts';
import { simplifierReady } from './simplify.ts';
import { KINDS } from './specs.ts';
import { StandIns } from './standins.ts';
import type { Pool } from './uses.ts';

const FIRST: Role[] = ['sedan', 'suv', 'hatchback', 'pickup', 'van', 'sports', 'bike', 'bus', 'articulated', 'cutaway'];
const LATER: Role[] = ['bus', 'police', 'scooter', 'truck', 'moped', 'cart', 'plow', 'foodtruck', 'coach', 'school', 'ambulance', 'firetruck'];
const AREA = 700;
const FLEET_TURN = 240;
const FOOD_SHARE = 0.03;
const EXCUSED = 4;
interface Flight { at: number; stalled: boolean; again: boolean; open: number; slotted: boolean; ask: () => void }
const isFleet = (r: Role) => r === 'bus' || r === 'articulated';

const SUITS: Record<Pool, [(m: Model) => boolean, number]> = {
  private: [(m) => !m.rare, 1], fuel: [(m) => !m.rare && !m.electric, 1], work: [(m) => !!m.utility, 0.7], shared: [(m) => !!m.shared, 1], own: [(m) => !m.shared, 0.85],
};

const isKind = (r: Role): r is VehicleKind => KIND_OF[r] === r;
const pause = () => new Promise((r) => setTimeout(r, 30));

export class Garage {
  readonly sets = new Map<Role, Model[]>();
  packs = false;
  private assets: Assets;
  gate: DetailGate | null = null;
  private src: Source;
  private variants: number;
  private budget: number;
  private drop: (parts: Part[]) => void;
  first: OwnFirst | null = null;
  private arrived: (role: Role) => void;
  private loaded = new Map<string, Model>();
  private standIns = new StandIns();
  private later: Role[] = [];
  private busy = false;
  private streaming = 0;
  private guess: number;
  private area = 0;
  private shift = 0;
  private shiftAt = FLEET_TURN;
  private cell: [number, number] | null = null;
  private turn = 0;
  private loading: Role | null = null;
  private known = new Map<Role, boolean>();
  private season = 'summer';
  private all: AssetEntry[] | null = null;
  private grading = new Grading([]);
  private current: AssetEntry[] = [];
  private electricShare = new Map<Role, number>();
  private mix = new Map<Role, Draw<Model>[]>();
  private asked = new Map<string, Promise<void>>();
  private failed = new Backoff();
  private short = new Backoff();
  private unrefined = new Backoff();
  private lost = new Set<string>();
  private flights = new Map<Model, Flight>();
  private watched = new WeakSet<Model>();
  private since = new Map<string, number>();
  private passed = new Set<string>();
  private lagging = new Set<{ at: number }>();
  private regained = new Set<Role>();
  private kept = new Set<string>();
  private pixels: Pick<SkinPixels, 'adopt' | 'drop'> | null = null;
  walkShare: WalkShare | null = null;
  private own: { kind: VehicleKind; id: string } | null = null;

  constructor(assets: Assets, variants: number, budget: number, maxTex: number, drop: (parts: Part[]) => void, arrived: (role: Role) => void) {
    planOwned('vehicles', skinPlanner(vehicleTexels));
    this.assets = assets; this.variants = variants; this.budget = budget; this.guess = (maxTex * maxTex * 16) / 1e6; this.drop = drop; this.arrived = arrived;
    this.src = {
      owned: true, maxTex,
      texture: (p, s) => assets.texture(p, s),
      gltf: (id, lod = 0) => this.file(id, lod, false),
    };
  }

  manage(pixels: Pick<SkinPixels, 'adopt' | 'drop'> | null) {
    this.pixels = pixels;
    if (!pixels) return;
    this.src.gltf = (id, lod = 0) => this.file(id, lod, true);
  }

  private async file(id: string, lod: number, again: boolean) {
    const g = await (again ? this.assets.owned(id, lod, true) : this.assets.owned(id, lod));
    if (!g) this.lost.add(id);
    return g;
  }

  has(role: Role) {
    let yes = this.known.get(role);
    if (yes === undefined) this.known.set(role, (yes = matchAssets(this.pool(), role).length > 0));
    return yes;
  }

  private pool() {
    if (!this.all) {
      this.all = [...this.assets.entries.values()].filter((e) => e.category === 'vehicles');
      this.grading = new Grading(this.all);
      this.sift();
    }
    return this.current;
  }

  private sift() { this.known.clear(); this.current = this.grading.kept.filter((e) => (seasonOf(e) ?? this.season) === this.season); }

  setSeason(season: string) {
    this.pool();
    if (season === this.season) return;
    this.season = season; this.sift();
    if (!this.cell) return;
    const roles = [...FIRST, ...LATER.filter((r) => !FIRST.includes(r))].filter((r) => matchAssets(this.all!, r).some((e) => seasonOf(e)));
    if (!roles.length) return;
    this.turn++;
    if (this.loading) this.later.unshift(this.loading);
    for (const r of roles) {
      this.mix.delete(r);
      const left = this.sets.get(r)?.filter((m) => (m.season ?? season) === season);
      if (left) { if (left.length) this.sets.set(r, left); else this.sets.delete(r); }
      if (!this.later.includes(r)) this.later.unshift(r);
    }
    this.pump();
  }

  async boot(x: number, z: number) {
    this.enter(x, z);
    this.pool();
    const own = (this.own = ownCar(this.all!));
    await Promise.all([simplifierReady, own && this.fetchOwn(own.kind, own.id), this.standIns.prepare(KINDS.filter((k) => this.needsStandIn(k))), ...FIRST.map((r) => this.fill(r, r === 'bus' ? Math.min(2, this.variants) : this.variants))]);
    this.later = LATER.filter((r) => this.has(r) && !(r === 'bus' && (this.sets.get('bus')?.length ?? 0) >= this.count('bus')));
  }

  private needsStandIn(k: VehicleKind) {
    return !FIRST.includes(k) || !matchAssets(this.pool(), k).some((e) => !isRare(e) && !seasonOf(e));
  }

  private count(role: Role) { return Math.min(this.variants, matchAssets(this.pool(), role).length); }

  private fetch(e: AssetEntry, role: Role) {
    this.lost.delete(e.id);
    return loadAsset(this.src, e, role).then((m) => { if (m && KIND_OF[role] === 'bus' && !e.extra?.damage_spec) openBus(m); if (m) this.pixels?.adopt(m); return m; }).catch((err) => { console.warn(`[vehicles] ${e.id}`, err); return null; }).then((m) => m && withShells(m));
  }

  private async fill(role: Role, n = this.variants) {
    const turn = this.turn, at = this.area + (isFleet(role) ? this.shift : 0), fleet = chooseFleet(this.pool(), role, n, at);
    const want = fleet ? fleet.map((d) => d.item) : this.grading.choose(this.pool(), role, n, at, this.src.maxTex ?? 1024);
    let lost = false;
    const got = (await Promise.all(want.map(async (e) => {
      const m = this.loaded.get(e.id) ?? (await this.fetch(e, role));
      if (!m && this.lost.has(e.id)) lost = true;
      return m && this.keep(e.id, m);
    }))).filter((m): m is Model => !!m);
    if (turn === this.turn) {
      if (lost) { this.short.fail(role); this.regained.add(role); } else this.short.ok(role);
    }
    const odd = isKind(role) && (got.length ? got.every((m) => m.rare) : !this.sets.has(role));
    if (odd) await this.standIns.prepare([role]);
    if (turn !== this.turn || !got.length) return;
    if (odd) got.unshift(this.standIns.get(role));
    this.sets.set(role, got);
    if (fleet) { this.mix.set(role, got.map((item) => ({ item, share: fleet.find((d) => d.item.id === item.key)?.share ?? 1 }))); return; }
    const split = this.grading.shares(role, got);
    if (split) this.mix.set(role, split); else this.mix.delete(role);
    if (KIND_OF[role] === 'bus') { const all = matchAssets(this.pool(), role); this.electricShare.set(role, all.filter(isElectric).length / all.length); }
  }

  outgrown(kind: VehicleKind, m: Model) {
    if (!this.regained.has(looksOf(kind)) || m.key !== kind || !this.sets.has(looksOf(kind))) return false;
    for (const set of this.sets.values()) if (set.includes(m)) return false;
    return true;
  }
  pending(role: Role) { role = looksOf(role); return isKind(role) && !this.sets.has(role) && (this.loading === role || this.later.includes(role)); }
  pump(first?: Role) {
    if (first) first = looksOf(first);
    if (first && this.later.includes(first)) this.later = [first, ...this.later.filter((r) => r !== first)];
    if (this.busy) return;
    this.busy = true;
    void (async () => {
      while (this.later.length) {
        const r = (this.loading = this.later.shift()!);
        await this.patiently(this.fill(r), r);
        this.loading = null;
        this.arrived(r);
        await pause();
      }
      this.busy = false;
    })();
  }

  private patiently(work: Promise<void>, r: Role) {
    return new Promise<void>((done) => {
      let late: { at: number } | undefined;
      const calm = watchdog(STALLED * 1000, () => { this.lagging.add((late = { at: recovery.now() })); this.regained.add(r); done(); });
      void work.catch((err) => console.warn(`[vehicles] ${r}`, err)).then(() => {
        calm();
        if (late) { this.lagging.delete(late); this.arrived(r); } else done();
      });
    });
  }

  private lags() { for (const l of this.lagging) if (recovery.now() - l.at < STALLED * 4) return true; return false; }

  private recover() {
    if (this.short.size && !this.busy) {
      for (const r of this.short.due() as Role[]) if (this.has(r)) this.later.push(r); else this.short.ok(r);
      if (this.later.length) this.pump();
    }
    for (const id of this.unrefined.size ? this.unrefined.due() : []) {
      const st = this.loaded.get(id)?.stream;
      if (st?.state === 'failed') st.state = 'idle';
    }
    if (this.flights.size) {
      let excused = 0;
      for (const f of this.flights.values()) if (f.stalled) excused++;
      for (const f of this.flights.values()) {
        const age = recovery.now() - f.at;
        if (!f.stalled && age >= STALLED && excused < EXCUSED) { f.stalled = true; excused++; }
        else if (f.stalled && !f.again && age >= STALLED * 2) { f.again = true; f.ask(); }
      }
    }
    for (const id of this.since.keys()) if (!this.passed.has(id) && this.late(id)) { this.passed.add(id); this.arrived('sedan'); }
    for (const m of this.loaded.values()) this.watch(m);
  }

  private taken() {
    let n = this.streaming;
    for (const f of this.flights.values()) if (f.stalled && f.slotted) n--;
    return n;
  }

  private fetchSlotted(m: Model) {
    this.fetchDetail(m);
    const f = this.flights.get(m);
    if (f) f.slotted = true;
  }

  private watch(m: Model) {
    const st = m.stream;
    if (!st || this.watched.has(m)) return;
    this.watched.add(m);
    const load = st.load;
    st.load = () => st.state !== 'loading' ? load() : new Promise<Part[] | null>((done) => {
      const f: Flight = { at: recovery.now(), stalled: false, again: false, open: 0, slotted: false, ask: () => {
        f.open++;
        load().catch(() => null).then((parts) => {
          f.open--;
          if (this.flights.get(m) !== f) { if (parts?.length) this.free(parts); return; }
          if (!parts?.length && f.open) return;
          this.flights.delete(m);
          if (parts?.length) this.unrefined.ok(m.key); else this.unrefined.fail(m.key);
          done(parts);
        });
      } };
      this.flights.set(m, f);
      f.ask();
    });
  }

  hasShared(k: 'bike' | 'scooter') { return !this.has(k) || matchAssets(this.pool(), k).some(isShared); }

  pick(role: Role, r: number, pool?: Pool): Model {
    if (looksOf(role) !== role) { const lent = this.sets.get(looksOf(role)); return lent?.length ? borrow(lent, r) : this.standIns.get(KIND_OF[role]); }
    let m = this.sets.get(role);
    if (!m) return this.sets.has(KIND_OF[role]) ? this.pick(KIND_OF[role], r) : this.standIns.get(KIND_OF[role]);
    const mix = this.mix.get(role);
    const food = role === 'truck' && r < FOOD_SHARE ? this.sets.get('foodtruck') : undefined;
    if (mix?.length) return food ? drawModel(food, r / FOOD_SHARE) : drawShare(mix, role === 'truck' ? (r - FOOD_SHARE) / (1 - FOOD_SHARE) : r).item;
    if (pool) {
      const [suits, often] = SUITS[pool], fit = m.filter(suits);
      if (fit.length && r < often) return pool === 'work' ? fit[Math.floor(r * 7919) % fit.length] : drawModel(fit, r);
    }
    if (food) return drawModel(food, r / FOOD_SHARE);
    const share = this.electricShare.get(role);
    if (share) { const same = m.filter((q) => q.electric === (r < share)); if (same.length) m = same; }
    return role === 'bike' && !pool && r < 0.45 ? m[0] : drawModel(m, r);
  }

  want(kind: VehicleKind, id: string): Model | true | null {
    if (id === kind || id === looksOf(kind)) return this.standIns.get(kind);
    id = this.successor(id);
    if (this.failed.resting(id) || this.late(id)) return null;
    const e = this.assets.entries.get(id);
    const role = e && (Object.keys(KIND_OF) as Role[]).find((r) => KIND_OF[r] === kind && matchAssets([e], r).length > 0);
    if (!e || !role) return null;
    const have = this.loaded.get(id);
    if (have) return have;
    if (!this.asked.has(id)) {
      this.since.set(id, recovery.now());
      this.asked.set(id, this.fetch(e, looksOf(role)).then((m) => {
        this.asked.delete(id); this.since.delete(id); this.passed.delete(id);
        if (!m) this.failed.fail(id); else { this.failed.ok(id); this.keep(id, m); }
        this.arrived(role);
      }));
    }
    return true;
  }
  async preload(kind: VehicleKind, id: string) {
    const got = this.want(kind, id);
    if (!got) return false;
    if (id === kind) return true;
    id = this.successor(id);
    this.kept.delete(id); this.kept.add(id);
    if (this.kept.size > 3) this.kept.delete(this.kept.values().next().value!);
    await this.asked.get(id);
    return this.loaded.has(id);
  }
  private async fetchOwn(kind: VehicleKind, id: string) { this.want(kind, id); await this.asked.get(id); }
  takeOwn() {
    const own = this.own; this.own = null;
    return own && this.loaded.has(own.id) ? own : null;
  }
  awaiting(id: string) { id = this.successor(id); return this.asked.has(id) && !this.late(id); }
  private late(id: string) { const t = this.since.get(id); return t !== undefined && recovery.now() - t >= STALLED; }
  retires(id: string) { return this.successor(id) !== id; }
  private successor(id: string) { this.pool(); return this.grading.instead(id)?.id ?? id; }
  private keep(id: string, m: Model) {
    const had = this.loaded.get(id);
    if (!had) this.loaded.set(id, m); else if (had !== m) this.unload(m);
    return had ?? m;
  }

  envelope(k: Role) {
    const s = specOf(k);
    let w = 0, l = 0;
    for (const e of matchAssets(this.assets.entries.values(), k)) {
      const d = (e.extra?.body_size_m ?? e.collider?.size) as number[] | undefined;
      w = Math.max(w, d?.[0] || s.w); l = Math.max(l, d?.[2] || s.l);
    }
    return w ? { w, l } : undefined;
  }

  private enter(x: number, z: number) {
    const i = Math.round(x / AREA), j = Math.round(z / AREA);
    if (this.cell && Math.max(Math.abs(x - this.cell[0] * AREA), Math.abs(z - this.cell[1] * AREA)) < AREA * 0.7) return false;
    this.cell = [i, j];
    const next = (((i * 7 + j * 13) % 997) + 997) % 997;
    const changed = next !== this.area;
    this.area = next;
    return changed;
  }

  moveTo(x: number, z: number) {
    if ((!this.loaded.size && !this.short.size) || !this.enter(x, z)) return;
    this.turn++;
    if (this.loading) this.later.unshift(this.loading);
    for (const r of this.sets.keys()) if (!this.later.includes(r) && this.more(r)) this.later.push(r);
    this.pump();
  }

  private more(r: Role) { return matchAssets(this.pool(), r).length > this.variants; }

  update(now: number, inUse: (m: Model) => boolean) {
    if (this.packs) for (const all of [this.loaded.values(), this.standIns.built.values()]) for (const m of all) for (const parts of m.lods) for (const q of parts) packLater(q.geo);
    this.recover();
    if (now >= this.shiftAt && !this.busy) {
      this.shiftAt = now + FLEET_TURN; this.shift++;
      for (const r of this.sets.keys()) if (isFleet(r) && this.more(r)) this.later.push(r);
      this.pump();
    }
    this.first?.admit(now, { loaded: this.loaded, entries: this.assets.entries, budget: this.budget, fetch: (m, done) => this.fetchDetail(m, done) });
    const live = new Set([...this.sets.values()].flat());
    for (const [id, m] of this.loaded) {
      if (!live.has(m) && !this.kept.has(id) && id !== this.own?.id && !this.busy && !this.lags() && m.stream?.state !== 'loading' && !inUse(m)) {
        this.loaded.delete(id);
        this.unrefined.ok(id);
        this.unload(m);
      }
    }
    const open = (m: Model) => m.stream && m.stream.state !== 'failed' && !this.flights.get(m)?.stalled;
    if (this.walkShare?.active) return this.walkShare.admit([...this.loaded.values()].filter(open), now, { budget: this.budget, slots: 2 - this.taken(), guess: this.guess, fetch: (m) => this.fetchSlotted(m), free: (m) => { this.free(m.lods[0]); m.lods[0] = m.lods[1]; m.stream!.state = 'idle'; } });
    const all = [...this.loaded.values()].filter((m) => open(m) && (!this.gate || this.gate.admits(m)));
    const wanted = (m: Model) => now - m.stream!.seen <= 1;
    const rank = (m: Model) => m.stream!.need * (m.stream!.state === 'idle' ? 1 : 0.7);
    all.sort((a, b) => Number(wanted(b)) - Number(wanted(a)) || (wanted(a) ? rank(a) - rank(b) : b.stream!.seen - a.stream!.seen));
    let total = 0;
    for (const m of all) {
      const st = m.stream!;
      if (st.state === 'loading') { total += this.guess; continue; }
      const size = st.mb || this.guess;
      if (st.seen !== -Infinity && total + size <= this.budget && (st.state === 'ready' || wanted(m))) {
        total += size;
        if (st.state === 'idle' && this.taken() < 2) this.fetchSlotted(m);
      } else if (st.state === 'ready') {
        this.free(m.lods[0]);
        m.lods[0] = m.lods[1]; st.state = 'idle';
      }
    }
  }

  shelf(): Shelf {
    return {
      models: () => this.loaded.values(),
      reserved: (m) => this.kept.has(m.key) || m.key === this.own?.id || this.asked.has(m.key),
      shed: (m) => { if (m.stream?.state !== 'ready') return; this.free(m.lods[0]); m.lods[0] = m.lods[1]; m.stream.state = 'idle'; },
    };
  }

  private fetchDetail(m: Model, aside?: () => void) {
    const st = m.stream!, slot = aside ? 0 : 1;
    st.state = 'loading'; this.streaming += slot;
    st.load().catch(() => null).then((parts) => {
      this.streaming -= slot;
      st.state = parts?.length ? 'ready' : 'failed';
      if (parts?.length) { m.lods[0] = parts; st.mb = this.guess = Math.max(1, textureMB(parts)); }
      aside?.();
    });
  }

  private unload(m: Model) { for (const p of new Set(m.lods)) this.free(p); m.sign?.geo.dispose(); m.sign?.rear?.dispose(); }

  private free(parts: Part[]) { this.drop(parts); this.pixels?.drop(parts); release(parts, !!this.src.owned); }
}
