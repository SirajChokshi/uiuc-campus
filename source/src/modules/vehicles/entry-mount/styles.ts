export interface Style {
  name: 'moped' | 'seated' | 'cargo' | 'fat' | 'veo';
  how: 'through' | 'over';
  gap: [number, number];
  half: number;
  stand: [number, number];
  span: [number, number];
  across: [number, number];
  rise: [number, number];
  lift: number;
  fold: number;
  open: number;
  dip: number;
  knee: number;
}

const through = (s: Partial<Style> & Pick<Style, 'name' | 'gap' | 'stand'>): Style => ({
  how: 'through', half: 0.17, span: [0.58, 0.52], across: [0.15, 0.85], rise: [0.3, 0.9], lift: 0.01, fold: 0.1, open: 0.22, knee: 0.5, dip: 0.5, ...s,
});

const STYLES: Record<string, Style> = {
  veh_scooter_moped: through({ name: 'moped', gap: [0.5, -0.07], half: 0.2, stand: [0.32, 0.12], span: [0.62, 0.56], fold: 0.14, open: 0.3, knee: 0.6 }),
  veh_scooter_seated: through({ name: 'seated', gap: [0.44, -0.13], half: 0.17, stand: [0.3, 0.04], span: [0.54, 0.5], fold: 0.08, knee: 0.4 }),
  veh_scooter_compact: through({ name: 'seated', gap: [0.48, -0.1], half: 0.19, stand: [0.32, 0.06], span: [0.56, 0.5], open: 0.28 }),
  veh_bike_cargo: through({ name: 'cargo', gap: [0.78, -0.24], half: 0.1, stand: [0.27, -0.04], span: [0.66, 0.6], across: [0.05, 0.7], rise: [0, 0.45], lift: 0.04, fold: 0.06, open: 0.3, knee: 0.7, dip: 0.3 }),
  veh_bike_fatbike: { name: 'fat', how: 'over', gap: [0.08, 0.03], half: 0.04, stand: [0.28, 0.18], span: [0.7, 0.62], across: [0.4, 0.95], rise: [0.05, 0.5], lift: 0.05, fold: 0.06, open: 0.05, knee: 0, dip: 0.3 },
  veh_bike_veo_cosmo: through({ name: 'veo', gap: [0.52, -0.06], half: 0.14, stand: [0.32, 0.16], span: [0.58, 0.52], across: [0.2, 0.9], rise: [0.35, 0.95], fold: 0.12, knee: 0.45, dip: 0.4 }),
};

export function styleOf(m: { key?: string; anim?: string } | undefined): Style | null {
  return m?.key && m.anim === 'ride' ? STYLES[m.key] ?? null : null;
}
