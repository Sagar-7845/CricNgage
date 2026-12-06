import { FlapBoard } from '../SplitFlap.jsx';

/** A number stepper with 48px minus and plus buttons. */
export function Stepper({ value, min = 1, max, onChange, label }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" className="stepper__btn" aria-label={`Decrease ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)}>
        &minus;
      </button>
      <FlapBoard value={value} pad={2} size="l" label={`${label}: ${value}`} />
      <button type="button" className="stepper__btn" aria-label={`Increase ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  );
}
