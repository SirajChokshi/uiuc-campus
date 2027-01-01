


export default async (ctx, gi) => {
  const calibration = gi.M.calibration;
  if (!calibration) return null;
  return {
    shared: { calibrated: true, calibration },
    stats: () => ({ version: calibration.version, sunToSky: calibration.sunToSky, bounce: calibration.bounce?.gain ?? 1 }),
  };
};
