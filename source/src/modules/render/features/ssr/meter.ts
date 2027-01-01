import * as THREE from 'three/webgpu';
import { drawnLater } from '../../../../core/later-passes.ts';
import type { Frame, Graph, Host } from '../../features.ts';
import { T, Fn, Loop, float, vec2, vec4, uv, type N } from '../../tsl.ts';
import { mayRest } from '../../budget/targets/rest.ts';
import { CELLS_X, CELLS_Y, FULL, Gate, summarize } from './gate.ts';

const SIDE = 6;

const producer = (tex: N): N => (tex.isPassTextureNode ? tex.passNode : tex.isRTTNode ? tex.getBase() : null);

export class Meter {
  readonly gate = new Gate();
  private state: N = {};
  private inputs: N[];
  private traced: N;
  private last: N;
  private drawLast: (f: N) => void;
  private target = new THREE.RenderTarget(CELLS_X, CELLS_Y, { type: THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  private quad: THREE.QuadMesh;
  private cam: THREE.Camera;
  private eye = new THREE.Vector3();
  private ahead = new THREE.Vector3();
  private v = new THREE.Vector3();
  private broken = false;
  private woken = false;

  constructor(h: Host, g: Graph, color: N, traced: N, last: N, change: (st: N) => N, inner: N[] = []) {
    this.cam = h.ctx.camera; this.traced = traced; this.last = last;
    this.inputs = [producer(g.raw), producer(color)].filter(Boolean);
    const mat = new THREE.NodeMaterial();
    mat.name = this.target.texture.name = 'env.ssr.meter';
    mat.depthTest = mat.depthWrite = false;
    mat.blending = THREE.NoBlending;
    mat.fragmentNode = Fn(() => {
      const cell = vec2(1 / CELLS_X, 1 / CELLS_Y), from = uv().sub(cell.mul(0.5)).toVar(), sum = float(0).toVar();
      Loop({ start: 0, end: SIDE, type: 'int', name: 'i' }, { start: 0, end: SIDE, type: 'int', name: 'j' }, ({ i, j }: N) => {
        const o = vec2(float(i).add(0.5).add(T.fract(float(j).mul(0.618)).sub(0.5)), float(j).add(0.5).add(T.fract(float(i).mul(0.618)).sub(0.5)));
        sum.addAssign(change(from.add(o.mul(1 / SIDE).mul(cell)).toVar()));
      });
      return vec4(T.saturate(sum.div(SIDE * SIDE * FULL)), 0, 0, 1);
    })();
    this.quad = new THREE.QuadMesh(mat);
    drawnLater([this.target, this.quad]);
    this.drawLast = last.updateBefore.bind(last);
    last.updateBefore = (f: N) => this.draw(f);
    mayRest(g, last, [traced, last, ...inner], () => { this.woken = true; return () => { this.woken = false; }; }, () => this.gate.live || this.woken);
  }

  frame(f: Frame, hold: boolean) {
    const cam = this.cam, eye = this.v.setFromMatrixPosition(cam.matrixWorld);
    const jumped = eye.distanceToSquared(this.eye) > 100;
    this.eye.copy(eye);
    cam.getWorldDirection(this.v);
    const cut = jumped || this.v.dot(this.ahead) < 0.8;
    this.ahead.copy(this.v);
    if (cut || f.snap) this.gate.wake();
    this.gate.step(f.dt, hold || this.broken);
  }

  private draw(f: N) {
    const gate = this.gate;
    if (gate.live || this.woken) this.drawLast(f);
    if (!gate.wanted) return;
    for (const n of this.inputs) f.updateBeforeNode(n);
    if (!gate.live && !this.woken) f.updateBeforeNode(this.traced);
    const r: THREE.WebGPURenderer = f.renderer, R: N = THREE.RendererUtils;
    gate.taken();
    R.resetRendererState(r, this.state);
    r.setRenderTarget(this.target);
    this.quad.render(r);
    R.restoreRendererState(r, this.state);
    this.read(r, gate.epoch);
  }

  private async read(r: THREE.WebGPURenderer, epoch: number) {
    try {
      const px = await r.readRenderTargetPixelsAsync(this.target, 0, 0, CELLS_X, CELLS_Y);
      this.gate.read(summarize(px as Uint8Array), epoch);
    } catch {
      this.broken = true; this.gate.wake();
    }
  }
}
