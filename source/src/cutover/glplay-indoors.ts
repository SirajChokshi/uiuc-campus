
import type { Building } from '../core/data.ts';
import { boundsOf } from '../core/geo.ts';
import { outlook } from '../core/outlook.ts';
import type { Ctx } from '../core/types.ts';
import { Sight } from '../modules/render/inlight-cull.ts';
import type { Any } from './api.ts';
import type { GlCore, GlEngine, GlView } from './gl-api.ts';
import { Carve } from './glplay-carve.ts';
import { wallsNear } from './glplay-doors.ts';
import { walls } from './glplay-seams.ts';
import { buildingKey, heroKey } from './hide.ts';
import { rasterise, spansOf } from './inlight-volume.ts';

const THIN = 1.6;

export class Indoors {
  readonly stats = { frames: 0, sealed: 0, keyed: 0, shells: 0, carveMs: 0, carved: false, doors: 0, walls: 0 };
  private ctx: Ctx;
  private gl: GlCore;
  private E: GlEngine;
  private carve: Carve;
  private sight: Sight;
  private ids: Map<string, Building> | null = null;
  private at: Any = null;
  private floor: Any = null;
  private version = -1;
  private count = -1;
  private shut = false;
  private drawing = false;
  private tick = 0;
  private undo: () => void;

  constructor(gl: GlCore, E: GlEngine) {
    const ctx = (this.ctx = gl.ctx);
    this.gl = gl; this.E = E;
    this.carve = new Carve(gl);
    this.sight = new Sight(ctx);
    const S = gl.submit, prepare = S.prepare.bind(S);
    S.prepare = (v: GlView) => {
      if (this.drawing && v.kind === 'main') {
        if (this.shut) { gl.meshes.visible = false; return; }
        if (outlook.thin) v.lod *= THIN;
      }
      prepare(v);
    };
    const env: Any = ctx.services.env, post = env.post, render = post.render, draw = () => render.call(post);
    post.render = () => this.frame(env.frame?.groundY ?? 0, draw);
    let last: { d: unknown; at: number; o: Any } | null = null;
    walls.near = (d) => {
      if (last?.d === d && last.at === gl.store.version) return last.o;
      this.stats.doors++;
      last = { d, at: gl.store.version, o: wallsNear(gl, d) };
      this.stats.walls = last.o.children.reduce((n: number, m: Any) => n + m.geometry.attributes.position.count / 3, 0);
      return last.o;
    };
    this.undo = () => { S.prepare = prepare; post.render = render; walls.near = undefined; };
  }

  private hidden(): Set<string> { return (globalThis as Any).__inside?.hidden ?? new Set(); }

  private sync() {
    const H = this.E.hiding, S: Any = this.ctx.services;
    if (!H) return;
    for (const id of this.hidden()) {
      const keys = [buildingKey(id)], hero = S.heroes?.get?.(id)?.id;
      if (hero) keys.push(heroKey(hero));
      for (const i of (S.heroes?.insets ?? []) as Any[]) if (i.building === id && i.id !== hero) keys.push(heroKey(i.id));
      for (const k of keys) if (H.has(k) && !H.isHidden(k)) this.E.hide(k, true);
    }
  }

  private find = (id: string) => (this.ids ??= new Map(this.ctx.data.buildings.map((b) => [b.id, b]))).get(id);

  private follow() {
    const S: Any = this.ctx.services, st = S.interiors?.inside ?? null, fl = st ? S.interiors.floor : null, H = this.E.hiding;
    const same = st === this.at && fl === this.floor;
    if (same && (H?.version ?? 0) === this.version && this.hidden().size === this.count) return;
    if (st) this.sync();
    this.at = st; this.floor = fl; this.version = H?.version ?? 0; this.count = this.hidden().size;
    if (!st) {
      this.carve.set(null);
      Object.assign(this.stats, { keyed: 0, shells: 0, carved: false });
      return;
    }
    const t0 = performance.now(), ids = new Set<string>([st.building.id, ...this.hidden()]);
    const off = (k: string) => !!H && H.has(k) && H.isHidden(k);
    const gone = (id: string) => { const hero = H && S.heroes?.get?.(id)?.id; return off(buildingKey(id)) || (!!hero && off(heroKey(hero))); };
    const left = [...ids].filter((id) => !gone(id));
    if (same && ids.size - left.length === this.stats.keyed) return;
    this.stats.keyed = ids.size - left.length; this.stats.shells = left.length;
    const shells = left.map((id) => (id === st.building.id ? st.building : this.find(id))).filter(Boolean) as Building[];
    const b = boundsOf(st.building.polygon[0]);
    const near = this.ctx.geo.buildingsNear((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 2 + 4).filter((q) => !ids.has(q.id)).map((q) => q.polygon);
    const V = rasterise(spansOf(S, shells), near, (x, z) => this.ctx.geo.height(x, z));
    this.carve.set(V);
    this.stats.carved = !!V;
    this.stats.carveMs = +(performance.now() - t0).toFixed(1);
  }

  private frame(groundY: number, post: () => void) {
    try { this.follow(); } catch (e) { this.gl.fail(e); }
    if (!this.at) { post(); return; }
    this.stats.frames++;
    if (++this.tick % 30 === 0) this.carve.refresh();
    this.shut = this.sight.look(groundY);
    if (this.shut) this.stats.sealed++;
    this.drawing = true;
    try { post(); } finally { this.drawing = false; this.shut = false; this.sight.end(); }
  }

  dispose() { this.undo(); this.carve.dispose(); }
}
