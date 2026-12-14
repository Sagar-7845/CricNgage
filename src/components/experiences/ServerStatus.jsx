// What a person sees while the server is asleep, waking or out of reach.
import { SERVER_LABELS } from '../../api/wake.js';
import { Skeleton } from './Skeleton.jsx';

export function ServerChip({ status }) {
  return (
    <p className={`server-chip server-chip--${status}`} role="status">
      <span className="server-chip__dot" aria-hidden="true" />
      {SERVER_LABELS[status]}
    </p>
  );
}

export function ServerWaiting({ status, onRetry }) {
  if (status === 'down') {
    return (
      <div className="exp-notice exp-notice--offline">
        <p><strong>Server not reachable.</strong> Check your connection. The rest of the app still works.</p>
        <button type="button" className="btn btn--primary btn--wide" onClick={onRetry}>Try again</button>
      </div>
    );
  }
  return (
    <>
      {status === 'waking' && <p className="exp-notice">Waking the server, this can take up to a minute. We keep trying.</p>}
      <Skeleton label="Waiting for the server" />
    </>
  );
}
