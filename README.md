# New Year Lights

[한국어](README.ko.md)

**Ride along with 2,027 drones as they write your wish across the New Year sky. No two of them can collide.**

**Get on one: https://dbwls99706.github.io/new-year-lights/?ride**

**Or watch from the shore: https://dbwls99706.github.io/new-year-lights/**

![Taking off from the sea among 2,027 drones, pulling back to see them write Happy New Year, then a red sheep and the first sunrise](docs/ride.webp)

![The same drones from the shore as the year turns](docs/shore.jpg)

Type a wish. The swarm writes it as you type. Start the show and it carries your words from the last minute of the old year to the first sunrise of the new one.

## Ride one

Tap any drone in the sky, or press "Ride a drone". The camera leaves the shore and catches it, and you fly with the swarm while it breaks up and forms the next shape around you. Drag to look around, scroll or pinch to pull back, tap another drone to jump across.

What you see is the flight plan itself. The drones pass as close as they are planned to pass, they lean the way they accelerate, and the distance to the one beside you is measured every frame. Flights run at about the speed the real ones would.

Behind you is the shore, with everyone holding up their phones.

### Fly it yourself

Press "Take the controls", or just press W. Your drone leaves the programme, backs out until you can see what the others are writing, and waits for you.

![Your drone in front of 2027, written by the others](docs/fly.jpg)

- **Keyboard**: W A S D to fly, E and Q for up and down, Shift to go fast, drag to look around.
- **Phone**: two thumbs, laid out like a drone remote. Left climbs and turns, right moves.
- **Gamepad**: the same two sticks.

Fly gently and the others make way. They leave you about 2.5 m on every side, close up behind you and go back to their places. They can only accelerate so hard, though. At full speed (20 m/s) they fail to get clear about six times in ten. You go down together, and whoever is underneath may be hit as well. Fallen drones take off again after a few seconds.

Making way is a map from distance to distance: a drone $d$ metres from your path moves to $g + d\,(1 - g/R)$, with $g = 2.4$ and $R = 7$. On paper that clears a tube around you and leaves any two others at least 66% of the gap they had. With real limits (3 m/s² to make way, 9 when it gets tight) they lag behind the formula, so they also mind each other. In 25 passes at 10 m/s nobody touched, and the closest two others came to 0.65 m, with airframes half a metre across.

## Send it as a letter

Type a wish and press "Send as a letter" for a link. A chat previews it with 2027 and nothing else, so the wish stays a surprise. Whoever opens it finds the drones holding 2027 in the sky, and when they press "Open the wish" the number turns into what you wrote. They can write one back from there.

![What a chat shows](docs/2027.jpg)

## One more every year

While we wait for 2027 there are 2,027 drones, and they are the countdown clock. In your own time zone, they count the last ten seconds themselves and finish drawing 2027 as midnight strikes.

When the sun has risen, one more drone comes up out of the sea and joins them. Now there are 2,028, and they start waiting for 2028.

To rehearse any moment, add a local time to the address: `?now=2026-12-31T23:59:40`.

No server, no build step, no libraries. The page is not even allowed to send data anywhere else (its content security policy blocks it), so a wish lives only inside its link.

## Run it

```sh
npm start        # http://localhost:2027
npm test
```

Node 20 or newer. There is nothing to install. Any static host works too, since the repository is the website.

## One night in a minute

The show is set off Ganjeolgot in Ulsan, one of the first places on the Korean mainland to see the sun on New Year's Day. The camera looks at azimuth 118°, the point where it rises. The sky is the real one for that night, sped up, and it is worked out for whichever year is being greeted. This is 1 January 2027:

| Korean time | In the sky |
|---|---|
| 23:59 | 2,027 drones hold 2026 |
| 00:00 | 2027, with fireworks and a bell |
| 01:27 | The moon rises behind a red sheep. 2027 is the year of the red sheep (丁未) |
| 03:12 | Your wish |
| 03:50 | Venus rises at magnitude -4.6, three days before its greatest elongation |
| 07:31 | The drones form a sun, and the real one comes up underneath |

There is no music. Turn the sound on for waves on a winter shore, people talking quietly too far off to follow, and the hush of the propellers. When the year turns, a bell rings three times under the fireworks. It is synthesised from the measured frequencies of the Divine Bell of King Seongdeok, cast in 771.

## Why they never collide

Drones are interchangeable, so for every pair ask one question: would these two fly less, together, if they swapped destinations? If yes, swap. Repeat until nobody wants to.

Write $p$ for the gap between two drones at the start and $q$ for the gap at the end. When no swap helps (in summed squared distance), $p \cdot q \ge 0$ for every pair. If everyone flies straight on the same clock, the gap moves along the segment from $p$ to $q$, and so

```math
\min_{0 \le s \le 1} \lVert (1-s) p + s q \rVert  \ge  \frac{\lVert p \rVert \lVert q \rVert}{\sqrt{\lVert p \rVert^2 + \lVert q \rVert^2}}  \ge  \frac{d}{\sqrt 2}
```

