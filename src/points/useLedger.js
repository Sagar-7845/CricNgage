// React glue for the points ledger. Solo: entries live in memory for the visit. In a room: the
// room's score entries ARE the ledger (every phone writes its own and reads everyone's).
// Every feature calls `record`; totals, the breakdown and standings come from the entries.
import { useCallback, useMemo, useRef, useState } from 'react';
import { ballLabel } from '../rooms/chat.js';
import { breakdownFor, createLedger, entriesOf, fromRoomScores, leaderboard, record as recordEntry, totalFor } from './ledger.js';

export const SOLO_ID = 'you';

/**
 * @param {{ session: object|null, events: Array, reset?: number }} opts  `reset` changes to clear a solo ledger
 * @returns {{ entries, total, breakdown, standings, record }}
 *   record(feature, ref, points, reason, { running, playerId, card }) writes one entry
 */
export function useLedger({ session, events }) {
  const [solo, setSolo] = useState(createLedger);
  const latest = useRef({ session, events });
  latest.current = { session, events };

  const me = session ? session.me : SOLO_ID;
  const entries = useMemo(() => (session ? fromRoomScores(session.scores) : entriesOf(solo)), [session, session?.scores, solo]);
  const members = useMemo(() => (session ? session.members : [{ id: SOLO_ID, nickname: 'You', team: null, online: true }]), [session, session?.members]);
  const standings = useMemo(() => (session ? session.standings : leaderboard(entries, members, [])), [session, session?.standings, entries, members]);

  const record = useCallback((feature, ref, points, reason, { running = false, playerId, card = null } = {}) => {
    const { session: s, events: ev } = latest.current;
    if (s) {
      if (running) s.setRunningPoints(feature, ref, points, reason);
      else s.awardPoints(feature, ref, points, reason, { winnerId: playerId ?? s.me, card });
      return;
    }
    if ((playerId ?? SOLO_ID) !== SOLO_ID) return; // the AI or a friend has no entry of their own
    setSolo((l) => recordEntry(l, { playerId: SOLO_ID, feature, ref, points, reason, ball: ballLabel(ev) }, { replace: running }));
  }, []);

  return { entries, total: totalFor(entries, me), breakdown: breakdownFor(entries, me), standings, record, me };
}
