import type * as THREE from 'three/webgpu';
import type { Ctx } from '../../core/types.ts';

const FOOD = ['food_service', 'cook', 'barista', 'server'], TEACH = ['professor', 'teacher', 'lecturer', 'instructor'];
const ROOMS: [RegExp, string[]][] = [
  [/classroom|lecture|seminar|auditorium|teach/, TEACH],
  [/circulation|nurse/, ['librarian', 'nurse']],
  [/(^|[ _])lab/, ['researcher', 'scientist']],
  [/clinic|patient|hospital/, ['doctor', 'nurse']],
  [/library/, ['librarian']],
  [/bank/, ['teller']],
  [/workshop|mechanical|storage|garage|utility/, ['worker', 'maintenance']],
  [/food|dining|cafeteria|servery|kitchen|cafe|coffee|restaurant|^bar\b/, FOOD],
  [/checkout|pharm|shop|store|retail/, ['clerk', 'shopkeeper']],
  [/lobby|reception|office|hall/, ['receptionist', 'clerk']],
];
const VEHICLES: Record<string, string[]> = { bus: ['bus_driver', 'driver'], taxi: ['taxi_driver'], truck: ['worker'], van: ['worker'], pickup: ['worker'], ambulance: ['paramedic'], firetruck: ['firefighter'] };
const CABS: Record<string, string> = { bus: 'bus_driver', truck: 'truck_driver', van: 'truck_driver', pickup: 'truck_driver' };
export const cabWork = (kind: string) => CABS[kind] ?? VEHICLES[kind]?.[0] ?? 'driver';
export const cabJobs = (kind: string): Post => ({ jobs: VEHICLES[kind] ?? [], cab: cabWork(kind) });
const STREET = ['worker', 'grounds', 'maintenance', 'professor'];

export function jobsIn(room: string, furniture: string): string[] {
  const hit = ROOMS.find(([re]) => re.test(room));
  return hit ? hit[1] : /serving_counter/.test(furniture) ? FOOD : [];
}

export type Post = { jobs: string[]; mixed?: boolean;   cab?: string } | null;
export function jobsAt(ctx: Ctx, x: number, z: number, anim: string, body?: THREE.Object3D): Post {
  const S = ctx.services;
  if (body?.parent && body.parent !== ctx.scene) {
    const v = anim === 'drive' || anim.startsWith('car_e') ? S.vehicles?.all?.find((q) => q.object === body.parent) : undefined;
    return v ? cabJobs(v.kind) : null;
  }
  const inside = S.interiors?.inside, floor = S.interiors?.floor;
  if (inside && floor) {
    let best = (floor.rooms ?? [])[0], gap = Infinity;
    for (const r of floor.rooms ?? []) {
      const { center, yaw, width, depth } = r.box, dx = x - center[0], dz = z - center[1], c = Math.cos(yaw), s = Math.sin(yaw);
      const d = Math.max(Math.abs(dx * c - dz * s) - width / 2, Math.abs(dx * s + dz * c) - depth / 2);
      if (d < gap) { gap = d; best = r; }
    }
    if (!best) return { jobs: [] };
    return { jobs: jobsIn(`${best.kind} ${best.room.kind}`.toLowerCase(), (best.furniture ?? []).map((f) => f.kind).join(' ')) };
  }
  return anim === 'interact' ? { jobs: FOOD } : { jobs: STREET, mixed: true };
}
