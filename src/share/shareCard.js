// The share card: a 1080 x 1350 image of the final standings (the match, the room's top 3, the
// team totals and the app name). The model and the share-or-download decision are pure and
// tested; drawing needs a canvas and takes its colours from the theme tokens passed in.
import { teamCode, teamSlug } from '../match/preferences.js';

export const CARD_W = 1080;
export const CARD_H = 1350;

/** What goes on the card, from the match info and the room standings. Pure. */
export function cardModel({ info, standings, me }) {
  const ranking = standings?.ranking ?? [];
  return {
    app: 'CricNgage',
    title: info.teams.map(teamCode).join(' v '),
    event: [info.event, info.season].filter(Boolean).join(' · '),
    result: info.result,
    top3: ranking.slice(0, 3).map((r) => ({ rank: r.rank, name: r.nickname, team: teamCode(r.team ?? ''), slug: teamSlug(r.team ?? ''), total: r.total, isMe: r.id === me })),
    teams: (standings?.teams ?? []).map((t) => ({ code: teamCode(t.team), slug: teamSlug(t.team), total: t.total })),
    credit: 'Replay of a real match. Ball-by-ball data: Cricsheet (ODC-By).',
  };
}

export const THEME_VARS = ['--c-pitch', '--c-sky-bottom', '--c-surface', '--c-surface-raised', '--c-cream', '--c-chalk', '--c-action', '--c-mi-fill', '--c-csk-fill', '--c-default-fill', '--c-mi-gold'];

/** Read the theme tokens the card needs from an element's computed style. */
export function readTheme(el = document.documentElement) {
  const cs = getComputedStyle(el);
  return Object.fromEntries(THEME_VARS.map((v) => [v, cs.getPropertyValue(v).trim() || '#888']));
}

const teamColour = (slug, c) => (slug === 'mi' ? c['--c-mi-fill'] : slug === 'csk' ? c['--c-csk-fill'] : c['--c-default-fill']);

function fit(ctx, text, maxW, size, weight, family) {
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  while (ctx.measureText(text).width > maxW && s > 18) {
    s -= 2;
    ctx.font = `${weight} ${s}px ${family}`;
  }
  return s;
}

