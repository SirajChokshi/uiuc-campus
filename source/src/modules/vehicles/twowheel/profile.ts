import type { Spec } from '../specs.ts';

export type RideClass = 'bike' | 'road' | 'mountain' | 'cruiser' | 'fixie' | 'ebike' | 'veo' | 'cargo' | 'kick' | 'seated' | 'moped';

export interface Profile {
  cls: RideClass;
  pedals: boolean;
  motor: boolean;
  fixed: boolean;
  top: number; sprintTop: number;
  accel: number; sprintAccel: number;
  brake: number;
  coast: number;
  grip: number;
  response: number;
  turn: number;
  maxLean: number;
  hop: number;
  rough: number;
  drain: number;
  swing: number;
  curb: number;
}

const BASE: Profile = {
  cls: 'bike', pedals: true, motor: false, fixed: false,
  top: 10.5, sprintTop: 15, accel: 4.5, sprintAccel: 6.1, brake: 9.5, coast: 0.32,
  grip: 0.92, response: 0.15, turn: 2.3, maxLean: 0.66, hop: 4.1, rough: 1, drain: 8, swing: 0.62, curb: 0.985,
};

const TABLE: Record<RideClass, Partial<Profile>> = {
  bike: {},
  road: { top: 11.5, sprintTop: 17.3, accel: 4.8, sprintAccel: 7, coast: 0.24, grip: 0.95, response: 0.14, maxLean: 0.7, hop: 3.9, rough: 1.2 },
  mountain: { sprintTop: 14.6, accel: 4.8, sprintAccel: 6.2, grip: 1.05, response: 0.13, maxLean: 0.72, hop: 4.7, rough: 0.25, swing: 0.7, curb: 1 },
  cruiser: { response: 0.19, turn: 2.0, maxLean: 0.56, hop: 3.7, grip: 0.87, top: 10.2, sprintTop: 14, accel: 4.3, sprintAccel: 5.8 },
  fixie: { fixed: true, top: 10.8, sprintTop: 15.8, accel: 4.9, sprintAccel: 6.6, response: 0.13, swing: 0.78, coast: 0.4 },
  ebike: { motor: true, top: 11.5, sprintTop: 15.8, accel: 5.5, sprintAccel: 6.3, response: 0.17, maxLean: 0.6, hop: 3.8, drain: 3.5, swing: 0.55 },
  veo: { pedals: false, motor: true, top: 11.5, sprintTop: 14.5, accel: 5.2, sprintAccel: 6.2, brake: 9.5, coast: 0.7, grip: 0.9, response: 0.2, turn: 1.95, maxLean: 0.52, hop: 2.3, rough: 1.15, drain: 0, swing: 0.45, curb: 0.965 },
  cargo: { motor: true, top: 11, sprintTop: 14.4, grip: 0.9, accel: 4.8, sprintAccel: 5.4, response: 0.22, turn: 1.8, maxLean: 0.5, hop: 3.4, drain: 3.5, swing: 0.45 },
  kick: { pedals: false, motor: true, top: 10, sprintTop: 12.5, accel: 4.9, sprintAccel: 5.6, coast: 0.6, grip: 0.95, response: 0.11, turn: 2.8, maxLean: 0.52, hop: 3.9, rough: 1.2, drain: 0, swing: 0.75, curb: 0.97 },
  seated: { pedals: false, motor: true, top: 10.5, sprintTop: 13, accel: 5.1, sprintAccel: 5.6, coast: 0.65, grip: 0.92, response: 0.15, turn: 2.4, maxLean: 0.58, hop: 3.6, drain: 0, swing: 0.55, curb: 0.975 },
  moped: { pedals: false, motor: true, top: 15, sprintTop: 18.5, accel: 4.9, sprintAccel: 5.8, brake: 10.8, coast: 0.75, grip: 1.0, response: 0.18, turn: 2.1, maxLean: 0.72, hop: 0, drain: 0, swing: 0.55, curb: 0.985 },
};

export interface RideLook { kind: string; key: string; electric: boolean; standing: boolean; tags?: readonly string[]; cranks?: boolean;   share?: boolean }

export function classify(look: RideLook, spec: Pick<Spec, 'name'>): RideClass {
  const words = new Set([...(look.tags ?? []), ...look.key.toLowerCase().split(/[^a-z0-9]+/)]);
  const has = (...w: string[]) => w.some((q) => words.has(q));
  if (look.kind === 'scooter') {
    if (/moped/i.test(spec.name) || has('moped', 'motorscooter')) return 'moped';
    return look.standing ? 'kick' : 'seated';
  }
  if (look.share) return 'veo';
  if (look.electric) return has('cargo', 'longtail', 'fatbike', 'fattire') ? 'cargo' : 'ebike';
  if (has('fixie', 'fixed')) return 'fixie';
  if (has('mtb', 'mountain', 'hardtail', 'bmx', 'offroad')) return 'mountain';
  if (has('road', 'racing', 'dropbar') && !has('vintage', 'classic')) return 'road';
  if (has('cruiser', 'beater', 'comfort')) return 'cruiser';
  return 'bike';
}

export function profileOf(look: RideLook, spec: Spec): Profile {
  const cls = classify(look, spec), p: Profile = { ...BASE, ...TABLE[cls], cls };
  p.top = Math.max(p.top, spec.top);
  p.sprintTop = Math.max(p.sprintTop, spec.top * 1.25);
  if (p.motor && look.cranks === false) p.pedals = false;
  return p;
}

export function roughness(surface: string) {
  switch (surface) {
    case 'grass': return 0.55;
    case 'gravel': return 0.4;
    case 'dirt': return 0.5;
    case 'mulch': return 0.75;
    case 'sand': case 'snow': return 1;
    case 'water': return 1.5;
    default: return 0;
  }
}
