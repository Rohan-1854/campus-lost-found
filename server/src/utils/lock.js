/**
 * Runs fn() for one key at a time inside this server process. Used for sign-in and handover
 * code checks so that guesses sent at the same moment are handled one after another.
 * (The database update is atomic too; this is a second line of defence.)
 */
const tails = new Map();

export async function withLock(key, fn) {
  const prev = tails.get(key) ?? Promise.resolve();
  let release;
  const mine = new Promise((r) => {
    release = r;
  });
  const tail = prev.then(() => mine);
  tails.set(key, tail);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (tails.get(key) === tail) tails.delete(key);
  }
}
