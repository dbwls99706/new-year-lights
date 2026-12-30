// GLSL for the night over the East Sea.

const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

const LENS = `
uniform vec3 uLens;      // tan(half vertical fov), aspect, how far the horizon is shifted down
uniform vec3 uEye;       // where the eye is: x along the shore, y out to sea, z up
uniform mat3 uRot;       // world to camera: right, forward, up
vec4 project(vec3 dir) { // direction from the eye; w is depth
  vec3 c = uRot * dir;
  return vec4(c.x / (uLens.x * uLens.y), c.z / uLens.x - uLens.z * c.y, 0.0, c.y);
}
vec3 fromScreen(vec2 ndc) {
  return normalize(vec3(ndc.x * uLens.x * uLens.y, 1.0, (ndc.y + uLens.z) * uLens.x) * uRot);
}
float layer(float w) { return 1. - .1 / max(w, .05); } // depth buffer value, near plane at 5 cm
`;

const NOISE = `
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= .5; } return s; }
`;

// Sky colour for a direction. Stylised, but driven by the true sun position.
const SKY = `
uniform vec3 uSun;       // unit direction to the sun
uniform mat3 uSky;       // equatorial to world
uniform float uTime;
vec3 skyColor(vec3 d) {
  float el = max(d.z, 0.);
  float alt = degrees(asin(clamp(uSun.z, -1., 1.)));
  float az = dot(normalize(d.xy + 1e-5), normalize(uSun.xy + 1e-5)) * .5 + .5;
  // Night: deep blue, a little airglow near the sea.
  vec3 night = mix(vec3(.0030, .0074, .0225), vec3(.0005, .0013, .0062), smoothstep(0., .5, el));
  night += vec3(.0016, .0052, .0062) * exp(-el * 16.) + vec3(.0004, .0016, .0011) * exp(-pow((el - .2) / .09, 2.));
  // Dawn grows from nautical twilight to sunrise.
  float dusk = smoothstep(-17., -4., alt), dawn = smoothstep(-9., .5, alt), day = smoothstep(-3., 4., alt);
  vec3 high = mix(night, vec3(.012, .035, .105), dusk);
  high = mix(high, vec3(.045, .098, .215), dawn);
  vec3 low = mix(night, vec3(.16, .045, .035), dusk * (.25 + .75 * az));
  low = mix(low, vec3(.56, .185, .062) * (.35 + .75 * az * az), dawn);
  low = mix(low, vec3(.80, .335, .125) * (.45 + .6 * az * az), day);
  vec3 band = mix(vec3(.05, .035, .075), vec3(.25, .105, .135), dawn);
  float a = exp(-el * mix(11., 6.5, dawn));
  float b = exp(-pow((el - .16) / .16, 2.));
  vec3 c = mix(high, low, a);
  c = mix(c, band, b * dusk * .45 * (.4 + .6 * az));
  // Light gathering around the hidden sun.
  float g = max(dot(d, uSun), 0.);
  c += vec3(1., .42, .14) * (pow(g, 24.) * .24 + pow(g, 320.) * 1.1) * smoothstep(-6., 1., alt);
  return c;
}
float boat(int i) { return float[6](-.86, -.61, -.55, .13, .42, .79)[i]; } // where along the horizon
`;

