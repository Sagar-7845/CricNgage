// A tiny event so a lock button can ask for the "LOCKED" stamp, which outlives the closing sheet.
const listeners = new Set();
export const onStamp = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const fireStamp = (text = 'Locked') => listeners.forEach((l) => l(text));
