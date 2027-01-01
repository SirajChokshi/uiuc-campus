import { signWallsIn, type SignWall } from '../world/sign-walls.ts';
import type { Bounds, Building, Entrance, Prop, WorldData, XZ, Polygon } from '../../core/data.ts';
import { isFelled } from '../world/sitecampus.ts';
import { boundsOf, isDrivable, ringArea, yawForward, yawFromDir } from '../../core/geo.ts';
import { formalBeds, frontsQuad } from './beds.ts';
import { isPlanterBed, plantPlanter } from './storefronts/planter-beds.ts';
import { TONE, dress, type Dressing, type Put } from './dressing.ts';
import { plantSignWalls } from './sign-wall-beds.ts';
import { Grid, PLANT_KINDS, along, Site, TREE_KINDS, hasSidewalk, doorRoom, hash2, hashStr, noise2, ringDist, rngFrom, roadWidth, sidewalkWidth, type Ground } from './site.ts';
import { MIX, SPECIES, isConifer, matchSpecies, pickSpecies, speciesIndex, type Mix, type SpeciesId } from './species.ts';
import { homeTrees } from '../homes/approach.ts';
import { ownWalls } from './exterior/planting-walls.ts';
import { giveWay, touches } from './hard-ground.ts';
import { standLaid } from './showcase/plants.ts';
import type { HardGround } from '../../core/hard-ground.ts';
import { rightsize } from './triage/stature.ts';
import { bareStore, yardShrubs } from './storefronts/fuel-store.ts';

export type TreeSource = 'data' | 'survey' | 'inferred';

export interface Tree {
  id: string;
  x: number; y: number; z: number;
  sp: number;
  variant: number;
  height: number;
  radius: number;
  trunk: number;
  yaw: number;
  seed: number;
  source: TreeSource;
  readonly i: number;
  readonly roll: number;
  taxon?: string;
  known?: boolean;
}

export interface Survey {
  trees: Float32Array;
  cover(x: number, z: number): number;
  mixAt?(x: number, z: number): Mix | undefined;
  treeless?(x: number, z: number): boolean;
}

export type PlantKind = 'shrub' | 'hedge' | 'flowers' | 'grasses' | 'bed' | 'prairie' | 'tuft' | 'crop' | 'cover' | 'ivy' | 'leaves' | 'snow';
export type Use = 'evergreen' | 'round' | 'accent' | 'bloom' | 'border' | 'shade' | 'native';
export interface Plant {
  kind: PlantKind;
  x: number; y: number; z: number;
  yaw: number;
  sx: number; sy: number; sz: number;
  seed: number;
  tone: number;
  skin?: boolean;
  bed?: Plant;
  hidden?: boolean;
  use?: Use;
  ends?: number;
}

export const VARIANTS = 2;

const num = (v: unknown) => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '')); return Number.isFinite(n) && n > 0 ? n : 0; };
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const plantable = (g: Ground) => g !== 'blocked' && g !== 'turf';

function propText(p: Prop) {
  const t = p.tags ?? {}, any = p as Prop & { species?: string; genus?: string };
  return [any.species, any.genus, t.species, t['species:en'], t.genus, t.taxon, t.tree, p.name, t.leaf_type, t.leaf_cycle].filter(Boolean).join(' ');
}

const ABSENT = /\b(stump|vacant|removed|empty|no planting site)\b/i;

const isTree = (p: Prop) => !p.landmark && (TREE_KINDS.has(p.kind) || p.tags?.natural === 'tree' || p.tags?.natural === 'tree_row');

const DENSE = 1000;
const sourceText = (p: Prop) => `${p.tags?.source ?? ''} ${p.tags?.origin ?? ''}`;

export function coverage(props: Prop[], b: Bounds): Bounds | null {
  let n = 0, minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const p of props) {
    if (!isTree(p)) continue;
    const line = !!p.points && p.points.length > 1, pts = line ? p.points! : p.at ? [p.at] : [];
    n += line ? Math.max(1, Math.round(lengthOf(pts) / 9)) : pts.length;
    for (const [x, z] of pts) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (z < minZ) minZ = z; if (z > maxZ) maxZ = z; }
  }
  if (n / Math.max(1, ((maxX - minX) * (maxZ - minZ)) / 1e6) < DENSE) return null;
  const S = 500;
  return { minX: minX - b.minX < S ? -Infinity : minX, minZ: minZ - b.minZ < S ? -Infinity : minZ, maxX: b.maxX - maxX < S ? Infinity : maxX, maxZ: b.maxZ - maxZ < S ? Infinity : maxZ };
}

function seek(x: number, z: number, ok: (x: number, z: number) => boolean): XZ | null {
  if (ok(x, z)) return [x, z];
  for (let d = 1; d <= 3; d++) for (let k = 0; k < 8; k++) {
    const a = x + Math.cos(k * 0.785) * d, b = z + Math.sin(k * 0.785) * d;
    if (ok(a, b)) return [a, b];
  }
  return null;
}

function fit(mix: Mix, h: number, r: number, split = 0): Mix {
  const slim = r / h < (split || 0.28), bias = split ? (slim ? 2.2 : 0.6) : slim ? 3 : 0.8;
  const out = mix.map(([id, w]): [SpeciesId, number] => [id, id === 'redbud' ? (h > 9.5 ? 0 : w * (split ? 2.5 : 3)) : isConifer(id) ? w * bias : w]);
  return out.some((m) => m[1] > 0) ? out : MIX.quad.filter(([id]) => id !== 'redbud');
}

const lengthOf = (pts: XZ[]) => { let l = 0; for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return l; };

type Growth = { gap: number } & ({ k: number; i: number; j: number } | { b: Building });

export class Layout {
  readonly trees: Tree[] = [];
  grid = new Grid<Tree>(32);
  readonly site: Site;
  readonly survey?: Survey;
  private data: WorldData;
  private height: (x: number, z: number) => number;
  private seed: number;
  private mapped = new Grid<Tree>(48);
  private crowns = new Grid<number>(16);
  private vacant = new Grid<XZ>(16);
  private covered: Bounds | null;
  private slim = 0.25;
  private plantProps = new Grid<Prop>(64);
  private entrances: (b: Building) => Entrance[];
  private tiles = new Map<number, Plant[]>();
  private misread = new Set<number>();

