import { describe, expect, it } from 'vitest';
import { DEFAULT_FX, FX_KEY, effective, loadFx, saveFx } from './fx.js';

const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
};

describe('effects settings', () => {
  it('start muted with effects on', () => {
    expect(loadFx(memory())).toEqual(DEFAULT_FX);
    expect(DEFAULT_FX).toEqual({ reduce: false, sound: false, low: null });
  });
  it('round-trip through storage', () => {
    const s = memory();
    saveFx({ reduce: true, sound: true, low: false }, s);
    expect(JSON.parse(s.getItem(FX_KEY))).toEqual({ reduce: true, sound: true, low: false });
    expect(loadFx(s)).toEqual({ reduce: true, sound: true, low: false });
  });
  it('ignore corrupt storage', () => {
    expect(loadFx({ getItem: () => '{not json' })).toEqual(DEFAULT_FX);
  });
  it('reduce effects turns off motion and sound; the system preference turns off motion', () => {
    expect(effective({ reduce: false, sound: true }, false)).toEqual({ motionOff: false, effectsOff: false, soundOn: true, lowData: false });
    expect(effective({ reduce: true, sound: true }, false)).toEqual({ motionOff: true, effectsOff: true, soundOn: false, lowData: false });
    expect(effective({ reduce: false, sound: true }, true).motionOff).toBe(true);
  });
  it('low-data follows the browser hint unless you chose; it turns off effects and sound', () => {
    expect(effective({ reduce: false, sound: true, low: null }, false, true)).toEqual({ motionOff: true, effectsOff: true, soundOn: false, lowData: true });
    expect(effective({ reduce: false, sound: true, low: false }, false, true).lowData).toBe(false);
    expect(effective({ reduce: false, sound: false, low: true }, false, false).effectsOff).toBe(true);
  });
});
