// Registers the service worker (production only) and reports a waiting new version to the store.
import { registerSW } from 'virtual:pwa-register';
import { setUpdate } from './netStore.js';

export function startPwa() {
  const update = registerSW({
    onNeedRefresh() {
      setUpdate(() => update(true));
    },
  });
}
