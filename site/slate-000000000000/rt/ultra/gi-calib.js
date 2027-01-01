// Calibration of the baked light. The volume from bake/gi-calib.mjs holds traced irradiance and the levels measured
// in it; bake/gi-calib-bounce.mjs then strengthens bounced sunlight and records the factor. This part publishes
// them, so that consumers drop corrections of their own. It adds no shader code and costs nothing per pixel.
// A volume baked without calibration leaves `calibrated` false.

export default async (ctx, gi) => {
  const calibration = gi.M.calibration;
  if (!calibration) return null;
  return {
    shared: { calibrated: true, calibration },
    stats: () => ({ version: calibration.version, sunToSky: calibration.sunToSky, bounce: calibration.bounce?.gain ?? 1 }),
  };
};
