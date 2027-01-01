import * as THREE from 'three/webgpu';
import type { IndoorView } from '../../core/seamless/indoor-view.ts';
import { floorLights } from '../../core/seamless/infeat-lights.ts';
import type { Feature, Frame, Host } from './features.ts';
import { EnclosedPeople } from './infeat-ahead.ts';
import { infeatOn } from './infeat-switch.ts';
import { clearFog, dropHeadlamps, markLit } from './infeat-trim.ts';
import { Fn, T, type N } from './tsl.ts';



type Loaded = { features: Feature[]; names: string[] };
interface Parts { shadow: THREE.RenderTarget; takes(m: N, lights: () => THREE.Texture[] | null): boolean; tick(): void; redraw(): void; holds(): boolean; ahead(o: N, m: N, lights: N): N; drawn(o: N, lights: N): N; foresee(...a: N[]): void; forget(): void; foresight: object }
interface Rigged {
  rig: { fx: Loaded; fog: N; lighting: N; q?: { ao: unknown } };
  rest: { add(t: N): void };
  ahead: { view: IndoorView | null; over: boolean; binds: { on: boolean; rank: number } } | null;
}

const mapsIn = (n: N) => { const out: THREE.Texture[] = []; n?.traverse?.((q: N) => { if (q.isTextureNode && q.value?.isDataTexture && !out.includes(q.value)) out.push(q.value); }); return out; };

function floorOf(root: THREE.Object3D): THREE.Object3D | null {
  for (let o: THREE.Object3D | null = root; o; o = o.parent) if (o.name.startsWith('interior:') && (o.userData.light?.isDataTexture || o.name === 'interior:stock')) return o;
  return null;
}

export function lightMaps(floor: THREE.Object3D, m: N): THREE.Texture[] {
  if (!m.emissiveNode || !m.aoNode) return [];
  const fill = mapsIn(m.emissiveNode), both = mapsIn(m.aoNode).filter((t) => fill.includes(t)), own = floor.userData.light;
  return both.includes(own) ? [own, ...both.filter((t) => t !== own)] : both;
}

export class Infeat {
  readonly stats = { routed: 0, arrived: 0, left: 0, people: null as EnclosedPeople['stats'] | null, twins: null as object | null };
  lent = false;
  readonly fog: N;
  private host: Host;
  private fx: Loaded;
  private parts: Parts;
  private lists: { outside: N; inside: N };
  private people: EnclosedPeople | null = null;
  private awake = false;
  private later: () => Rigged['ahead'];
  private yaw = 0;
  private still = 0;
  private twins = new WeakMap<IndoorView, IndoorView>();

  constructor(host: Host, of: Rigged, housing: { sun?: (p: N, other: () => N) => N }, vis: (p: N) => N, later: () => Rigged['ahead']) {
    const { rig, rest } = of, { ctx } = host, r: N = ctx.renderer, scene = ctx.scene;
    this.host = host; this.fx = rig.fx; this.parts = host.shared.interior.parts; this.lists = host.room.enclosed!;
    const inside = this.lists.inside, parts = this.parts;
    this.later = later;
    let fog = rig.fog;
    if (infeatOn(ctx, 'trim')) {
      dropHeadlamps(inside);
      const clear = clearFog(rig.fx, rig.fog, !!rig.q?.ao);
      if (clear) { markLit(host.room.model!); fog = clear; }
    }
    this.fog = fog;

    const M = r._nodes;
    if (typeof M?._createNodeBuilder === 'function' && typeof M.getCacheKey === 'function' && typeof M.getFogNode === 'function') {
      const make = M._createNodeBuilder, key = M.getCacheKey, fogOf = M.getFogNode;
      let now = false;
      M._createNodeBuilder = function (ro: N, m: N) {
        const b = make.call(this, ro, m);
        if (ro.lightsNode === inside && ro.scene === scene && b.fogNode) b.fogNode = fog;
        return b;
      };
      M.getFogNode = function (s: N) { return now ? fog : fogOf.call(this, s); };
      M.getCacheKey = function (s: N, lights: N) {
        if (lights !== inside || s !== scene) return key.call(this, s, lights);
        now = true;
        try { return key.call(this, s, lights); } finally { now = false; }
      };
    }
    const sun = housing.sun;
    if (sun) housing.sun = (p, other) => Fn((b: N) => T.float(b.lightsNode === inside ? vis(p) : sun(p, other)))();

    rest.add(parts.shadow);

    if (host.capture || !infeatOn(ctx, 'ahead')) return;
    const people = (this.people = new EnclosedPeople(ctx, this.lists, (m) => parts.takes(m, NONE)));
    this.stats.people = people.stats;
    floorLights.of = (renderer, lights, root, m) => (renderer === r ? this.lightsFor(lights, root, m) : lights);


    const O = r._objects, get = O?.get, outside = this.lists.outside, stats = this.stats;
    if (typeof get === 'function') O.get = function (o: N, m: N, s: N, cam: N, lights: N, rc: N, clip: N, pass: N) {
      if (lights === outside && cam === ctx.camera && s === scene && !s.overrideMaterial) {
        if (!r._precompilationState) { if (rc === r._currentRenderContext) lights = parts.drawn(o, lights); }
        else if (parts.holds()) {
          lights = parts.ahead(o, m, lights);
          if (lights !== outside) stats.arrived++;
        }
      }
      return get.call(this, o, m, s, cam, lights, rc, clip, pass);
    };
  }

