import type { XZ } from '../../core/data.ts';
import { ThreatEdge } from './nhome/threats.ts';
import { told } from './keys-text/words.ts';
import { shownYaw } from '../player/keys-camera/shown.ts';
import { chaseShown } from './peaceful-hud/block.ts';
import type { Ctx } from '../../core/types.ts';
import { drawPolice } from './nhome/chasemap.ts';
import type { PoliceService } from '../police/api.ts';
import { PursuitGauge } from './nhome/pursuitview.ts';
import { drawArea, drawMarks } from './people-map/paint.ts';
import { fullPanel, miniPanel } from './people-map/panel.ts';

type To = (p: XZ) => readonly number[];
const TAU = Math.PI * 2;
const SPOTTED = 2.2;

export function readout(P: PoliceService, now: number): { text: string; note: string; fill: number | null; mode: 'arrest' | 'hunt' | 'lose' | 'cool' | 'safe' } | null {
  const s = P.status;
  if (!s || !chaseShown()) return null;
  if (s.gauge && PursuitGauge.live) return PursuitGauge.live.read(P, now);
  const arrest = P.arrest ?? 0;
  if (arrest > 0.01) return { text: 'Being arrested', note: 'Break away!', fill: arrest, mode: 'arrest' };
  if (P.searching) {
    const secs = Number.isFinite(s.left) ? ` ${Math.max(1, Math.ceil(s.left))}s` : '';
    return { text: `Cooling off${secs}`, note: s.help ?? 'Leave the circle or hide', fill: P.escape ?? 0, mode: s.help ? 'safe' : 'cool' };
  }
  const fill = s.shake > 0.15 ? s.shake : null, hint = fill === null ? '' : 'Shaking them off';
  if (s.warn) return { text: 'Heads up!', note: s.warn, fill, mode: 'hunt' };
  if (now - s.foundAt < SPOTTED) return { text: 'Spotted!', note: hint, fill, mode: 'hunt' };
  if (s.help && (s.state === 'losing' || s.state === 'chasing')) return { text: s.state === 'losing' ? 'Out of sight' : 'In pursuit', note: s.help, fill, mode: 'safe' };
  switch (s.state) {
    case 'responding': return { text: 'Police incoming', note: '', fill: null, mode: 'hunt' };
    case 'losing': return { text: 'Out of sight', note: hint || 'Keep hidden', fill, mode: 'lose' };
    case 'chasing': case 'searching': return { text: 'In pursuit', note: hint || 'Break line of sight', fill, mode: 'hunt' };
    default: { const never: never = s.state; void never; return null; }
  }
}

let hatch: CanvasPattern | null = null;
function stripes(g: CanvasRenderingContext2D) {
  if (hatch) return hatch;
  const c = document.createElement('canvas'); c.width = c.height = 12;
  const q = c.getContext('2d')!;
  q.strokeStyle = 'rgba(255,150,90,.28)'; q.lineWidth = 3; q.beginPath();
  for (const o of [-12, 0, 12]) { q.moveTo(o, 12); q.lineTo(o + 12, 0); }
  q.stroke();
  return (hatch = g.createPattern(c, 'repeat'));
}

