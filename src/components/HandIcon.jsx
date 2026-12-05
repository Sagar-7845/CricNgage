// Finger-count hand signs as simple SVG.
// 1 to 5: that many fingers raised (thumb is the fifth). 6: the thumb alone, as in hand cricket.

const FINGERS = [
  { x: 14, top: 9 },  // index
  { x: 21, top: 5 },  // middle
  { x: 28, top: 8 },  // ring
  { x: 35, top: 14 }, // little
];

export function HandIcon({ count, className = '' }) {
  const raisedFingers = count === 6 ? 0 : Math.min(count, 4);
  const thumbUp = count >= 5;

  return (
    <svg
      className={`hand ${className}`}
      viewBox="0 0 48 58"
      width="48"
      height="58"
      aria-hidden="true"
      focusable="false"
    >
      {FINGERS.map((f, i) => {
        const raised = i < raisedFingers;
        const y = raised ? f.top : 22;
        return (
          <rect key={i} x={f.x} y={y} width="6.5" height={36 - y} rx="3.25" />
        );
      })}
      {thumbUp && (
        <rect
          x="4"
          y={count === 6 ? 10 : 20}
          width="7"
          height={count === 6 ? 26 : 20}
          rx="3.5"
          transform={count === 6 ? 'rotate(-8 7.5 36)' : 'rotate(-28 9 40)'}
        />
      )}
      <rect className="hand__palm" x="11" y="27" width="32" height="25" rx="9" />
      {!thumbUp && (
        <rect x="9" y="34" width="19" height="7.5" rx="3.75" />
      )}
      {/* knuckle line for folded fingers */}
      {raisedFingers < 4 && (
        <path
          className="hand__crease"
          d={`M${14 + raisedFingers * 7} 31 H41`}
        />
      )}
    </svg>
  );
}
