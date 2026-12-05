import { describe, expect, it } from 'vitest';
import { createModel, learn } from './ai.js';
import { STORAGE_KEY, clearModel, loadModel, saveModel } from './memoryStore.js';

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v);
    },
    removeItem: (k) => {
      delete data[k];
    },
  };
}

describe('memoryStore', () => {
  it('saves and loads the model', () => {
    const storage = fakeStorage();
    const model = learn(createModel(), 'bat', 4, 2);
    expect(saveModel(model, storage)).toBe(true);
    expect(loadModel(storage)).toEqual(model);
  });

  it('starts fresh when nothing is stored, the data is corrupt, or storage throws', () => {
    expect(loadModel(fakeStorage())).toEqual(createModel());
    expect(loadModel(fakeStorage({ [STORAGE_KEY]: '{not json' }))).toEqual(createModel());
    const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); } };
    expect(loadModel(broken)).toEqual(createModel());
    expect(saveModel(createModel(), broken)).toBe(false);
    expect(loadModel(null)).toEqual(createModel());
  });

  it('clears memory', () => {
    const storage = fakeStorage();
    saveModel(learn(createModel(), 'bowl', 1, 1), storage);
    expect(clearModel(storage)).toEqual(createModel());
    expect(storage.data[STORAGE_KEY]).toBeUndefined();
  });
});
