/**
 * Deterministic 32-bit LCG PRNG matching the exact sequence used in campus.html.
 * Supports save()/restore() checkpoints for interior sub-zones so editing or
 * adding indoor props does not perturb downstream exterior procedural placement.
 */
export function createRng(initialSeed) {
  let seed = initialSeed >>> 0;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const rnd = (a, b) => a + (b - a) * random();
  const choose = (arr) => arr[Math.floor(random() * arr.length)];
  const save = () => seed;
  const restore = (saved) => {
    seed = saved >>> 0;
  };
  const state = () => seed;
  return { random, rnd, choose, save, restore, state };
}
