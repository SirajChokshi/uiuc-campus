
import type { Entrance, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import { isOwnDoor, ownerOf } from '../hero-site.ts';
import type { HeroExit, HeroSpec } from '../hero-spec.ts';
import { doorY } from '../threshold.ts';
import { measureDoor, type Side } from './walkin-survey.ts';
import type { Surveyed } from './walkin-survey-doors.ts';

export const SLACK = 0.7;
export const SHARED = 0.5;
const MOST = 1.2;
const USUAL = 1.2;

export function apart(off: number, inner = USUAL, outer = USUAL) {
  const d = Math.abs(off);
  if (!(d > SLACK)) return false;
  const a = inner > 0 ? inner : USUAL, b = outer > 0 ? outer : USUAL;
  if (d <= Math.abs(a - b) / 2 + SLACK / 2) return false;
  return d > MOST || (a + b) / 2 - d < SHARED;
}

export const within = (off: number, inner?: number, outer?: number) => !!inner && !!outer && Math.abs(off) > 0.4 && Math.abs(off) <= Math.abs(inner - outer) / 2 + 0.25;

function reworked(ctx: Ctx, spec: HeroSpec, d: Entrance): Side | undefined {
  if (isOwnDoor(d) || !Number.isFinite(d.yaw)) return undefined;
  const id = ownerOf(spec, d) ?? spec.b.id, S = ctx.services;
  if (S.landmarks?.get?.(id) || S.heroes?.get?.(id)) return undefined;
  const l = S.buildings?.drawnLeaves?.(id, d.at, d.at);
  if (!l || l.leaf === 'overhead') return undefined;
  const [fx, fz] = yawForward(d.yaw), [lx, lz] = yawForward(l.yaw), dx = l.at[0] - d.at[0], dz = l.at[1] - d.at[1];
  if (fx * lx + fz * lz < 0.9 || Math.abs(dz * fx - dx * fz) > 0.6 || Math.abs(dx * fx + dz * fz) > 2.5) return undefined;
  return { at: l.at, y: l.y, yaw: l.yaw, width: l.width };
}

export interface Astray { off: number; at: XZ; yaw: number; inner: number; outer: number; shell: boolean }

export function astray(ctx: Ctx, spec: HeroSpec, x: HeroExit, d: Entrance, q: Surveyed, seen?: { at: XZ; width: number } | null): Astray | null {
  if (q.inside.ways?.length || q.outside.ways?.length) return null;
  const o = q.source === 'record' ? reworked(ctx, spec, d) : q.outside;
  if (!o) return null;
  const m = measureDoor(o, q.inside), inner = q.inside.width ?? x.width, outer = o.width ?? USUAL;
  if (seen && !apart(measureDoor(o, { ...q.inside, at: seen.at }).along, Math.max(inner, seen.width), outer)) return null;
  return m.turn < 30 && apart(m.along, inner, outer) ? { off: m.along, at: o.at, yaw: o.yaw, inner, outer, shell: (q.source === 'shell' || q.source === 'record') && !isOwnDoor(d) } : null;
}

export function stepBefore(d: Entrance, a: Astray): { at: XZ; yaw: number } | undefined {
  if (!a.shell || doorY(d) !== undefined) return undefined;
  const [fx, fz] = yawForward(a.yaw), dx = d.at[0] - a.at[0], dz = d.at[1] - a.at[1];
  return Math.abs(dz * fx - dx * fz) > 1 ? { at: [a.at[0] + fx * 0.5, a.at[1] + fz * 0.5], yaw: a.yaw } : undefined;
}
