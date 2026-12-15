// All sound is synthesized with Web Audio: no sample files.
import type { Arena, Item } from './shared/view';

let ctx: AudioContext | null = null;
let master: GainNode;
let dip: BiquadFilterNode;
let ambienceBus: GainNode;
let noiseBuffer: AudioBuffer;
let heartbeatTimer = 0;
let ambienceStop: (() => void) | null = null;
let volume = Number(localStorage.getItem('last-shell-volume') ?? '0.8');

export function unlockAudio() {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = volume;
    dip = ctx.createBiquadFilter();
    dip.type = 'lowpass';
    dip.frequency.value = 20000;
    ambienceBus = ctx.createGain();
    ambienceBus.gain.value = 0.55;
    ambienceBus.connect(dip);
    dip.connect(master).connect(ctx.destination);
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') void ctx.resume();
}

export function setVolume(value: number) {
  volume = value;
  localStorage.setItem('last-shell-volume', String(value));
  if (ctx) master.gain.setTargetAtTime(value, ctx.currentTime, 0.05);
}
export const getVolume = () => volume;

function noise(duration: number, frequency: number, q: number, gain: number, type: BiquadFilterType = 'bandpass', at = 0, bus?: AudioNode) {
  if (!ctx) return;
  const t = ctx.currentTime + at;
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer;
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = frequency;
  filter.Q.value = q;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(gain, t + 0.005);
  env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  source.connect(filter).connect(env).connect(bus ?? dip);
  source.start(t, Math.random());
  source.stop(t + duration + 0.05);
}

function tone(frequency: number, duration: number, gain: number, type: OscillatorType = 'sine', at = 0, slideTo?: number, bus?: AudioNode) {
  if (!ctx) return;
  const t = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + duration);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(env).connect(bus ?? dip);
  osc.start(t);
  osc.stop(t + duration + 0.05);
}

export const sfx = {
  blast() {
    noise(0.9, 900, 0.4, 1.4, 'lowpass');
    noise(0.25, 3000, 0.7, 0.6);
    tone(110, 0.6, 1.0, 'sine', 0, 32);
    tone(60, 0.9, 0.7, 'triangle', 0, 28);
  },
  dryClick() {
    noise(0.05, 4200, 6, 0.6);
    tone(1900, 0.04, 0.15, 'square');
  },
  rack() {
    noise(0.07, 2200, 3, 0.5);
    noise(0.09, 1300, 3, 0.55, 'bandpass', 0.18);
    tone(240, 0.05, 0.2, 'square', 0.18);
  },
  shellDrop(index = 0) {
    tone(2400 + Math.random() * 600, 0.12, 0.12, 'triangle', index * 0.09);
    noise(0.04, 5000, 4, 0.15, 'bandpass', index * 0.09);
  },
  thump() {
    tone(70, 0.18, 0.9, 'sine', 0, 40);
    tone(64, 0.16, 0.6, 'sine', 0.22, 38);
  },
  ring(reduced: boolean) {
    if (!ctx) return;
    const t = ctx.currentTime;
    dip.frequency.cancelScheduledValues(t);
    dip.frequency.setValueAtTime(reduced ? 2400 : 700, t);
    dip.frequency.exponentialRampToValueAtTime(20000, t + 3.2);
    tone(3900, 3.0, reduced ? 0.03 : 0.07, 'sine');
    tone(4120, 2.6, reduced ? 0.02 : 0.04, 'sine');
  },
  item(kind: Item) {
    switch (kind) {
      case 'xray': tone(900, 0.5, 0.15, 'sine', 0, 2200); noise(0.4, 6000, 2, 0.08); break;
      case 'pry': noise(0.12, 900, 2, 0.6); tone(300, 0.2, 0.3, 'square', 0.05, 120); this.shellDrop(3); break;
      case 'stim': tone(520, 0.12, 0.2, 'sine'); tone(780, 0.25, 0.2, 'sine', 0.1); noise(0.3, 8000, 1, 0.05, 'highpass', 0.05); break;
      case 'tripwire': tone(180, 0.6, 0.25, 'sawtooth', 0, 900); noise(0.3, 2500, 8, 0.2, 'bandpass', 0.3); break;
      case 'overcharge': tone(60, 1.0, 0.35, 'sawtooth', 0, 240); noise(0.8, 7000, 3, 0.12, 'bandpass', 0.1); break;
      case 'polarity': tone(400, 0.15, 0.25, 'square', 0, 900); tone(900, 0.2, 0.2, 'square', 0.12, 300); break;
      case 'crank': for (let i = 0; i < 8; i++) noise(0.03, 3000, 5, 0.3, 'bandpass', i * 0.07); this.rack(); break;
    }
  },
  ui() { tone(1200, 0.05, 0.06, 'square'); },
  tick() { tone(2000, 0.03, 0.05, 'square'); },
  thunder() {
    noise(3.5, 120, 0.5, 1.0, 'lowpass');
    noise(1.2, 400, 0.5, 0.5, 'lowpass', 0.1);
  },
  creak() {
    tone(140 + Math.random() * 60, 0.7, 0.05, 'sawtooth', 0, 110 + Math.random() * 40, ambienceBus);
  },
  drip() {
    tone(1400 + Math.random() * 900, 0.12, 0.08, 'sine', 0, 500, ambienceBus);
  },
  sting(win: boolean) {
    const notes = win ? [220, 277, 330, 440] : [220, 207, 196, 147];
    notes.forEach((f, i) => tone(f, 0.9, 0.12, 'triangle', i * 0.18));
  },
};

