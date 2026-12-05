// Wording for Match Room moments. Kept apart from the components so it is easy to test and reuse.
import { shortName } from '../../match/cricsheet.js';

const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

export function contestTitle(m) {
  return `${shortName(m.bowler)} vs ${shortName(m.batter)}`;
}

export function momentCopy(m) {
  if (m.type === 'matchup') {
    const bowler = shortName(m.bowler);
    const batter = shortName(m.batter);
    const lines = m.reasons.map((r) => {
      if (r.kind === 'leaders') {
        return `${bowler} leads the wickets (${r.wickets}) and ${batter} is the top scorer (${r.runs}).`;
      }
      const parts = [];
      if (r.before > 0) parts.push(`${bowler} has dismissed ${batter} ${times(r.before)} in earlier IPL matches`);
      if (r.inMatch > 0) parts.push(`already got ${batter} ${times(r.inMatch)} in this match`);
      return `${parts.join(', and ')}.`;
    });
    return { kicker: `Matchup moment · ${m.label}`, title: `${contestTitle(m)} is on.`, lines, action: 'Play it' };
  }
  if (m.type === 'quiet') {
    return {
      kicker: `Quiet spell · ${m.label}`,
      title: `${m.runs} run${m.runs === 1 ? '' : 's'} off the last ${m.balls} balls.`,
      lines: ['Nothing happening out there. Fancy a quick duel while you wait?'],
      action: 'Start a duel',
    };
  }
  return {
    kicker: 'Innings break',
    title: `${m.battingTeam} made ${m.runs}/${m.wickets}.`,
    lines: [`Target ${m.target}. The chase starts after the break: time for a duel.`],
    action: 'Duel in the break',
  };
}
