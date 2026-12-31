// The water behind everything: slowly moving light, as on the floor of a pool, with real
// ripples on top. It is drawn small and stretched by the browser, which keeps it cheap.
import { createRipples } from "./ripples.js";

const STEPS_PER_SECOND = 60;

export function startWater(canvas, moving) {
  const ctx = canvas.getContext("2d");
  let image, light, ripples, cell = 6, bowls = [], walls = "";
  let lastDraw = 0, lastLight = 0, owed = 0, awake = false, clock = 0;

  function resize() {
    cell = Math.max(5, Math.sqrt(innerWidth * innerHeight / 30000));   // never more than ~30k cells
    canvas.width = Math.ceil(innerWidth / cell);
    canvas.height = Math.ceil(innerHeight / cell);
    image = ctx.createImageData(canvas.width, canvas.height);
    light = new Float32Array(canvas.width * canvas.height);
    ripples = createRipples(canvas.width, canvas.height);
    walls = "";
    place(bowls);
    shine(clock);
    paint();
  }

  // the slow light pattern under the surface
  function shine(now) {
    lastLight = now;
    const t = now / 1000, { width, height } = canvas;
    const scale = cell / 54;              // same size of pattern on every screen
    for (let y = 0, i = 0; y < height; y++) {
      const depth = y / height;
      for (let x = 0; x < width; x++, i++) {
        const u = x * scale, v = y * scale;
        const a = Math.sin(u + Math.sin(v * 0.8 + t * 0.35)) + Math.sin(v * 1.1 - t * 0.27 + Math.sin(u * 0.7 + t * 0.2))
          + Math.sin((u + v) * 0.6 + t * 0.18);
        const near = 1 - Math.min(1, Math.abs(a));
        light[i] = near * near * near * (1 - depth * 0.6);    // thin bright lines
      }
    }
  }

  // A sloping surface bends the view of the bottom, and catches or loses the light
  function paint() {
    const { width, height } = canvas, d = image.data, h = ripples.surface;
    const last = width * height - 1;
    for (let y = 0, i = 0, p = 0; y < height; y++) {
      const depth = y / height, green = 58 - depth * 36, blue = 74 - depth * 40;
      for (let x = 0; x < width; x++, i++, p += 4) {
        let l = light[i], glint = 0;
        if (awake && x && y && x < width - 1 && y < height - 1) {
          const gx = h[i + 1] - h[i - 1], gy = h[i + width] - h[i - width];
          const from = i + Math.round(Math.max(-4, Math.min(4, gx * 6))) + Math.round(Math.max(-4, Math.min(4, gy * 6))) * width;
          l = light[from < 0 ? 0 : from > last ? last : from];
          glint = Math.max(-0.5, Math.min(1, (gx * 0.6 + gy * 0.8) * -1.7 + h[i] * 0.2));
        }
        const g = glint > 0 ? glint : glint * 0.3;            // troughs darken less than crests shine
        d[p] = 5 + l * 45 + g * 120;
        d[p + 1] = green + l * 95 + g * 165;
        d[p + 2] = blue + l * 90 + g * 160;
        d[p + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
  }

  // bowls come in screen pixels; walls are only rebuilt when one really moved
  function place(list) {
    bowls = list;
    const inCells = list.map(b => ({ x: b.x / cell, y: b.y / cell, r: b.r / cell }));
    const key = inCells.map(b => `${b.x.toFixed()},${b.y.toFixed()},${b.r.toFixed()}`).join(";");
    if (key !== walls) { walls = key; ripples.setBowls(inCells); }
    list.forEach((b, i) => ripples.sound(i, b.level, b.hz, b.angle));
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (!moving) return;
    clock = now;
    if (ripples.sounding()) awake = true;
    if (now - lastDraw < (awake ? 30 : 66)) return;    // still water needs few pictures
    if (awake) {
      // after a pause (hidden tab) do not try to catch up
      owed += Math.min(now - lastDraw, 66) * STEPS_PER_SECOND / 1000;
      for (; owed >= 1; owed--) ripples.step();
      if (!ripples.sounding() && ripples.motion() < 0.006) { awake = false; ripples.clear(); }
    }
    lastDraw = now;
    if (now - lastLight >= 66) shine(now);
    paint();
  }

  addEventListener("resize", resize);
  resize();
  requestAnimationFrame(frame);

  return {
    get moving() { return moving; },
    setMoving(on) {
      moving = on;
      if (!on) { ripples.clear(); awake = false; paint(); }
    },
    setBowls: place,                                      // [{ x, y, r, level, hz, angle }]
    splash(i, amount) { if (moving) { ripples.splash(i, amount); awake = true; } },
    drop(x, y, amount) { if (moving) { ripples.drop(x / cell, y / cell, amount); awake = true; } },
  };
}
