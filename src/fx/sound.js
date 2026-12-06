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

// ---------- The living crowd ----------
// A soft, looping murmur (filtered noise) whose loudness, brightness and swell follow the match
// tension (0 to 1), plus one-shot sounds: roar (six, four), groan (wicket), ooh (a dot ball in the
// death overs) and a soft tick for the last seconds of a call. All synthesised: no audio files.

let crowd = null; // { src, band, gain, lfo, lfoGain }

/** Call from a tap (the sound toggle) so the browser lets audio start. */
export function unlockAudio() {
  const ac = context();
  if (ac && ac.state === 'suspended') ac.resume();
}

/** Gain, filter centre and swell speed for a tension from 0 to 1. Pure. */
export function crowdLevels(tension) {
  const t = Math.max(0, Math.min(1, Number.isFinite(tension) ? tension : 0));
  return { gain: 0.012 + t * 0.05, freq: 320 + t * 520, lfoHz: 0.12 + t * 0.35, swell: 0.004 + t * 0.016 };
}

export function startCrowd(tension = 0.2) {
  if (!getFx().soundOn || crowd) return;
  const ac = context();
  if (!ac) return;
  if (ac.state === 'suspended') ac.resume();
  const src = ac.createBufferSource();
  src.buffer = noise(ac, 4);
  src.loop = true;
  const band = ac.createBiquadFilter();
  band.type = 'bandpass';
  band.Q.value = 0.6;
  const gain = ac.createGain();
  gain.gain.value = 0.0001;
  const lfo = ac.createOscillator();
  const lfoGain = ac.createGain();
  lfo.connect(lfoGain).connect(gain.gain);
  src.connect(band).connect(gain).connect(ac.destination);
  src.start();
  lfo.start();
  crowd = { src, band, gain, lfo, lfoGain };
  setCrowdTension(tension);
}

export function setCrowdTension(tension) {
  if (!crowd) return;
  const ac = context();
  const { gain, freq, lfoHz, swell } = crowdLevels(tension);
  const now = ac.currentTime;
  crowd.gain.gain.cancelScheduledValues(now);
  crowd.gain.gain.linearRampToValueAtTime(gain, now + 1.5);
  crowd.band.frequency.linearRampToValueAtTime(freq, now + 1.5);
  crowd.lfo.frequency.value = lfoHz;
  crowd.lfoGain.gain.value = swell;
}

export function stopCrowd() {
  if (!crowd) return;
  const ac = context();
  const c = crowd;
  crowd = null;
  c.gain.gain.cancelScheduledValues(ac.currentTime);
  c.gain.gain.linearRampToValueAtTime(0.0001, ac.currentTime + 0.3);
  setTimeout(() => {
    try {
      c.src.stop();
      c.lfo.stop();
    } catch {
      // already stopped
    }
  }, 400);
}

/** A held "ooh" for a near miss: a soft vowel that rises and falls. */
export function ooh() {
  if (!getFx().soundOn) return;
  const ac = context();
  if (!ac) return;
  if (ac.state === 'suspended') ac.resume();
  const t = ac.currentTime;
  [300, 450].forEach((f, i) => {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(f * 0.9, t);
    o.frequency.linearRampToValueAtTime(f * 1.15, t + 0.3);
    o.frequency.linearRampToValueAtTime(f * 0.95, t + 0.8);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(i ? 0.012 : 0.03, t + 0.2);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    o.connect(g).connect(ac.destination);
    o.start(t);
    o.stop(t + 0.95);
  });
}

/** A very soft tick for the last seconds of a call. */
export function tick() {
  if (!getFx().soundOn) return;
  const ac = context();
  if (!ac) return;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = 'sine';
  o.frequency.value = 880;
  const t = ac.currentTime;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.02, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
  o.connect(g).connect(ac.destination);
  o.start(t);
  o.stop(t + 0.08);
}
