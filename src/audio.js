// The only place that creates the live audio context (the engine itself stays page-free).
import { createEngine } from "./engine.js";

let context, engine, volume = 0.8;

export function getEngine() {
  if (!context) {
    if (navigator.audioSession) navigator.audioSession.type = "playback";   // iPhone silent switch
    context = new (window.AudioContext || window.webkitAudioContext)();
    engine = createEngine(context, { seed: Date.now(), volume });
  }
  if (context.state !== "running") context.resume();
  return engine;
}

export function setVolume(value) {
  volume = value;
  engine?.setVolume(value);
}