  constructor(data: WorldData, site: Site, height: (x: number, z: number) => number, seed = 1, survey?: Survey, entrances?: (b: Building) => Entrance[]) {
    this.signWalls = signWallsIn(data.props);
    this.data = data; this.site = site; this.height = height; this.seed = seed; this.survey = survey;
    this.entrances = entrances ?? ((b) => b.entrances ?? []);
    this.covered = coverage(data.props, site.bounds);
    if (survey) for (let i = 0; i < survey.trees.length; i += 5) this.crowns.add(i, survey.trees[i], survey.trees[i + 1]);
    const crowns: Prop[] = [];
    for (const p of data.props) {
      if (p.landmark) continue;
      if (isTree(p)) {
        if (p.at && !p.points && (/detect/i.test(sourceText(p)) || (this.covered && num(p.height) && !propText(p)))) crowns.push(p);
        else this.fromProp(p);
      }
      else if (PLANT_KINDS.has(p.kind) || /hedge/.test(p.kind) || p.tags?.barrier === 'hedge' || p.tags?.natural === 'shrub') {
        const bb = p.points?.length ? boundsOf(p.points) : p.at ? boundsOf([p.at]) : null;
        if (bb) this.plantProps.add(p, bb.minX, bb.minZ, bb.maxX, bb.maxZ);
      }
    }
    for (const b of data.buildings) if (b.polygon?.[0]?.length >= 3) { const bb = boundsOf(b.polygon[0]); this.byTile.add(b, bb.minX - 6, bb.minZ - 6, bb.maxX + 6, bb.maxZ + 6); }
    crowns.sort((a, b) => num(b.height) - num(a.height));
    const slim = crowns.map((p) => (num(p.radius) || 1e3) / (num(p.height) || 1)).sort((a, b) => a - b);
    this.slim = Math.min(0.4, slim[slim.length >> 2] || 0.25);
    for (const p of crowns) this.fromProp(p, true);
    const c = this.covered;
    if (!c || [c.minX, c.minZ, c.maxX, c.maxZ].some(Number.isFinite)) {
      if (survey) this.fromSurvey(survey);
      this.alongStreets();
      this.onLawns();
    }
    this.cull();
    this.shift();
    rightsize(this, data);
    const sized = homeTrees(data);
    if (sized) for (const t of this.trees) {
      const g = t.source === 'data' ? sized(t.x, t.z) : undefined;
      if (!g) continue;
      const s = SPECIES[t.sp];
      if (!t.taxon && (isConifer(s.id) || s.height[1] < g.height * 0.8)) t.sp = speciesIndex('maple');
      t.known = true;
      t.height = g.height; t.radius = g.radius; t.trunk = clamp(g.height * SPECIES[t.sp].girth, 0.08, 1.1);
    }
    this.misread.clear();
    this.crowns = new Grid<number>(16);
    this.mapped = new Grid<Tree>(48);
    this.vacant = new Grid<XZ>(16);
  }

  get roads() { return this.data.roads; }

  private complete(x: number, z: number) {
    const c = this.covered;
    return !!c && x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ;
  }
  private surveyed(x: number, z: number) { return this.complete(x, z) || (!!this.survey && this.survey.cover(x, z) !== 0); }

  private add(id: string, x: number, z: number, sp: number, h: number, r: number, source: TreeSource, rnd: () => number, trunk = 0, yaw?: number) {
    const s = SPECIES[sp];
    const height = clamp(h || s.height[0] + (s.height[1] - s.height[0]) * rnd(), 3, 34);
    const radius = clamp(r || height * s.spread * (0.88 + rnd() * 0.24), height * 0.15, Math.min(14, height * 0.75));
    const t: Tree = { id, x, y: this.height(x, z), z, sp, variant: Math.floor(rnd() * VARIANTS), height, radius, trunk: clamp(trunk || height * s.girth, 0.08, 1.1), yaw: yaw ?? rnd() * Math.PI * 2, seed: rnd(), source, i: this.trees.length, roll: this.shifting ? this.late++ : this.trees.length };
    this.trees.push(t);
    this.grid.add(t, x, z);
    return t;
  }

  private cull() {
    this.late = this.trees.length;
    const moved = this.site.grounds?.moved;
    const out = (t: Tree) => !moved?.has(t.id) && (this.misread.has(t.roll) || this.site.gone(t.id) || this.site.treeless(t.x, t.z) || (t.source !== 'data' && this.site.crowds(t.x, t.z)));
    if (!this.trees.some(out)) return;
    const kept = this.trees.filter((t) => !out(t));
    const cut = this.site.grounds;
    if (cut) for (const t of this.trees) if (cut.felled.has(t.id) || cut.treeless(t.x, t.z)) cut.addStump(t);
    this.trees.length = 0; this.grid = new Grid<Tree>(32);
    for (const t of kept) {
      (t as { i: number }).i = this.trees.length;
      this.trees.push(t); this.grid.add(t, t.x, t.z);
    }
  }

  private shifting = false;
  private late = 0;
  private shift() {
    const cut = this.site.grounds;
    if (!cut?.moved.size) return;
    const left = new Set(cut.moved.keys());
    for (const t of this.trees) {
      const to = t.source === 'data' ? cut.moved.get(t.id) : undefined;
      if (!to) continue;
      cut.addStump(t);
      [t.x, t.z] = to; t.y = this.height(t.x, t.z);
      left.delete(t.id);
    }
    this.shifting = true;
    if (left.size) for (const p of this.data.props) if (p && left.has(p.id)) this.fromProp(p);
    this.shifting = false;
    this.resettle(new Set());
  }

  resettle(drop: ReadonlySet<Tree>) {
    const kept = this.trees.filter((t) => !drop.has(t));
    this.trees.length = 0; this.grid = new Grid<Tree>(32);
    for (const t of kept) { (t as { i: number }).i = this.trees.length; this.trees.push(t); this.grid.add(t, t.x, t.z); }
  }

