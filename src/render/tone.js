const LINEAR = Float64Array.from({ length: 256 }, (_, v) => (v / 255) ** 2.2);

// Rec.709 weights on linear light, back to gamma space. CELLS_FS computes the same.
export const luma = (r, g, b) =>
  (0.2126 * LINEAR[r] + 0.7152 * LINEAR[g] + 0.0722 * LINEAR[b]) ** (1 / 2.2);

// Narrowest range auto-levels will stretch, so a flat image's noise doesn't become speckle.
const MIN_SPAN = 0.15;

// Low/high percentile luma (0..1) of an RGBA buffer, ignoring transparent pixels.
export function computeLevels(rgba, lowPct = 0.02, highPct = 0.98) {
  const hist = new Uint32Array(256);
  let total = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 128) continue;
    hist[Math.min(255, Math.round(luma(rgba[i], rgba[i + 1], rgba[i + 2]) * 255))]++;
    total++;
  }
  if (!total) return { lo: 0, hi: 1 };

  const percentile = (p) => {
    const target = p * (total - 1);
    let seen = 0;
    for (let v = 0; v < 256; v++) {
      seen += hist[v];
      if (seen > target) return v / 255;
    }
    return 1;
  };
  let lo = percentile(lowPct);
  let hi = percentile(highPct);
  if (hi - lo < MIN_SPAN) {
    const mid = (lo + hi) / 2;
    lo = Math.max(0, mid - MIN_SPAN / 2);
    hi = Math.min(1, lo + MIN_SPAN);
    lo = hi - MIN_SPAN;
  }
  return { lo, hi };
}

// Glyphs are light added onto black, so the brightest channel is the pixel's
// opacity: composited over black, the result is the original.
export function keyOutBlack(rgba) {
  for (let i = 0; i < rgba.length; i += 4) {
    const alpha = Math.max(rgba[i], rgba[i + 1], rgba[i + 2]);
    if (alpha > 0) {
      const k = 255 / alpha;
      rgba[i] = Math.round(rgba[i] * k);
      rgba[i + 1] = Math.round(rgba[i + 1] * k);
      rgba[i + 2] = Math.round(rgba[i + 2] * k);
    }
    rgba[i + 3] = alpha;
  }
  return rgba;
}

export const smoothLevels = (prev, next, k) =>
  prev
    ? { lo: prev.lo + (next.lo - prev.lo) * k, hi: prev.hi + (next.hi - prev.hi) * k }
    : { ...next };

// Least to most ink, coverage rescaled to 0..1; ties keep their charset order.
export function sortByCoverage(chars, coverages) {
  const order = chars.map((_, i) => i).sort((a, b) => coverages[a] - coverages[b] || a - b);
  const min = coverages[order[0]] ?? 0;
  const span = (coverages[order[order.length - 1]] ?? 0) - min;
  return {
    chars: order.map((i) => chars[i]),
    coverage: order.map((i) => (span > 0 ? (coverages[i] - min) / span : 0)),
  };
}
