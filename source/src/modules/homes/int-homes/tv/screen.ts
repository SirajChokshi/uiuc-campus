
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { ground, H, MAP, nature, news, noise, sports, STRIP, ticker, W, weather } from './paint.ts';
import { HOLD, onAir, report, score, type Sky } from './program.ts';

const T: any = TSL;
type N = typeof T;

const PICS: Record<string, string> = {
  court1: new URL('./court1.webp', import.meta.url).href,
  court2: new URL('./court2.webp', import.meta.url).href,
  court3: new URL('./court3.webp', import.meta.url).href,
  wild1: new URL('./wild1.webp', import.meta.url).href,
  wild2: new URL('./wild2.webp', import.meta.url).href,
  wild3: new URL('./wild3.webp', import.meta.url).href,
  news1: new URL('./news1.webp', import.meta.url).href,
  news2: new URL('./news2.webp', import.meta.url).href,
  news3: new URL('./news3.webp', import.meta.url).href,
};

function canvas(w: number, h: number) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return { c, g: c.getContext('2d')!, t };
}

const loaded = new Map<string, THREE.Texture | null>();
function pic(name: string): THREE.Texture | null {
  const have = loaded.get(name);
  if (have !== undefined) return have;
  loaded.set(name, null);
  if (typeof Image === 'undefined') return null;
  const img = new Image();
  img.src = PICS[name];
  img.decode().then(() => {
    const t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true;
    loaded.set(name, t);
  }, () => {});
  return null;
}

let shared: { blank: THREE.Texture; land: THREE.Texture; clouds: THREE.Texture; strip: THREE.Texture } | null = null;
function common() {
  if (shared) return shared;
  const blank = canvas(16, 9); blank.g.fillStyle = '#141a24'; blank.g.fillRect(0, 0, 16, 9);
  const land = canvas(MAP.w, MAP.h); ground(land.g, MAP.w, MAP.h);
  const strip = canvas(2400, H - STRIP); ticker(strip.g, 2400, H - STRIP); strip.t.wrapS = THREE.RepeatWrapping;
  const clouds = new THREE.DataTexture(noise(256), 256, 256);
  clouds.wrapS = clouds.wrapT = THREE.RepeatWrapping; clouds.magFilter = clouds.minFilter = THREE.LinearFilter; clouds.needsUpdate = true;
  return (shared = { blank: blank.t, land: land.t, clouds, strip: strip.t });
}

export class Broadcast {
  readonly material = new THREE.MeshBasicNodeMaterial();
  private over = canvas(W, H);
  private said = '';
  private wait = 0;
  private ch = -1;
  private photo: N;
  private view = T.uniform(new THREE.Vector4(0.5, 0.5, 1, 1));
  private gain = T.uniform(1);
  private mode = T.uniform(new THREE.Vector4());
  private drift = T.uniform(new THREE.Vector3());
  private snowy = T.uniform(0);

  constructor() {
    const k = common();
    const p = T.vec2(T.uv().x, T.float(1).sub(T.uv().y));
    const q = p.sub(0.5).mul(this.view.zw).add(this.view.xy);
    this.photo = T.texture(k.blank, T.vec2(q.x, T.float(1).sub(q.y)));
    let col = this.photo.rgb.mul(this.gain);

    const n = T.texture(k.clouds, T.vec2(p.x.mul(1.2).add(p.y.mul(0.4)), p.y.mul(0.6)).sub(this.drift.xy)).r;
    const near = T.float(1).sub(T.smoothstep(0, 0.45, p.sub(T.vec2((MAP.x + MAP.w / 2) / W, (MAP.y + MAP.h / 2) / H)).mul(T.vec2(W / H, 1)).length())).mul(0.14);
    const v = n.add(near).sub(this.mode.x).mul(this.mode.y).clamp(0, 1);
    const wet = T.mix(T.mix(T.vec3(0.05, 0.5, 0.08), T.vec3(0.9, 0.65, 0.03), T.smoothstep(0.4, 0.6, v)), T.vec3(0.85, 0.06, 0.03), T.smoothstep(0.72, 0.92, v));
    const ice = T.mix(T.vec3(0.35, 0.6, 1), T.vec3(0.03, 0.12, 0.7), v);
    col = T.mix(col, T.mix(wet, ice, this.snowy), T.smoothstep(0, 0.12, v).mul(0.75).mul(this.mode.z));

    const o = T.texture(this.over.t, T.uv());
    col = T.mix(col, o.rgb, o.a);
    const band = T.texture(k.strip, T.vec2(p.x.mul(W / 2400).add(this.drift.z), T.float(1).sub(p.y.mul(H).sub(STRIP).div(H - STRIP)).clamp(0, 1)));
    col = T.mix(col, band.rgb, T.step(STRIP / H, p.y).mul(this.mode.w));
    this.material.colorNode = col;
    this.material.userData.weather = false;
  }

  tune(ch: number) { this.ch = ch; this.wait = 0; this.said = ''; }

  update(dt: number, t: number, sky: Sky = {}) {
    const ch = this.ch;
    if (ch < 0) return;
    const k = common(), air = onAir(ch, t), m = this.mode.value as THREE.Vector4, d = this.drift.value as THREE.Vector3;
    let tex: THREE.Texture = k.blank;
    if (air) {
      const img = pic(air.shot.pic); pic(air.next.pic);
      if (img) tex = img;
      const way = air.k % 2 ? 1 : -1, e = air.u;
      this.view.value.set(0.5 + way * (e - 0.5) * 0.07, 0.5 + (e - 0.5) * 0.02, 0.92 - e * 0.06, 0.92 - e * 0.06);
      const edge = Math.min(e, 1 - e) * HOLD;
      this.gain.value = ch === 2 ? Math.min(1, 0.15 + edge / 0.8) : 1;
      m.set(0, 0, 0, ch === 3 ? 1 : 0);
      d.z = ((t * 110) / 2400) % 1;
    } else {
      tex = k.land;
      this.view.value.set((W / 2 - MAP.x) / MAP.w, (H / 2 - MAP.y) / MAP.h, W / MAP.w, H / MAP.h);
      d.x = (t * 0.012) % 1; d.y = (-t * 0.004) % 1;
      this.gain.value = 1;
    }
    if (this.photo.value !== tex) this.photo.value = tex;
    this.material.userData.showing = air ? (tex === k.blank ? '' : air.shot.pic) : 'radar';
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.25;
    const time = sky.time ?? 12, g = this.over.g;
    const paint = (key: string, f: () => void) => {
      if (key === this.said) return;
      this.said = key; g.clearRect(0, 0, W, H); f(); this.over.t.needsUpdate = true;
    };
    if (ch === 0) { const s = score(t); paint(JSON.stringify(s), () => sports(g, s)); }
    else if (ch === 1) {
      const r = report(sky);
      m.set(0.8 - r.cover * 0.4, 1.6 + r.fierce * 1.6, r.cover > 0 ? 1 : 0, 0);
      this.snowy.value = r.kind === 'snow' ? 1 : 0;
      this.material.userData.report = r.label;
      paint(JSON.stringify(r) + Math.floor(time * 60), () => weather(g, r, time));
    } else if (ch === 2) { const on = air!.u > 0.1 && air!.u < 0.7; paint(`${air!.k}${on}`, () => nature(g, air!.shot, on)); }
    else paint(`${air!.k}/${Math.floor(time * 60)}`, () => news(g, air!.shot, time));
  }

  dispose() { this.material.dispose(); this.over.t.dispose(); }
}
