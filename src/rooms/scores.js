// The room leaderboard. Points live in the ledger (src/points/ledger.js); this file keeps the
// room-specific bits: award keys and the Play the over scale.
import { entryId, fromRoomScores, leaderboard, FEATURE_IDS } from '../points/ledger.js';

export const SOURCES = FEATURE_IDS;

/** Points a Play the over verdict earns (a win, or level). */
export const OVER_WIN_POINTS = 10;
export const OVER_LEVEL_POINTS = 3;
export const overPoints = (result) => (result === 'win' ? OVER_WIN_POINTS : result === 'level' ? OVER_LEVEL_POINTS : 0);

/** A stable key per award, so repeating a write changes nothing. */
export const awardKey = entryId;

export const cleanAward = (a) => ({ points: Math.max(0, Math.round(a.points)), source: a.source, label: String(a.label ?? '').slice(0, 80), ball: String(a.ball ?? ''), at: a.at ?? 0 });

/** The room's scores as a leaderboard, derived from the ledger entries. */
export const aggregate = (scores = {}, members = [], teams = []) => leaderboard(fromRoomScores(scores), members, teams);

export const topThree = (ranking) => ranking.slice(0, 3);
