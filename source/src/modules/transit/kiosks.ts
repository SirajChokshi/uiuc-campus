import * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../core/assets.ts';
import type { Ctx } from '../../core/types.ts';
import { MeshBuilder } from './mesh.ts';
import type { Stop } from './network.ts';
import { displayMaterial } from './realism/material.ts';
import { KIOSK_ROWS, drawKiosk, drawTicker, type Departure } from './signs.ts';

const W = 768, TICKER = 96, SW = 432, SH = 768, H = TICKER + SH;
const REACH = 40, MOST = 3;
const LIFT = 0.006;

interface Faces { screen_size_m?: unknown; led_size_m?: unknown; faces?: { screen?: unknown; led?: unknown }[] }
interface Spot { prop_id?: string; stop_id?: string; at?: number[] }
const vec = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every(Number.isFinite);
const uv = (w: number, top: number, h: number): [number, number, number, number] => [1 / W, 1 - (top + h - 1) / H, (w - 1) / W, 1 - (top + 1) / H];

export interface Kiosk { stop: Stop; x: number; y: number; z: number; yaw: number; geometry: THREE.BufferGeometry }

function screens(f: Faces) {
  const b = new MeshBuilder();
  const face = (at: unknown, size: unknown, t: ReturnType<typeof uv>) => {
    if (!vec(at, 3) || !vec(size, 2)) return;
    const k = at[2] < 0 ? -1 : 1, [w, h] = size;
    b.quad([at[0] - (k * w) / 2, at[1] - h / 2, at[2] + k * LIFT], [k * w, 0, 0], [0, h, 0], t);
  };
  for (const q of Array.isArray(f.faces) ? f.faces : []) {
    face(q?.led, f.led_size_m, uv(W, 0, TICKER));
    face(q?.screen, f.screen_size_m, uv(SW, TICKER, SH));
  }
  return b.empty ? null : b.build();
}

export function findKiosks(entries: Iterable<AssetEntry>, world: Pick<Ctx['services']['world'], 'propsNear'>, stops: Map<string, Stop>): Kiosk[] {
  const out: Kiosk[] = [];
  if (!world.propsNear) return out;
  for (const e of entries) {
    const f = e.extra?.departure_faces as Faces | undefined, list = e.extra?.placements as Spot[] | undefined;
    const geometry = e.category === 'props' && f && Array.isArray(list) ? screens(f) : null;
    if (!geometry) continue;
    for (const s of list!) {
      const stop = s?.stop_id ? stops.get(s.stop_id) : undefined;
      if (!stop) continue;
      const exact = vec(s.at, 2), [x, z] = exact ? s.at! : stop.data.at;
      const p = world.propsNear(x, z, exact ? 0.5 : 60).find((q) => q.id === s.prop_id || (exact && q.id.startsWith(`${e.id}#`)));
      if (p) out.push({ stop, x: p.x, y: p.y, z: p.z, yaw: p.yaw, geometry });
    }
  }
  return out;
}

interface Display { kiosk: Kiosk | null; key: string; g: CanvasRenderingContext2D; tex: THREE.CanvasTexture; mesh: THREE.Mesh }

export class Kiosks {
  readonly list: Kiosk[];
  private scene: THREE.Object3D;
  private pool: Display[] = [];
  private night: Ctx['services']['env']['uniforms'];

  constructor(ctx: Ctx, stops: Map<string, Stop>) {
    this.scene = ctx.scene; this.night = ctx.services.env?.uniforms;
    this.list = findKiosks(ctx.assets?.entries?.values() ?? [], ctx.services.world, stops);
  }

  update(x: number, z: number, rows: (s: Stop) => Departure[]) {
    if (!this.list.length) return;
    const away = (k: Kiosk) => Math.hypot(k.x - x, k.z - z);
    const near = this.list.filter((k) => Math.abs(k.x - x) < REACH && away(k) < REACH).sort((a, b) => away(a) - away(b)).slice(0, MOST);
    for (const d of this.pool) if (d.kiosk && !near.includes(d.kiosk)) { d.kiosk = null; d.mesh.visible = false; }
    for (const k of near) {
      const d = this.pool.find((q) => q.kiosk === k) ?? this.pool.find((q) => !q.kiosk) ?? this.make(k.geometry);
      if (d.kiosk !== k) {
        d.kiosk = k; d.key = ''; d.mesh.geometry = k.geometry; d.mesh.visible = true;
        d.mesh.position.set(k.x, k.y, k.z); d.mesh.rotation.y = k.yaw;
      }
      const r = rows(k.stop).slice(0, KIOSK_ROWS), key = `${r.length}:${r.map((q) => `${q.route.id}|${q.text}|${q.eta}`).join(';')}`;
      if (key === d.key) continue;
      d.key = key;
      drawTicker(d.g, 0, 0, W, TICKER, r);
      drawKiosk(d.g, 0, TICKER, SW, SH, k.stop.data.name, r);
      d.tex.needsUpdate = true;
    }
  }

  private make(geometry: THREE.BufferGeometry) {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d')!;
    g.fillStyle = '#dcdedd'; g.fillRect(0, 0, W, H);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const mesh = new THREE.Mesh(geometry, displayMaterial(tex, this.night?.night, 1 - TICKER / H, 4));
    mesh.name = 'transit:kiosk';
    this.scene.add(mesh);
    const d: Display = { kiosk: null, key: '', g, tex, mesh };
    this.pool.push(d);
    return d;
  }
}
