export const drivingOff = (v: { kind: string } | null | undefined) => !!v && v.kind !== 'bike' && v.kind !== 'scooter';