  near(x: number, z: number, r: number): Tree[] {
    const out: Tree[] = [];
    this.grid.each(x, z, r, (t) => { if ((t.x - x) ** 2 + (t.z - z) ** 2 <= r * r) out.push(t); });
    return out;
  }

  private crowded(x: number, z: number, r: number, k = 0.75) {
    let hit = false;
    this.grid.each(x, z, r + 12, (t) => {
      if (hit) return;
      const m = Math.max(2.5, (t.radius + r) * k);
      if ((t.x - x) ** 2 + (t.z - z) ** 2 < m * m) hit = true;
    });
    return hit;
  }

  private mappedNear(x: number, z: number, r: number) {
    let n = 0;
    this.mapped.each(x, z, r, (t) => { if ((t.x - x) ** 2 + (t.z - z) ** 2 < r * r) n++; });
    return n;
  }

  private fromProp(p: Prop, crown = false) {
    const t = p.tags ?? {};
    const h = num(p.height) || num(t.height);
    let r = num(p.radius) || num(t.diameter_crown) / 2 || num(t.crown_diameter) / 2 || num(t.crown_radius);
    let trunk = num(t.circumference) / (2 * Math.PI) || num(t.trunk_radius) || num(t.dbh) / 2;
    if (trunk > 2) trunk /= 100;
    if (r && r < 1.2 && (!h || r < h * 0.1)) { trunk ||= r; r = 0; }
    const words = propText(p);
    if (ABSENT.test(t.species ?? t.genus ?? p.name ?? '')) {
      if (p.at) this.vacant.add(p.at, p.at[0], p.at[1]);
      return;
    }
    const named = matchSpecies(words);
    const broad = named < 0 && /[a-z]{4}/i.test(words) && !/unknown|other|yes/i.test(words);
    const put = (x: number, z: number, id: string) => {
      if (!this.site.inBounds(x, z)) return;
      const pinned = this.site.grounds?.moved.get(id);
      const spot = this.shifting ? pinned : crown ? this.settleCrown(x, z, r || (h || 10) * 0.3) : this.settle(x, z);
      if (!spot) return;
      const rnd = rngFrom(hashStr(id) ^ this.seed);
      const c = h ? -1 : this.crownAt(x, z), a = this.survey?.trees;
      const quad = this.onQuad(x, z);
      let known = named >= 0 ? named : c >= 0 ? a![c + 4] - 1 : -1;
      if (quad && known >= 0 && isConifer(SPECIES[known].id)) known = -1;
      let th = h || (c >= 0 ? a![c + 2] : 0), tr = r || (c >= 0 ? a![c + 3] : 0);
      if (known >= 0) {
        const s = SPECIES[known];
        if (c >= 0 && th > s.height[1] * 1.5) { th = s.height[1]; tr = r; }
        if (!th && tr) th = tr / s.spread;
      }
      let sp = known;
      if (crown && sp < 0 && th) {
        sp = this.choose(fit(this.crownMix(x, z, this.site.ground(x, z)), th, tr || th * 0.3, this.slim), x, z, rnd);
        if (tr) tr = Math.max(tr, th * SPECIES[sp].spread * 0.85);
      } else if (sp < 0) {
        const mix = this.mixAt(x, z, MIX.lawn, broad);
        sp = th ? this.choose(fit(mix, th, tr || th * 0.4), x, z, rnd) : pickSpecies(mix, rnd());
      }
      if (!pinned && (this.site.treeless(x, z) || ((crown || !words) && this.site.crowds(x, z)) || (crown && this.echo(x, z, h, r)))) this.misread.add(this.trees.length);
      const tree = this.add(id, spot[0], spot[1], sp, th, tr, 'data', rnd, trunk, p.yaw);
      if (isFelled(p)) this.misread.add(tree.roll);
      if (named >= 0 && known === named) tree.taxon = words.toLowerCase();
      if (!crown) { tree.known = true; this.mapped.add(tree, tree.x, tree.z); }
    };
    if (p.points && p.points.length > 1) {
      const len = lengthOf(p.points), n = Math.max(1, Math.round(len / 9));
      let i = 0;
      for (const q of along(p.points, len / n, 0)) put(q.x, q.z, `${p.id}#${i++}`);
    } else if (p.at) put(p.at[0], p.at[1], p.id);
  }

  private echo(x: number, z: number, h: number, r: number) {
    if (h < 30 || !r || r > h * 0.16) return false;
    return this.byTile.at(x, z).some((b) => (b.parts?.length ? b.parts : [{ polygon: b.polygon, height: b.height }]).some((q) => q.height >= 25 && q.polygon?.[0]?.length >= 3 && ringDist(q.polygon[0], x, z, 2.5) < 2.5));
  }

  private crownAt(x: number, z: number) {
    const a = this.survey?.trees;
    let best = -1, bd = 6 * 6;
    if (a) this.crowns.each(x, z, 6, (i) => { const d = (a[i] - x) ** 2 + (a[i + 1] - z) ** 2; if (d < bd) { bd = d; best = i; } });
    return best;
  }

  private onQuad(x: number, z: number) { const o = this.site.openGround(x, z); return o === 'quad' || o === 'rim'; }

  private mixAt(x: number, z: number, fallback: Mix, broad = false): Mix {
    if (this.onQuad(x, z)) return MIX.quad;
    const mix = this.survey?.mixAt?.(x, z) ?? fallback;
    if (!broad) return mix;
    const leafy = mix.filter(([id]) => !isConifer(id));
    return leafy.length ? leafy : MIX.quad;
  }

  private crownMix(x: number, z: number, g: Ground) {
    const mix = this.mixAt(x, z, MIX.lawn);
    if (g === 'wood' && (mix === MIX.lawn || mix === MIX.yard)) return MIX.wood;
    return mix === MIX.yard && this.site.roadGap(x, z, false, true) < 7 ? MIX.street : mix;
  }

  private choose(mix: Mix, x: number, z: number, rnd: () => number) {
    return pickSpecies(mix, rnd() < 0.4 ? hash2(Math.floor(x / 30), Math.floor(z / 30), this.seed + 7) : rnd());
  }

