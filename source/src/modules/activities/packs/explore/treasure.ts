import type { Area, Building, XZ } from '../../../../core/data.ts';
import { boundsOf, centroid } from '../../../../core/geo.ts';
import type { Markers } from '../../fx.ts';
import { dist } from '../../graph.ts';
import type { Session } from '../../packs.ts';
import { kit, type Plan } from '../../plan.ts';
import { rngFrom } from '../../sites.ts';
import { the, tidy, type Gazetteer } from './gazetteer.ts';
import { Outing, outingPlan, type Beat, type Goal } from './outing.ts';
import type { Prop } from './props.ts';
import { along, bearing, clamp, compassWord, degText, DIG, digScore, fix, readBearing, signal, spread, turn, warmth } from './rules.ts';

export const TREASURE_REWARD = kit.wage(170);
const HOST = 'Professor Amadi';

export interface Cache { at: XZ; posts: XZ[] }

export const treasureHome = (G: Gazetteer) => G.anchor(/South Quad/i, along(G.sites.spawn, 300, 60));

export function layCaches(G: Gazetteer, start: XZ, rng: () => number): Cache[] {
  const out: Cache[] = [], reach = G.sites.graph('walk').reachFrom(start, 700);
  let from = start;
  for (let i = 0; i < 2; i++) {
    let best: { c: Cache; s: number } | undefined;
    for (let k = 0; k < 60; k++) {
      if (k > 25 && best && best.s > 3) break;
      const at = along(from, rng() * 360, 70 + rng() * 80);
      if (dist(at, start) > 230 || out.some((o) => dist(o.at, at) < 90)) continue;
      if (!G.free(at, 5) || G.awkward(at) || !G.reachable(at) || reach(at) > 650) continue;
      const base = rng() * 360, posts: XZ[] = [];
      for (const off of [0, 80 + rng() * 30]) for (let t = 0; t < 10; t++) {
        const q = along(at, base + off + (t % 2 ? 1 : -1) * t * 3, 50 + rng() * 30);
        if ((!posts[0] || spread(bearing(posts[0], at), bearing(q, at)) > 55) && G.free(q, 1.5) && G.reachable(q) && reach(q) < 650) { posts.push(q); break; }
      }
      if (posts.length < 2) continue;
      posts.sort((a, b) => dist(a, from) - dist(b, from));
      const soft = (G.sites.geo.nearestRoad(at[0], at[1], 5, () => true) ? 0 : 1.5);
      const s = (G.lawn(at) ? 2.5 : 0) + soft + (posts.every((q) => G.walkable(q, at)) ? 1 : 0);
      if (!best || s > best.s) best = { c: { at, posts }, s };
    }
    if (!best) break;
    out.push(best.c); from = best.c.at;
  }
  return out;
}
export const canDig = (G: Gazetteer, at: XZ) => layCaches(G, at, rngFrom('treasure')).length === 2;