export const QUAD_VS = `${HEAD}
out vec2 vUv;
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUv = p; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;

// ------------------------------------------------------------ sky and stars

export const SKY_FS = `${HEAD}${LENS}${NOISE}${SKY}
in vec2 vUv; out vec4 o;
uniform vec3 uMoon;
void main() {
  vec3 d = fromScreen(vUv * 2. - 1.);
  if (d.z < -.02) { o = vec4(0.); return; } // the sea will cover this
  d.z = max(d.z, 0.); d = normalize(d);
  vec3 c = skyColor(d);
  float alt = degrees(asin(clamp(uSun.z, -1., 1.)));
  float dark = 1. - smoothstep(-15., -5., alt);
  // The Milky Way, where it really is.
  vec3 e = transpose(uSky) * d;
  float b = dot(e, vec3(-.8677, -.1981, .4560));
  if (dark > 0. && abs(b) < .45) {
    float dust = fbm(e.xy * 9. + e.z * 6.), lane = fbm(e.zy * 15. + e.x * 11.);
    vec3 glow = mix(vec3(.0086, .0098, .0150), vec3(.0170, .0128, .0110), exp(-b * b * 160.));
    c += glow * exp(-b * b * 30.) * smoothstep(.2, .85, dust) * (1. - .8 * exp(-b * b * 300.) * smoothstep(.42, .62, lane)) * dark * smoothstep(0., .2, d.z);
  }
  // Thin cloud. By night it shows only where the show lights it, at dawn it catches fire.
  if (d.z < .6) {
    vec2 q = vec2(d.x * 2.2 / (d.z + .16), 1. / (d.z + .16)) * 1.15 + uTime * .004;
    float cl = fbm(q + .35 * vec2(vnoise(q * 1.7 + 4.), vnoise(q * 1.7 + 9.)));
    float veil = smoothstep(.5, .9, cl + .22 * (fbm(q * vec2(5., 9.)) - .5)) * smoothstep(.02, .10, d.z) * (1. - smoothstep(.22, .6, d.z));
    float az = dot(normalize(d.xy), normalize(uSun.xy + 1e-5)) * .5 + .5;
    float lit = smoothstep(-8., 1., alt), edge = smoothstep(.84, .5, cl);
    c = mix(c, c * .58 + mix(vec3(.42, .10, .13), vec3(1.05, .34, .12), az * az) * lit * (.34 + .5 * edge), veil * (1. - dark) * .85);
  }
  // Sun.
  float s = degrees(acos(clamp(dot(d, uSun), -1., 1.)));
  c += vec3(1., .74, .38) * 34. * smoothstep(.62, .52, s) * smoothstep(-.004, .004, d.z);
  // Moon, lit from where the sun is, a little larger than life.
  float m = degrees(acos(clamp(dot(d, uMoon), -1., 1.)));
  if (m < 6. && uMoon.z > 0.) {
    vec3 mx = normalize(cross(uMoon, vec3(0, 0, 1))), my = cross(mx, uMoon);
    vec2 q = vec2(dot(d, mx), dot(d, my)) / radians(.46);
    float r = length(q);
    vec3 n = vec3(q, sqrt(max(0., 1. - r * r)));
    vec3 toSun = normalize(vec3(dot(uSun, mx), dot(uSun, my), -dot(uSun, uMoon)));
    float lit = smoothstep(0., .12, dot(n, toSun)) * smoothstep(1., .9, r);
    float up = smoothstep(-.005, .02, uMoon.z);
    vec3 warm = mix(vec3(1., .55, .28), vec3(1., .95, .86), smoothstep(.02, .3, uMoon.z));
    c += warm * (lit * (2.6 - .9 * fbm(q * 2.4 + 5.)) + .012 * smoothstep(1., .96, r) + .035 * exp(-m * 1.3)) * up * mix(1., .35, 1. - dark);
  }
  // The squid fleet, working along the horizon as it does most winter nights.
  if (abs(d.z) < .03) for (int i = 0; i < 6; i++) {
    float k = float(i), x = boat(i);
    vec2 q = vec2(d.x / d.y - x, d.z - .0011) / vec2(.0011 + .0004 * mod(k, 2.), .0011);
    c += vec3(.92, 1., .96) * (exp(-dot(q, q)) * 1.5 + .05 * exp(-length(q) * .32)) * dark * (.8 + .2 * sin(uTime * .7 + k * 2.));
  }
  o = vec4(c, 1.);
}`;

export const STAR_VS = `${HEAD}${LENS}
layout(location=0) in vec4 aStar; // ra turns, dec, mag, b-v
uniform mat3 uSky; uniform float uPx; uniform float uFade; uniform float uTime;
out vec3 vC;
void main() {
  float ra = aStar.x * 6.2831853, dec = aStar.y * 1.5707963;
  vec3 d = uSky * vec3(cos(dec) * cos(ra), cos(dec) * sin(ra), sin(dec));
  float mag = aStar.z, bv = aStar.w;
  gl_Position = project(d);
  if (gl_Position.w < .02) gl_Position = vec4(2., 2., 0., 1.);
  float flux = pow(10., -.4 * (mag - 1.));
  // Extinction and twinkle grow towards the horizon.
  float air = 1. / (max(d.z, 0.) + .09);
  float tw = 1. + .35 * clamp(air * .12, 0., 1.) * sin(uTime * (3. + fract(ra * 91.) * 4.) + ra * 700.);
  flux *= exp(-.13 * air) * tw * step(0., d.z);
  float size = 1.75 + 2.1 * clamp(.5 - mag * .2, 0., 2.2);
  gl_PointSize = size * uPx;
  vec3 cool = vec3(.72, .83, 1.), warm = vec3(1., .74, .5);
  vC = mix(cool, warm, clamp((bv + .1) / 1.6, 0., 1.)) * clamp(pow(flux, .52) * 4., .12, 28.) * uFade / (size * size) * 4.;
}`;

export const STAR_FS = `${HEAD}
in vec3 vC; out vec4 o;
void main() { vec2 p = gl_PointCoord * 2. - 1.; float r = dot(p, p); if (r > 1.) discard; o = vec4(vC * exp(-r * 3.2), 0.); }`;

// ------------------------------------------------------------------ drones

// Each drone is a capsule from where it was a moment ago to where it is now, so
// a still drone is a point of light and a moving one is a stroke.
export const DRONE_VS = `${HEAD}${LENS}
layout(location=0) in vec3 aFrom;  layout(location=1) in vec3 aTo;
layout(location=2) in vec3 aColA;  layout(location=3) in vec3 aColB;
layout(location=4) in vec3 aNorA;  layout(location=5) in vec3 aNorB;
layout(location=6) in vec4 aFall; layout(location=7) in vec3 aGoal;
layout(location=8) in vec4 aDrop;
uniform vec4 uMove;      // angle and lift now, angle and lift a moment ago
uniform vec4 uBeta;      // progress now, progress a moment ago, holding?, fade
uniform vec3 uSweep;     // centre, width, strength of the light sweep
uniform vec2 uRes; uniform float uPx; uniform float uDawn; uniform float uTime; uniform float uDim;
uniform float uBig;
uniform vec2 uTurn;      // redirected flight: how far the path has bent, now and a moment ago
uniform vec2 uStar;      // the drone that has just joined, and how brightly it burns
uniform float uFlip;     // -1 draws the swarm as the water sees it
out vec2 vP; out float vL; out vec3 vC; out float vHit;
vec3 turn(vec3 p, float a, float dz) { float c = cos(a), s = sin(a); return vec3(c * p.x - s * p.y, s * p.x + c * p.y, p.z + dz); }
vec3 place(float beta, float a, float dz, float bend) { return uBeta.z > .5 ? turn(aTo, a, dz) : mix(mix(aFrom, aTo, beta), aGoal, bend); }
float facing(vec3 n, vec3 p, float a) {
  if (dot(n, n) < .25) return 1.;
  vec3 m = turn(n, a, 0.);
  return mix(.035, 1., smoothstep(-.12, .42, dot(m, normalize(uEye - p))));
}
void main() {
  vec3 now = place(uBeta.x, uMove.x, uMove.y, max(uTurn.x, 0.)), was = place(uBeta.y, uMove.z, uMove.w, max(uTurn.y, 0.));
  // aFall: where a crashed drone is, and 1 + how brightly it burns; 0 for everyone on the plan,
  // up to .25 for those who fly somewhere else, times how far they have lit up again.
  // aDrop: how far it fell during the exposure, and how much of its light is fire.
  bool fallen = aFall.w > .5;
  if (aFall.w > 0.) { now = aFall.xyz; was = now - aDrop.xyz; }
  float flash = fallen ? clamp((aFall.w - 2.5) * .6, 0., 1.) : 0.;
  vec3 flip = vec3(1., 1., uFlip);
  vec4 a = project(now * flip - uEye), b = project(was * flip - uEye);
  if (a.w < .3 || b.w < .1) { gl_Position = vec4(2., 2., 0., 1.); return; }
  vec2 sa = a.xy / a.w * .5 * uRes, sb = b.xy / b.w * .5 * uRes;
  float w = clamp(uPx * 900. / a.w * .42, uPx * 1.0, uPx * 3.2) * uBig;
  // Up close a lamp has a size: five centimetres and a half.
  w = max(w, .5 * uRes.y * .055 / (a.w * uLens.x));
  float star = float(gl_InstanceID) == uStar.x ? uStar.y : 0.;
  // Trails stay short however fast the flight. Only the newcomer gets a comet's tail.
  vec2 dir = (sa - sb) * (1. + 6. * star); float L = length(dir);
  dir = L > .01 ? dir / L : vec2(1, 0);
  L = min(L, w * mix(4., 60., star)) * smoothstep(5., 40., a.w); sb = sa - dir * L; // nothing smears beside the camera
  w *= 1. + 1.5 * star + .7 * flash;
  float R = w * 4.4;
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  vec2 nrm = vec2(-dir.y, dir.x);
  vec2 s = mix(sb - dir * R, sa + dir * R, q.x) + nrm * R * (q.y * 2. - 1.);
  vP = vec2(mix(-R, L + R, q.x), R * (q.y * 2. - 1.)) / w; vL = L / w;
  gl_Position = vec4(s / (.5 * uRes), layer(a.w - .3), 1.);

  float fa = facing(aNorA, now, 0.), fb = facing(aNorB, now, uBeta.z > .5 ? uMove.x : 0.);
  float k = uBeta.z > .5 ? 1. : smoothstep(.12, .88, uTurn.x < 0. ? uBeta.x : uTurn.x);
  vec3 col = mix(aColA * fa, aColB * fb, k);
  col = pow(col, vec3(1.85));
  float sweep = exp(-pow((now.x - uSweep.x) / uSweep.y, 2.)) * uSweep.z;
  col = mix(col, vec3(1., .95, .86), clamp(sweep * .55, 0., .8)) * (1. + sweep * 1.5);
  float seed = fract(sin(float(gl_InstanceID) * 12.9898) * 43758.5453);
  float glint = .9 + .24 * fract(seed * 7.31) + .1 * sin(uTime * (1.5 + seed * 2.) + seed * 40.);
  float streak = 1. / (1. + vL * .16);
  // Keep total light steady when the formation is far away and sprites hit
  // their minimum size.
  float gain = clamp(w * w / (uPx * uPx * uBig * uBig * 2.6), .55, 1.35);
  col = mix(col, vec3(1., .9, .72), min(star, 1.)); streak = mix(streak, 1., star);
  vC = col * uDim * uBeta.w * glint * streak * gain * mix(5.6, 5.2, uDawn) * (1. + 5. * star) * smoothstep(1., 2., length(now * flip - uEye));
  if (aFall.w > 0. && !fallen) vC *= min(1., aFall.w * 4.);
  if (fallen) vC = mix(vC, mix(vec3(4.2, .42, .07), vec3(7., 3.9, 1.7), flash) * gain * uBeta.w, max(aDrop.w, flash)) * (aFall.w - 1.);
  vHit = flash;
}`;

export const DRONE_FS = `${HEAD}
in vec2 vP; in float vL; in vec3 vC; in float vHit; out vec4 o;
void main() {
  float t = clamp(vP.x, 0., vL);
  float r = length(vP - vec2(t, 0.));
  float tail = vL > .5 ? mix(.12, 1., pow(t / vL, 1.6)) : 1.;
  float core = exp(-r * r * mix(2.5, .7, vHit)), halo = max(0., .11 / (1. + 2.2 * r * r) - .0051) + .02 * exp(-r * 1.1);
  vec3 hot = mix(vC, vec3(dot(vC, vec3(.45, .4, .15))), core * core * .3);
  o = vec4((hot * core * (1. + 1.7 * core * core) + vC * halo) * tail, 0.);
}`;

// -------------------------------------------------- airframes, seen up close

export const BODY_VS = `${HEAD}${LENS}
layout(location=0) in vec3 aVertex; layout(location=1) in vec3 aNormal; layout(location=2) in float aPart;
layout(location=3) in vec3 aPos; layout(location=4) in vec3 aUp; layout(location=5) in vec4 aCol; // colour, id
uniform float uTime;
out vec3 vN; out vec3 vL; out vec3 vV; out vec3 vC; out float vPart; out float vSpin; out float vNear;
void main() {
  // The frame leans the way it accelerates, as a real one has to.
  vec3 up = normalize(aUp), right = normalize(cross(vec3(0., 1., 0.), up)), ahead = cross(up, right);
  mat3 m = mat3(right, ahead, up);
  vec3 q = m * aVertex, at = aPos + q;
  vec4 p = project(at - uEye);
  vN = aPart > 1.5 ? aNormal : m * aNormal; vL = aVertex; vV = uEye - at; vC = aCol.rgb; vPart = aPart;
  float way = mod(aNormal.z, 2.) < .5 ? 1. : -1.;
  vNear = smoothstep(.95, 1.75, length(aPos - uEye)); // whoever brushes past the lens thins out
  vSpin = way * uTime * 41. + aCol.a * 1.7 + aNormal.z;
  gl_Position = vec4(p.xy, p.w - .1, p.w); // the same depth as layer(), left for the GPU to clip
}`;

export const BODY_FS = `${HEAD}
in vec3 vN; in vec3 vL; in vec3 vV; in vec3 vC; in float vPart; in float vSpin; in float vNear; out vec4 o;
uniform float uDawn; uniform float uGlow;
void main() {
  vec3 sky = mix(vec3(.013, .019, .034), vec3(.20, .145, .15), uDawn);
  if (vPart > 1.5) { // blades, smeared into a disc
    float r = length(vN.xy); if (r > 1.) discard;
    float a = atan(vN.y, vN.x) - vSpin, blade = pow(abs(cos(a)), 26.);
    float ring = smoothstep(1., .93, r) * smoothstep(.08, .3, r);
    o = vec4((sky * 1.3 + vC * uGlow * .012) * ring * (.12 + 1.1 * blade) + (sky + vC * uGlow * .03) * smoothstep(.9, .97, r) * smoothstep(1., .985, r), 0.) * vNear;
    return;
  }
  if (vNear < fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))))) discard;
  vec3 n = normalize(vN), v = normalize(vV);
  if (vPart > .5) { o = vec4(vC * uGlow * (1.6 + 2. * max(dot(n, v), 0.)), 1.); return; }
  vec3 lamp = vec3(0., 0., -.045) - vL; float d2 = dot(lamp, lamp);
  float under = .35 + .65 * smoothstep(.15, -.6, n.z);
  vec3 c = sky * (.25 + .75 * smoothstep(-.4, 1., n.z)) * .55;
  c += vC * uGlow * under * .0022 / (d2 + .004);
  c += (sky * 1.8 + vC * uGlow * .05) * pow(1. - max(dot(n, v), 0.), 3.);
  o = vec4(c, 1.);
}`;

// The audience, from the air: phones held up along the headland.
export const CROWD_VS = `${HEAD}${LENS}
uniform vec4 uWater; uniform float uTime; uniform float uPx; uniform vec2 uRes;
out vec3 vC;
float h(float n) { return fract(sin(n * 91.345 + 4.1) * 47453.5453); }
void main() {
  float i = float(gl_VertexID), back = h(i + .5);
  vec3 p = vec3((h(i) - .5) * 620., -uWater.z - 42. - 130. * back * back, 2. + 13. * back + h(i + 7.));
  p.x += (h(floor(i / 9.) + 50.) - .5) * 60.;
  vec4 q = project(p - uEye);
  if (q.w < 20.) { gl_Position = vec4(0., 0., 2., 1.); gl_PointSize = 1.; vC = vec3(0.); return; } // a hidden point still has a size
  gl_Position = vec4(q.xy / q.w, layer(q.w), 1.);
  float lamp = step(.965, h(i + 3.)), s = mix(.34, .8, lamp) * .5 * uRes.y / (q.w * uLens.x);
  gl_PointSize = min(max(s, 1.4) * 3., 24.);
  float wink = .55 + .45 * sin(uTime * (.4 + h(i + 9.) * 1.3) + i);
  vC = mix(mix(vec3(.72, .84, 1.), vec3(1., .82, .6), h(i + 2.)) * wink * 1.5, vec3(1., .58, .24) * 4., lamp) * min(1., s / 1.4 + .25);
}`;

// ------------------------------------------ sparks, embers and spray of a crash

export const DEBRIS_VS = `${HEAD}${LENS}
layout(location=0) in vec4 aStart; layout(location=1) in vec4 aSpeed; layout(location=2) in float aKind; // born, life; 0 spark, 1 ember, 2 water
uniform float uClock; uniform vec2 uRes; uniform float uPx; uniform float uFlip; uniform float uDawn;
out vec2 vP; out float vL; out vec3 vC;
vec3 at(float t) {
  float k = aKind < .5 ? 2.2 : aKind < 1.5 ? 1.6 : .3, g = aKind < .5 ? 6. : aKind < 1.5 ? -.8 : 9.81;
  return aStart.xyz + aSpeed.xyz * (1. - exp(-k * t)) / k - vec3(0., 0., .5 * g * t * t);
}
void main() {
  float t = uClock - aStart.w, f = 1. - t / aSpeed.w;
  vec3 p = at(max(t, 0.)), p0 = at(max(t - (aKind < .5 ? .07 : .03), 0.)), flip = vec3(1., 1., uFlip);
  vec4 a = project(p * flip - uEye), b = project(p0 * flip - uEye);
  if (t < 0. || f <= 0. || p.z < 0. || a.w < .4 || b.w < .4) { gl_Position = vec4(2., 2., 0., 1.); return; }
  vec2 sa = a.xy / a.w * .5 * uRes, sb = b.xy / b.w * .5 * uRes, dir = sa - sb; float L = length(dir);
  dir = L > .01 ? dir / L : vec2(1, 0);
  float w = max(uPx * .8, .5 * uRes.y * (aKind > 1.5 ? .018 : aKind > .5 ? .009 : .012) / (a.w * uLens.x)), R = w * 3.;
  L = min(L, w * (aKind > .5 ? 4. : 14.)); sb = sa - dir * L;
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)), n = vec2(-dir.y, dir.x);
  vec2 s = mix(sb - dir * R, sa + dir * R, q.x) + n * R * (q.y * 2. - 1.);
  vP = vec2(mix(-R, L + R, q.x), R * (q.y * 2. - 1.)) / w; vL = L / w;
  gl_Position = vec4(s / (.5 * uRes), layer(a.w - .1), 1.);
  vec3 hot = mix(vec3(1., .2, .04), aKind > .5 ? vec3(1., .42, .12) : vec3(1., .82, .5), f * f);
  vC = aKind > 1.5 ? vec3(.34, .4, .52) * f * mix(.5, 1.4, uDawn) : hot * (aKind < .5 ? 4.6 : 1.5) * f * f;
}`;

// --------------------------------------------------------------- fireworks

export const SPARK_VS = `${HEAD}${LENS}
uniform vec3 uAt; uniform vec4 uBurst; // age, radius, seed, kind
uniform vec3 uColA; uniform vec3 uColB; uniform vec2 uRes; uniform float uPx; uniform float uFlip;
out vec2 vP; out float vL; out vec3 vC;
float h(float n) { return fract(sin(n * 78.233 + uBurst.z * 37.71) * 43758.5453); }
vec3 at(float t, vec3 v) { float k = 1.5; return uAt + v * (1. - exp(-k * t)) / k + vec3(0, 0, -4.2) * t * t; }
void main() {
  float id = float(gl_InstanceID), z = h(id) * 2. - 1., a = h(id + .5) * 6.2831853, r = sqrt(1. - z * z);
  float sp = uBurst.w > .5 ? 1. : .55 + .45 * sqrt(h(id + 3.3));
  vec3 v = vec3(r * cos(a), r * sin(a), z) * uBurst.y * 1.5 * sp;
  float t = uBurst.x, life = 2.5 + h(id + 9.) * 1.1;
  vec3 flip = vec3(1., 1., uFlip);
  vec4 p1 = project(at(t, v) * flip - uEye), p0 = project(at(max(0., t - .11 - t * .13), v) * flip - uEye);
  vec2 sa = p1.xy / p1.w * .5 * uRes, sb = p0.xy / p0.w * .5 * uRes;
  vec2 dir = sa - sb; float L = length(dir); dir = L > .01 ? dir / L : vec2(1, 0);
  float w = max(1., uPx * mix(.62, 1.05, exp(-t * 1.6))), R = w * 3.;
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)), n = vec2(-dir.y, dir.x);
  vec2 s = mix(sb - dir * R, sa + dir * R, q.x) + n * R * (q.y * 2. - 1.);
  vP = vec2(mix(-R, L + R, q.x), R * (q.y * 2. - 1.)) / w; vL = L / w;
  gl_Position = t < 0. || t > life || p1.w < .5 || p0.w < .5 ? vec4(2, 2, 0, 1) : vec4(s / (.5 * uRes), layer(p1.w), 1.);
  float f = 1. - t / life;
  float flicker = mix(1., .35 + 2.2 * pow(fract(h(id + 5.) * 9. + t * 7.), 6.), smoothstep(.9, 1.7, t)); // embers crackle as they fall
  vC = mix(uColB, uColA, smoothstep(.25, .9, f)) * f * f * flicker * (3.4 + 13. * exp(-t * 6.)) * smoothstep(.02, .3, t);
}`;

export const SPARK_FS = `${HEAD}
in vec2 vP; in float vL; in vec3 vC; out vec4 o;
void main() { float t = clamp(vP.x, 0., vL), r = length(vP - vec2(t, 0.)); float s = vL > .5 ? t / vL : 1.; o = vec4(vC * exp(-r * r * mix(2.6, 1.5, s)) * mix(.03, 1., s * s), 0.); }`;

// --------------------------------------------------------------------- sea

export const SEA_FS = `${HEAD}${LENS}${NOISE}${SKY}
in vec2 vUv; out vec4 o;
uniform sampler2D uScene; uniform sampler2D uLights; uniform vec2 uRes; uniform float uMip; uniform vec3 uMoon;
vec2 slope(vec2 p, float t, float px) {
  vec2 s = vec2(0.); float f = .09, a = .115;
  mat2 m = mat2(.8, .6, -.6, .8), back = mat2(1.);
  for (int i = 0; i < 6; i++) {
    float keep = 1. - smoothstep(.10, .55, px * f);
    if (keep <= 0.) break;
    vec2 q = p * f + vec2(t * .21, t * (.3 + .07 * float(i)));
    float e = .07, n = vnoise(q);
    s += back * (vec2(vnoise(q + vec2(e, 0)), vnoise(q + vec2(0, e))) - n) / e * a * keep;
    p = m * p; back = back * transpose(m); f *= 1.9; a *= .86;
  }
  return s;
}
uniform float uBank;     // the bank hides everything below this height
uniform vec4 uWater;     // seen from the air?, strength of reflections, distance to the coast, where the waves are anchored
// The lamps a mirror facet at water point p shows along r. From the shore they
// hang on a plane, so water beyond them cannot reflect them. From the air they
// are drawn a second time upside down, and looked up where r points.
vec3 lamps(vec2 p, vec3 r, float lod) {
  if (uWater.x < .5) {
    float ahead = -p.y;
    if (ahead <= 0. || r.y < .02) return vec3(0.);
    vec4 q = project(vec3(p, 0.) + r * (ahead / r.y) - uEye);
    vec2 uv = q.xy / q.w * .5 + .5;
    return textureLod(uLights, uv, lod).rgb * smoothstep(1.04, .9, uv.y) * smoothstep(-.03, .03, uv.x) * smoothstep(1.03, .97, uv.x) * uWater.y;
  }
  vec4 q = project(vec3(p, 0.) + vec3(r.xy, -r.z) * length(vec3(p, 45.)) - uEye);
  if (q.w < .5) return vec3(0.);
  vec2 uv = q.xy / q.w * .5 + .5, e = smoothstep(vec2(0.), vec2(.06), uv) * smoothstep(vec2(1.), vec2(.94), uv);
  return textureLod(uLights, uv, lod).rgb * e.x * e.y * uWater.y;
}
float glitter(vec3 d, vec2 g, vec3 l, float rough) {
  vec3 h = normalize(l - d); vec2 k = h.xy / h.z + g;
  return exp(-dot(k, k) / (rough * rough)) ;
}
void main() {
  vec3 d = fromScreen(vUv * 2. - 1.);
  if (d.z >= 0.) { o = vec4(textureLod(uScene, vUv, 0.).rgb, 1.); return; }
  if (vUv.y < uBank) { o = vec4(0., 0., 0., 1.); return; }
  float t = uEye.z / -d.z;
  vec2 p = uEye.xy + d.xy * t;
  // The headland the audience stands on, seen once the eye has left it.
  float inland = -uWater.z - 7. - p.y - 90. * fbm(p * .012 + 3.) * smoothstep(0., 40., -uWater.z - 7. - p.y + 30.);
  if (inland > 0.) {
    vec3 ground = vec3(.0011, .0014, .0024) * (.5 + fbm(p * .09)) + skyColor(vec3(0., 0., 1.)) * .12;
    ground += vec3(.012, .016, .022) * exp(-inland * .8);
    o = vec4(mix(ground, skyColor(normalize(vec3(d.xy, .004))), exp(d.z * 90.) * .9), 1.);
    return;
  }
  float px = t * uLens.x * 2. / uRes.y * (1. + .25 / max(.02, -d.z));
  vec2 g = slope(p + vec2(0., uWater.w), uTime * 1.2, px);
  // Gusts leave darker, rougher patches between smoother ones.
  float gust = smoothstep(.3, .75, vnoise(p * vec2(.011, .026) + uTime * .03));
  g *= mix(.72, 1.18, gust);
  // Waves too small to resolve still stretch reflections towards the viewer.
  float rough = mix(.075, .155, smoothstep(10., 160., t)) * mix(.8, 1.15, gust);
  float weave = (vnoise(vec2(p.x * .07, p.y * .24 + uTime * .22)) - .5) * .11; // reflections wander sideways too
  vec3 acc = vec3(0.); float wsum = 0., j = hash(gl_FragCoord.xy + fract(uTime) * 61.) - .5;
  for (int i = 0; i < 12; i++) {
    float u = (float(i) + .5 + j * .6) / 6. - 1.; u *= .55 + .75 * abs(u);
    vec3 r = reflect(d, normalize(vec3(-g.x * .8 + weave * (.4 + abs(u)), -g.y - u * rough * 2.7, 1.)));
    r.z = abs(r.z) + 1e-3;
    float w = exp(-u * u * 3.2) * (.55 + .75 * abs(float(i) - 5.5) / 5.5);
    acc += lamps(p, r, uMip + .9 + abs(u)) * w; wsum += w;
  }
  vec3 flat_ = reflect(d, normalize(vec3(-g.x * .5, -g.y * .8, 1.))), wide = reflect(d, normalize(vec3(-g.x * .5, -g.y - rough, 1.)));
  flat_.z = abs(flat_.z) + 1e-3; wide.z = abs(wide.z) + 1e-3;
  // The swell tilts whole bands of water towards the lights and away again.
  float band = vnoise(vec2(p.x * .045 + 3., p.y * .19 + uTime * .16)) * .5 + vnoise(vec2(p.x * .15, p.y * .6 - uTime * .3)) * .32 + vnoise(vec2(p.x * .5, p.y * 2.1 + uTime * .7)) * .18;
  float under = uWater.x < .5 ? smoothstep(0., .3, -p.y / uWater.z) * smoothstep(0., .8, -p.y / uWater.z + (band - .5) * .75) : 1.; // it frays towards the foot of the show
  vec3 refl = acc / wsum * mix(1.8, 1.1, uWater.x) * mix(.08, 1.7, smoothstep(.28, .72, band)) * under + mix(skyColor(normalize(flat_)), skyColor(normalize(wide)), .45);
  float cosi = clamp(dot(-d, normalize(vec3(-g, 1.))), 0., 1.);
  float F = clamp(.035 + .965 * pow(1. - cosi, 3.9), 0., 1.);
  float alt = degrees(asin(clamp(uSun.z, -1., 1.)));
  vec3 body = mix(vec3(.0004, .0014, .0034), vec3(.012, .042, .062), smoothstep(-10., 2., alt));
  vec3 c = mix(body, refl, F);
  if (uMoon.z > 0.) c += vec3(1., .8, .58) * glitter(d, g, uMoon, .1) * .16 * smoothstep(0., .06, uMoon.z) * (1. - smoothstep(-9., -2., alt));
  if (uSun.z > -.012) c += vec3(1., .43, .14) * glitter(d, g, uSun, .075) * 5. * smoothstep(-.008, .012, uSun.z);
  // Lights of the squid boats, drawn out over the water.
  float night = 1. - smoothstep(-15., -5., alt);
  if (night > 0. && uWater.x < .5) for (int i = 0; i < 6; i++) {
    float x = (d.x / d.y - boat(i)) / (.0016 + .016 * -d.z) - g.x * 9.;
    c += vec3(.92, 1., .96) * exp(-x * x) * exp(d.z * 42.) * smoothstep(.3, .75, band) * .13 * night;
  }
  // Haze where the sea meets the sky.
  c = mix(c, skyColor(normalize(vec3(d.x, d.y, .004))), exp(d.z * 260.) * .85);
  o = vec4(c, 1.);
}`;

// ------------------------------------------------------------------- bloom

export const DOWN_FS = `${HEAD}
in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uTexel; uniform float uFirst;
vec3 s(vec2 d) { return textureLod(uTex, vUv + d * uTexel, 0.).rgb; }
vec3 k(vec3 c) { return uFirst > .5 ? c / (1. + max(c.r, max(c.g, c.b)) * .08) : c; }
void main() {
  vec3 c = k(s(vec2(0))) * .125 + (k(s(vec2(-2, 2))) + k(s(vec2(2, 2))) + k(s(vec2(-2, -2))) + k(s(vec2(2, -2)))) * .03125
    + (k(s(vec2(0, 2))) + k(s(vec2(-2, 0))) + k(s(vec2(2, 0))) + k(s(vec2(0, -2)))) * .0625
    + (k(s(vec2(-1, 1))) + k(s(vec2(1, 1))) + k(s(vec2(-1, -1))) + k(s(vec2(1, -1)))) * .125;
  o = vec4(min(c, vec3(60.)), 1.);
}`;

export const UP_FS = `${HEAD}
in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uTexel; uniform float uGain;
vec3 s(float x, float y) { return textureLod(uTex, vUv + vec2(x, y) * uTexel, 0.).rgb; }
void main() {
  vec3 c = s(0., 0.) * 4. + (s(-1., 0.) + s(1., 0.) + s(0., 1.) + s(0., -1.)) * 2. + s(-1., 1.) + s(1., 1.) + s(-1., -1.) + s(1., -1.);
  o = vec4(c / 16. * uGain, 1.);
}`;

export const FINAL_FS = `${HEAD}${NOISE}
in vec2 vUv; out vec4 o;
uniform sampler2D uTex; uniform sampler2D uBloom; uniform sampler2D uShore;
uniform vec4 uShoreBox; // height in uv, how far it has sunk out of view, visibility, dawn
uniform float uTime; uniform float uExposure;
vec3 tone(vec3 x) { // filmic curve that lets saturated lights stay coloured
  x *= uExposure; float m = max(x.r, max(x.g, x.b)) + 1e-5;
  vec3 hue = x / m; float t = 1. - exp(-m * 1.12);
  hue = mix(hue, vec3(1.), smoothstep(3., 22., m) * .75);
  return hue * t;
}
void main() {
  vec3 glow = textureLod(uBloom, vUv, 0.).rgb;
  vec3 c = textureLod(uTex, vUv, 0.).rgb + glow * .066;
  // Sampled outside the branch: inside it, derivatives are undefined along the
  // edge and some GPUs pick a far too coarse mip there, drawing a thin line.
  float y = vUv.y + uShoreBox.y;
  vec4 s = texture(uShore, vec2(vUv.x, 1. - y / uShoreBox.x));
  if (y < uShoreBox.x) {
    // People and sand are lit by what hangs over the water in front of them.
    vec3 lamp = textureLod(uBloom, vUv + vec2(0., .07), 0.).rgb * .055 + textureLod(uBloom, vec2(mix(vUv.x, .5, .25), .5), 0.).rgb * .03 + textureLod(uBloom, vec2(vUv.x, .34), 0.).rgb * .03;
    vec3 dawn = vec3(.62, .27, .13) * uShoreBox.w;
    vec3 body = vec3(.0008, .0011, .0024) + dawn * .012 + (min(lamp, vec3(1.6)) + dawn + vec3(.004, .007, .014)) * s.g * s.g * 1.9;
    body += s.r * (vec3(.20, .24, .34) + min(textureLod(uBloom, vec2(.5, .62), 0.).rgb * .22, vec3(1.4)));
    c = mix(c, body, s.a * uShoreBox.z);
  }
  vec2 q = vUv - .5; c *= 1. - dot(q, q) * .62;
  c = pow(tone(c), vec3(1. / 2.2));
  c = mix(c, c * c * (3. - 2. * c), .22); // a little more depth in the darks
  c += (hash(gl_FragCoord.xy + fract(uTime) * 91.7) - .5) * .012;
  o = vec4(c, 1.);
}`;