  private settle(x: number, z: number): XZ | null {
    const site = this.site;
    const ok = (a: number, b: number) => site.wallGap(a, b) > 0.6 && site.roadGap(a, b, false, true) > 0.3 && site.roadGap(a, b, false) > -0.2 && !site.onPrint(a, b, 0.4);
    if (site.areaAt(x, z)?.item.kind === 'water') return null;
    const lawn = (a: number, b: number) => ok(a, b) && site.roots(a, b, 0.3);
    return seek(x, z, lawn) ?? seek(x, z, ok);
  }

  private settleCrown(x: number, z: number, r: number): XZ | null {
    const site = this.site;
    if (this.survey?.treeless?.(x, z) || this.isVacant(x, z)) return null;
    const area = site.areaAt(x, z), kind = area?.item.kind ?? '';
    if (kind === 'water' || kind === 'construction' || kind === 'track' || kind === 'sand') return null;
    if (kind === 'pitch' && ringDist(area!.poly[0], x, z, 4) >= 4) return null;
    const ok = (a: number, b: number) => site.keepGap(a, b) > 0.3 && site.roadGap(a, b, false) > 0.2 && site.roadGap(a, b, false, true) > 0.5 && site.wallGap(a, b) > 1.2;

    const grated = (a: number, b: number) => site.keepGap(a, b) > 0.3 && site.wallGap(a, b) > 1.2 && site.inGrate(a, b);
    const spot = seek(x, z, (a, b) => (ok(a, b) && (site.soft(a, b) || !!site.grounds?.coverAt(a, b))) || grated(a, b)) ?? (kind === 'parking' || kind === 'plaza' ? seek(x, z, ok) : null);
    return !spot || this.crowded(spot[0], spot[1], r, 0.4) || site.blocked(spot[0], spot[1], 0.5) ? null : spot;
  }

  private fill(x: number, z: number, mix: Mix, rnd: () => number, scale = 1, sp = -1, spacing = 0.8) {
    const site = this.site;
    if (this.surveyed(x, z) || this.survey?.treeless?.(x, z)) return false;
    if (site.openGround(x, z)) return false;
    if (sp < 0) sp = pickSpecies(this.survey?.mixAt?.(x, z) ?? mix, rnd());
    const s = SPECIES[sp], h = (s.height[0] + (s.height[1] - s.height[0]) * rnd()) * scale, r = h * s.spread;
    if (!site.free(x, z, 1.2, Math.max(2.5, r * 0.75), 1.5)) return false;
    if (!plantable(site.ground(x, z))) return false;
    if (this.crowded(x, z, r, spacing)) return false;
    if (this.mappedNear(x, z, 45) >= 3) return false;
    this.add(`fill:${Math.round(x * 10)}_${Math.round(z * 10)}`, x, z, sp, h, 0, 'inferred', rnd);
    return true;
  }

  private fromSurvey(sv: Survey) {
    const a = sv.trees;
    for (let i = 0; i < a.length; i += 5) {
      let x = a[i], z = a[i + 1];
      const h = a[i + 2], r = a[i + 3];
      if (!this.site.inBounds(x, z, 2) || this.complete(x, z) || sv.treeless?.(x, z)) continue;
      if (this.mappedNear(x, z, Math.max(5, r * 1.1)) || this.isVacant(x, z)) continue;
      const depth = this.site.quadDepth(x, z);
      if (depth > 12 && this.mappedShallower(x, z, depth)) continue;
      const ok = (u: number, v: number) => this.site.keepGap(u, v) > 0.5 && this.site.roadGap(u, v) > 0.7 && this.site.wallGap(u, v) > 1.8 && this.site.soft(u, v, 0.6);
      if (!ok(x, z)) {
        let moved = false;
        for (const d of [1.5, 3]) {
          for (let k = 0; k < 8 && !moved; k++) {
            const u = x + Math.cos(k * 0.785) * d, v = z + Math.sin(k * 0.785) * d;
            if (ok(u, v)) { x = u; z = v; moved = true; }
          }
          if (moved) break;
        }
        if (!moved) continue;
      }
      const area = this.site.areaAt(x, z), g = area?.ground ?? 'open';
      if (g === 'blocked' && /water|track|sand|construction|field|pitch/.test(area!.item.kind) && area!.item.tags?.landuse !== 'farmyard') continue;
      if (g === 'turf') continue;
      if (this.crowded(x, z, r, 0.5) || this.site.blocked(x, z, 0.6)) continue;
      const rnd = rngFrom(hash2(Math.round(x * 10), Math.round(z * 10), this.seed) * 4294967296);
      let sp = a[i + 4] - 1;
      if (sp >= 0 && isConifer(SPECIES[sp].id) && this.onQuad(x, z)) sp = -1;
      if (sp < 0) {
        sp = this.choose(fit(this.crownMix(x, z, g), h, r), x, z, rnd);
      } else if (h > 12 && SPECIES[sp].id === 'redbud') sp = speciesIndex('maple');
      this.add(`survey:${i / 5}`, x, z, sp, h, r, 'survey', rnd);
    }
  }

  private mappedShallower(x: number, z: number, depth: number) {
    let hit = false;
    this.mapped.each(x, z, 15, (t) => { if (!hit && Math.hypot(t.x - x, t.z - z) < 15 && this.site.quadDepth(t.x, t.z) < depth - 4) hit = true; });
    return hit;
  }

  private isVacant(x: number, z: number) {
    let hit = false;
    this.vacant.each(x, z, 4, (v) => { if (Math.hypot(v[0] - x, v[1] - z) < 4) hit = true; });
    return hit;
  }

