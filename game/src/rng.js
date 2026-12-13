// A tiny seeded random generator (mulberry32) so a battle plays the same way
// on every visit with the same seed, and screenshot scenes are reproducible.

/** Make a generator whose rolls are fixed by `seed`. */
export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return {
    /** Next float in [0, 1). */
    next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    /** Integer roll in [lo, hi], inclusive. */
    int(lo, hi) {
      return lo + Math.floor(this.next() * (hi - lo + 1));
    },
    /** True with the given percentage chance (0-100). */
    chance(percent) {
      return this.next() * 100 < percent;
    },
  };
}

/** Stable 0..1 hash of a board tile, for decoration that never flickers between frames. */
export function tileHash(x, y, salt = 0) {
  let h = (x * 374761393 + y * 668265263 + salt * 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