export function zone(g: CanvasRenderingContext2D, ctx: Ctx, to: To, k: number, font: string) {
  fullPanel(ctx, g.canvas);
  if (!chaseShown() || drawArea(g, ctx, to, k, true)) return;
  const P = ctx.services.police, a = P?.searchArea;
  if (!a || !(a.radius > 0)) return;
  const [x, y] = to(a.at), r = a.radius * k, done = Math.min(1, P.escape ?? 0), glow = 0.5 + 0.5 * Math.sin(ctx.time * 3);
  g.save();
  g.beginPath(); g.arc(x, y, r, 0, TAU);
  g.fillStyle = `rgba(255,96,48,${0.24 - done * 0.1})`; g.fill();
  const pat = stripes(g);
  if (pat) { g.fillStyle = pat; g.fill(); }
  g.lineWidth = 5; g.strokeStyle = 'rgba(20,8,4,.55)'; g.stroke();
  g.lineWidth = 2.6; g.strokeStyle = `rgba(255,${140 + glow * 50},70,1)`; g.stroke();
  if (done > 0.01) { g.beginPath(); g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + done * TAU); g.lineWidth = 3; g.strokeStyle = '#6fe09c'; g.stroke(); }
  g.beginPath(); g.moveTo(x - 5, y - 5); g.lineTo(x + 5, y + 5); g.moveTo(x + 5, y - 5); g.lineTo(x - 5, y + 5);
  g.lineWidth = 2.5; g.strokeStyle = '#ffb070'; g.stroke();
  if (r > 55) {
    g.font = `700 12px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const ty = y + Math.min(r - 12, 34);
    g.lineJoin = 'round'; g.lineWidth = 3.5; g.strokeStyle = 'rgba(20,8,4,.85)'; g.strokeText('POLICE SEARCH', x, ty);
    g.fillStyle = '#ffc59a'; g.fillText('POLICE SEARCH', x, ty);
  }
  g.restore();
}

function cones(g: CanvasRenderingContext2D, P: PoliceService, to: To) {
  const s = P.status!.sight;
  if (!P.searching || !(s > 0)) return;
  g.beginPath();
  for (const list of [P.units ?? [], P.officers ?? []] as const) for (const u of list) {
    const at = u?.position;
    if (!at || ('siren' in u ? !u.siren || u.unoccupied : (u as { state: string }).state === 'down')) continue;
    const [x, y] = to([at.x, at.z]), fx = -Math.sin(u.yaw), fz = -Math.cos(u.yaw);
    g.moveTo(x, y);
    for (let i = -3; i <= 3; i++) {
      const a = i * 0.42, c = Math.cos(a), n = Math.sin(a), [px, py] = to([at.x + (fx * c - fz * n) * s, at.z + (fz * c + fx * n) * s]);
      g.lineTo(px, py);
    }
    g.closePath();
  }
  g.fillStyle = 'rgba(90,160,255,.26)'; g.fill();
  g.lineWidth = 1; g.strokeStyle = 'rgba(150,195,255,.5)'; g.stroke();
}

export function units(g: CanvasRenderingContext2D, ctx: Ctx, to: To, t: number, r: number) {
  const P = ctx.services.police;
  if (!chaseShown()) return true;
  if (!P?.status) return false;
  if (!(P.level > 0)) return true;
  if (drawPolice(g, ctx, P, to, t, r)) return true;
  cones(g, P, to);
  drawMarks(g, ctx, P, to, t, r);
  const all = [...(P.units ?? []), ...(P.officers ?? [])], cars = P.units?.length ?? 0, alarm = t - P.status.foundAt < SPOTTED;
  all.forEach((u, i) => {
    if (!u?.position) return;
    const [x, y] = to([u.position.x, u.position.z]), R = i < cars ? r * 1.25 : r * 0.95;
    if (alarm) { g.beginPath(); g.arc(x, y, R + ((t * 14) % 8), 0, TAU); g.lineWidth = 2; g.strokeStyle = 'rgba(255,70,80,.8)'; g.stroke(); }
    g.beginPath(); g.arc(x, y, R, 0, TAU);
    g.fillStyle = P.searching ? '#5aa8ff' : (Math.floor(t * 4) + i) % 2 ? '#ff3b50' : '#4d8dff'; g.fill();
    g.lineWidth = 1.6; g.strokeStyle = '#f4f6fa'; g.stroke();
  });
  return true;
}

export function wash(g: CanvasRenderingContext2D, ctx: Ctx, w: number, h: number) {
  const P = ctx.services.police;
  if (!P || !(P.level > 0) || !chaseShown()) return false;
  if (!P.status) return false;
  const t = ctx.time, since = t - P.status.foundAt;
  let c: string;
  if (P.searching) { g.fillStyle = 'rgba(40,80,200,.07)'; c = 'rgba(110,170,255,.85)'; }
  else if (P.status.state === 'losing') { g.fillStyle = 'rgba(255,170,40,.08)'; c = 'rgba(255,180,60,.9)'; }
  else {
    const red = Math.floor(t * 3) % 2 === 0, flash = since < SPOTTED ? 0.22 * (1 - since / SPOTTED) : 0;
    g.fillStyle = red || flash > 0 ? `rgba(240,40,60,${0.14 + flash})` : 'rgba(50,100,250,.14)';
    c = red ? '#ff3b50' : '#4d8dff';
  }
  g.fillRect(0, 0, w, h);
  g.lineWidth = 6; g.strokeStyle = c; g.strokeRect(0, 0, w, h);
  return true;
}

export function behind(P: PoliceService, x: number, z: number, yaw: number, reach: number, out: { a: number; d: number }[]) {
  out.length = 0;
  if (!(P.level > 0) || P.searching || !P.status || !chaseShown()) return out;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const note = (px: number, pz: number) => {
    const ox = px - x, oz = pz - z, d = Math.hypot(ox, oz);
    if (d > reach || d < 1) return;
    const a = Math.atan2(-ox * fz + oz * fx, ox * fx + oz * fz);
    if (Math.abs(a) < 0.9) return;
    if (out.length === 2 && d >= out[1].d) return;
    const i = out.findIndex((o) => Math.atan2(Math.sin(o.a - a), Math.cos(o.a - a)) ** 2 < 0.2);
    if (i >= 0) { if (d < out[i].d) out[i] = { a, d }; } else out.push({ a, d });
    out.sort((m, n) => m.d - n.d); out.length = Math.min(2, out.length);
  };
  for (const u of P.units ?? []) if (u?.position && u.siren) note(u.position.x, u.position.z);
  for (const o of P.officers ?? []) if (o?.position && o.state === 'chase') note(o.position.x, o.position.z);
  return out;
}

export class ChaseReadout {
  private el: HTMLElement;
  private gauge: PursuitGauge;
  private stars: HTMLElement;
  private note: HTMLElement;
  private was = '';
  private edge = new ThreatEdge();

  absorb(t: string) { return this.gauge.absorb(t); }

  track(ctx: Ctx, root: HTMLElement) {
    if (!chaseShown()) { this.edge.hide(); return; }
    this.gauge.paint(ctx, root);
    miniPanel(ctx, root);
    const S = ctx.services, pl = S.player, P = S.police;
    if (!P?.status || !(P.level > 0) || !pl || S.interiors?.inside || (pl.mode !== 'foot' && pl.mode !== 'drive')) {
      this.edge.hide();
      return;
    }
    this.edge.show(P, root, pl.position.x, pl.position.z, shownYaw(ctx, pl.cameraYaw), Math.atan(Math.tan((ctx.camera.fov * Math.PI) / 360) * ctx.camera.aspect), pl.mode === 'drive', ctx.time, ctx.camera.position.x, ctx.camera.position.z);
  }
  constructor(el: HTMLElement, stars: HTMLElement) {
    this.el = el; this.stars = stars;
    this.note = document.createElement('small');
    el.append(this.note);
    this.gauge = new PursuitGauge(el, stars);
  }
  paint(mode: string, note = '', searching = false) {
    if (!chaseShown()) { mode = ''; note = ''; searching = false; }
    note = told(note);
    if (this.note.textContent !== note) this.note.textContent = note;
    this.note.hidden = !note;
    const key = `${mode}${searching}`;
    if (key === this.was) return;
    this.was = key;
    for (const m of ['hunt', 'lose', 'cool', 'safe']) this.el.classList.toggle(m, m === mode);
    this.stars.classList.toggle('cool', searching);
  }
}
