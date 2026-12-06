// Crowd roar and cheers, synthesised with the Web Audio API (no audio files). Muted by default:
// nothing plays unless the sound toggle in Settings is on (and Reduce effects is off).
import { getFx } from './fx.js';

let ctx = null;
function context() {
  if (ctx) return ctx;
  const Ctor = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!Ctor) return null;
  ctx = new Ctor();
  return ctx;
}

function noise(ac, seconds) {
  const buf = ac.createBuffer(1, Math.ceil(ac.sampleRate * seconds), ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

/** A crowd swell: band-passed noise that rises and fades. `strength` 0..1 sets loudness and length. */
export function roar(strength = 0.6) {
  if (!getFx().soundOn) return;
  const ac = context();
  if (!ac) return;
  if (ac.state === 'suspended') ac.resume();
  const len = 0.9 + strength * 0.9;
  const src = ac.createBufferSource();
  src.buffer = noise(ac, len);
  const band = ac.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.setValueAtTime(500, ac.currentTime);
  band.frequency.linearRampToValueAtTime(900 + strength * 500, ac.currentTime + len * 0.4);
  band.Q.value = 0.7;
  const gain = ac.createGain();
  const peak = 0.05 + strength * 0.14;
  gain.gain.setValueAtTime(0.0001, ac.currentTime);
  gain.gain.exponentialRampToValueAtTime(peak, ac.currentTime + len * 0.35);
  gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + len);
  src.connect(band).connect(gain).connect(ac.destination);
  src.start();
}

/** Short bright cheers: a few quick rising tones over a small swell. */
export function cheer() {
  if (!getFx().soundOn) return;
  const ac = context();
  if (!ac) return;
  roar(0.35);
  [520, 660, 780].forEach((f, i) => {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = 'triangle';
    o.frequency.value = f;
    const t = ac.currentTime + i * 0.09;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    o.connect(g).connect(ac.destination);
    o.start(t);
    o.stop(t + 0.3);
  });
}

/** A low, short groan for a loss. */
export function groan() {
  if (!getFx().soundOn) return;
  const ac = context();
  if (!ac) return;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(220, ac.currentTime);
  o.frequency.exponentialRampToValueAtTime(110, ac.currentTime + 0.5);
  g.gain.setValueAtTime(0.0001, ac.currentTime);
  g.gain.exponentialRampToValueAtTime(0.03, ac.currentTime + 0.08);
  g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.6);
  o.connect(g).connect(ac.destination);
  o.start();
  o.stop(ac.currentTime + 0.65);
}

/** A short vibration where the browser supports it (and effects are on). */
export function buzz(pattern = [40, 30, 60]) {
  if (getFx().effectsOff) return;
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(pattern);
}
