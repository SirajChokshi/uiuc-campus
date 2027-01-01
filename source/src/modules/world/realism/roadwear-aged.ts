

const AGED: Record<string, number> = {
  'Berns Drive': -1e9, 'Devonshire Drive': -1e9, 'Dublin Street': -1e9, 'East Chester Street': -1e9, 'East Daniel Street': -1e9,
  'East Windsor Road': -1e9, 'Fox Drive': -1e9, 'Hessel Boulevard': -1e9, 'North Busey Avenue': -1e9, 'North Fourth Street': -1e9,
  'North Goodwin Avenue': -1e9, 'North Neil Street': -1e9, 'North Wright Street': -1e9, 'South Cedar Street': -1e9,
  'South First Street': 1400, 'South Fourth Street': 1400, 'South Lincoln Avenue': 1400, 'South Locust Street': -1e9,
  'South Race Street': 1000, 'South Randolph Street': -1e9, 'South State Street': -1e9, 'Stanage Avenue': -1e9,
  'West Ells Avenue': -1e9, 'West Florida Avenue': -1e9, 'West John Street': -1e9, 'West Kirby Avenue': -1e9,
  'West McHenry Street': -1e9, 'West Washington Street': -1e9, 'West Windsor Road': -1e9,
};

export const agedConcrete = (name: string | undefined, z: number) => name !== undefined && z > (AGED[name] ?? Infinity);
