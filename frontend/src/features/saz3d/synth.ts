import type { Course } from './sound';

// The voice of the strings: a plucked string after Karplus and Strong, three
// strings to a course a hair apart, through a small wooden body. Made here,
// no recordings. Loads at the first «Çal».

const SECONDS = 2.6;

/** One string: noise that runs round a loop as long as its wave and loses
 * its brightness on the way. */
export function string(rate: number, hz: number, seconds = SECONDS, random: () => number = Math.random): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.round(rate * seconds));
  const period = rate / hz - 0.5; // the averaging below delays by half a sample
  const n = Math.floor(period);
  const part = period - n;
  const loop = new Float32Array(n + 1);
  // A plectrum near the bridge: soft noise with a comb of its place.
  let last = 0;
  for (let i = 0; i < loop.length; i++) { last = 0.55 * last + 0.45 * (random() * 2 - 1); loop[i] = last; }
  const at = Math.max(1, Math.floor(n * 0.13));
  const raw = loop.slice();
  for (let i = 0; i < loop.length; i++) loop[i] = (raw[i] ?? 0) - (raw[(i - at + loop.length) % loop.length] ?? 0);
  const ring = Math.max(0.9, 2.6 - hz / 260); // seconds to a thousandth
  const keep = 0.001 ** (1 / (hz * ring));
  let p = 0;
  let before = 0;
  for (let i = 0; i < out.length; i++) {
    const a = loop[p] ?? 0;
    const b = loop[(p + 1) % loop.length] ?? 0;
    const now = a + (b - a) * (1 - part);
    out[i] = now;
    loop[p] = keep * 0.5 * (now + before);
    before = now;
    p = (p + 1) % loop.length;
  }
  let peak = 0;
  for (const x of out) peak = Math.max(peak, Math.abs(x));
  const fade = rate * 0.15;
  for (let i = 0; i < out.length; i++) out[i] = ((out[i] ?? 0) / (peak || 1)) * Math.min(1, (out.length - i) / fade);
  return out;
}

export class Synth {
  readonly ctx = new AudioContext();
  private readonly out: GainNode;
  private readonly into: AudioNode;
  private readonly made = new Map<string, AudioBuffer>();
  private readonly now: ({ source: AudioBufferSourceNode; gain: GainNode } | undefined)[] = [];
  private level = 0.8;

  constructor() {
    this.out = this.ctx.createGain();
    const press = this.ctx.createDynamicsCompressor();
    press.threshold.value = -14;
    const body = [[210, 5, 1.1], [470, 4, 1.3], [2600, 3, 0.8]].map(([hz = 0, db = 0, q = 1]) => {
      const f = this.ctx.createBiquadFilter();
      f.type = 'peaking';
      f.frequency.value = hz;
      f.gain.value = db;
      f.Q.value = q;
      return f;
    });
    const chain: AudioNode[] = [...body, press, this.out, this.ctx.destination];
    chain.reduce((a, b) => a.connect(b));
    this.into = chain[0] ?? this.out;
    this.volume(this.level, false);
  }

  /** Browsers let a page sound only after a gesture. */
  async wake(): Promise<void> {
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  volume(level: number, muted: boolean): void {
    this.level = level;
    this.out.gain.setTargetAtTime(muted ? 0 : level * level, this.ctx.currentTime, 0.015);
  }

  /** A new touch of a course stops what it sang before. */
  pluck(course: Course, hz: number, later = 0): void {
    const key = hz.toFixed(2);
    let buffer = this.made.get(key);
    if (!buffer) {
      const rate = this.ctx.sampleRate;
      const mix = new Float32Array(Math.round(rate * SECONDS));
      [-3, 0, 2.5].forEach((cents, i) => {
        const one = string(rate, hz * 2 ** (cents / 1200));
        const shift = Math.round(rate * 0.004 * i);
        for (let s = shift; s < mix.length; s++) mix[s] = (mix[s] ?? 0) + (one[s - shift] ?? 0) / 3;
      });
      buffer = this.ctx.createBuffer(1, mix.length, rate);
      buffer.copyToChannel(mix, 0);
      if (this.made.size > 60) this.made.clear();
      this.made.set(key, buffer);
    }
    const at = this.ctx.currentTime + later;
    const old = this.now[course];
    old?.gain.gain.setTargetAtTime(0, at, 0.012);
    old?.source.stop(at + 0.1);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const gain = this.ctx.createGain();
    source.connect(gain).connect(this.into);
    source.start(at);
    this.now[course] = { source, gain };
  }

  async close(): Promise<void> {
    if (this.ctx.state !== 'closed') await this.ctx.close();
  }
}
