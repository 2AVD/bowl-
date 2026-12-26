// A slow random tune, mostly small steps so it does not sound like noise.
// pace() gives the average seconds between hits; minutes 0 means no end.
// style() is "tap", "circle" or "mix". play(note, seconds): seconds > 0 means circle that long.
export function createMelody(count, play, pace, style, onEnd) {
  let timer = null, note = 0, left = 0, endsAt = Infinity;
  function next() {
    const n = count();
    const last = Date.now() >= endsAt;
    const step = [-2, -1, -1, 1, 1, 2][Math.floor(Math.random() * 6)];
    let i = note + step;
    if (i < 0 || i >= n) i = note - step;
    note = last ? 0 : Math.max(0, Math.min(n - 1, i));    // close on the deepest bowl
    const circle = !last && (style() === "circle" || (style() === "mix" && Math.random() < 0.35));
    const hold = circle ? 4 + Math.random() * 2 : 0;
    play(note, hold);
    if (last) { timer = null; onEnd(); return; }
    // after circling the bowl is still ringing, so the next one can follow sooner
    let wait = hold ? hold + pace() * 0.6 : pace() * [0.8, 1, 1, 1.3][Math.floor(Math.random() * 4)];
    if (--left <= 0) { left = 5 + Math.floor(Math.random() * 4); wait += pace(); }   // breathe
    wait = Math.min(wait, Math.max(1, (endsAt - Date.now()) / 1000));   // finish on time
    timer = setTimeout(next, wait * 1000);
  }
  return {
    start(minutes) {
      endsAt = minutes ? Date.now() + minutes * 60000 : Infinity;
      note = Math.floor(Math.random() * count());
      left = 6;
      next();
    },
    stop() { clearTimeout(timer); timer = null; },
    secondsLeft: () => (endsAt === Infinity ? null : Math.max(0, Math.ceil((endsAt - Date.now()) / 1000))),
    get playing() { return timer !== null; },
  };
}
