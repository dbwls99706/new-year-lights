// Builds the downloadable flight packages.
import { MAX_PIECES, piecesFor } from './polynomials.js';
import { positionsAt } from '../planner/show.js';
import { beta } from '../planner/timing.js';
import { zip } from './zip.js';

const HEADER = `duration,${['x', 'y', 'z', 'yaw'].map((a) => Array.from({ length: 8 }, (_, k) => `${a}^${k}`).join(',')).join(',')}`;
const num = (v) => (Math.abs(v) < 1e-12 ? '0' : Number(v.toPrecision(10)).toString());
const ZEROS = Array(8).fill('0').join(',');

export const trajectoryCsv = (pieces) => `${HEADER}\n${pieces.map((p) => [num(p.duration), ...p.x.map(num), ...p.y.map(num), ...p.z.map(num), ZEROS].join(',')).join('\n')}\n`;

const cfName = (i) => `cf${i + 1}`;
const cfAddress = (i) => `E7E7E7E7${(i + 1).toString(16).toUpperCase().padStart(2, '0')}`;

function yaml(show, pads) {
  const robots = Array.from({ length: show.fleet.n }, (_, i) => `  ${cfName(i)}:
    enabled: true
    uri: radio://0/80/2M/${cfAddress(i)}
    initial_position: [${pads[i * 3].toFixed(3)}, ${pads[i * 3 + 1].toFixed(3)}, 0.0]
    type: cf21`).join('\n');
  return `# Robots for the New Year Lights show. Replace the "robots" section of your own
# crazyswarm2/crazyflie/config/crazyflies.yaml with this one, keep the rest of
# that file, and put your real radio channel and addresses in the uri fields.
robots:
${robots}
`;
}

const FLY = `#!/usr/bin/env python3
"""Flies the New Year Lights show with Crazyswarm2.

Rehearse in simulation first:
    ros2 launch crazyflie launch.py backend:=sim
    python3 fly.py

Then on real hardware, with props off once, then with a net and a spotter.
Keep a hand on the emergency stop.
"""
import csv
import json
from pathlib import Path

import numpy as np
from crazyflie_py import Crazyswarm
from crazyflie_py.uav_trajectory import Trajectory

HERE = Path(__file__).resolve().parent


def main():
    show = json.loads((HERE / 'show.json').read_text())
    swarm = Crazyswarm()
    time_helper = swarm.timeHelper
    fleet = swarm.allcfs

    crazyflies = sorted(fleet.crazyflies, key=lambda cf: int(cf.prefix[3:]))
    if len(crazyflies) != show['drones']:
        raise SystemExit(f"expected {show['drones']} Crazyflies, found {len(crazyflies)}")

    # The plan is only collision-free from the planned pads.
    for i, cf in enumerate(crazyflies):
        gap = np.linalg.norm(np.array(cf.initialPosition)[:2] - np.array(show['pads'][i])[:2])
        if gap > 0.05:
            raise SystemExit(f'{cf.prefix} is configured {gap:.2f} m away from its pad')

    for i, cf in enumerate(crazyflies):
        trajectory = Trajectory()
        trajectory.loadcsv(HERE / 'trajectories' / f'cf{i + 1}.csv')
        cf.uploadTrajectory(0, 0, trajectory)

    fleet.setParam('ring.effect', 7)  # solid colour; ignored without an LED ring deck

    # Crazyflie 2.1 Brushless must be armed first: fleet.arm(True)
    fleet.takeoff(targetHeight=show['hover'], duration=2.5)
    time_helper.sleep(3.5)
    for i, cf in enumerate(crazyflies):
        x, y = show['pads'][i][:2]
        cf.goTo(np.array([x, y, show['hover']]), 0.0, 1.5)
    time_helper.sleep(2.0)

    # relative=False: the trajectories are in world coordinates.
    fleet.startTrajectory(0, timescale=1.0, relative=False)
    start = time_helper.time()
    with open(HERE / 'colors.csv', newline='') as f:
        cues = [(float(r['time']), int(r['drone']), int(r['r']), int(r['g']), int(r['b'])) for r in csv.DictReader(f)]
    for t, i, r, g, b in cues:
        wait = start + t - time_helper.time()
        if wait > 0:
            time_helper.sleep(wait)
        cf = crazyflies[i]
        cf.setParam('ring.solidRed', r)
        cf.setParam('ring.solidGreen', g)
        cf.setParam('ring.solidBlue', b)
    time_helper.sleep(max(0.0, start + show['duration'] - time_helper.time()) + 0.5)

    fleet.land(targetHeight=0.04, duration=3.0)
    time_helper.sleep(4.0)


if __name__ == '__main__':
    main()
`;

