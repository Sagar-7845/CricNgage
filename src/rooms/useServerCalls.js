// React glue for serverSync.js. Does nothing at all when no server is set.
import { useEffect, useRef, useState } from 'react';
import { api } from '../api/index.js';
import { setNotice } from '../net/netStore.js';
import { createRoomSync } from './serverSync.js';

const POLL_MS = 5000;

export function useServerCalls({ code, me, nickname, matchId, feed, events, ready, serverRoom, isHost, publishRoom }) {
  const [state, setState] = useState({ windows: [], board: null });
  const [sync] = useState(() => {
    if (!api) return null;
    api.setName(nickname);
    return createRoomSync({ api, code, me, matchId, feed, publishRoom, onChange: setState, onNotice: setNotice });
  });
  const latest = useRef(null);
  latest.current = { events, serverRoom, isHost };

  // a round when something changes, and every few seconds for what others did
  useEffect(() => {
    if (sync && ready) sync.tick(latest.current);
  }, [sync, ready, events.length, serverRoom, isHost]);
  useEffect(() => {
    if (!sync || !ready) return undefined;
    const t = setInterval(() => sync.tick(latest.current), POLL_MS);
    return () => clearInterval(t);
  }, [sync, ready]);

  return { sync, windows: state.windows, board: state.board };
}
