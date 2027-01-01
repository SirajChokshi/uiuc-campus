import * as THREE from 'three/webgpu';
import { lampKey, sceneryLamps } from '../../cutover/envlink-tap.ts';
import { wakeMatrix } from '../../core/matrices.ts';
import type { RAPIER } from '../../core/physics.ts';
import type { Ctx, Quality } from '../../core/types.ts';
import type { Site } from './layout.ts';
import { Sheltered } from './intrusion.ts';
import { LooseStops } from './nport1/stops.ts';
import { drawDepartures } from './realism/art.ts';
import { SHARP, StopLook, type Host } from './realism/index.ts';
import { displayMaterial } from './realism/material.ts';
import { ShelterGlass } from './rendering/lightpop/shelter-glass.ts';


const RADIUS: Record<Quality, number> = { low: 130, medium: 180, high: 240, ultra: 300 };
const STEP: Record<Quality, number> = { low: 25, medium: 6, high: 10, ultra: 12 };

export class Furniture {
  readonly group = new THREE.Group();
  private ctx: Ctx;
  private sites: Site[];
  private radius: number;
  private move: number;
  private cx = Infinity; private cz = Infinity;
  private cleanup: (() => void)[] = [];
  private shown = '';
  readonly look: StopLook;
  private liveCanvas = document.createElement('canvas');
  private liveTex: THREE.CanvasTexture;
  private live: THREE.Mesh;
  private liveSite: Site | null = null;
  private liveKey = '';
  private liveAt = -1;
  private pave = true;
  private shelter: Sheltered<Site>;
  private paved = '';
  private at: [number, number] | null = null;
  private loose: LooseStops;
  private glass: ShelterGlass;
  private host: Host = {
    ground: (a, b) => this.ground(a, b),
    terrain: (a, b) => this.ctx.geo.height(a, b),
    collide: (s, ox, y, oz, b) => this.loose.collide(s, ox, y, oz, b, this.collide(s, ox, y + b.y, oz, b.x, b.z, b.w, b.h, b.d)),
    lamp: (a, b, c) => { sceneryLamps.add(lampKey(a, b, c)); this.cleanup.push(this.glass.lamp(this.ctx.services.env.addLamp({ x: a, y: b, z: c }, '#fff1dc', 8, 9))); },
  };

  constructor(ctx: Ctx, sites: Site[]) {
    this.ctx = ctx; this.sites = sites;
    this.glass = new ShelterGlass(ctx.services.env);
    this.radius = RADIUS[ctx.config.quality] ?? 240;
    this.move = STEP[ctx.config.quality] ?? 10;
    this.group.name = 'transit:stops';
    ctx.scene.add(this.group);
    this.look = new StopLook(ctx, sites, this.radius, () => { this.clear(); this.shown = ''; if (this.at) this.rebuild(...this.at); });
    this.loose = new LooseStops({ ctx, look: this.look });
    this.liveCanvas.width = 720; this.liveCanvas.height = 200;
    this.liveTex = new THREE.CanvasTexture(this.liveCanvas); this.liveTex.colorSpace = THREE.SRGBColorSpace;
    this.live = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), displayMaterial(this.liveTex, this.look.look.night));
    this.live.visible = false; this.live.matrixAutoUpdate = false;
    ctx.scene.add(this.live);
    this.shelter = new Sheltered(ctx, () => this.sites, (x, z) => this.ground(x, z), () => { if (this.at) this.rebuild(...this.at); });
  }

  update(x: number, z: number) {
    this.look.update(this.ctx.services.env?.night ?? 0);
    const nature = this.ctx.services.nature;
    if (this.pave && nature) {
      this.pave = false;
      const cover = this.look.paving(this.sites);
      if (cover.key !== this.paved) { this.paved = cover.key; nature.keepLawnOff?.(cover.near, 'transit'); }
    }
    if (Math.hypot(x - this.cx, z - this.cz) < this.move) return;
    this.cx = x; this.cz = z;
    this.rebuild(x, z);
  }

  redraw() { this.shown = ''; this.cx = Infinity; this.pave = true; this.liveAt = -1; }

  private rebuild(x: number, z: number) {
    const near = this.sites.map((s) => ({ s, d: Math.hypot(s.x - x, s.z - z) })).filter((e) => e.d < this.radius && !this.shelter.has(e.s)).sort((a, b) => a.d - b.d).slice(0, 40).map((e) => e.s);
    this.at = [x, z];
    const levels = this.look.levels(near, x, z);
    const key = near.map((s, i) => `${s.stop.data.id}:${levels[i].lod}.${levels[i].shelter}.${levels[i].sign}${i < SHARP ? '*' : ''}`).sort().join('|');
    if (key === this.shown) return;
    this.clear(); this.look.update(this.ctx.services.env?.night ?? 0);
    this.shown = key;
    if (!near.length) return;
    this.group.add(...this.look.build(near, levels, this.host));
    this.loose.built(this.group.children);
    this.glass.built(this.group.children);
  }

  private clear() {
    for (const f of this.cleanup) f();
    this.cleanup = [];
    this.glass.clear();
    this.loose.built([]);
    for (const o of [...this.group.children] as THREE.InstancedMesh[]) { o.removeFromParent(); if (o.isInstancedMesh) o.dispose(); else o.geometry.dispose(); }
  }

  private ground(x: number, z: number) { const g = this.ctx.geo.height(x, z), y = this.ctx.services.world.groundY(x, z, g); return Number.isFinite(y) ? y : g; }
  private collide(s: Site, ox: number, y: number, oz: number, lx: number, lz: number, w: number, h: number, d: number) {
    const ph = this.ctx.physics;
    const c: RAPIER.Collider = ph.addBox({ x: ox + lx * s.sdx - lz * s.sdz, y, z: oz + lx * s.sdz + lz * s.sdx }, { x: w, y: h, z: d }, Math.atan2(-s.sdz, s.sdx), { kind: 'bus_stop', id: s.stop.data.id });
    this.cleanup.push(() => ph.remove(c));
    return c;
  }

  setLive(s: Site | null, rows: () => { num: string; text: string; eta: string }[]) {
    if (!s || !s.shelter || this.shelter.has(s)) { this.live.visible = false; this.liveSite = null; return; }
    const r = rows(), key = JSON.stringify(r);
    if (s !== this.liveSite || this.liveAt !== this.look.version) {
      this.liveSite = s; this.liveKey = ''; this.liveAt = this.look.version;
      const m = this.look.live(s, this.host);
      this.live.visible = !!m;
      if (m) { this.live.matrix.copy(m); this.live.matrixWorldNeedsUpdate = true; wakeMatrix(this.live); }
    }
    if (!this.live.visible) return;
    if (key === this.liveKey) return;
    this.liveKey = key;
    drawDepartures(this.liveCanvas.getContext('2d')!, 720, 200, r);
    this.liveTex.needsUpdate = true;
  }
}