/** Draw the card onto a 2D context sized CARD_W x CARD_H. */
export function drawCard(ctx, m, c) {
  const display = '"Big Shoulders Display", Impact, sans-serif';
  const body = '"DM Sans", system-ui, sans-serif';
  const pad = 80;
  const g = ctx.createLinearGradient(0, 0, 0, CARD_H);
  g.addColorStop(0, c['--c-pitch']);
  g.addColorStop(1, c['--c-sky-bottom']);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  // a team-coloured edge along the top
  const [a, b] = m.teams.length ? m.teams : [{ slug: '' }, { slug: '' }];
  ctx.fillStyle = teamColour(a.slug, c);
  ctx.fillRect(0, 0, CARD_W / 2, 18);
  ctx.fillStyle = teamColour(b?.slug, c);
  ctx.fillRect(CARD_W / 2, 0, CARD_W / 2, 18);

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = c['--c-action'];
  ctx.font = `800 34px ${display}`;
  ctx.fillText('FINAL STANDINGS', pad, 120);
  ctx.fillStyle = c['--c-cream'];
  fit(ctx, m.title, CARD_W - pad * 2, 150, 900, display);
  ctx.fillText(m.title, pad, 270);
  ctx.fillStyle = c['--c-chalk'];
  fit(ctx, m.result, CARD_W - pad * 2, 40, 500, body);
  ctx.fillText(m.result, pad, 330);
  ctx.font = `500 30px ${body}`;
  ctx.fillText(m.event, pad, 376);

  // top 3
  m.top3.forEach((r, i) => {
    const y = 440 + i * 150;
    ctx.fillStyle = c['--c-surface-raised'];
    ctx.fillRect(pad, y, CARD_W - pad * 2, 124);
    ctx.fillStyle = teamColour(r.slug, c);
    ctx.fillRect(pad, y, 14, 124);
    ctx.fillStyle = i === 0 ? c['--c-mi-gold'] : c['--c-chalk'];
    ctx.font = `900 80px ${display}`;
    ctx.fillText(String(r.rank), pad + 44, y + 90);
    ctx.fillStyle = c['--c-cream'];
    const label = `${r.name}${r.isMe ? ' (you)' : ''}`;
    fit(ctx, label, 520, 52, 800, display);
    ctx.fillText(label, pad + 150, y + 62);
    ctx.fillStyle = c['--c-chalk'];
    ctx.font = `500 28px ${body}`;
    ctx.fillText(r.team, pad + 150, y + 102);
    ctx.fillStyle = c['--c-cream'];
    ctx.font = `900 72px ${display}`;
    ctx.textAlign = 'right';
    ctx.fillText(String(r.total), CARD_W - pad - 30, y + 88);
    ctx.textAlign = 'left';
  });
  if (!m.top3.length) {
    ctx.fillStyle = c['--c-chalk'];
    ctx.font = `500 36px ${body}`;
    ctx.fillText('No points were scored in this room.', pad, 500);
  }

  // team totals as a tug bar
  const ty = 950;
  ctx.fillStyle = c['--c-chalk'];
  ctx.font = `800 30px ${display}`;
  ctx.fillText('TEAM TOTALS', pad, ty);
  if (m.teams.length === 2) {
    const sum = m.teams[0].total + m.teams[1].total;
    const w = CARD_W - pad * 2;
    const left = sum > 0 ? (m.teams[0].total / sum) * w : w / 2;
    ctx.fillStyle = teamColour(m.teams[0].slug, c);
    ctx.fillRect(pad, ty + 24, left, 34);
    ctx.fillStyle = teamColour(m.teams[1].slug, c);
    ctx.fillRect(pad + left, ty + 24, w - left, 34);
    ctx.fillStyle = c['--c-cream'];
    ctx.font = `900 64px ${display}`;
    ctx.fillText(`${m.teams[0].code} ${m.teams[0].total}`, pad, ty + 130);
    ctx.textAlign = 'right';
    ctx.fillText(`${m.teams[1].total} ${m.teams[1].code}`, CARD_W - pad, ty + 130);
    ctx.textAlign = 'left';
  }

  // footer
  ctx.fillStyle = c['--c-cream'];
  ctx.font = `900 70px ${display}`;
  ctx.fillText(m.app, pad, CARD_H - 120);
  ctx.fillStyle = c['--c-chalk'];
  ctx.font = `500 24px ${body}`;
  ctx.fillText(m.credit, pad, CARD_H - 70);
}

/** Render the card to a PNG blob. Browser only. */
export async function renderShareCard(model) {
  if (document.fonts?.load) {
    await Promise.all(['900 60px "Big Shoulders Display"', '800 30px "Big Shoulders Display"', '500 30px "DM Sans"'].map((f) => document.fonts.load(f).catch(() => null)));
  }
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  drawCard(canvas.getContext('2d'), model, readTheme());
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not draw the card'))), 'image/png'));
}

/**
 * Share on phones (Web Share API with a file), download elsewhere. Returns 'shared', 'cancelled' or 'downloaded'.
 * `env` is injectable for tests: { nav, doc, url, coarse }.
 */
export async function shareOrDownload(blob, filename, text, env = {}) {
  const nav = env.nav ?? (typeof navigator === 'undefined' ? null : navigator);
  const coarse = env.coarse ?? (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
  const file = typeof File === 'function' ? new File([blob], filename, { type: 'image/png' }) : null;
  if (coarse && file && nav?.canShare?.({ files: [file] }) && nav.share) {
    try {
      await nav.share({ files: [file], title: 'CricNgage', text });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
      // any other failure: fall through to a download
    }
  }
  const doc = env.doc ?? document;
  const url = (env.url ?? URL).createObjectURL(blob);
  const a = doc.createElement('a');
  a.href = url;
  a.download = filename;
  doc.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => (env.url ?? URL).revokeObjectURL(url), 1000);
  return 'downloaded';
}
