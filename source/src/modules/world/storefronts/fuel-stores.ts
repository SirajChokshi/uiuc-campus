import type { StoreSpec } from './fuel-store.ts';

export const STORES: Record<string, StoreSpec[]> = {
  'circle-k': [{
    building: 'osm:way/292815767', height: 4.4, wall: { material: 'concrete_block', color: 0xd9d6cd }, frame: 0x8c8f91, roof: 0x4a4b4f,
    units: [[-223.5, -950], [-223.5, -944]], band: { y: 3.0 },
    sides: [
      { at: [-211.7, -951], shop: { from: 1.2, to: 20.2, bays: 'g3 s0.5 g3 s0.5 g3 D g3 s0.5 g3' }, sign: { s: 12.1 } },
      { at: [-218.8, -960.2], sign: { s: 4.05 }, pieces: [{ kind: 'camera', s: 8.6 }, { kind: 'condenser', s: 10.4 }, { kind: 'lamp', s: 11.5 }, { kind: 'meter', s: 12.7 }] },
      { at: [-218.7, -939.1], pieces: [{ kind: 'door', s: 3.6, color: 0x6f6c66 }, { kind: 'meter', s: 1.6 }, { kind: 'lamp', s: 7.5, y: 3.3 }, { kind: 'spout', s: 0.6 }] },
    ],
    leanTos: [{ back: [[-211.79, -960.2], [-219.9, -960.2]], high: 3.4, low: 2.6, wall: { material: 'translucent_panel', color: 0x9aa3a8 }, roof: 0x6b7075, frame: 0x55595d }],
    yard: { runs: [{ kind: 'fence', line: [[-220.1, -963.4], [-225.6, -963.4]], h: 1.5, color: 0x4a4744 }], sheds: [{ at: [-213.9, -937.3], facing: [0, 1], w: 3.8, d: 3.4, h: 2.7, color: 0x6e5549 }], bins: [{ at: [-218.2, -937.4], facing: [0, 1], w: 3.6, d: 3, color: 0x5a5a55 }] },
  }],
  'circle-k-3': [{
    building: 'osm:way/898176307', height: 4.5, wall: { material: 'concrete_block', color: 0x8c9096 }, base: { material: 'concrete_block', color: 0x8c9096, h: 0 }, trim: 0x9a9da0, frame: 0x2a2d31, roof: 0x3a3c40,
    units: [[-1462.3, 634.5], [-1458.8, 635.1], [-1468.4, 636.2]], band: { y: 3.1 },
    sides: [
      { at: [-1460, 627.7], out: 0.75, shop: { from: 5.1, to: 12.3, bays: 'w3 D w3' }, sign: { s: 8.7, h: 1.05 },
        pieces: [{ kind: 'wood', s: 11.2, h: 0.85 }, { kind: 'camera', s: 15.5 }, { kind: 'camera', s: 2.5 }] },
      { at: [-1470.5, 633], pieces: [{ kind: 'lamp', s: 5.5 }] },
      { at: [-1461, 638.7], pieces: [{ kind: 'meter', s: 6.5 }, { kind: 'condenser', s: 8.5 }, { kind: 'door', s: 12, color: 0x6f7377 }, { kind: 'gas', s: 15 }] },
      { at: [-1451.4, 633.4], pieces: [{ kind: 'lamp', s: 8.5 }, { kind: 'vent', s: 7 }] },
    ],
    yard: {
      runs: [{ kind: 'block', line: [[-1470.2, 590.8], [-1471.8, 591.8], [-1472.5, 593], [-1472.5, 627.5]], h: 0.8, color: 0x8a8276, bed: 2.9 }],
      shrubs: { at: [[-1473.9, 596], [-1473.9, 601], [-1473.9, 605], [-1473.9, 610.5], [-1473.9, 614.5], [-1473.9, 619.5], [-1473.9, 623.5]], r: 1.4, h: 2.1, y: 0.7 },
      poles: [{ at: [-1473, 607.7], facing: [1, 0], h: 7.5, color: 0xe6e6e4, sign: 'PRIVATE PARKING' }],
      bins: [{ at: [-1449.5, 636], facing: [0.03, -1], w: 3.5, d: 4.6, kind: 'block', color: 0x8c9096 }],
    },
  }],
  'circle-k-4': [{
    building: 'osm:way/1290305672', height: 4.3, wall: { material: 'split_face_block', color: 0xb3a898 }, base: { material: 'brick_brown', color: 0x5e463c, h: 0.8 }, frame: 0xd0ccc4, roof: 0xdbdad8,
    units: [[1173, -953.6], [1189.8, -953.8]], band: { y: 2.95 },
    sides: [
      { at: [1180.8, -958], shop: { from: 2.5, to: 23.5, bays: 'w3 s0.4 w3 s0.4 w3 D w3 s0.4 w3 s0.4 w3' }, sign: { s: 13 } },
      { at: [1194, -954], band: true, pieces: [{ kind: 'camera', s: 6 }] },
      { at: [1167.8, -954], band: true, pieces: [{ kind: 'lamp', s: 4.1 }] },
      { at: [1181, -949.8], pieces: [{ kind: 'door', s: 16.5, color: 0x6b625a }, { kind: 'lamp', s: 5 }, { kind: 'meter', s: 6.5 }, { kind: 'gas', s: 9 }, { kind: 'ladder', s: 12 }, { kind: 'vent', s: 21 }, { kind: 'condenser', s: 22.5 }] },
    ],
    yard: { bins: [{ at: [1218, -943.5], facing: [-1, 0], w: 6.5, d: 3.5, kind: 'block', color: 0x6a645c }] },
  }, {
    building: 'osm:way/724636545', annex: true, height: 4.4, wall: { material: 'concrete_block', color: 0xe4e0d8 }, roof: 0x3a3c3e, units: [], band: { y: 3.2, out: 0.12 },
    sides: [
      { at: [1151.6, -969.9], sign: { s: 2.8 }, pieces: [{ kind: 'bollard', s: 0.5, o: 0.5, color: 0xc42632 }, { kind: 'bollard', s: 4.8, o: 0.5, color: 0xc42632 }] },
      { at: [1155.3, -962], sign: { s: 12.3 } },
      { at: [1152, -954.6], sign: { s: 4.2, text: 'CAR WASH' }, pieces: [{ kind: 'bollard', s: 2, o: 0.5, color: 0xc42632 }, { kind: 'bollard', s: 6.4, o: 0.5, color: 0xc42632 }] },
      { at: [1148.3, -962], band: true },
    ],
  }],
  'circle-k-5': [{
    building: 'osm:way/620401496', height: 4.9, wall: { material: 'stucco', color: 0xe9e7e1 }, base: { material: 'stucco', color: 0xe9e7e1, h: 0 }, trim: 0xecebe6, frame: 0x3a3c40, roof: 0x3c3c3e,
    units: [[716.3, -398.3], [718.6, -394], [715, -384.3]], band: { y: 3.25 },
    sides: [
      { at: [712.1, -382], shop: { from: 1.1, to: 9.8, bays: 'w3.5 D w3.5' }, sign: { s: 5.45, h: 1.15 }, crown: { s: 5.45, w: 5.8, peak: 1.1 } },
      { at: [708.1, -393], band: true, pieces: [{ kind: 'board', s: 8, w: 2.6, h: 0.6, y: 2.5, text: 'COLD DRINKS' }, { kind: 'lamp', s: 3.5 }, { kind: 'camera', s: 14.5 }] },
      { at: [719.6, -378.2], band: true, pieces: [{ kind: 'lamp', s: 5.6 }] },
      { at: [715.5, -401.3], pieces: [{ kind: 'door', s: 10.4, color: 0x8a8780 }, { kind: 'meter', s: 12.8 }, { kind: 'condenser', s: 2.5 }] },
      { at: [723.1, -390], pieces: [{ kind: 'lamp', s: 8 }, { kind: 'gas', s: 12 }, { kind: 'ladder', s: 16 }] },
    ],
    yard: {
      runs: [{ kind: 'fence', line: [[727.6, -355], [727.4, -405]], h: 1.8, color: 0x8a6c5c }, { kind: 'fence', line: [[692.5, -389.2], [705.4, -389.3], [705.3, -405.5]], h: 1.8, color: 0x8a6c5c }],
      bins: [{ at: [717, -404.6], facing: [-1, 0], w: 2.8, d: 3.6, color: 0x7a6258 }],
      dish: { at: [715.5, -394], facing: [-0.5, 0.87] },
    },
  }],
};