const INK = '#4a3220', RED = '#b3261e';
class Sketch {
  private base: HTMLCanvasElement; private o: XZ; k: number; private S = 512;
  constructor(G: Gazetteer, pts: XZ[]) {
    const b = boundsOf(pts), half = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 2 + 30;
    this.o = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2]; this.k = this.S / (half * 2);
    this.base = document.createElement('canvas'); this.base.width = this.base.height = this.S;
    const g = this.base.getContext('2d')!, S = this.S, r = half * 1.45;
    const bg = g.createRadialGradient(S / 2, S / 2, S * 0.2, S / 2, S / 2, S * 0.75); bg.addColorStop(0, '#efe2c0'); bg.addColorStop(1, '#cdb48a');
    g.fillStyle = bg; g.fillRect(0, 0, S, S);
    const poly = (ring: XZ[]) => { g.beginPath(); ring.forEach((p, i) => { const [x, y] = this.px(p); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.closePath(); };
    const inView = (a: { polygon: XZ[][] }) => { if (!a.polygon?.[0]) return false; const q = boundsOf(a.polygon[0]); return q.maxX > this.o[0] - half && q.minX < this.o[0] + half && q.maxZ > this.o[1] - half && q.minZ < this.o[1] + half; };
    const tint: Partial<Record<Area['kind'], string>> = { grass: '#a9b27a88', park: '#93a56899', wood: '#6f8a5599', garden: '#8fa36a99', water: '#7fa3b5', parking: '#b9ab9099', field: '#c9b46a88', plaza: '#e0cfaa' };
    for (const a of G.sites.data.areas ?? []) if (tint[a.kind] && inView(a)) { poly(a.polygon[0]); g.fillStyle = tint[a.kind]!; g.fill(); }
    g.lineCap = 'round';
    for (const h of G.sites.geo.roadsNear(this.o[0], this.o[1], r)) {
      const car = h.road.width > 5;
      g.strokeStyle = car ? '#fff7e2' : '#8a6a48aa'; g.lineWidth = car ? Math.max(3, h.road.width * this.k) : 1.6;
      const a = this.px(h.road.points[h.seg]), c = this.px(h.road.points[h.seg + 1]);
      g.beginPath(); g.moveTo(...a); g.lineTo(...c); g.stroke();
    }
    const blds = G.sites.geo.buildingsNear(this.o[0], this.o[1], r).filter((q) => !/underground|canopy/.test(q.kind) && inView(q));
    for (const q of blds) { poly(q.polygon[0]); g.fillStyle = '#a4795a'; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.5; g.stroke(); }
    g.font = 'italic 600 17px Georgia,serif'; g.textAlign = 'center'; g.lineJoin = 'round';
    const done: XZ[] = [];
    const label = (t: string, p: XZ) => { const q = this.px(p); if (q.some((v) => v < 40 || v > S - 40) || done.some((d) => Math.abs(d[0] - q[0]) < 110 && Math.abs(d[1] - q[1]) < 30)) return; done.push(q); g.strokeStyle = '#f3e8cc'; g.lineWidth = 5; g.strokeText(t, ...q, 150); g.fillStyle = INK; g.fillText(t, ...q, 150); };
    const size = (q: Building) => { const e = boundsOf(q.polygon[0]); return (e.maxX - e.minX) * (e.maxZ - e.minZ); };
    for (const q of blds.filter((q) => q.name && q.name.length < 24 && !/annex|^\d/i.test(q.name)).sort((m, n) => size(n) - size(m)).slice(0, 6)) label(tidy(q.name!), centroid(q.polygon[0]));
    g.fillStyle = INK; g.font = '800 24px Georgia,serif'; g.fillText('N', S - 30, 34); g.beginPath(); g.moveTo(S - 30, 40); g.lineTo(S - 22, 62); g.lineTo(S - 38, 62); g.fill();
  }
  px(p: XZ): [number, number] { return [this.S / 2 + (p[0] - this.o[0]) * this.k, this.S / 2 + (p[1] - this.o[1]) * this.k]; }
  draw(g: CanvasRenderingContext2D, me: XZ, heading: number, posts: XZ[], lines: { at: XZ; deg: number }[], aim: { at: XZ; deg: number } | null, holes: XZ[], hot: number[]) {
    g.drawImage(this.base, 0, 0);
    const ray = (l: { at: XZ; deg: number }, c: string, dash: number[]) => { g.setLineDash(dash); g.strokeStyle = c; g.lineWidth = 4; g.beginPath(); g.moveTo(...this.px(l.at)); g.lineTo(...this.px(along(l.at, l.deg, 600))); g.stroke(); g.setLineDash([]); };
    for (const l of lines) ray(l, '#1f5fa8', []);
    if (aim) ray(aim, '#1f5fa8aa', [10, 8]);
    posts.forEach((p, i) => { const [x, y] = this.px(p); g.fillStyle = i < lines.length ? '#1f5fa8' : '#e08a00'; g.beginPath(); g.arc(x, y, 14, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = '800 18px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('AB'[i], x, y + 1); });
    holes.forEach((h, i) => { const [x, y] = this.px(h); g.fillStyle = hot[i] < 22 ? RED : INK; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); });
    const f = fix(lines);
    if (f) { const [x, y] = this.px(f); g.strokeStyle = RED; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.moveTo(x - 16, y - 16); g.lineTo(x + 16, y + 16); g.moveTo(x + 16, y - 16); g.lineTo(x - 16, y + 16); g.stroke(); g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, DIG.hit * this.k + 14, 0, 7); g.stroke(); }
    const [x, y] = this.px(me);
    g.save(); g.translate(clamp(x, 10, this.S - 10), clamp(y, 10, this.S - 10)); g.rotate((heading * Math.PI) / 180);
    g.beginPath(); g.moveTo(0, -16); g.lineTo(11, 12); g.lineTo(0, 6); g.lineTo(-11, 12); g.closePath(); g.fillStyle = '#11a36a'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke(); g.restore();
  }
}

class DigRun extends Outing {
  G: Gazetteer; caches: Cache[]; i = 0; j = 0;
  phase: 'go' | 'tune' | 'dig' | 'busy' | 'found' = 'go';
  lines: { at: XZ; deg: number }[] = []; holes: XZ[] = []; hot: number[] = [];
  tries = DIG.tries; misses = 0; private par: number; private next = 0; private beep = 0; private redraw = 0;
  private sketch!: Sketch; private rigs: Prop[] = []; private chest?: { box: Prop; lid: Prop; t: number }; private mound?: Prop; private lastMiss = '';

  constructor(s: Session, G: Gazetteer, caches: Cache[], par: number, again: boolean) {
    super(s); this.G = G; this.caches = caches; this.par = par;
    this.say(HOST, again ? 'I buried two more caches for practice. You know the drill.' : 'My surveying class buried two practice caches with radio beacons. Take a bearing from two posts and dig where the lines cross.');
    this.music(0.4, 'quest');
  }
  get cache() { return this.caches[this.i]; }
  private get post() { return this.cache.posts[this.j]; }

  begin(i: number) {
    this.i = i; this.j = 0; this.lines = []; this.holes = []; this.hot = []; this.lastMiss = ''; this.phase = 'go';
    for (const r of this.rigs) r.o.visible = false;
    this.rigs = this.cache.posts.map((p) => this.prop('tripod', p, kit.yawTo(p, this.cache.at), 0x40c0ff));
    this.sketch = new Sketch(this.G, [this.cache.at, ...this.cache.posts, ...(dist(this.here, this.cache.at) < 160 ? [this.here] : [])]);
    this.cache.posts.forEach((p, j) => this.use(`Use survey post ${'AB'[j]}`, p, 4, () => this.phase === 'go' && this.j === j, () => this.tune()));
    this.use('Record bearing', () => this.here, 3, () => this.phase === 'tune' && this.t > this.next, () => this.record());
    this.use('Dig here', null, 0, () => this.phase === 'dig' && this.d(this.spot()) < 90, () => this.dig());
    this.card();
  }
  private spot() { return fix(this.lines) ?? this.cache.at; }
  private card() {
    const stats: [string, string][] = [['Digs left', String(this.tries)], ...this.lines.map((l, k): [string, string] => [`Post ${'AB'[k]}`, degText(l.deg)])];
    const body = this.phase === 'go' ? (this.j ? 'One bearing down. A second from post B will cross it.' : 'Walk to survey post A.') : this.phase === 'tune' ? 'Turn until the signal is strongest, then record the bearing.' : 'Go where the two lines cross on your sketch map and dig.';
    this.ui.set({ eye: `Cache ${this.i + 1} of ${this.caches.length}`, title: this.phase === 'tune' ? `Survey post ${'AB'[this.j]}` : this.phase === 'go' ? 'Triangulate the cache' : 'X marks the spot', body, stats, note: this.lastMiss });
    if (this.phase !== 'tune') { this.ui.gauges([]); this.ui.compass(null); }
  }
  private tune() {
    this.phase = 'tune'; this.next = this.t + 0.8; this.sound('toggle'); this.emote('interact', 0.8, true); this.card();
  }
  private err() { return Math.abs(turn(bearing(this.post, this.cache.at), this.heading)); }
  private record() {
    const e = this.err();
    if (e > 25) { this.sound('error', 0.6); this.say(HOST, 'Too faint. Keep turning until the signal peaks.', true); this.next = this.t + 0.6; return; }
    const deg = readBearing(this.heading, bearing(this.post, this.cache.at));
    this.lines.push({ at: this.post, deg });
    this.rigs[this.j].lamp!.emissiveIntensity = 4;
    this.sound('fare_beep'); this.s.hud.toast(`Bearing ${degText(deg)} recorded${e > DIG.lock ? ' (rough)' : ''}`, 2.5);
    if (e > DIG.lock) this.chat(HOST, 'That reading looked a little off. Check around the crossing.');
    if (++this.j < this.cache.posts.length) this.phase = 'go';
    else { this.j = this.cache.posts.length - 1; this.phase = 'dig'; if (!this.i) this.chat(HOST, 'See where the lines cross on your map? That’s your spot.'); }
    this.card();
  }
  private dig() {
    const at: XZ = [...this.here], d = dist(at, this.cache.at);
    this.phase = 'busy'; this.emote('kneel', 1.3);
    this.after(0.2, () => { this.sound('step_dirt', 2, undefined, 0.7); this.ctx.services.fx?.burst('dust', this.s.ground(along(at, this.heading, 0.8), 0.2), { count: 5, scale: 0.35, color: '#6b5238' }); });
    this.after(0.7, () => this.sound('step_dirt', 2, undefined, 0.6));
    this.after(1.3, () => {
      this.tries--;
      if (d <= DIG.hit) { this.found(d); return; }
      this.misses++;
      const before = this.hot[this.hot.length - 1];
      this.holes.push(at); this.hot.push(d);
      this.prop('hole', along(at, this.heading, 0.8));
      if (this.tries <= 0) { this.s.fail('You ran out of digs'); return; }
      if (this.tries <= this.caches.length - 1 - this.i) { this.s.fail('Not enough digs left for every cache'); return; }
      this.lastMiss = `${warmth(d)}${before === undefined ? '' : d < before ? ' · warmer' : ' · colder'}. Look ${compassWord(bearing(at, this.cache.at))}.`;
      if (d <= 12) this.lastMiss = `Scalding! Try just ${compassWord(bearing(at, this.cache.at))}.`;
      this.sound('impact_soft'); this.ui.jolt();
      this.s.hud.toast(`Nothing here · ${warmth(d)}`, 2.5);
      this.phase = 'dig'; this.card();
    });
  }
  private found(d: number) {
    this.phase = 'found';
    const ahead = along(this.here, this.heading + 12, 2.4), at = this.G.free(ahead, 0.8) ? ahead : along(this.here, this.heading + 90, 1.8), yaw = kit.yawTo(at, this.here) + Math.PI;
    if (this.mound) this.mound.o.visible = false;
    this.sound('impact_wood', 1.2); this.sound('unlock');
    this.chest = { box: this.prop('chest', at, yaw), lid: this.prop('lid', at, yaw), t: 0 };
    this.chest.lid.o.rotation.order = 'YXZ';
    this.chest.lid.o.position.set(this.chest.box.o.position.x - Math.sin(yaw) * 0.28, this.chest.box.o.position.y + 0.44, this.chest.box.o.position.z - Math.cos(yaw) * 0.28);
    this.frame(this.s.ground(at), 2.4, 4.5);
    this.after(0.6, () => { this.sound('coins', 1.2); this.sound('unlock_reward', 0.7); this.burst(at); });
    this.lastMiss = ''; this.ui.set({ title: d < 3 ? 'Bullseye!' : 'Cache found!', body: this.i ? 'Both caches recovered.' : 'One down, one to go.', note: '' });
    const near = kit.nearest(this.G.sights, at)[0];
    if (this.i < this.caches.length - 1) this.say(HOST, `Nicely triangulated${near && dist(near.at, at) < 150 && near.facts[0] ? `, right by ${the(near.name)}` : ''}! The second beacon is live.`, true);
    else this.settle(digScore(this.misses, this.s.elapsed, this.par), this.misses ? `${this.misses + 2} digs` : 'First dig every time');
    this.after(3, () => { this.done = true; });
  }
  override tick(dt: number) {
    if (this.chest) { this.chest.t += dt; const k = clamp((this.chest.t - 0.4) / 0.7); this.chest.lid.o.rotation.x = -1.7 * (1 - (1 - k) ** 3); this.chest.box.mesh.position.y = this.chest.lid.mesh.position.y = -0.5 * (1 - clamp(this.chest.t / 0.4)); }
    if (!this.sketch) return;
    this.target = this.phase === 'go' ? this.post : null;
    if (this.phase === 'tune') {
      if (this.d(this.post) > 7) { this.phase = 'go'; this.card(); }
      else {
        const e = this.err(), v = signal(e);
        this.ui.gauges([['Signal', v, e <= DIG.lock ? '#5fc98a' : '#4aa8e8']]);
        this.ui.compass(this.heading, undefined, e <= DIG.lock ? 'Locked on' : v > 0.4 ? 'Strong signal' : 'Searching');
        if ((this.beep -= dt) <= 0) { this.beep = 0.9 - v * 0.75; this.sound('click', 0.4 + v, undefined, 0.8 + v * 1.2); }
      }
    }
    if (this.phase === 'dig') {
      const close = this.d(this.cache.at) < 14;
      if (close && !this.mound) { this.mound = this.prop('mound', this.cache.at); }
    }
    if (this.phase === 'go' && this.mound) { this.mound.o.visible = false; this.mound = undefined; }
    if ((this.redraw -= dt) <= 0) { this.redraw = 0.1; this.sketch.draw(this.ui.map(true, this.phase !== 'go'), this.here, this.heading, this.cache.posts, this.lines, this.phase === 'tune' ? { at: this.post, deg: this.heading } : null, this.holes, this.hot); }
  }
  override draw(fx: Markers) { if (this.phase === 'go' && this.sketch) fx.beacon(this.post[0], this.post[1], 1.8, this.s.color, this.s.icon); }
  goal(): Goal {
    switch (this.phase) {
      case 'go': return { at: this.post, use: `Use survey post ${'AB'[this.j]}`, gap: 2.2 };
      case 'tune': return { at: this.here, use: 'Record bearing', face: along(this.here, bearing(this.post, this.cache.at), 50) };
      case 'dig': return { at: this.spot(), use: 'Dig here', gap: 2 };
      default: return { at: this.here, wait: true, beat: this.phase === 'found' ? 'chest' : 'dig' };
    }
  }
}

export function treasurePlan(G: Gazetteer, start: XZ, n: number, rng: () => number): Plan | null {
  const caches = layCaches(G, start, rng);
  if (caches.length < 2) return null;
  let len = 0, p = start;
  for (const c of caches) for (const q of [...c.posts, c.at]) { len += dist(p, q); p = q; }
  const par = len * 1.25 / 4.6 + 40;
  const beats: Beat<DigRun>[] = caches.map((_c, i) => ({ text: 'Triangulate and dig up the cache', enter(o) { o.s.step.progress = `${i}/${caches.length}`; o.begin(i); } }));
  const plan = outingPlan(start, TREASURE_REWARD, beats, (s) => new DigRun(s, G, caches, par, n > 0));
  plan.finale = [HOST, 'Textbook triangulation. My class could learn from you.'];
  return plan;
}
