// Nearest even integer: video encoders want even dimensions.
const even = (v) => Math.max(2, 2 * Math.round(v / 2));

// Clamped so a panorama doesn't become a thin strip of huge rows.
export const MIN_RATIO = 0.4;
export const MAX_RATIO = 2.5;

// Same area as the 4:3 base, so every format has about as many characters.
export function frameSize(ratio, baseWidth, baseHeight) {
  const r = Math.min(MAX_RATIO, Math.max(MIN_RATIO, ratio || baseWidth / baseHeight));
  const width = even(Math.sqrt(baseWidth * baseHeight * r));
  return { width, height: even(width / r) };
}

export const growFrame = ({ width, height }, aspect) => ({
  width: Math.round(Math.max(width, height * aspect)),
  height: Math.round(Math.max(height, width / aspect)),
});
