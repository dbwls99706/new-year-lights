// What the show consists of, for any year.

/**
 * An indoor Crazyflie fleet. Height counts for 1/2.2, so the guaranteed
 * clearance is 0.28 m sideways and 0.62 m vertically at the default gap. Text
 * leans back 40 degrees to keep drones out of each other's downwash.
 */
export const LAB = { n: 24, spacing: 0.4, vmax: 1, amax: 1.5, kz: 1 / 2.2, lean: (40 * Math.PI) / 180 };

/** Zodiac animals the drones know how to draw. 2028 will want a monkey. */
export const ANIMALS = {
  2027: { id: 'animal', key: 'sheep', shape: { kind: 'sheep', grow: 1.35 }, motion: { from: 0.42, turn: -4.4 }, frame: { tall: 0.44, centre: 0.19 } },
};

/**
 * The New Year show around one wish. Durations in show seconds.
 * `masks` = { before, year, wish }; without `before` it starts at midnight.
 */
export function newYearSteps({ year, masks, fresh }) {
  const steps = [];
  if (fresh) steps.push({ id: 'pads', key: 'pads', shape: { kind: 'pads' }, hold: 3 });
  if (masks.before) steps.push({ id: 'before', key: masks.before.key, shape: { kind: 'mask', mask: masks.before, palette: 'old' }, hold: 5 });
  steps.push({ id: 'year', key: masks.year.key, shape: { kind: 'mask', mask: masks.year, palette: 'gold' }, hold: 17 });
  if (ANIMALS[year]) steps.push(ANIMALS[year]);
  steps.push(
    { id: 'wish', shape: { kind: 'mask', mask: masks.wish, palette: 'wish' }, hold: 27 },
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
