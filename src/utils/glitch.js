// Digital glitch applied to the source image before it becomes ASCII:
// shifted bands, RGB split, datamoshed blocks and smeared rows.

// Number of corruption passes at full strength.
const MAX_OPS = 48;

// Small seeded PRNG (mulberry32), so a given seed always glitches the same way.
export const createRandom = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const mod = (n, m) => ((n % m) + m) % m;

// Shifts rows [y0, y1) sideways by dx, wrapping; `channels` limits it to some of RGB.
const shiftBand = (px, width, y0, y1, dx, channels) => {
  const row = new Uint8ClampedArray(width * 4);
  for (let y = y0; y < y1; y++) {
    const start = y * width * 4;
    row.set(px.subarray(start, start + width * 4));
    for (let x = 0; x < width; x++) {
      const src = mod(x - dx, width) * 4;
      const dst = start + x * 4;
      for (const c of channels) px[dst + c] = row[src + c];
    }
  }
};

// Copies a w x h block from (sx, sy) to (dx, dy), clipped to the image.
const copyBlock = (px, width, height, sx, sy, dx, dy, w, h) => {
  const block = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const s = ((sy + y) * width + sx) * 4;
    block.set(px.subarray(s, s + w * 4), y * w * 4);
  }
  for (let y = 0; y < h; y++) {
    const ty = dy + y;
    if (ty < 0 || ty >= height) continue;
    for (let x = 0; x < w; x++) {
      const tx = dx + x;
      if (tx < 0 || tx >= width) continue;
      const d = (ty * width + tx) * 4;
      const s = (y * w + x) * 4;
      px[d] = block[s];
      px[d + 1] = block[s + 1];
      px[d + 2] = block[s + 2];
    }
  }
};

// Repeats row y0 down to y1, like a frozen scanline.
const smearRows = (px, width, y0, y1) => {
  const row = px.slice(y0 * width * 4, (y0 + 1) * width * 4);
  for (let y = y0 + 1; y < y1; y++) px.set(row, y * width * 4);
};

/**
 * Returns a glitched copy of RGBA `pixels`. `amount` (0-100) sets how many
 * passes run and how violent they are; `seed` picks the pattern. The passes
 * are drawn in a fixed order, so raising the amount adds to the same glitch
 * instead of replacing it.
 */
export const glitchPixels = (pixels, width, height, amount, seed) => {
  const out = new Uint8ClampedArray(pixels);
  if (amount <= 0) return out;

  const strength = amount / 100;
  const ops = Math.max(1, Math.round(MAX_OPS * strength));
  const random = createRandom(seed);
  const int = (min, max) => Math.floor(min + random() * (max - min + 1));

  for (let i = 0; i < ops; i++) {
    // Draw every value even when unused, so pass i is the same at any amount.
    const kind = random();
    const y0 = int(0, height - 1);
    const bandH = Math.ceil((2 + random() * random() * height * 0.25) * (0.4 + strength));
    const y1 = Math.min(height, y0 + bandH);
    const dx = Math.round((random() - 0.5) * width * (0.15 + strength * 0.85));

    if (kind < 0.45) {
      shiftBand(out, width, y0, y1, dx, [0, 1, 2]);
    } else if (kind < 0.7) {
      // RGB split: one channel only; in ASCII it shows up as ghosting.
      shiftBand(out, width, y0, y1, dx, [int(0, 2)]);
    } else if (kind < 0.9) {
      const w = Math.min(width, int(16, Math.round(width * (0.1 + strength * 0.3))));
      const h = Math.min(height, int(8, Math.round(height * (0.05 + strength * 0.2))));
      const sx = int(0, width - w);
      const sy = int(0, height - h);
      copyBlock(out, width, height, sx, sy, sx + dx, int(0, height - 1) - (h >> 1), w, h);
    } else {
      smearRows(out, width, y0, y1);
    }
  }
  return out;
};
