// Frame sizes, in layout px (the unit of the character size). Pure, so tested.

// Nearest even integer: video encoders want even dimensions.
const even = (v) => Math.max(2, 2 * Math.round(v / 2));

// Source shapes Original follows; past these it's clamped (a panorama would
// otherwise become a thin strip with a few huge rows).
export const MIN_RATIO = 0.4;
export const MAX_RATIO = 2.5;

/**
 * The frame for a width / height ratio, with the same area (about the same
 * number of characters) as the 4:3 base: 4:3 gives the base exactly.
 */
export function frameSize(ratio, baseWidth, baseHeight) {
  const r = Math.min(MAX_RATIO, Math.max(MIN_RATIO, ratio || baseWidth / baseHeight));
  const width = even(Math.sqrt(baseWidth * baseHeight * r));
  return { width, height: even(width / r) };
}

/**
 * Full screen: `frame` grown to the screen's `aspect`, wider or taller,
 * never smaller, so glyphs keep their size and the grid gains cells.
 */
export const growFrame = ({ width, height }, aspect) => ({
  width: Math.round(Math.max(width, height * aspect)),
  height: Math.round(Math.max(height, width / aspect)),
});
