import { synth, type SoundName } from './synth';
/** Renders sounds off the main thread, so that nothing stutters while the game starts. */
self.onmessage = (e: MessageEvent<SoundName[]>) => { for (const n of e.data) { const d = synth(n).map((q) => new Float32Array(q)); (self as any).postMessage({ n, d }, d.map((q) => q.buffer)); } (self as any).postMessage({ done: true }); };
