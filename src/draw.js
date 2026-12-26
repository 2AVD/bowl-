// How a bowl looks. No sound and no input here.
function circle(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }

// bigger diameter = bigger picture, within limits so every bowl stays tappable
export const sizeOf = bowl => Math.max(0.55, Math.min(1.25, bowl.diameter / 22));

export function drawBowl(ctx, bowl, { x, y, r }, { light = 0, time = 0, mallet = null, label = true, key = "" } = {}) {
  const { hue } = bowl;
  const sat = bowl.metal === "steel" ? 18 : 60;

  const halo = ctx.createRadialGradient(x, y, r * 0.8, x, y, r * 1.35);
  halo.addColorStop(0, `hsla(${hue},${sat + 25}%,65%,${0.06 + light * 0.4})`);
  halo.addColorStop(1, `hsla(${hue},${sat + 25}%,65%,0)`);
  ctx.fillStyle = halo; circle(ctx, x, y, r * 1.35);

  const rim = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
  rim.addColorStop(0,   `hsl(${hue},${sat}%,${70 + light * 10}%)`);
  rim.addColorStop(0.5, `hsl(${hue},${sat - 8}%,32%)`);
  rim.addColorStop(1,   `hsl(${hue},${sat - 4}%,${52 + light * 15}%)`);
  ctx.fillStyle = rim; circle(ctx, x, y, r);

  // a thicker wall shows as a wider rim
  const hollow = r * (0.98 - bowl.thickness * 0.032);
  const inside = ctx.createRadialGradient(x + r * 0.2, y + r * 0.25, 0, x, y, hollow);
  inside.addColorStop(0, `hsl(${hue},${sat - 8}%,${30 + light * 25}%)`);
  inside.addColorStop(1, `hsl(${hue},${sat - 12}%,11%)`);
  ctx.fillStyle = inside; circle(ctx, x, y, hollow);

  ctx.lineWidth = 1;
  ctx.strokeStyle = `hsla(${hue},${sat + 15}%,75%,${0.1 + light * 0.35})`;
  for (const k of [0.66, 0.44]) {
    ctx.beginPath();
    for (let a = 0; a <= 6.3; a += 0.1) {
      const rr = r * k + Math.sin(a * 8 + time * 7) * light * r * 0.018;
      ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.stroke();
  }

  if (mallet !== null) {
    ctx.fillStyle = "#b9845a";
    circle(ctx, x + Math.cos(mallet) * r * 0.95, y + Math.sin(mallet) * r * 0.95, r * 0.11);
  }

  if (!label) return;
  ctx.fillStyle = `rgba(245,232,205,${0.6 + light * 0.4})`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.font = `${Math.max(12, r * 0.2)}px Georgia, serif`;
  ctx.fillText(bowl.note, x, y);
  if (key) {
    ctx.font = `${Math.max(10, r * 0.13)}px Georgia, serif`;
    ctx.fillText(key, x, y + r * 0.25);
  }
}

// Rings spreading out from a sounding bowl. age runs 0..1
export function drawRipple(ctx, bowl, { x, y, r }, age, strength) {
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = `hsla(${bowl.hue},85%,70%,${(1 - age) * 0.4 * strength})`;
  ctx.beginPath();
  ctx.arc(x, y, r * (1 + age * 1.8), 0, Math.PI * 2);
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
