import { clamp } from '../melee/rules.ts';

const USUAL = 0.6;
const FREE = 1, MOST = 4;
const DRAG = 0.15;
const CALM = 0.4;

interface Dodged { readonly incoming: number; readonly mind: { readonly tactics: { readonly feinting: boolean } } | null }

export class Fluster {
  private heat = 0; private at = -9; private landed = 0; private blind = false; private counts = false;

  excuse() { this.counts = false; }

  began(f: Dodged, now: number, landed: number, undone: boolean) {
    const gap = Math.max(0, now - this.at);
    this.heat = Math.max(0, this.heat - Math.max(0, gap - 1.2) * CALM);
    if (landed > this.landed) { if (!this.blind && this.heat <= FREE) this.heat = 0; }
    else if (this.counts && !undone && gap < 2.5) this.heat = Math.min(MOST, this.heat + 1);
    this.at = now; this.landed = landed;
    this.blind = f.incoming < 0;
    this.counts = !!f.mind && !f.mind.tactics.feinting && (this.blind || this.heat > FREE);
    return f.mind ? USUAL + DRAG * clamp(this.heat - FREE, 0, MOST - FREE) : USUAL;
  }
}