  private alongStreets() {
    for (const road of this.data.roads) {
      if (!isDrivable(road) || road.kind === 'service' || road.kind === 'busway' || road.bridge || road.tunnel || !road.points) continue;
      const key = hashStr(road.name || road.id) ^ this.seed;
      const rnd = rngFrom(hashStr(road.id) ^ this.seed);
      const rowRnd = rngFrom(key);
      const rowSp = pickSpecies(MIX.street, rowRnd());
      const spacing = 13 + rowRnd() * 5, uniform = rowRnd() < 0.7;
      const len = lengthOf(road.points);
      for (const side of ['left', 'right'] as const) {
        const off = roadWidth(road) / 2 + (hasSidewalk(road, side) ? sidewalkWidth(road) : 0.5) + 1.6;
        const sign = side === 'left' ? 1 : -1;
        for (const q of along(road.points, spacing, 10 + rnd() * 4)) {
          if (q.s > len - 10) break;
          if (rnd() < 0.12) continue;
          if (this.surveyed(q.x, q.z)) continue;
          let x = 0, z = 0, found = false;
          for (let o = off; o < off + 6 && !found; o += 1) {
            x = q.x + q.dz * o * sign; z = q.z - q.dx * o * sign;
            found = this.site.roadGap(x, z) >= 1.2 && this.site.soft(x, z, 1);
          }
          if (!found) continue;
          if (this.site.roadGap(x + q.dx * 8, z + q.dz * 8, false, true) < 2 || this.site.roadGap(x - q.dx * 8, z - q.dz * 8, false, true) < 2) continue;
          const local = this.survey?.mixAt?.(x, z);
          this.fill(x, z, MIX.street, rnd, 0.9, uniform && !local ? rowSp : -1, 0.7);
        }
      }
    }
  }

  private onLawns() {
    const b = this.site.bounds, S = 11;
    for (let i = Math.floor(b.minX / S); i * S < b.maxX; i++) for (let j = Math.floor(b.minZ / S); j * S < b.maxZ; j++) {
      const x = (i + 0.15 + hash2(i, j, this.seed) * 0.7) * S, z = (j + 0.15 + hash2(i, j, this.seed + 1) * 0.7) * S;
      const roll = hash2(i, j, this.seed + 2);
      if (this.surveyed(x, z)) continue;
      const a = this.site.areaAt(x, z), g = a?.ground ?? 'open';
      if (!plantable(g)) continue;
      const grove = noise2(x / 70, z / 70, this.seed + 3);
      let p: number, mix = MIX.lawn, scale = 1;
      if (g === 'wood') { p = 0.95; mix = MIX.wood; }
      else if (g === 'garden') { p = 0.25; mix = MIX.ornamental; scale = 0.8; }
      else if (g === 'park' || g === 'lawn') {
        const edge = ringDist(a!.poly[0], x, z, 30);
        const formal = /quad|lawn|green|mall/i.test(a!.item.name ?? '');
        p = edge < 14 ? (g === 'park' ? 0.4 : 0.3) : formal ? 0.02 : (g === 'park' ? 0.22 : 0.1) * (0.3 + grove * 1.6);
      } else {
        p = grove > 0.62 ? 0.4 : grove > 0.45 ? 0.12 : 0.03;
        if (roll < 0.3 && this.site.wallGap(x, z) < 12) { p = Math.max(p, 0.22); mix = MIX.yard; scale = 0.85; }
      }
      if (roll >= p) continue;
      const rnd = rngFrom((hash2(i, j, this.seed + 4) * 4294967296) | 0);
      this.fill(x, z, mix, rnd, scale, -1, g === 'wood' ? 0.55 : 0.9);
    }
  }

  paved?: (x: number, z: number, r: number) => readonly { x: number; z: number; yaw: number; sx: number; sz: number }[];
  private taken?: (x: number, z: number, r: number) => readonly unknown[];
  private claims = 0;
  private claimed = new WeakMap<Plant[], number>();
  private signWalls: SignWall[];
  private recorded = new WeakMap<Plant[], number>();
  pour(list: readonly { polygon: Polygon }[]) {
    if (!list.length) return false;
    this.site.pour(list);
    for (const l of [...this.tiles.values(), ...this.planted.values()]) for (let n = this.recorded.get(l) ?? 0; n < l.length; n++) {
      const p = l[n];
      if (!p.hidden && p.kind !== 'ivy' && this.site.cleared(p.x, p.z, 0.15 + Math.min(2, 0.4 * Math.max(p.sx, p.sz)))) p.hidden = true;
    }
    this.growing.clear();
    return true;
  }
  take(taken: Layout['taken']) { this.taken = taken; this.claims++; }
  uncover(g: HardGround) {
    const T = Layout.TILE;
    let any = false;
    for (let i = Math.floor((g.minX - 1) / T); i <= Math.floor((g.maxX + 1) / T); i++) for (let j = Math.floor((g.minZ - 1) / T); j <= Math.floor((g.maxZ + 1) / T); j++) {
      const l = this.tiles.get(Grid.key(i, j));
      if (l && giveWay(l, this.recorded.get(l) ?? 0)) any = true;
    }
    for (const b of this.buildingsNear((g.minX + g.maxX) / 2, (g.minZ + g.maxZ) / 2, Math.max(g.maxX - g.minX, g.maxZ - g.minZ) / 2 + 8)) {
      const l = this.planted.get(b);
      if (l && l.some((p) => touches(g, p.x, p.z, 1)) && giveWay(l, 0)) any = true;
    }
    return any;
  }
  skinHedges = false;
  tend?: (list: Plant[], i?: number, j?: number) => void;
  dressing: Dressing = { kinds: new Set(), crops: [], leafFall: 0 };

  static TILE = 64;

  plantingOf(b: Building, opened?: (bed: Plant) => void) {
    const l = this.grown(this.planted, b);
    return { beds: l.filter((p) => p.kind === 'bed'), open: (beds: readonly object[]) => {
      const gone = new Set(beds);
      for (const p of l) if (!p.hidden && (gone.has(p) || (p.bed && gone.has(p.bed)))) { p.hidden = true; if (p.kind === 'bed') opened?.(p); }
    } };
  }
  bedsOf(b: Building): Plant[] { return this.grown(this.planted, b).filter((p) => p.kind !== 'bed' && p.kind !== 'snow' && p.sy > 0.3); }

  plantsNear(x: number, z: number, r: number): Plant[] {
    const T = Layout.TILE, out: Plant[] = [];
    const take = (list: Plant[]) => { for (const p of list) if (Math.abs(p.x - x) <= r && Math.abs(p.z - z) <= r && !p.hidden) out.push(p); };
    for (let i = Math.floor((x - r) / T); i <= Math.floor((x + r) / T); i++)
      for (let j = Math.floor((z - r) / T); j <= Math.floor((z + r) / T); j++)
        take(this.grown(this.tiles, Grid.key(i, j), i, j));
    for (const b of this.buildingsNear(x, z, r)) take(this.grown(this.planted, b));
    return out;
  }

