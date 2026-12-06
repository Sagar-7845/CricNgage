/**
 * "Review taken!" for Live Match rooms. When 2 different members tap it within 10 seconds, the
 * DRS pop-up opens for everyone. It is only offered while the feed has not reported a review on
 * the ball itself: a feed review always wins.
 */
export function ReviewTakenButton({ fan }) {
  const waiting = fan.tapped;
  return (
    <div className="review-btn">
      <button type="button" className="btn btn--ghost" disabled={waiting} onClick={fan.onTap}>
        {waiting ? 'Waiting for one more member' : 'Review taken!'}
      </button>
      <p className="rules__note">
        {waiting ? `Tapped for ${fan.label}. It opens for the room when a second member taps within 10 seconds.` : `Did a team just ask for a review on ${fan.label}? It opens for the room when 2 members tap within 10 seconds.`}
      </p>
    </div>
  );
}
