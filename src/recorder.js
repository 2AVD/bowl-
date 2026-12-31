// Records a sound stream with the browser's own MediaRecorder (no libraries).
// It compresses as it goes, so long recordings stay small and cost a phone little.
export const MAX_MINUTES = 60;   // the recording is held in memory until saved

// M4A plays almost everywhere, so it comes first; the others are fallbacks
const TYPES = [["audio/mp4;codecs=mp4a.40.2", "m4a"], ["audio/webm;codecs=opus", "webm"],
  ["audio/ogg;codecs=opus", "ogg"], ["audio/mp4", "m4a"]];

export const canRecord = () => typeof MediaRecorder !== "undefined";

export function startRecording(stream) {
  const [type, extension] = TYPES.find(([t]) => MediaRecorder.isTypeSupported(t)) || ["", "webm"];
  const recorder = new MediaRecorder(stream, { mimeType: type || undefined, audioBitsPerSecond: 160000 });
  const chunks = [], started = Date.now();
  recorder.ondataavailable = e => e.data.size && chunks.push(e.data);
  recorder.start(1000);
  return {
    seconds: () => Math.floor((Date.now() - started) / 1000),
    stop() {
      const seconds = this.seconds();
      return new Promise(resolve => {
        recorder.onstop = () => resolve({ blob: new Blob(chunks, { type: recorder.mimeType }), extension, seconds });
        recorder.stop();
      });
    },
  };
}
