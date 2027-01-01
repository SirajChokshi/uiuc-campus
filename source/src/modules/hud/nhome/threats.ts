
import { chaseShown } from '../peaceful-hud/block.ts';

interface Body { position: { x: number; z: number } }
export interface Watchers {
  level: number; searching: boolean;
  units?: readonly (Body & { siren?: boolean })[];
  officers?: readonly (Body & { state: string })[];
}
export interface Threat { a: number; d: number; k: number }

export const REACH = { drive: 90, foot: 40, searchDrive: 60, searchFoot: 30 };
const MOST = 3;

export function threats(P: Watchers, x: number, z: number, yaw: number, half: number, driving: boolean, out: Threat[] = [], cx = x, cz = z) {
  out.length = 0;
  if (!(P.level > 0) || !chaseShown()) return out;
  const reach = P.searching ? (driving ? REACH.searchDrive : REACH.searchFoot) : driving ? REACH.drive : REACH.foot;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const note = (b: Body) => {
    const ox = b.position.x - x, oz = b.position.z - z, d = Math.hypot(ox, oz);
    if (d > reach || d < 1) return;
    const a = Math.atan2(-ox * fz + oz * fx, ox * fx + oz * fz);
    const ex = b.position.x - cx, ez = b.position.z - cz;
    if (Math.abs(Math.atan2(-ex * fz + ez * fx, ex * fx + ez * fz)) < half) return;
    const k = Math.max(0, Math.min(1, 1 - (d - 6) / (reach - 6)));
    const same = out.find((o) => Math.abs(Math.atan2(Math.sin(o.a - a), Math.cos(o.a - a))) < 0.4);
    if (!same) out.push({ a, d, k });
    else if (d < same.d) { same.a = a; same.d = d; same.k = k; }
  };
  for (const u of P.units ?? []) if (u?.position && u.siren) note(u);
  for (const o of P.officers ?? []) if (o?.position && (o.state === 'chase' || (P.searching && o.state === 'search'))) note(o);
  out.sort((m, n) => m.d - n.d);
  if (out.length > MOST) out.length = MOST;
  return out;
}

export function edgeSpot(a: number, half: number): [number, number, number] {
  const s = a < 0 ? -1 : 1, m = Math.abs(a), split = Math.max(half + 0.3, 2.1);
  if (m < split) { const t = Math.max(0, (m - half) / (split - half)); return [50 + s * 46, 42 + t * 16, s * (Math.PI / 2 + (t - 0.4) * 0.7)]; }
  const u = Math.min(1, (m - split) / (Math.PI - split));
  return [50 + s * 22 * (1 - u), 86 - 2 * (1 - u), s * (Math.PI - (1 - u) * 0.6)];
}

const CSS = `
.gc .gc-pursuer.gc-threat { width: 6em; height: 1.8em; border: 0; filter: drop-shadow(0 0 0.35em var(--c)) drop-shadow(0 0 1px #000); transition: opacity 0.15s linear; }
.gc-threat svg { display: block; width: 100%; height: 100%; overflow: visible; }
.gc-threat path { fill: none; stroke: var(--c); stroke-linecap: round; }
.gc-threat .core { stroke: rgba(255, 255, 255, 0.85); }
.gc-hud:has(.gc-prompts:not(:empty)) .gc-threat.low { margin-top: -4em; }
`;
const SVG = 'http://www.w3.org/2000/svg';
let styled = false;

interface Slot { el: HTMLElement; a: number; on: boolean; c: string }

export class ThreatEdge {
  private list: Threat[] = [];
  private slots: Slot[] = [];

  private make(root: HTMLElement) {
    if (!styled) { styled = true; const st = document.createElement('style'); st.textContent = CSS; document.head.append(st); }
    const el = document.createElement('i'), svg = document.createElementNS(SVG, 'svg');
    el.className = 'gc-pursuer gc-threat';
    svg.setAttribute('viewBox', '0 0 100 30');
    for (const [cls, d, w] of [['', 'M6 24 Q50 -4 94 24', '7'], ['core', 'M30 12 Q50 6 70 12', '2.5'], ['', 'M40 26 L50 18 L60 26', '4']]) {
      const p = document.createElementNS(SVG, 'path');
      p.setAttribute('d', d); p.setAttribute('stroke-width', w); if (cls) p.setAttribute('class', cls);
      svg.append(p);
    }
    el.append(svg); root.append(el);
    const s = { el, a: 0, on: false, c: '' };
    this.slots.push(s);
    return s;
  }

  hide() { for (const s of this.slots) if (s.on) { s.on = false; s.el.style.opacity = '0'; } }

  show(P: Watchers, root: HTMLElement, x: number, z: number, yaw: number, half: number, driving: boolean, now: number, cx = x, cz = z) {
    const list = threats(P, x, z, yaw, half, driving, this.list, cx, cz);
    for (let i = 0; i < MOST; i++) {
      const o = list[i];
      let s = this.slots[i];
      if (!o || !chaseShown()) { if (s?.on) { s.on = false; s.el.style.opacity = '0'; } continue; }
      s ??= this.make(root);
      const turn = Math.atan2(Math.sin(o.a - s.a), Math.cos(o.a - s.a));
      s.a = s.on && Math.abs(turn) < 0.6 ? s.a + turn * 0.35 : o.a;
      s.a = Math.atan2(Math.sin(s.a), Math.cos(s.a));
      s.on = true;
      const [px, py, rot] = edgeSpot(s.a, half), c = P.searching ? '#6fb0ff' : Math.floor(now * 3 + i) % 2 ? '#ff4a5e' : '#5c95ff';
      if (c !== s.c) { s.c = c; s.el.style.setProperty('--c', c); }
      const st = s.el.style;
      s.el.classList.toggle('low', py > 70);
      st.left = `${px.toFixed(1)}%`; st.top = `${py.toFixed(1)}%`;
      st.transform = `translate(-50%,-50%) rotate(${rot.toFixed(2)}rad) scale(${(0.7 + o.k * 0.55).toFixed(2)})`;
      st.opacity = ((P.searching ? 0.35 : 0.6) + o.k * 0.4).toFixed(2);
    }
  }
}
