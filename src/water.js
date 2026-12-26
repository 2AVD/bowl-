// The water behind everything: slowly moving light, as seen on the floor of a pool.
// Drawn very small and stretched by the browser, so it costs a phone almost nothing.
export function startWater(canvas) {
  const ctx = canvas.getContext("2d");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let image, last = 0;

  function resize() {
    canvas.width = Math.ceil(innerWidth / 6);
    canvas.height = Math.ceil(innerHeight / 6);
    image = ctx.createImageData(canvas.width, canvas.height);
    draw(last);
  }

  function draw(now) {
    const t = now / 1000, { width, height } = canvas, d = image.data;
    for (let y = 0, i = 0; y < height; y++) {
      const depth = y / height;
      for (let x = 0; x < width; x++, i += 4) {
        const u = x / 9, v = y / 9;
        const a = Math.sin(u + Math.sin(v * 0.8 + t * 0.35)) + Math.sin(v * 1.1 - t * 0.27 + Math.sin(u * 0.7 + t * 0.2))
          + Math.sin((u + v) * 0.6 + t * 0.18);
        const light = Math.pow(1 - Math.min(1, Math.abs(a)), 3) * (1 - depth * 0.6);   // thin bright lines
        d[i] = 5 + light * 45;
        d[i + 1] = 58 - depth * 36 + light * 95;
        d[i + 2] = 74 - depth * 40 + light * 90;
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (now - last < 66) return;            // 15 pictures a second is enough for slow water
    last = now;
    draw(now);
  }
  addEventListener("resize", resize);
  resize();
  if (!still) requestAnimationFrame(frame);
}
