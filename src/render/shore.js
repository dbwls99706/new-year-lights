// The people on the rocks. Drawn once into a texture: alpha is the silhouette,
// green marks upper edges that catch a little light from the sky.
import { rng } from '../planner/sampling.js';

export function drawShore(width, height, portrait) {
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  const g = c.getContext('2d');
  const rand = rng(portrait ? 5 : 12);
  const ground = [];
  let a = rand() * 9, b = rand() * 9;
  for (let x = 0; x <= width; x += 2) {
    const u = x / width, edge = Math.abs(u - 0.5) * 2;
    const rise = (portrait ? 0.68 : 0.5) + (portrait ? 0.05 : 0.14) * edge ** 2.2 + 0.03 * Math.sin(u * 13 + a) + 0.02 * Math.sin(u * 37 + b) + 0.007 * Math.sin(u * 160 + a);
    ground.push(height * (1 - rise));
  }
  const top = (x) => ground[Math.max(0, Math.min(ground.length - 1, Math.round(x / 2)))];

  g.fillStyle = '#000';
  g.beginPath(); g.moveTo(0, height);
  ground.forEach((y, i) => g.lineTo(i * 2, y));
  g.lineTo(width, height); g.fill();

  const unit = height * (portrait ? 0.175 : 0.27);
  const person = (x, scale, pose = {}) => {
    const h = unit * scale, y = top(x) + h * 0.04, r = h * 0.082, lean = (pose.lean || 0) * h;
    const sh = h * 0.125, hx = x + lean;
    g.beginPath(); g.ellipse(hx, y - h + r, r * 0.92, r * 1.08, 0, 0, 7); g.fill();
    if (pose.hat) { g.beginPath(); g.ellipse(hx, y - h + r * 0.6, r * 1.12, r * 0.9, 0, Math.PI, 0); g.fill(); g.beginPath(); g.arc(hx, y - h - r * 0.45, r * 0.34, 0, 7); g.fill(); }
    if (pose.hair) { g.beginPath(); g.ellipse(hx, y - h + r * 1.5, r * 1.12, r * 1.6, 0, 0, 7); g.fill(); }
    // Winter coats: one soft shape from shoulders to knees.
    g.beginPath();
    g.moveTo(hx - r * 0.5, y - h + r * 1.8);
    g.bezierCurveTo(x - sh * 1.25, y - h + r * 2.2, x - sh * 1.15, y - h * 0.6, x - sh * (pose.long ? 1.15 : 0.95), y - h * (pose.long ? 0.24 : 0.4));
    g.lineTo(x + sh * (pose.long ? 1.15 : 0.95), y - h * (pose.long ? 0.24 : 0.4));
    g.bezierCurveTo(x + sh * 1.15, y - h * 0.6, x + sh * 1.25, y - h + r * 2.2, hx + r * 0.5, y - h + r * 1.8);
    g.fill();
    g.fillRect(x - sh * 0.72, y - h * 0.42, sh * 0.6, h * 0.44);
    g.fillRect(x + sh * 0.12, y - h * 0.42, sh * 0.6, h * 0.44);
    if (pose.arm) { // pointing at the sky, or holding up a phone
      g.lineWidth = h * 0.05; g.lineCap = 'round'; g.beginPath();
      g.moveTo(x + pose.arm * sh * 0.8, y - h * 0.78);
      g.lineTo(x + pose.arm * sh * (pose.phone ? 1.5 : 2.3), y - h * (pose.phone ? 0.86 : 1.02)); g.stroke();
      if (pose.phone) g.fillRect(x + pose.arm * sh * 1.5 - h * 0.022, y - h * 0.95, h * 0.044, h * 0.1);
    }
  };
  const hold = (x0, x1, h) => { // holding hands
    g.lineWidth = unit * 0.045; g.lineCap = 'round'; g.beginPath();
    g.moveTo(x0, top(x0) - unit * h); g.quadraticCurveTo((x0 + x1) / 2, top(x0) - unit * (h - 0.14), x1, top(x1) - unit * (h - 0.08)); g.stroke();
  };
  const at = portrait ? (u) => width * (0.5 + (u - 0.5) * 1.02) : (u) => width * u;

  // A family of three, a couple, a child on shoulders, friends, one alone.
  const f = at(portrait ? 0.13 : 0.15), k = unit;
  person(f, 1, { long: true, hair: true }); person(f + k * 0.42, 0.62, { hat: true }); person(f + k * 0.82, 1.08, { arm: 1 });
  hold(f + k * 0.1, f + k * 0.36, 0.48);
  const cpl = at(portrait ? 0.84 : 0.8);
  person(cpl, 1.05, { lean: 0.02 }); person(cpl + k * 0.25, 0.96, { long: true, hair: true, lean: -0.035 });
  if (!portrait) {
    const dad = at(0.275);
    person(dad, 1.06); person(dad, 0.001);
    g.save(); g.translate(0, -k * 0.83); person(dad, 0.56, { hat: true, arm: -1 }); g.restore();
    person(at(0.055), 0.98, { hat: true, arm: 1, phone: true });
    person(at(0.695), 1.0, { hat: true }); person(at(0.722), 0.94, { arm: -1, phone: true, hair: true });
    person(at(0.93), 1.04, { long: true });
  } else person(at(0.955), 0.6, { hat: true });

  // Upper edges catch the light.
  const img = g.getImageData(0, 0, width, height), px = img.data, reach = Math.max(1, Math.round(height / 190));
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    if (px[i + 3] < 90) continue;
    const above = y >= reach ? px[i - reach * width * 4 + 3] : 255;
    px[i + 1] = above < 90 ? 255 : 0;
  }
  g.putImageData(img, 0, 0);
  return c;
}
