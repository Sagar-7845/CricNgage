// Persist the AI's memory of the player in localStorage, so it keeps learning across duels.
// `storage` is injectable for tests; any storage failure falls back to a fresh model.

import { createModel, sanitizeModel } from './ai.js';

export const STORAGE_KEY = 'cricngage.ai-memory';

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // e.g. storage blocked by browser privacy settings
  }
}

export function loadModel(storage = defaultStorage()) {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    return raw ? sanitizeModel(JSON.parse(raw)) : createModel();
  } catch {
    return createModel();
  }
}

export function saveModel(model, storage = defaultStorage()) {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(model));
    return true;
  } catch {
    return false;
  }
}

export function clearModel(storage = defaultStorage()) {
  try {
    storage?.removeItem(STORAGE_KEY);
  } catch {
    // nothing stored to clear
  }
  return createModel();
}
