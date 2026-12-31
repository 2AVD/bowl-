// How a bowl looks. No sound and no input here.
function circle(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }

// bigger diameter = bigger picture, within limits so every bowl stays tappable
export const sizeOf = bowl => Math.max(0.55, Math.min(1.25, bowl.diameter / 22));

// The bowl itself never changes while it sounds, so it is painted once and reused
const sprites = new Map();

function sprite(bowl, r, dpr) {
  const key = [bowl.id, bowl.metal, bowl.hue, bowl.thickness.toFixed(2), Math.round(r), dpr].join("|");
  let image = sprites.get(key);
  if (image) return image;
  image = document.createElement("canvas");
  image.width = image.height = Math.ceil(r * 2.1 * dpr);
  paintMetal(image.getContext("2d"), bowl, r, image.width / 2, dpr);
  sprites.set(key, image);
  if (sprites.size > 60) sprites.delete(sprites.keys().next().value);
  return image;
}

// Same id, same hammer marks
function marks(text) {
  let a = [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  return () => ((a = (a * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function paintMetal(ctx, bowl, r, centre, dpr) {
  const { hue } = bowl;
  const sat = bowl.metal === "steel" ? 12 : 58;
  const tone = (light, alpha = 1) => `hsla(${hue},${sat}%,${light}%,${alpha})`;
  ctx.setTransform(dpr, 0, 0, dpr, centre, centre);

  // rim: light and dark bands going round, as polished metal reflects
  let rim;
  if (ctx.createConicGradient) {
    rim = ctx.createConicGradient(-2.4, 0, 0);
    [78, 46, 24, 40, 66, 34, 22, 48, 78].forEach((light, i) => rim.addColorStop(i / 8, tone(light)));
  } else rim = tone(48);
  ctx.fillStyle = rim; circle(ctx, 0, 0, r);

  // a thicker wall shows as a wider rim
  const hollow = r * (0.98 - bowl.thickness * 0.032);
  const inside = ctx.createRadialGradient(r * 0.25, r * 0.3, 0, 0, 0, hollow);
  inside.addColorStop(0, tone(40));
  inside.addColorStop(0.55, tone(21));
  inside.addColorStop(1, tone(8));
  ctx.fillStyle = inside; circle(ctx, 0, 0, hollow);

  // hammer marks: small dents, each with a lit lower edge
  const random = marks(bowl.id + bowl.metal);
  ctx.save();
  ctx.beginPath(); ctx.arc(0, 0, hollow, 0, Math.PI * 2); ctx.clip();
  for (let i = 0; i < 320; i++) {
    const d = Math.sqrt(random()) * hollow, a = random() * Math.PI * 2, size = r * (0.035 + random() * 0.03);
    const x = Math.cos(a) * d, y = Math.sin(a) * d;
    const dent = ctx.createLinearGradient(x - size, y - size, x + size, y + size);
    dent.addColorStop(0, "rgba(0,0,0,0.13)");
    dent.addColorStop(1, tone(72, 0.065));
    ctx.fillStyle = dent; circle(ctx, x, y, size);
  }
  ctx.restore();

  // the lip and its highlight
  ctx.lineCap = "round";
  const arc = (radius, from, to, width, colour) => {
    ctx.lineWidth = width; ctx.strokeStyle = colour;
    ctx.beginPath(); ctx.arc(0, 0, radius, from, to); ctx.stroke();
  };
  arc(hollow, 0, Math.PI * 2, Math.max(1, r * 0.025), tone(70, 0.55));
  arc(r * 0.995, 0, Math.PI * 2, 1, tone(12, 0.7));
  arc((r + hollow) / 2, -2.75, -1.75, (r - hollow) * 0.35, "rgba(255,250,235,0.55)");
  arc(hollow * 0.9, 0.35, 1.25, r * 0.03, "rgba(255,240,205,0.22)");
}

export function drawBowl(ctx, bowl, { x, y, r }, { light = 0, time = 0, mallet = null, label = true, name = false, key = "", lobes = 4, shake = light } = {}) {
  const { hue } = bowl;
  const dpr = ctx.getTransform().a;

  if (light > 0.01) {
    const halo = ctx.createRadialGradient(x, y, r * 0.8, x, y, r * 1.5);
    halo.addColorStop(0, `hsla(${hue},90%,68%,${light * 0.45})`);
    halo.addColorStop(1, `hsla(${hue},90%,68%,0)`);
    ctx.fillStyle = halo; circle(ctx, x, y, r * 1.5);
  }

  const image = sprite(bowl, r, dpr), size = image.width / dpr;
  ctx.drawImage(image, x - size / 2, y - size / 2, size, size);

  if (light > 0.01) {                       // the metal warms and trembles while it sounds
    const warm = ctx.createRadialGradient(x, y, 0, x, y, r * 0.8);
    warm.addColorStop(0, `hsla(${hue},95%,68%,${light * 0.28})`);
    warm.addColorStop(1, `hsla(${hue},95%,68%,0)`);
    ctx.fillStyle = warm; circle(ctx, x, y, r * 0.8);
    waterInside(ctx, hue, x, y, r, shake, lobes, mallet ?? -Math.PI / 2, time);
  }

  if (mallet !== null) {                    // wooden striker resting on the rim
    const cos = Math.cos(mallet), sin = Math.sin(mallet);
    ctx.lineCap = "round";
    ctx.lineWidth = r * 0.13;
    ctx.strokeStyle = "#8a5a37";
    ctx.beginPath();
    ctx.moveTo(x + cos * r * 0.97, y + sin * r * 0.97);
    ctx.lineTo(x + cos * r * 1.38, y + sin * r * 1.38);
    ctx.stroke();
    ctx.fillStyle = "#c99a6b"; circle(ctx, x + cos * r * 0.97, y + sin * r * 0.97, r * 0.09);
  }

  if (!label) return;
  const withName = name && r > 46;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillStyle = `rgba(255,246,226,${0.8 + light * 0.2})`;
  ctx.font = `400 ${Math.max(13, r * 0.27)}px ui-serif, Georgia, serif`;
  ctx.fillText(bowl.note, x, y - (withName ? r * 0.08 : 0));
  ctx.fillStyle = "rgba(255,246,226,0.62)";
  ctx.font = `500 ${Math.max(10, r * 0.13)}px system-ui, sans-serif`;
  if (withName) ctx.fillText(bowl.name, x, y + r * 0.17, r * 1.2);
  if (key) ctx.fillText(key, x, y + r * (withName ? 0.38 : 0.28));
}

// The water in the bowl stands in a flower-like wave: the wall bends in and out, so some
// places move a lot and others stay still. Rubbed hard, drops leap from the moving places.
function waterInside(ctx, hue, x, y, r, shake, lobes, turn, time) {
  const beat = 0.6 + 0.4 * Math.cos(time * 11);      // never quite flat, so the shape stays readable
  for (const [k, height, alpha] of [[0.67, 0.11, 0.75], [0.52, 0.075, 0.5], [0.37, 0.045, 0.3]]) {
    for (const [sign, light, width] of [[1, 86, 1.4], [-1, 6, 2.4]]) {    // crest, then its shadow
      ctx.lineWidth = width;
      ctx.strokeStyle = `hsla(${sign > 0 ? hue : 190},70%,${light}%,${Math.min(1, shake) * alpha})`;
      ctx.beginPath();
      for (let i = 0; i <= 96; i++) {
        const a = i / 96 * Math.PI * 2;
        const rr = r * (k + sign * height * shake * beat * Math.cos(lobes * (a - turn))) - (sign < 0 ? 2 : 0);
        ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      ctx.stroke();
    }
  }
  if (shake < 0.35) return;
  for (let i = 0; i < lobes * 3; i++) {
    const life = (time * 1.7 + i * 0.618) % 1;
    const a = turn + (i % lobes) * Math.PI * 2 / lobes + Math.sin(i * 12.9) * 0.18;
    const far = r * (0.68 - life * 0.3);
    ctx.fillStyle = `rgba(225,250,250,${(1 - life) * (shake - 0.35) * 3})`;
    circle(ctx, x + Math.cos(a) * far, y + Math.sin(a) * far, r * 0.03 * (1 + Math.sin(life * Math.PI)));
  }
}

// Waves on the water around a sounding bowl: a light crest with a dark trough behind. age runs 0..1
export function drawRipple(ctx, bowl, { x, y, r }, age, strength) {
  const radius = r * (1 + age * 2), fade = (1 - age) * strength;
  for (const [offset, colour, alpha, width] of [[0, "190,240,240", 0.5, 2], [-7, "0,20,30", 0.45, 4]]) {
    ctx.lineWidth = width;
    ctx.strokeStyle = `rgba(${colour},${alpha * fade})`;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(r, radius + offset), 0, Math.PI * 2);
    ctx.stroke();
  }
}

// The shadow and the ring of water where a floating bowl meets the surface
export function drawWaterline(ctx, { x, y, r }) {
  const shadow = ctx.createRadialGradient(x, y + r * 0.22, r * 0.7, x, y + r * 0.22, r * 1.3);
  shadow.addColorStop(0, "rgba(0,12,18,0.55)");
  shadow.addColorStop(1, "rgba(0,12,18,0)");
  ctx.fillStyle = shadow; circle(ctx, x, y + r * 0.22, r * 1.3);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(200,245,240,0.22)";
  ctx.beginPath();
  ctx.arc(x, y, r * 1.07, 0, Math.PI * 2);
  ctx.stroke();
}

export function prepareCanvas(canvas) {
  const { width, height } = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return { ctx, width, height };
}
