import { useEffect, useRef, useState } from 'react';
import { BACK_MS, STATUS_TEXT, bannerKind, linkState } from '../net/network.js';
import { setNotice, useNet } from '../net/netStore.js';
import { pickStatus } from '../overlays/manager.js';

/** The slim notice under the top edge: new version, offline, reconnecting, back online. */
export function StatusBar() {
  const net = useNet();
  const link = linkState({ online: net.online, roomConnected: net.roomConnected, inRoom: net.roomConnected !== null });
  const prev = useRef('online');
  const [back, setBack] = useState(false);
  useEffect(() => {
    const kind = bannerKind(prev.current, link);
    prev.current = link;
    if (kind !== 'back') return undefined;
    setBack(true);
    const t = setTimeout(() => setBack(false), BACK_MS);
    return () => clearTimeout(t);
  }, [link]);
  const noticeAt = net.notice?.at;
  useEffect(() => {
    if (!noticeAt) return undefined;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [noticeAt]);
  const [dismissed, setDismissed] = useState(false);
  const shown = pickStatus({ update: Boolean(net.update) && !dismissed, offline: link === 'offline', reconnecting: link === 'reconnecting', notice: Boolean(net.notice), back: back && link === 'online' });
  if (!shown) return null;
  return (
    <div className={`statusbar statusbar--${shown}`} role="status" aria-live="polite">
      <span className="statusbar__text">{shown === 'notice' ? net.notice.text : STATUS_TEXT[shown]}</span>
      {shown === 'update' && (
        <>
          <button type="button" className="statusbar__btn" onClick={() => net.update()}>Refresh</button>
          <button type="button" className="statusbar__btn statusbar__btn--quiet" onClick={() => setDismissed(true)}>Later</button>
        </>
      )}
    </div>
  );
}
