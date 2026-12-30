// What the show consists of.

/**
 * An indoor Crazyflie fleet. Height counts for 1/2.2, so the guaranteed
 * clearance is 0.28 m sideways and 0.62 m vertically at the default gap. Text
 * leans back 40 degrees to keep drones out of each other's downwash.
 */
export const LAB = { n: 24, spacing: 0.4, vmax: 1, amax: 1.5, kz: 1 / 2.2, lean: (40 * Math.PI) / 180 };

/** The New Year show around one wish. Durations in show seconds. */
export function newYearSteps({ from, year26, year27, wish, fresh }) {
  const steps = [];
  if (fresh || !from) steps.push({ id: 'pads', key: 'pads', shape: { kind: 'pads' }, hold: 3 });
  steps.push(
    { id: '2026', key: year26.key, shape: { kind: 'mask', mask: year26, palette: 'old' }, hold: 5 },
    { id: '2027', key: year27.key, shape: { kind: 'mask', mask: year27, palette: 'gold' }, hold: 17 },
    { id: 'sheep', key: 'sheep', shape: { kind: 'sheep', grow: 1.35 }, motion: { from: 0.42, turn: -4.4 }, frame: { tall: 0.44, centre: 0.19 } },
    { id: 'wish', shape: { kind: 'mask', mask: wish, palette: 'wish' }, hold: 27 },
    { id: 'sun', key: 'sun', shape: { kind: 'sun', grow: 1.45 }, motion: { turn: 1.4, rise: 34 }, hold: 30, frame: { centre: -0.02, floor: 5, tall: 0.42 } },
  );
  return steps;
}

/** Lab version: hover over the pads, two formations, a turning ring, home. */
export function labSteps(masks, fleet) {
  const hover = 0.6, low = 0.7;
  const pads = { kind: 'pads', options: { floor: hover } };
  return [
    { id: 'hover', shape: pads, hold: 1 },
    ...masks.map((mask, i) => ({ id: `text${i}`, shape: { kind: 'mask', mask, palette: i ? 'wish' : 'gold', options: { floor: low, lean: fleet.lean } }, hold: 4 })),
    { id: 'halo', shape: { kind: 'halo', palette: 'gold', options: { floor: 1.4 } }, motion: { turn: Math.min(Math.PI, 40 / fleet.n) } },
    { id: 'home', shape: pads, hold: 1 },
  ];
}
