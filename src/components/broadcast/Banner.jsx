import { useEffect } from 'react';
import { motion } from 'framer-motion';
import { Player } from '../avatars/PlayerContext.jsx';
import { useFx } from '../../fx/fx.js';
import { BANNER_MS } from '../../overlays/manager.js';

/**
 * A full-width broadcast-style banner for a six, four, wicket, fifty or hundred: the player's avatar,
 * the call in big letters and a trail of the over's balls. About 1.2 seconds, then it calls `onDone`.
 * It never takes a tap or focus. Not shown at all when Reduce effects is on (the page does not mount it).
 */
export function Banner({ banner, onShown, onDone }) {
  const { motionOff } = useFx();
  useEffect(() => {
    onShown(banner.key);
    const t = setTimeout(() => onDone(banner.key), BANNER_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [banner.key]);
  return (
    <motion.div
      className={`banner banner--${banner.kind}`}
      role="status"
      aria-label={`${banner.text} ${banner.player}`}
      initial={motionOff ? false : { x: '-100%', opacity: 0.6 }}
      animate={motionOff ? { opacity: 1 } : { x: 0, opacity: 1 }}
      exit={motionOff ? { opacity: 0 } : { x: '100%', opacity: 0 }}
      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
    >
      <Player name={banner.player} team={banner.team} size={52} />
      <div className="banner__text">
        <strong className="banner__title">{banner.text}</strong>
        <span className="banner__player">{banner.player}</span>
      </div>
      <ol className="banner__trail" aria-hidden="true">
        {banner.trail.map((b, i) => (
          <li key={i} className={`${b === 'W' ? 'is-w' : ''}${i === banner.trail.length - 1 ? ' is-last' : ''}`}>{b}</li>
        ))}
      </ol>
    </motion.div>
  );
}
