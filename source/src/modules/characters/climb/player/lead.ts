export const playerLead = (e: { id: string; extra?: Record<string, unknown> }, player: boolean) => (player && e.extra?.default_player === true ? 0 : e.id === 'chr_player_f' ? 1 : 2);
