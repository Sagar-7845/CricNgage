import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyTheme, themeFor } from './rivalry.js';

const css = readFileSync(new URL('../styles/theme.css', import.meta.url), 'utf8');
const token = (name) => {
  const m = css.match(new RegExp(`${name}:[ 	]*(#[0-9A-Fa-f]{6})`));
  if (!m) throw new Error(`token ${name} not found`);
  return m[1];
};
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const AA = 4.5;

describe('Floodlit Rivalry contrast (WCAG AA)', () => {
  const bases = ['--c-pitch', '--c-surface', '--c-surface-raised'];
  it('cream and chalk text read on every base', () => {
    for (const b of bases) {
      expect(ratio(token('--c-cream'), token(b))).toBeGreaterThanOrEqual(AA);
      expect(ratio(token('--c-chalk'), token(b))).toBeGreaterThanOrEqual(AA);
      expect(ratio(token('--c-leather-text'), token(b))).toBeGreaterThanOrEqual(AA);
    }
  });
  it('the action red: white on its fill, and as text on every base', () => {
    expect(ratio(token('--c-action-ink'), token('--c-action'))).toBeGreaterThanOrEqual(AA);
    for (const b of bases) expect(ratio(token('--c-action-text'), token(b))).toBeGreaterThanOrEqual(AA);
  });
  it('the wicket red is distinct from the action red', () => {
    expect(token('--c-leather')).not.toBe(token('--c-action'));
    expect(ratio(token('--c-leather'), token('--c-action'))).toBeGreaterThan(1.3);
  });
  it('cream reads on the leather red fill', () => {
    expect(ratio(token('--c-cream'), token('--c-leather'))).toBeGreaterThanOrEqual(AA);
  });
  for (const team of ['mi', 'csk', 'default']) {
    it(`${team}: ink reads on its fill, and its text colour reads on the base`, () => {
      expect(ratio(token(`--c-${team}-ink`), token(`--c-${team}-fill`))).toBeGreaterThanOrEqual(AA);
      for (const b of bases) expect(ratio(token(`--c-${team}-text`), token(b))).toBeGreaterThanOrEqual(AA);
    });
  }
  it('the Mumbai gold works as small text on the base', () => {
    expect(ratio(token('--c-mi-gold'), token('--c-surface'))).toBeGreaterThanOrEqual(AA);
  });
  it('every text colour on the white ticket reads on the paper, and white reads on the stamps', () => {
    for (const ink of ['--c-ticket-ink', '--c-ticket-muted', '--c-ticket-paid', '--c-ticket-warn', '--c-ticket-held']) {
      expect(ratio(token(ink), token('--c-ticket-paper'))).toBeGreaterThanOrEqual(AA);
    }
    for (const stamp of ['--c-ticket-paid', '--c-ticket-warn', '--c-ticket-held']) {
      expect(ratio(token('--c-ticket-paper'), token(stamp))).toBeGreaterThanOrEqual(AA);
    }
  });
});

describe('rivalry theme', () => {
  const teams = ['Chennai Super Kings', 'Mumbai Indians'];
  it('puts the team you back first and in the accent', () => {
    expect(themeFor(teams, 'Chennai Super Kings')).toEqual({ a: 'csk', b: 'mi', me: 'csk' });
    expect(themeFor(teams, 'Mumbai Indians')).toEqual({ a: 'mi', b: 'csk', me: 'mi' });
  });
  it('falls back to the second team, and to default for unknown teams', () => {
    expect(themeFor(teams, null).me).toBe('mi');
    expect(themeFor(['Foo', 'Bar'], null)).toEqual({ a: 'default', b: 'default', me: 'default' });
  });
  it('writes data attributes on an element', () => {
    const root = { dataset: {} };
    applyTheme({ a: 'mi', b: 'csk', me: 'mi' }, root);
    expect(root.dataset).toEqual({ teamA: 'mi', teamB: 'csk', me: 'mi' });
  });
});