  get baker() { return this.parts; }
  takes(m: N) { return this.parts.takes(m, NONE); }
  get prepares() { return !!this.people; }
  twin(v: IndoorView): IndoorView | null {
    if (v.lights !== this.lists.outside) return null;
    let t = this.twins.get(v);
    if (!t) this.twins.set(v, (t = { ...v, lights: this.lists.inside }));
    t.lamps = v.lamps;
    return t;
  }

  frame(dt: number) {
    const { ctx } = this.host, r: N = ctx.renderer;
    if ((this.host.env as N).housed) {
      if (!this.awake) { this.awake = true; this.parts.redraw(); }
      return;
    }
    if (this.awake) this.leave();
    this.parts.tick();
    const ahead = this.people && !this.lent ? this.later() : null, P = ctx.services.player;
    if (!ahead?.over || !P || P.mode !== 'foot' || P.vehicle || ctx.state?.paused || r._precompilationState || r._isDeviceLost) return;
    const yaw = P.cameraYaw ?? 0, moving = (P.velocity?.lengthSq() ?? 0) > 0.25 || Math.abs(yaw - this.yaw) > 0.002;
    this.yaw = yaw; this.still = moving ? 0 : this.still + dt;
    this.people!.tick(ahead.view, ahead.binds, this.still > 0.5);
  }

  lightsFor(lights: N, root: THREE.Object3D, m: N): N {
    if (lights !== this.lists.outside) return lights;
    const floor = floorOf(root);
    if (!floor || !this.parts.takes(m, () => lightMaps(floor, m))) return lights;
    this.stats.routed++;
    return this.lists.inside;
  }

  private of(name: string) { return this.fx.features[this.fx.names.indexOf(name)]; }

  private leave() {
    this.awake = false;
    this.of('interior')?.solve?.({ ...this.host.state, indoors: false });
    const f: Frame = { dt: 0, index: 0, width: 1, height: 1, snap: true, groundY: 0, prevViewProj: new THREE.Matrix4() };
    this.of('roomlight')?.preRender?.(f);
    this.stats.left++;
  }
}
const NONE = () => null;

const LEAST = 1 << 20;

export function restShared(R: N) {
  const maps = R?.r?.info?.memoryMap;
  if (!maps || typeof R.bytes !== 'function' || typeof R.release !== 'function') return;
  const release = R.release;
  const lent = (t: N) => t.width > 1 && t.width * t.height * 4 >= LEAST && [...t.textures, ...(t.depthTexture ? [t.depthTexture] : [])].some((x) => maps.get(x)?.size === 0);
  R.release = function () {
    const own = R.bytes, was = R.freed, extra = new Set<N>();
    R.freed = 0;
    R.bytes = (t: N) => { const n = own.call(R, t); if (n || !lent(t)) return n; extra.add(t); return LEAST; };
    try { release.call(R); } finally { R.bytes = own; R.freed = Math.max(was, R.freed - extra.size * LEAST); }
  };
}

export function keepCanvasDepth(r: N) { if (r && r.depth === false) r.depth = true; }

export function fitInfeat(host: Host, of: Rigged, housing: { sun?: (p: N, other: () => N) => N }, vis: (p: N) => N, later: () => Rigged['ahead']): Infeat | null {
  if (of.rig.fx.names.includes('rbtargets')) { keepCanvasDepth(host.ctx.renderer); restShared(of.rest); }
  if (!host.shared.interior?.parts || !host.room.model || !host.room.enclosed) return null;
  return (host.shared.infeat = new Infeat(host, of, housing, vis, later));
}
