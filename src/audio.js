// The only place that creates the live audio context (the engine itself stays page-free).
import { createEngine } from "./engine.js";
import { settings } from "./settings.js";

let context, engine;

export function getEngine() {
  if (!context) {
    if (navigator.audioSession) navigator.audioSession.type = "playback";   // iPhone silent switch
    // A bigger buffer gives a slow phone more time, so it crackles less.
    // The price is a slightly later sound after a tap.
    const Context = window.AudioContext || window.webkitAudioContext;
    context = new Context({ latencyHint: settings.smooth ? "playback" : "interactive" });
    engine = createEngine(context, { seed: Date.now(), volume: settings.volume,
      reverb: settings.echo, friction: settings.friction });
  }
  if (context.state !== "running") context.resume();
  return engine;
}

// A copy of the app's own sound for recording. No microphone is involved.
export function tapSound() {
  getEngine();
  const destination = context.createMediaStreamDestination();
  const source = engine.output;
  source.connect(destination);
  return { stream: destination.stream, close: () => source.disconnect(destination) };
}

export const setVolume = value => engine?.setVolume(value);

// Echo, friction and buffer are fixed when audio starts, so start it afresh
export function restartAudio() {
  context?.close();
  context = engine = undefined;
}
