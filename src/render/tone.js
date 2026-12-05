// Tone helpers shared by the CPU side of the renderer. Pure, so they're tested.

// Perceptual luma 0..1 of an sRGB colour (0..255 channels): Rec.709 weights on
// linear light, back to gamma space. SUBCELL_FS computes the same thing.
export const luma = (r, g, b) => {
  const y = 0.2126 * (r / 255) ** 2.2 + 0.7152 * (g / 255) ** 2.2 + 0.0722 * (b / 255) ** 2.2;
  return y ** (1 / 2.2);
};

// Narrowest tone range auto-levels will stretch to full, so a flat image
// doesn't turn its noise into full-contrast speckle.
const MIN_SPAN = 0.15;

/**
 * Auto-levels: the 2nd and 98th percentile luma of an RGBA buffer, ignoring
 * transparent pixels (the bands around a fitted image). { lo, hi } in 0..1.
 */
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

// Eases levels toward the newest frame's, so video doesn't pump. k = 1 jumps.
export const smoothLevels = (prev, next, k) =>
  prev
    ? { lo: prev.lo + (next.lo - prev.lo) * k, hi: prev.hi + (next.hi - prev.hi) * k }
    : { ...next };

/**
 * Orders glyphs from least to most ink and rescales their coverage to 0..1,
 * so the charset spans the whole tone range in steps that match the font.
 * Equal coverages keep their charset order.
 */
export function sortByCoverage(chars, coverages) {
  const order = chars.map((_, i) => i).sort((a, b) => coverages[a] - coverages[b] || a - b);
  const min = coverages[order[0]] ?? 0;
  const span = (coverages[order[order.length - 1]] ?? 0) - min;
  return {
    order,
    chars: order.map((i) => chars[i]),
    coverage: order.map((i) => (span > 0 ? (coverages[i] - min) / span : 0)),
  };
}

/**
 * Glyph shapes (one array of region coverages each) packed into one array and
 * scaled so the inkiest region of the whole charset is 1: the same 0..1 range
 * as a cell's ink, so they compare directly.
 */
export function packShapes(shapes) {
  const size = shapes[0]?.length ?? 0;
  const packed = new Float32Array(shapes.length * size);
  shapes.forEach((shape, i) => packed.set(shape, i * size));
  const max = packed.reduce((a, b) => Math.max(a, b), 0);
  if (max > 0) for (let k = 0; k < packed.length; k++) packed[k] /= max;
  return packed;
}
