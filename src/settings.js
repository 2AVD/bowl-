// Choices kept between visits: sound options and how the melody plays.
const KEY = "singing-bowls-settings";
const phone = () => matchMedia("(pointer: coarse)").matches;

export const settings = {
  volume: 0.8,
  echo: true,
  friction: true,
  smooth: null,          // bigger sound buffer; null = decide by device
  pause: 3,              // average seconds between hits
  minutes: 10,           // 0 = until stopped
  style: "tap",          // melody plays with "tap", "circle" or "mix"
  moving: null,          // moving water; null = follow the device's animation setting
};

export function loadSettings() {
  try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY))); } catch { /* use defaults */ }
  settings.smooth ??= phone();
  settings.moving ??= !matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function saveSettings(changes) {
  Object.assign(settings, changes);
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* not saved, still works */ }
}