export function heartbeat(on: boolean, rate = 1) {
  clearInterval(heartbeatTimer);
  heartbeatTimer = 0;
  if (!on) return;
  sfx.thump();
  heartbeatTimer = window.setInterval(() => sfx.thump(), 700 / rate);
}

export function startAmbience(arena: Arena) {
  ambienceStop?.();
  if (!ctx) return;
  const nodes: AudioScheduledSourceNode[] = [];
  const timers: number[] = [];
  const bed = (frequency: number, type: BiquadFilterType, gain: number, q = 0.7) => {
    const source = ctx!.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    const filter = ctx!.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const g = ctx!.createGain();
    g.gain.value = gain;
    source.connect(filter).connect(g).connect(ambienceBus);
    source.start();
    nodes.push(source);
  };
  const hum = (frequency: number, gain: number) => {
    const osc = ctx!.createOscillator();
    osc.frequency.value = frequency;
    const g = ctx!.createGain();
    g.gain.value = gain;
    osc.connect(g).connect(ambienceBus);
    osc.start();
    nodes.push(osc);
  };
  const every = (min: number, max: number, fn: () => void) => {
    const run = () => { fn(); timers.push(window.setTimeout(run, min + Math.random() * (max - min))); };
    timers.push(window.setTimeout(run, min + Math.random() * (max - min)));
  };
  switch (arena) {
    case 'bunker':
      bed(300, 'lowpass', 0.05); hum(50, 0.025); hum(100, 0.01);
      every(600, 2600, () => sfx.drip());
      break;
    case 'casino':
      bed(500, 'lowpass', 0.035); hum(120, 0.012); hum(240, 0.006);
      every(4000, 9000, () => noise(0.4, 2600, 10, 0.05, 'bandpass', 0, ambienceBus));
      break;
    case 'ship':
      bed(2500, 'bandpass', 0.07, 0.4); bed(200, 'lowpass', 0.09);
      every(2500, 6000, () => sfx.creak());
      break;
    case 'saloon':
      bed(700, 'bandpass', 0.03, 0.5); bed(150, 'lowpass', 0.04);
      every(3000, 8000, () => sfx.creak());
      every(200, 900, () => noise(0.02, 3000, 2, 0.02, 'highpass', 0, ambienceBus));
      break;
  }
  ambienceStop = () => {
    for (const node of nodes) { try { node.stop(); } catch { /* already stopped */ } }
    for (const timer of timers) clearTimeout(timer);
  };
}

export function stopAmbience() {
  ambienceStop?.();
  ambienceStop = null;
}
