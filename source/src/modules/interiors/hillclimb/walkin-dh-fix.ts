export interface Fix { shift?: number; exits?: Record<string, { pair?: string; side?: 'in' | 'out'; outY?: number; inY?: number; landing?: number; note?: string }> }
