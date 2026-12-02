// Telling server pages the computer is in use, so each server can hold
// back pushes to the person's other devices while they are at this one
// (docs/architecture/desktop.md, onSystemActive). Use is input anywhere
// on the computer, read from the system's idle time; a page sees only
// its own.
//
// The check runs once a minute and says nothing while the computer sits
// idle. A page that has just loaded is checked on its own a moment later,
// so it does not wait out the minute for its first word.

export const CHECK_EVERY_MS = 60 * 1000;
// Long enough for the page's first scripts to be listening.
export const AFTER_LOAD_MS = 5 * 1000;

// Whether the computer was used since the last check. The system counts
// idle time in whole seconds.
export function usedWithin(idleSeconds: number, ms: number): boolean {
  return idleSeconds * 1000 < ms;
}

// Calls tell once a minute while the computer is in use. Returns the stop.
export function watchSystemUse(
  idleSeconds: () => number,
  tell: () => void,
): () => void {
  const every = setInterval(() => {
    if (usedWithin(idleSeconds(), CHECK_EVERY_MS)) tell();
  }, CHECK_EVERY_MS);
  return () => clearInterval(every);
}

// One check a moment after a page loads, for that page alone. Returns
// the cancel, for a page that leaves or reloads first.
export function checkAfterLoad(
  idleSeconds: () => number,
  tell: () => void,
): () => void {
  const soon = setTimeout(() => {
    if (usedWithin(idleSeconds(), CHECK_EVERY_MS)) tell();
  }, AFTER_LOAD_MS);
  return () => clearTimeout(soon);
}