  prepare(x: number, z: number, r: number, need: number, ms: number): boolean {
    let q = this.queue;
    if (!q || Math.abs(q.x - x) + Math.abs(q.z - z) > 6) {
      const T = Layout.TILE, jobs: Growth[] = [];
      const gap = (minX: number, minZ: number, maxX: number, maxZ: number) => Math.max(minX - x, x - maxX, minZ - z, z - maxZ, 0);
      for (let i = Math.floor((x - r) / T); i <= Math.floor((x + r) / T); i++)
        for (let j = Math.floor((z - r) / T); j <= Math.floor((z + r) / T); j++) {
          const k = Grid.key(i, j);
          if (!this.tiles.has(k)) jobs.push({ gap: gap(i * T, j * T, (i + 1) * T, (j + 1) * T), k, i, j });
        }
      for (const b of this.buildingsNear(x, z, r)) if (!this.planted.has(b)) {
        const e = boundsOf(b.polygon[0]);
        jobs.push({ gap: gap(e.minX - 6, e.minZ - 6, e.maxX + 6, e.maxZ + 6), b });
      }
      q = this.queue = { x, z, at: 0, jobs: jobs.sort((m, n) => m.gap - n.gap) };
    }
    if (!q.jobs[q.at]) return true;
    const until = performance.now() + ms;
    while (q.jobs[q.at] && performance.now() < until) {
      const w = q.jobs[q.at];
      if ('b' in w ? this.sow(this.planted, w.b, 0, 0, false) : this.sow(this.tiles, w.k, w.i, w.j, false)) q.at++;
    }
    return !q.jobs[q.at] || q.jobs[q.at].gap > need + Math.max(Math.abs(q.x - x), Math.abs(q.z - z));
  }

  private queue?: { x: number; z: number; at: number; jobs: Growth[] };
  private growing = new Map<unknown, Generator<void, Plant[]>>();
  private sow<K extends number | Building>(cache: Map<K, Plant[]>, k: K, i: number, j: number, all: boolean) {
    const have = cache.get(k);
    if (have) return have;
    let g = this.growing.get(k);
    if (!g) this.growing.set(k, (g = typeof k === 'number' ? this.plant(i, j) : this.bed(k)));
    let s = g.next();
    if (all) while (!s.done) s = g.next();
    if (!s.done) return null;
    if (this.tend) { if (typeof k === 'number') this.tend(s.value, i, j); else this.tend(s.value); }
    const cut = this.site.grounds;
    if (cut?.clearings.length) for (let n = this.recorded.get(s.value) ?? 0; n < s.value.length; n++) { const p = s.value[n]; if (cut.clears('plants', p.x, p.z, typeof k === 'number' ? undefined : k.id)) p.hidden = true; }
    giveWay(s.value, this.recorded.get(s.value) ?? 0);
    this.growing.delete(k); cache.set(k, s.value);
    return s.value;
  }
  private grown<K extends number | Building>(cache: Map<K, Plant[]>, k: K, i = 0, j = 0) {
    const l = cache.get(k) ?? this.sow(cache, k, i, j, true)!;
    if (this.taken && this.claimed.get(l) !== this.claims) {
      this.claimed.set(l, this.claims);
      for (let n = this.recorded.get(l) ?? 0; n < l.length; n++) {
        const p = l[n];
        if (p.hidden || p.kind === 'ivy' || !this.taken(p.x, p.z, Math.min(0.8, 0.35 * Math.max(p.sx, p.sz))).length) continue;
        p.hidden = true;
      }
    }
    return l;
  }

  private buildingsNear(x: number, z: number, r: number) {
    const seen = new Set<Building>();
    this.byTile.each(x, z, r, (b) => seen.add(b));
    return seen;
  }

  private *bed(b: Building): Generator<void, Plant[]> {
    const l: Plant[] = [];
    yield* this.foundation(b, (...a) => { const p = this.put(l, ...a); if (p.kind !== 'bed' && p.kind !== 'ivy' && p.kind !== 'snow') p.bed = l[l.length - 2]; return p; });
    return ownWalls(this.data, this.site, this.seed, b, l, this.dressing.heroes);
  }

  private byTile = new Grid<Building>(64);
  private planted = new Map<Building, Plant[]>();
  private put(out: Plant[], kind: PlantKind, x: number, z: number, yaw: number, sx: number, sy: number, sz: number, seed: number, tone = 0) {
    const p: Plant = { kind, x, y: this.height(x, z), z, yaw, sx, sy, sz, seed, tone };
    const reach = 0.15 + Math.min(2, 0.4 * Math.max(sx, sz));
    if (this.site.onPrint(x, z, reach) || this.site.covered(x, z, reach) || this.site.cleared(x, z, reach)) p.hidden = true;
    out.push(p);
    return p;
  }

