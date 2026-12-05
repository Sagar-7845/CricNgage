import { useSyncExternalStore } from 'react';

/** Subscribe to a MatchFeed; returns its { events, status } snapshot. */
export function useMatchFeed(feed) {
  return useSyncExternalStore(feed.subscribe, feed.getSnapshot, feed.getSnapshot);
}