const readme = (s, m) => `New Year Lights flight package
==============================
${m.drones} Crazyflies, "${s.text}", ${m.duration.toFixed(1)} s

Arena needed     ${m.arena.map((v) => v.toFixed(1)).join(' x ')} m (width x depth x height), plus your safety margin
Closest pair     ${m.minSeparation.toFixed(3)} m at any moment (guaranteed at least ${m.guaranteed.toFixed(3)} m)
Vertical margin  ${(1 / s.fleet.kz).toFixed(1)}x, against downwash: distances above count height as height / ${(1 / s.fleet.kz).toFixed(1)}
Text plane       leans back ${Math.round((s.fleet.lean * 180) / Math.PI)} degrees, so it reads best from the front and slightly above
Peak speed       ${m.vmax.toFixed(2)} m/s
Pieces           ${m.pieces} of ${MAX_PIECES} per drone

crazyflies.yaml     pads and names for crazyswarm2
trajectories/*.csv  7th-order polynomials, one file per drone, world frame, metres
colors.csv          LED ring cues
fly.py              uploads everything and flies it
show.json           the numbers above, for scripts

This plan has been checked in software, not flown. Rehearse in simulation, then
with a net, a spotter and an emergency stop. You are responsible for the flight.

이 계획은 소프트웨어로만 검증했으며 실제로 비행한 적은 없습니다. 시뮬레이션으로
먼저 확인하고, 그물과 보조 인원, 비상 정지를 갖춘 뒤에 비행하세요.
`;

/** Facts about a lab show, for the panel and the package. */
export function summarise(show) {
  const { n } = show.fleet, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, 0];
  const p = new Float32Array(n * 3);
  for (let t = 0; t <= show.duration; t += 0.25) {
    positionsAt(show, t, p);
    for (let i = 0; i < n * 3; i++) { const k = i % 3; if (p[i] < lo[k]) lo[k] = p[i]; if (p[i] > hi[k]) hi[k] = p[i]; }
  }
  return {
    drones: n, duration: show.duration, pieces: piecesFor(show, 0).length,
    arena: [hi[0] - lo[0], hi[1] - lo[1], hi[2]],
    minSeparation: show.proof.minSeparation, guaranteed: show.proof.guaranteed, vmax: show.proof.vmax,
  };
}

const rgb = (col, i) => [0, 1, 2].map((k) => Math.round(255 * Math.min(1, col[i * 3 + k]) ** 1.85));

/** Crazyswarm2 package. `show` starts and ends at hover above the pads. */
export async function crazyswarmPackage(show, text) {
  const { n } = show.fleet, first = show.acts[0], pads = first.pos, facts = summarise(show);
  const cues = ['time,drone,r,g,b'];
  show.segments.forEach((seg) => {
    if (seg.kind !== 'hold') return;
    for (let i = 0; i < n; i++) cues.push([Math.max(0, seg.t0 - 0.4).toFixed(2), i, ...rgb(show.acts[seg.act].col, i)].join(','));
  });
  const files = [
    { name: 'README.txt', data: readme({ ...show, text }, facts) },
    { name: 'fly.py', data: FLY },
    { name: 'crazyflies.yaml', data: yaml(show, pads) },
    { name: 'colors.csv', data: `${cues.join('\n')}\n` },
    { name: 'show.json', data: `${JSON.stringify({ text, ...facts, hover: pads[2], pads: Array.from({ length: n }, (_, i) => [pads[i * 3], pads[i * 3 + 1], 0].map((v) => +v.toFixed(4))) }, null, 1)}\n` },
  ];
  for (let i = 0; i < n; i++) files.push({ name: `trajectories/${cfName(i)}.csv`, data: trajectoryCsv(piecesFor(show, i)) });
  return zip(files.map((f) => ({ ...f, name: `new-year-lights-crazyswarm2/${f.name}` })));
}

/**
 * Every drone's path as sampled CSV, the layout Skybrush Studio imports with
 * "from zipped CSV". Skybrush axes: x front, y left, z up.
 */
export async function skybrushPackage(show, fps = 4, onProgress) {
  const { n } = show.fleet, frames = Math.ceil(show.duration * fps) + 1;
  const rows = Array.from({ length: n }, () => ['Time_msec,X_m,Y_m,Z_m,Red,Green,Blue']);
  const p = new Float32Array(n * 3);
  for (let f = 0; f < frames; f++) {
    const t = Math.min(f / fps, show.duration), seg = show.segments.find((s) => t <= s.t1) || show.segments.at(-1);
    positionsAt(show, t, p);
    const act = show.acts[seg.act], prev = show.acts[seg.act - 1] || act;
    const u = seg.kind === 'fly' ? beta((t - seg.t0) / (seg.t1 - seg.t0)) : 1;
    for (let i = 0; i < n; i++) {
      const c = rgb(act.col, i), c0 = rgb(prev.col, i), k = i * 3;
      rows[i].push(`${Math.round(t * 1000)},${p[k + 1].toFixed(3)},${(-p[k]).toFixed(3)},${p[k + 2].toFixed(3)},${c.map((v, q) => Math.round(c0[q] + (v - c0[q]) * u)).join(',')}`);
    }
    if (onProgress && f % 16 === 0) { onProgress((0.6 * f) / frames); await new Promise((r) => setTimeout(r)); }
  }
  return zip(rows.map((r, i) => ({ name: `drone-${String(i + 1).padStart(4, '0')}.csv`, data: `${r.join('\n')}\n` })));
}