  private *plant(i: number, j: number): Generator<void, Plant[]> {
    const T = Layout.TILE, out: Plant[] = [];
    const put = (kind: PlantKind, x: number, z: number, yaw: number, sx: number, sy: number, sz: number, seed: number, tone = 0) => this.put(out, kind, x, z, yaw, sx, sy, sz, seed, tone);

    for (const p of this.plantProps.cell(i, j) ?? []) {
      const rnd = rngFrom(hashStr(p.id));
      const hedge = p.kind === 'hedge' || p.tags?.barrier === 'hedge';
      const flowers = /flower/.test(p.kind);
      if (p.points && p.points.length > 1) {
        for (let k = 0; k < p.points.length - 1; k++) {
          const [ax, az] = p.points[k], [bx, bz] = p.points[k + 1], len = Math.hypot(bx - ax, bz - az);
          if (len < 0.3) continue;
          const n = Math.ceil(len / 2.4), yaw = yawFromDir(bx - ax, bz - az);
          for (let m = 0; m < n; m++) {
            const t = (m + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
            if (Math.floor(x / T) !== i || Math.floor(z / T) !== j) continue;
            const h = clamp(num(p.height) || num(p.tags?.height) || 1.2, 0.3, 8), skin = this.skinHedges && /hedge/i.test(p.kind);
            if (flowers) put('flowers', x, z, yaw, 1.2, 0.5, len / n, rnd());
            else {
              put('hedge', x, z, yaw, skin ? 1.25 : 1.0, skin ? h + 0.12 : h, len / n + (skin ? 0.3 : 0.1), rnd());
              out[out.length - 1].skin = skin;
            }
          }
        }
      } else if (p.at) {
        const h = clamp(num(p.height) || (flowers ? 0.5 : 1.1), 0.3, 3.5), w = clamp(num(p.radius) * 2 || h * 1.3, 0.5, 5);
        put(flowers ? 'flowers' : hedge ? 'hedge' : 'shrub', p.at[0], p.at[1], p.yaw ?? rnd() * 6.28, w, h, w, rnd(), Math.floor(rnd() * 60));
      }
    }
    out.push(...yardShrubs(this.data, i * T, j * T, T));

    if (this.signWalls.length) plantSignWalls(this.signWalls, i * T, j * T, T, put);

    for (const h of this.site.grounds?.hedges ?? []) {
      if (h.b.maxX < i * T || h.b.minX > i * T + T || h.b.maxZ < j * T || h.b.minZ > j * T + T) continue;
      const rnd = rngFrom(hashStr(h.id)), tone = 1 + (hashStr(h.id) % 59);
      for (let k = 1; k < h.path.length; k++) {
        const [ax, az] = h.path[k - 1], [bx, bz] = h.path[k], len = Math.hypot(bx - ax, bz - az);
        if (len < 0.3) continue;
        const n = Math.ceil(len / 2), yaw = yawFromDir(bx - ax, bz - az);
        for (let m = 0; m < n; m++) {
          const t = (m + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, seed = rnd();
          if (Math.floor(x / T) !== i || Math.floor(z / T) !== j) continue;
          out.push({ kind: 'hedge', x, y: this.height(x, z), z, yaw, sx: h.width, sy: h.height, sz: len / n + 0.1, seed, tone });
        }
      }
    }
    if (this.site.grounds?.plants.length) standLaid(this, this.data.buildings, i * T, j * T, T, this.height, this.entrances, out);

    this.recorded.set(out, out.length);
    const x0 = i * T, z0 = j * T;
    for (const a of this.site.areaInfo) {
      if (a.ground !== 'garden' || a.b.maxX < x0 || a.b.minX > x0 + T || a.b.maxZ < z0 || a.b.minZ > z0 + T) continue;
      if (isPlanterBed(a.area)) { plantPlanter(this, a.area, x0, z0, T, put); continue; }
      const name = a.area.name ?? '';
      if (/dry garden|rock garden|zen/i.test(name)) continue;
      const S = a.size > 4000 ? 5 : 2.2, tone = hashStr(a.area.id) % 60;
      for (let u = Math.ceil(Math.max(a.b.minX, x0) / S); u * S < Math.min(a.b.maxX, x0 + T); u++) {
        yield;
        for (let v = Math.ceil(Math.max(a.b.minZ, z0) / S); v * S < Math.min(a.b.maxZ, z0 + T); v++) {
          const r = hash2(u, v, 11), x = (u + hash2(u, v, 12) * 0.6) * S, z = (v + hash2(u, v, 13) * 0.6) * S;
          if (r > 0.6 || this.site.areaAt(x, z)?.item !== a.area) continue;
          if (this.site.roadGap(x, z) < 0.8 || this.site.wallGap(x, z) < 1 || this.site.keepGap(x, z) < 0.3) continue;
          let patch = noise2(x / 9, z / 9, 5);
          if (/rain|prairie|pollinator/i.test(name)) patch *= 0.85;
          if (/tea|zen|japan/i.test(name)) patch = 0.45 * patch + 0.6;
          if (patch > 0.62) put('shrub', x, z, r * 10, 1.3 + r, 0.9 + r, 1.3 + r, r, tone);
          else if (patch < 0.36) put(this.dressing.kinds.has('prairie') && /rain|prairie|pollinator|native/i.test(name) ? 'prairie' : 'grasses', x, z, r * 10, 1.1, 0.9 + r * 0.6, 1.1, r, tone);
          else put('flowers', x, z, r * 10, 1.5, 0.45 + r * 0.3, 1.5, r, (tone + (patch > 0.5 ? 1 : 0)) % 60);
        }
      }
    }
    if (this.dressing.kinds.size) yield* dress(this, this.dressing, x0, z0, T, (kind, x, z, yaw, sx, sy, sz, seed, tone) => this.put(out, kind, x, z, yaw, sx, sy, sz, seed, tone));
    return out;
  }

  private *foundation(b: Building, put: Put): Generator<void, void> {
    if (bareStore(b)) return;
    if (/parking|stadium|arena|utility|garage|shed|industrial|roof|carport/.test(b.kind)) return;
    const ring = b.polygon[0], area = ringArea(ring);
    if (Math.abs(area) < 40) return;
    const rnd = rngFrom(hashStr(b.id) ^ this.seed ^ 0x51ed);
    const house = b.kind === 'house' || (b.kind === 'residential' && Math.abs(area) < 400);
    const commercial = b.kind === 'commercial' || b.facade?.windowStyle === 'storefront' || b.facade?.ground?.windowStyle === 'storefront';
    const { kinds } = this.dressing, extra = rngFrom(hashStr(b.id) ^ this.seed ^ 0x1f3);
    if (kinds.has('ivy') && !b.landmark && !this.dressing.heroes?.has(b.id) && /academic|dorm|library/.test(b.kind) && /brick|stone/.test(b.facade?.material ?? '') && (b.yearBuilt ?? 2000) < 1960 && extra() < 0.35) {
      const sgn = area > 0 ? 1 : -1;
      for (let k = 0; k < ring.length; k++) {
        const [ax, az] = ring[k], [bx, bz] = ring[(k + 1) % ring.length], len = Math.hypot(bx - ax, bz - az);
        if (len < 10 || extra() > 0.3) continue;
        const dx = (bx - ax) / len, dz = (bz - az) / len, nx = dz * sgn, nz = -dx * sgn, run = Math.min(len * 0.6, 6 + extra() * 10), at = 1 + extra() * (len - run - 2), n = Math.round(run / 3);
        for (let m = 0; m < n; m++) {
          const t = at + ((m + 0.5) * run) / n, x = ax + dx * t + nx * 0.15, z = az + dz * t + nz * 0.15;
          if (this.site.wallGap(x + nx, z + nz) < 0.9 || this.site.keepGap(x, z) < 1.5) continue;
          const env = Math.sin(((m + 0.5) / n) * Math.PI);
          put('ivy', x, z, yawFromDir(nx, nz), run / n + 0.6, Math.min(b.height * 0.6, 3 + env * 2.5 + extra()), 0.2, extra());
        }
      }
    }
    yield;
    const formal = frontsQuad(this.site, b);
    if (rnd() > (commercial ? 0.25 : house ? 0.7 : 0.9) && !formal) return;
    let ents: Entrance[] = [];
    try { ents = this.entrances(b) ?? []; } catch { ents = b.entrances ?? []; }
    yield;
    if (formal) yield* formalBeds(this.site, b, ents, kinds, rnd, (x, z) => [...this.near(x, z, 3), ...(this.site.grounds?.stumpsNear(x, z, 3) ?? [])].reduce((d, t) => Math.min(d, Math.hypot(t.x - x, t.z - z) - t.trunk), 3), put);
    const style = rnd(), tone = Math.floor(rnd() * 60), modern = b.facade?.windowStyle === 'curtain' || (b.yearBuilt ?? 0) > 1995;
    const shrubH = 0.8 + rnd() * 0.6, beds: XZ[] = [];
    const fits = (x: number, z: number, r: number) => {
      if (!this.site.free(x, z, r * 0.6, r * 0.45, r * 0.5)) return false;
      const g = this.site.ground(x, z);
      if (!plantable(g) || g === 'wood') return false;
      if (this.survey && g === 'open' && this.survey.cover(x, z) === 4) return false;
      return !this.crowded(x, z, 0, 0.2) && !this.site.grounds?.stumpsNear(x, z, 3).some((t) => Math.hypot(t.x - x, t.z - z) < Math.max(2.5, t.radius * 0.2)) && !beds.some((q) => Math.hypot(q[0] - x, q[1] - z) < r + 2);
    };
    let budget = house ? 14 : 70;

    for (const e of ents) {
      if (!e?.at || (!e.main && ents.length > 1) || rnd() < 0.25 || (formal && this.site.quadGap(e.at[0], e.at[1]) < 45)) continue;
      const [fx, fz] = yawForward(e.yaw ?? 0), gap = doorRoom(b, e) + 2.9;
      for (const s of [-1, 1]) {
        const x = e.at[0] - fz * gap * s + fx * 1.6, z = e.at[1] + fx * gap * s + fz * 1.6;
        if (!fits(x, z, 2) || this.site.wallGap(x, z) > 5) continue;
        const yaw = yawFromDir(-fz, fx);
        put('bed', x, z, yaw, 2.2, 0.05, 3.6, rnd());
        put(modern && style < 0.5 ? 'grasses' : 'flowers', x, z, yaw, 1.8, 0.5, 3.2, rnd(), tone);
        beds.push([x, z]);
      }
    }

    const sgn = area > 0 ? 1 : -1;
    for (let k = 0; k < ring.length && budget > 0; k++) {
      const [ax, az] = ring[k], [bx, bz] = ring[(k + 1) % ring.length], len = Math.hypot(bx - ax, bz - az);
      if (len < 5) continue;
      const dx = (bx - ax) / len, dz = (bz - az) / len;
      const nx = dz * sgn, nz = -dx * sgn;
      const front = ents.some((e) => e?.at && ringDist([[ax, az], [bx, bz]], e.at[0], e.at[1]) < 4);
      if (kinds.has('snow') && nz < -0.7 && extra() < 0.3) {
        const t = 2.5 + extra() * len * 0.5, x = ax + dx * t + nx * 1.3, z = az + dz * t + nz * 1.3;
        if (fits(x, z, 1.5)) put('snow', x, z, yawFromDir(nx, nz), 4, 0.4, 2, extra(), TONE.drift); beds.push([x, z]);
      }
      if (formal && this.site.quadGap(ax + dx * len / 2, az + dz * len / 2) < 45) continue;
      if (!front && rnd() < (house ? 0.75 : 0.45)) continue;
      const yaw = yawFromDir(dx, dz);
      const kind: PlantKind = nz < -0.5 && kinds.has('cover') && (tone * 7 + k) % 3 === 0 ? 'cover' : style < 0.4 ? 'hedge' : style < 0.8 || !modern ? 'shrub' : 'grasses';
      const off = kind === 'hedge' ? 1.5 : 1.4;
      const step = kind === 'hedge' ? 2 : 1.7 + rnd() * 0.8;
      const run = 6 + Math.floor(rnd() * 8);
      let m = 0;
      yield;
      for (let t = 1.5; t < len - 1.5 && budget > 0; t += step, m++) {
        if (!house && m % (run + 3) >= run) continue;
        if ((m & 7) === 7) yield;
        const x = ax + dx * t + nx * off, z = az + dz * t + nz * off;
        if (!fits(x, z, 1.3)) continue;
        budget--;
        put('bed', x, z, yaw, 2.4, 0.04, step + 0.05, rnd());
        const v = 0.85 + rnd() * 0.3;
        if (kind === 'hedge') put('hedge', x, z, yaw, 1.0, shrubH, step + 0.08, rnd(), tone);
        else if (kind === 'cover') put('cover', x, z, yaw, 2.3, 0.2, step + 0.7, rnd(), tone);
        else if (kind === 'grasses') put('grasses', x, z, rnd() * 6.28, 1.2 * v, 1.0 * v, 1.2 * v, rnd(), tone);
        else put('shrub', x, z, rnd() * 6.28, 1.5 * v, shrubH * v, 1.5 * v, rnd(), tone);
      }
    }
  }
}
