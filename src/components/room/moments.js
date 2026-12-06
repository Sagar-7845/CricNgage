// Wording for Match Room moments. Kept apart from the components so it is easy to test and reuse.
import { shortName } from '../../match/cricsheet.js';

const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

export function contestTitle(m) {
  return `${shortName(m.bowler)} vs ${shortName(m.batter)}`;
}

/**
 * @param m a moment from match/triggers.js
 * @param {{ team?: string | null }} [ctx] `team` is the team the user supports
 */
export function momentCopy(m, { team = null } = {}) {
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
    if (team) {
      const bowling = team === m.bowlingTeam;
      const balls = `${m.ballsRemaining} ball${m.ballsRemaining === 1 ? '' : 's'}`;
      lines.push(
        bowling
          ? `${team} are bowling: you bowl as ${bowler} for the last ${balls} of the over.`
          : `${team} are batting: you bat as ${batter} for the next ${balls} of the over.`,
      );
    }
    return { kicker: `Matchup moment · ${m.label}`, title: `${contestTitle(m)} is on.`, lines, action: 'Play the over' };
  }
  if (m.type === 'quiet') {
    return {
      kicker: `Quiet spell · ${m.label}`,
      title: `${m.runs} run${m.runs === 1 ? '' : 's'} off the last ${m.balls} balls.`,
      lines: ['Nothing happening out there. Fancy a quick duel while you wait?'],
      action: 'Friendly duel',
    };
  }
  return {
    kicker: 'Innings break',
    title: `${m.battingTeam} made ${m.runs}/${m.wickets}.`,
    lines: [`Target ${m.target}. The chase starts after the break: time for a duel.`],
    action: 'Friendly duel',
  };
}
