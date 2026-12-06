// The one place Firebase is initialised. It reads the VITE_FIREBASE_* variables; if any are
// missing, rooms are simply unavailable and the rest of the app (solo mode) works as before.
// Realtime Database only: no analytics, no measurementId, no auth.
import { getApp, getApps, initializeApp } from 'firebase/app';
import { getDatabase } from 'firebase/database';

const env = import.meta.env ?? {};
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL: env.VITE_FIREBASE_DATABASE_URL,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};

/** True when every variable is set. */
export const roomsConfigured = Object.values(config).every((v) => typeof v === 'string' && v.trim() !== '');

let db = null;

/** The Realtime Database, or null when rooms are not configured. */
export function getRoomsDb() {
  if (!roomsConfigured) return null;
  if (!db) {
    const app = getApps().length ? getApp() : initializeApp(config);
    db = getDatabase(app);
  }
  return db;
}
