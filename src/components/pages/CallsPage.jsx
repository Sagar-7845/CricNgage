import { PointsSummary } from '../PointsSummary.jsx';
import { CallsLog } from '../room/NextOverCall.jsx';
import { MilestoneLog } from '../room/MilestoneCall.jsx';

/** Calls: active and past calls, and where your points came from. */
/** rankNote: the live app with a server, where a profile rank exists to explain */
export function CallsPage({ ledger, calls, milestones, openNow, rankNote = false }) {
  return (
    <div className="page page--calls">
      {openNow && <p className="notice" role="status">A call is open. Lock it before the timer ends.</p>}
      <PointsSummary total={ledger.total} breakdown={ledger.breakdown} open rankNote={rankNote} />
      <CallsLog calls={calls} open />
      {milestones && <MilestoneLog milestones={milestones} />}
    </div>
  );
}
