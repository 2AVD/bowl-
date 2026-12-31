// New sound engine. Works with a live AudioContext or an OfflineAudioContext
// and never touches the page.
//
// Main idea for low processing load: a bowl has ONE set of tone generators.
// Hitting or rubbing it again adds energy to them, like a real bowl, instead of
// stacking up new ones. So one bowl never costs more than 8 oscillators.

import { modesFor } from "./physics.js";
import { makeRandom } from "./random.js";

const STRIKE_GAIN = 0.26;
const RUB_GAIN = [0.22, 0.061, 0.016, 0];   // rubbing mostly wakes the low tone
const TAU = 6.91;                          // ring time (60 dB) / TAU = decay constant
const MAX_ENERGY = 1.5;                    // limit for repeated hits on one bowl

export function createEngine(ctx, { seed = 1, reverb = true, friction: withFriction = true, volume = 0.8 } = {}) {
  const random = makeRandom(seed);
  const voices = new Map();
  let oscillatorCount = 0;

  /* ----- output chain ----- */
  const input = ctx.createGain();
  const master = ctx.createGain();
  master.gain.value = volume;
  // Leaves normal sound untouched and only rounds off rare very loud peaks.
  const limiter = ctx.createWaveShaper();
  limiter.curve = Float32Array.from({ length: 4097 }, (_, i) => {
    const x = i / 2048 - 1, a = Math.abs(x);
    return a < 0.7 ? x : Math.sign(x) * (0.7 + 0.25 * Math.tanh((a - 0.7) / 0.25));
  });
  input.connect(master).connect(limiter).connect(ctx.destination);

  if (reverb) {
    const room = ctx.createConvolver();
    room.buffer = roomImpulse(ctx, makeRandom(seed + 1));
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    input.connect(room).connect(wet).connect(master);
  }

  // One shared second of noise for the mallet touch and the rubbing friction
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = random() * 2 - 1;

  /* ----- one voice per bowl ----- */
  function panned(value) {
    const p = ctx.createStereoPanner();
    p.pan.value = value;
    p.connect(input);
    return p;
  }

  function voiceFor(bowl, t) {
    const key = JSON.stringify([bowl.id, bowl.diameter, bowl.thickness, bowl.metal, bowl.unevenness]);
    let v = voices.get(bowl.id);
    if (v && v.key === key && t < v.end) return v;
    if (v) stopVoice(v, t);

    const left = panned(-0.3), right = panned(0.3);
    v = { key, end: t, left, right, friction: null, rubLevel: 0, parts: [] };
    for (const mode of modesFor(bowl)) {
      const sides = mode.pair.map((freq, side) => {
        const osc = ctx.createOscillator();
        osc.frequency.value = freq;
        const hit = ctx.createGain(), rub = ctx.createGain();
        hit.gain.value = 0;
        rub.gain.value = 0;
        osc.connect(hit).connect(side ? right : left);
        osc.connect(rub).connect(side ? right : left);
        osc.start(t);
        oscillatorCount++;
        osc.onended = () => { oscillatorCount--; hit.disconnect(); rub.disconnect(); };
        return { osc, hit, rub, env: { t0: t, from: 0, peak: 0, attack: 0.01, tau: 1 } };
      });
      v.parts.push({ mode, sides });
    }
    voices.set(bowl.id, v);
    return v;
  }

  function stopVoice(v, t) {
    for (const p of v.parts) for (const s of p.sides) {
      s.hit.gain.setTargetAtTime(0, t, 0.02);
      s.rub.gain.setTargetAtTime(0, t, 0.02);
      s.osc.stop(t + 0.2);
    }
    v.friction?.source.stop(t + 0.2);
    v.singing?.source.stop(t + 0.2);
    v.friction = null;
    v.end = t;
  }

  // Where the envelope is at time t (we track it, browsers can't reliably tell us)
  function levelAt(e, t) {
    const dt = t - e.t0;
    if (dt < e.attack) return e.from + (e.peak - e.from) * Math.max(0, dt) / e.attack;
    return e.peak * Math.exp(-(dt - e.attack) / e.tau);
  }

  // Stop time is pushed forward on every hit, so silent oscillators are removed.
  function keepAlive(v, until) {
    if (until <= v.end) return;
    v.end = until;
    for (const p of v.parts) for (const s of p.sides) s.osc.stop(until);
  }

  /* ----- playing ----- */
  function strike(bowl, { time = ctx.currentTime, angle = -0.8, velocity = 0.8, hardness = 0.3 } = {}) {
    const v = voiceFor(bowl, time);
    const cutoff = 500 + hardness * 3500;           // soft mallets excite fewer high tones
    const attack = 0.022 - 0.016 * hardness;
    const force = velocity * (0.92 + 0.16 * random());

    for (const { mode, sides } of v.parts) {
      const tone = 1 / (1 + Math.pow(mode.pair[0] / cutoff, 2) * 0.6);
      const level = STRIKE_GAIN * mode.level * force * tone * (0.85 + 0.3 * random());
      // Where you hit decides how the two halves of each tone share the energy
      const lean = 0.15 * Math.cos(2 * mode.order * angle);
      sides.forEach((s, side) => {
        const add = level * Math.sqrt(0.5 + (side ? -lean : lean));
        const now = levelAt(s.env, time);
        const peak = Math.min(Math.hypot(now, add), STRIKE_GAIN * mode.level * MAX_ENERGY);
        const env = { t0: time, from: now, peak, attack, tau: mode.ring / TAU };
        const g = s.hit.gain;
        g.cancelScheduledValues(time);
        g.setValueAtTime(now, time);
        g.linearRampToValueAtTime(peak, time + attack);
        g.setTargetAtTime(0, time + attack, env.tau);
        s.env = env;
      });
    }
    keepAlive(v, time + v.parts[0].mode.ring * 1.15);
    malletTouch(v, time, cutoff, hardness, force);
  }

  // The short, soft "tock" of the mallet meeting metal
  function malletTouch(v, t, cutoff, hardness, force) {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = cutoff * 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime((0.02 + 0.045 * hardness) * force, t + 0.004);
    g.gain.setTargetAtTime(0, t + 0.004, 0.012);
    source.connect(filter).connect(g).connect(input);
    source.start(t, random() * 0.8);
    source.stop(t + 0.15);
    source.onended = () => g.disconnect();
  }

  // amount 0..1: how strongly the bowl is being rubbed. Call repeatedly while rubbing.
  // touching: is the mallet on the rim right now? (No friction noise once lifted.)
  function rub(bowl, amount, { time = ctx.currentTime, touching = true } = {}) {
    // Nothing to stop on a silent bowl, and starting tones here would leave them running
    if (amount <= 0 && !(time < voices.get(bowl.id)?.end)) return;
    const v = voiceFor(bowl, time);
    const rising = amount > v.rubLevel;
    v.rubLevel = amount;
    v.parts.forEach(({ mode, sides }, i) => {
      // Swells gradually and follows a slowing mallet. Once you lift it, the bowl rings on.
      const tau = rising ? 0.6 + 0.3 * i : touching ? 0.5 : mode.ring / TAU;
      sides.forEach((s, side) =>
        s.rub.gain.setTargetAtTime(amount * RUB_GAIN[i] * (side ? 0.4 : 0.6), time, tau));
    });
    if (amount > 0) keepAlive(v, time + v.parts[0].mode.ring * 1.15);
    if (withFriction) friction(v, touching ? amount : 0, time);
  }

  // A mallet held still against the rim soaks up the vibration, as on a real bowl
  function damp(bowl, { time = ctx.currentTime } = {}) {
    const v = voices.get(bowl.id);
    if (!v || time >= v.end) return;
    release(bowl, { time });                    // also ends a scheduled circle
    const tau = 0.35;
    for (const { sides } of v.parts) for (const s of sides) {
      const now = levelAt(s.env, time);
      s.hit.gain.cancelScheduledValues(time);
      s.hit.gain.setValueAtTime(now, time);
      s.hit.gain.setTargetAtTime(0, time, tau);
      s.env = { t0: time, from: now, peak: now, attack: 0, tau };
      s.rub.gain.cancelScheduledValues(time);
      s.rub.gain.setTargetAtTime(0, time, tau);
    }
    v.rubLevel = 0;
    if (withFriction) friction(v, 0, time);
  }

  // Very quiet, narrow noise: wood sliding on the rim
  function friction(v, amount, t) {
    if (amount > 0 && !v.friction) {
      const source = ctx.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = v.parts[1].mode.pair[0];
      filter.Q.value = 6;
      const g = ctx.createGain();
      g.gain.value = 0;
      source.connect(filter).connect(g).connect(input);
      source.start(t, random() * 0.8);
      source.onended = () => g.disconnect();
      v.friction = { source, g };
    }
    if (!v.friction) return;
    v.friction.g.gain.setTargetAtTime(amount * 0.015, t, 0.15);   // steady: jumps sound like static
    if (amount <= 0) {
      v.friction.source.stop(t + 0.8);
      v.friction = null;
    }
  }

  // A whole circling gesture, scheduled in advance on the audio clock. Unlike rub(), it needs
  // no calls from the page while it plays, so it keeps going when the tab is in the background.
  function sing(bowl, seconds, { time = ctx.currentTime, amount = 0.8 } = {}) {
    const v = voiceFor(bowl, time);
    const end = time + seconds;
    v.parts.forEach(({ mode, sides }, i) => sides.forEach((s, side) => {
      s.rub.gain.setTargetAtTime(amount * RUB_GAIN[i] * (side ? 0.4 : 0.6), time, 0.9 + 0.4 * i);
      s.rub.gain.setTargetAtTime(0, end, mode.ring / TAU);
    }));
    keepAlive(v, end + v.parts[0].mode.ring * 1.15);
    if (!withFriction) return;
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = v.parts[1].mode.pair[0];
    filter.Q.value = 6;
    const g = ctx.createGain();
    g.gain.value = 0;
    g.gain.setTargetAtTime(amount * 0.015, time, 0.6);
    g.gain.setTargetAtTime(0, end, 0.15);
    source.connect(filter).connect(g).connect(input);
    source.start(time, random() * 0.8);
    source.stop(end + 1);
    source.onended = () => g.disconnect();
    v.singing = { source, g };
  }

  // Lift the mallet early: cancels the rest of a scheduled circle
  function release(bowl, { time = ctx.currentTime } = {}) {
    const v = voices.get(bowl.id);
    if (!v || time >= v.end) return;
    v.parts.forEach(({ mode, sides }) => sides.forEach(s => {
      s.rub.gain.cancelScheduledValues(time);
      s.rub.gain.setTargetAtTime(0, time, mode.ring / TAU);
    }));
    if (v.singing) {
      v.singing.g.gain.cancelScheduledValues(time);
      v.singing.g.gain.setTargetAtTime(0, time, 0.15);
      v.singing.source.stop(time + 1);
      v.singing = null;
    }
  }

  return {
    output: limiter,      // the finished sound, so it can also be recorded
    strike,
    rub,
    sing,
    release,
    damp,
    // Smooth change, so moving the slider never clicks
    setVolume: value => master.gain.setTargetAtTime(value, ctx.currentTime, 0.05),
    silence: (time = ctx.currentTime) => { voices.forEach(v => stopVoice(v, time)); voices.clear(); },
    get oscillatorCount() { return oscillatorCount; },
  };
}

// A smooth, fairly short room echo built from filtered noise
function roomImpulse(ctx, random, seconds = 1.7) {
  const length = Math.floor(ctx.sampleRate * seconds);
  const ir = ctx.createBuffer(2, length, ctx.sampleRate);
  const start = Math.floor(ctx.sampleRate * 0.015);
  // Both ears share most of the echo. With fully separate echoes, a single bowl
  // tone can come out much louder on one side.
  const tail = () => {
    let smooth = 0;
    return Float32Array.from({ length }, (_, i) => {
      if (i < start) return 0;
      const p = i / length;
      // The filter closes over time, so the echo gets darker as it fades
      smooth += (random() * 2 - 1 - smooth) * (0.5 - 0.4 * p);
      const fadeIn = Math.min(1, (i - start) / (ctx.sampleRate * 0.02));
      return smooth * fadeIn * Math.exp(-4.5 * p) * (1 - p);
    });
  };
  const shared = tail();
  for (let c = 0; c < 2; c++) {
    const own = tail();
    ir.getChannelData(c).set(shared.map((v, i) => v + 0.4 * own[i]));
  }
  return ir;
}
