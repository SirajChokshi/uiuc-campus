export function wrongCar(seated: object | null | undefined, wanted: object | null | undefined, name: string): string | undefined {
  return seated && wanted && seated !== wanted ? `Get out and switch to ${name} (F)` : undefined;
}
