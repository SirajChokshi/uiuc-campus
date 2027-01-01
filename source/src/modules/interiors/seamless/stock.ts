
import * as THREE from 'three/webgpu';
import { startupFor } from '../../../core/startup.ts';
import type { Ctx } from '../../../core/types.ts';
import { facesStandIn } from '../gen/wayfinding-build.ts';
import { Mesher, type CoreMat } from '../mesher.ts';
import type { Surfaces } from '../surfaces.ts';
import { Foredrawn, MainView } from './draw.ts';
import { Pace } from './pace.ts';
import { uniformPart } from './uniform-models.ts';

const REST = 4;
const CALM = 1;
const PATIENCE = 300;

function canvasTexture(anisotropy: number) {
  const c = document.createElement('canvas');
  c.width = c.height = 2; c.getContext('2d');
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = anisotropy;
  return t;
}

function triangle(uv: boolean) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
  g.setIndex([0, 1, 2]);
  g.computeBoundingSphere();
  return g;
}

const instanced = (g: THREE.BufferGeometry, m: THREE.Material) => {
  const im = new THREE.InstancedMesh(g, m, 1);
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false;
  return im;
};

function standIns(surf: Surfaces, models: boolean): THREE.Mesh[] {
  surf.signStandIn(canvasTexture(4));
  const M = new Mesher(), g = new THREE.Group();
  M.quad('gloss', 0xffffff, [0, 0, 0], [1, 0, 0], [0, 1, 0]);
  surf.meshes(M, g);
  const quad = (g.children[0] as THREE.Mesh).geometry, shell = (m: THREE.Material): THREE.Mesh => new THREE.Mesh(quad, m);
  const core = (k: CoreMat) => shell(surf.get(k));
  const lib = surf.libraryStandIns().map(shell);
  const furn: THREE.Mesh[] = [], more: THREE.Mesh[] = [];
  if (models) {
    const model = (o: THREE.MeshStandardMaterialParameters) => { const m = new THREE.MeshStandardMaterial({ roughness: 0.8, ...o }); m.userData.weather = false; return m; };
    const src = model({}), front = uniformPart(triangle(true), src), both = uniformPart(triangle(true), model({ side: THREE.DoubleSide }));
    furn.push(instanced(front.geo, front.mat), instanced(front.geo, surf.modelled(src, front.mat)));
    const glass = uniformPart(triangle(false), model({ side: THREE.DoubleSide, transparent: true, depthWrite: false, opacity: 0.3 }));
    more.push(instanced(both.geo, both.mat), instanced(glass.geo, glass.mat));
  }
  return [...lib.slice(0, 1), ...furn, core('gloss'), core('glow'), shell(facesStandIn(surf, canvasTexture(8))), core('glass'), ...more, core('sky')];
}

export class Stock {
  readonly root = new THREE.Group();
  readonly stats = { made: 0, total: 0, over: false };
  private view: MainView;
  private draw: Foredrawn;
  private ctx: Ctx;
  private surf: Surfaces;
  private pace = new Pace();
  private calm = 0;
  private begun = false;

  static start(ctx: Ctx, surf: Surfaces) {
    const view = ctx.config.quality === 'low' ? null : MainView.watch(ctx);
    return view ? new Stock(ctx, surf, view) : null;
  }

  private constructor(ctx: Ctx, surf: Surfaces, view: MainView) {
    this.ctx = ctx; this.surf = surf; this.view = view;
    this.root.name = 'interior:stock';
    this.draw = new Foredrawn(view, this.root, this.pace);
  }

  get report() { return { ...this.stats, ...this.view.stats }; }

  update(dt: number, open: boolean) {
    if (this.stats.over || !open) return;
    const { ctx } = this, P = ctx.services.player;
    if (P?.mode !== 'foot' || P.vehicle || ctx.state?.paused || ctx.services.homes?.current || startupFor(ctx).pending || !this.view.ready) return;
    if (!this.begun) {
      if ((this.calm += dt) < CALM) return;
      this.begun = true;
      void this.fill().catch((e) => console.warn('[interiors] could not prepare shared shaders', e)).finally(() => { this.stats.over = true; });
    }
    this.pace.tick();
  }

  private async fill() {
    await this.pace.turn();
    const list = standIns(this.surf, !!this.ctx.assets?.entries?.size);
    this.stats.total = list.length;
    for (const m of list) {
      this.root.add(m); this.draw.add([m]);
      while (this.draw.left > 0) await this.pace.turn();
      for (let i = 0; i < PATIENCE && this.view.flight.size > 0; i++) await this.pace.turn();
      this.stats.made++;
      for (let i = 0; i < REST; i++) await this.pace.turn();
    }
  }
}