where $d$ is the spacing both formations keep. With drones 1.5 m apart, nobody ever gets closer than 1.06 m. This is the core of CAPT (Turpin, Michael and Kumar, IJRR 2014).

One thing I did not expect: the proof only needs *pairwise* optimality, not the best assignment overall. Swapping until nobody objects gives the same guarantee, and it is fast enough to replan the whole swarm on every pause in your typing.

| Flight (2,027 drones) | Swapping | Exact solver | Extra cost | Closest pair |
|---|---|---|---|---|
| pads to 2026 | 42 ms | 5,963 ms | 0.00% | 1.061 m |
| 2026 to 2027 | 82 ms | 2,537 ms | 3.37% | 1.070 m |
| 2027 to sheep | 133 ms | 4,466 ms | 0.36% | 1.211 m |
| sheep to wish | 87 ms | 5,536 ms | 0.66% | 1.225 m |
| wish to sun | 67 ms | 6,743 ms | 0.24% | 1.302 m |

Measured in Chromium on a 2-core cloud machine. The exact solver is the reference in `test/exact-solver.js`, checked against brute force.

The page does not just trust the theorem. For each straight flight it solves the closest approach of all 2,053,351 pairs in closed form. You can also press "Fly it without a plan" to hand out destinations at random. Drones that touch fall out of the sky, and hit others on the way down. Usually about 1,200 end up in the sea, a third of them struck by one that was already falling. The planned flights go through the same crash test in `test/crash.test.js`, and nobody gets a scratch.

### Changing course mid-air

Keep typing, or move on to the wish while the drones are still flying, and nobody stops first. Each drone coasts along its present velocity while its path bends to the new goal:

```math
x(t) = (1 - s(t)) \left(P + V\tau\,(1 - e^{-t/\tau})\right) + s(t)\, G
```

Those paths are curves, so the straight-line proof does not cover them. Separation is measured along the way instead. If a bend would bring two drones too close, the swarm glides to a halt before it turns. Over the 15 diversions in the tests, from every stage of the show, the closest approach was 0.99 m between airframes about half a metre across.

## Fly it with real drones

Speeds follow a minimum-snap profile, $35s^4 - 84s^5 + 70s^6 - 20s^7$. That is a 7th-order polynomial, which is exactly what a Crazyflie evaluates on board, so straight flights export with nothing approximated. Spins are fitted piecewise to within 2 mm.

The "Fly it with real drones" panel gives you:

- **Crazyswarm2 package** for 6 to 60 Crazyflies: one trajectory CSV per drone, `crazyflies.yaml`, LED cues, and a `fly.py` that uploads and flies it.
- **Skybrush CSV** of the full show, for "from zipped CSV" import in Skybrush Studio.

Indoors the planner counts height as less than half its value, and leans the text back 40°, to keep drones out of each other's downwash. With the default 0.4 m gap that guarantees 0.28 m sideways and 0.62 m vertically. Writing "2027" with 24 drones needs about 8 × 3 × 3.5 m and takes 29 seconds.

What has been checked: the files load in Crazyswarm2's own `Trajectory` class and Skybrush's own CSV parser, and replaying them there gives the planned separation and speed. **What has not: nobody has flown this on hardware yet.** Rehearse with `backend:=sim`, then use a net, a spotter and an emergency stop. Outdoor swarms need approval from your aviation authority in most countries.

If you do fly it, please open an issue with a video.

## Where things are

```
src/planner/      who goes where, timing, the collision proof
src/formations/   text, the sheep, the sun
src/render/       WebGL2 sky, sea, lights and airframes, and where the stars are
src/export/       polynomials, Crazyswarm2 and Skybrush packages, zip
src/app/          interface, riding and flying, crashes, sound, sharing, Korean and English
```

## Credits

Type: [Hahmlet](https://github.com/hyper-type/hahmlet) and [Pretendard](https://github.com/orioncactus/pretendard) (SIL OFL 1.1). Stars: XHIP / Hipparcos via [d3-celestial](https://github.com/ofrohn/d3-celestial) (BSD-3-Clause). Sun, moon and planets follow Paul Schlyter's [low-precision orbits](https://stjarnhimlen.se/comp/ppcomp.html), checked against [astronomy-engine](https://github.com/cosinekitty/astronomy). Waves: [oceanwavescrushing](https://freesound.org/people/Luftrum/sounds/48412/) by Luftrum ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), cleaned up and looped. Voices: [Restaurant Ambiance](https://soundbible.com/1664-Restaurant-Ambiance.html) by stephan (public domain), layered. Fireworks: [25 CC0 bang / firework SFX](https://opengameart.org/content/25-cc0-bang-firework-sfx) by rubberduck (CC0), moved out over the water. Bell frequencies: [Seock Hyun Kim's measurements](https://koreascience.kr/article/JAKO200556605515110.pdf).

2028 is the year of the monkey, and the drones do not know how to draw one yet. There is a year to teach them: see `ANIMALS` in `src/planner/programme.js`.

Code is [MIT](LICENSE). Happy New Year.
