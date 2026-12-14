import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useFx } from '../fx/fx.js';
import { IconSettings } from '../components/icons.jsx';

/**
 * The frame around the companion's pages.
 *  - narrow (under 768): a header, the page, and a bottom tab bar
 *  - mid (768 to 1199): a left navigation rail, the page, and an optional side panel (`aside`)
 *  - wide (1200 and up): the rail, then three columns: `left`, the page, `right`
 * Pop-ups (call sheets, DRS, verdicts) are rendered by the caller outside the shell, so they
 * sit over any page.
 *
 * nav: [{ id, label, icon, badge?, badgeLabel?, onClick? }]  (an item with onClick is an action, not a page)
 * account: the profile chip. In the header from 768 px; on phones its own row under the header,
 * because the header row has no room left for it.
 */
export function AppShell({ bp, nav, page, onPage, title, banner = null, bug = null, headerExtra = null, account = null, onSettings, left = null, right = null, aside = null, footer = null, children }) {
  const headingRef = useRef(null);
  const { motionOff } = useFx();
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [page]);

  const items = nav.map((n) => (
    <button
      key={n.id}
      type="button"
      className="nav__item"
      aria-current={!n.onClick && page === n.id ? 'page' : undefined}
      onClick={() => (n.onClick ? n.onClick() : onPage(n.id))}
    >
      <span className="nav__icon">{n.icon}</span>
      <span className="nav__label">{n.label}</span>
      {n.badge ? (
        <span className={`nav__badge${typeof n.badge === 'number' ? '' : ' nav__badge--dot'}`} aria-label={n.badgeLabel}>
          {typeof n.badge === 'number' ? (n.badge > 99 ? '99+' : n.badge) : ''}
        </span>
      ) : null}
    </button>
  ));

  return (
    <div className={`shell shell--${bp}${banner ? ' shell--banner' : ''}`}>
      {bp !== 'narrow' && (
        <nav className="rail" aria-label="Sections">
          <p className="rail__brand">CricNgage</p>
          <div className="nav nav--rail">{items}</div>
          <button type="button" className="nav__item rail__settings" onClick={onSettings}>
            <span className="nav__icon"><IconSettings /></span>
            <span className="nav__label">Settings</span>
          </button>
        </nav>
      )}
      <div className="shell__body">
        {(banner || bug) && (
          <div className="shell__sticky">
            {banner}
            {bug}
          </div>
        )}
        <header className="shell__top">
          <h1 className="shell__title" ref={headingRef} tabIndex={-1}>{title}</h1>
          <span className="shell__actions">
            {bp !== 'narrow' && account}
            {headerExtra}
            {bp === 'narrow' && (
              <button type="button" className="icon-btn" aria-label="Settings" title="Settings" onClick={onSettings}>
                <IconSettings />
              </button>
            )}
          </span>
        </header>
        {bp === 'narrow' && account && <div className="shell__account">{account}</div>}
        <div className="shell__cols">
          {left && <aside className="shell__left" aria-label="Match overview">{left}</aside>}
          <main className="shell__main">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={page}
                initial={motionOff ? false : { opacity: 0, x: 18 }}
                animate={{ opacity: 1, x: 0 }}
                exit={motionOff ? undefined : { opacity: 0, x: -18 }}
                transition={{ duration: motionOff ? 0 : 0.2, ease: 'easeOut' }}
              >
                {children}
              </motion.div>
            </AnimatePresence>
          </main>
          {right && <aside className="shell__right" aria-label="Room">{right}</aside>}
          {aside}
        </div>
        {footer}
      </div>
      {bp === 'narrow' && (
        <nav className="tabbar" aria-label="Sections">
          {items}
        </nav>
      )}
    </div>
  );
}
